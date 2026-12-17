// ==========================================================================
// ما يشترك فيه المسارَان: التخزين، والسجل، وأدوات الردّ.
//
// التخزين هو Vercel Blob ولا شيء غيره: لا قاعدة بيانات، ولا حساب للزائر.
// مجلد واحد لكل صفحة تحت معرّف عشوائي، والسجل ملف JSON داخله.
// ==========================================================================

import crypto from "node:crypto";
import fsp from "node:fs/promises";
import path from "node:path";

// العنوان يُقرأ من الطلب نفسه، فيعمل المشروع على أي نطاق: vercel.app الافتراضي،
// أو نطاق خاص لاحقًا، بلا تعديل سطر.
export const siteUrl = (req) => {
  const headers = (req && req.headers) || {};
  const host = String(headers["x-forwarded-host"] || headers.host || "").split(",")[0].trim();
  if (!host) return "https://ghazal.vercel.app";
  const proto = String(headers["x-forwarded-proto"] || "").split(",")[0].trim();
  if (proto) return `${proto}://${host}`;
  return /^(localhost|127\.|\[::1\])/.test(host) ? `http://${host}` : `https://${host}`;
};
export const TTL_DAYS = 180;
export const PREFIX = "pages/";
export const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
export const ID_PATTERN = /^[A-Za-z0-9_-]{16,40}$/;
export const MAX_PHOTO_BYTES = 1_500_000;
export const PHOTO_TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export const adminKey = () => process.env.GHAZAL_ADMIN_KEY || "";
// أسماء التوكن المقبولة: الاسم الذي يحقنه Vercel وحده، وأي نسخة مرقّمة ينشئها
// لوحة التحكم عند ربط مخزن ثانٍ بالمشروع. التوكن الملصوق يدويًا قد يكون قديمًا
// أو ناقصًا، فلا يُترك يحجب الاسم المحقون: كل الأسماء تُجرَّب، وأول واحد يعمل
// يُستعمل ويُذكَر اسمه في فحص الصحة.
const TOKEN_NAME = /^(VERCEL_)?BLOB_READ_WRITE_TOKEN(_\d+)?$/i;

export const tokenCandidates = () => {
  const names = Object.keys(process.env)
    .filter((name) => TOKEN_NAME.test(name))
    .sort((left, right) => left.length - right.length || left.localeCompare(right));
  const out = [];
  for (const name of names) {
    const value = String(process.env[name] || "").trim();
    if (!value) continue;
    out.push({ name, value, shape: /^vercel_blob_rw_/.test(value) ? "vercel_blob_rw" : "unexpected" });
  }
  return out;
};

export const blobToken = () => {
  const all = tokenCandidates();
  const first = all.find((candidate) => candidate.shape === "vercel_blob_rw") || all[0];
  return first ? first.value : "";
};
const localDir = () => process.env.GHAZAL_LOCAL_DIR || "";
// وجود المتغيّر لا يعني أنه يعمل. هذا فحص وجود فقط؛ أن يعمل يُعرف بـ probeStorage.
export const configured = () => Boolean(localDir() || blobToken());

export const json = (res, status, body) => {
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  res.setHeader("x-robots-tag", "noindex, nofollow, noarchive");
  res.status(status).json(body);
};

export const readBody = (req) => {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string" && req.body.trim()) {
    try {
      return JSON.parse(req.body);
    } catch (error) {
      return null;
    }
  }
  return null;
};

export const str = (value, max) => (typeof value === "string" ? value.replace(/\u0000/g, "").trim().slice(0, max) : "");
export const oneOf = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);

export const newId = (bytes = 16) => {
  const buffer = crypto.randomBytes(bytes);
  let out = "";
  for (const byte of buffer) out += ALPHABET[byte % ALPHABET.length];
  return out;
};

export const keyMatches = (given, expected) => {
  if (!expected) return false;
  const a = Buffer.from(String(given || ""));
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

// ---------------------------------------------------------------- التخزين

const blobSdk = async () => {
  try {
    return await import("@vercel/blob");
  } catch (error) {
    const failure = new Error("blob_sdk_missing");
    failure.code = "blob_sdk_missing";
    throw failure;
  }
};

// الوضع يُقرأ من أول ردّ للمخزن: خاص إن أمكن، وإلا عام على مسار عشوائي.
// الصور لا تُخدم إلا من مسار داخل سجل حيّ، فالمسار نفسه لا يُعطي شيئًا.
let accessMode = "";
let workingToken = "";
let workingName = "";

const AUTH_ERROR = /401|403|unauthor|invalid token|token/i;

const usable = () => {
  const all = tokenCandidates().filter((candidate) => candidate.shape === "vercel_blob_rw");
  if (!workingToken) return all;
  const known = all.find((candidate) => candidate.value === workingToken);
  return known ? [known, ...all.filter((candidate) => candidate !== known)] : all;
};

const withToken = async (run) => {
  const list = usable();
  if (!list.length) {
    const failure = new Error("no_token");
    failure.code = "no_token";
    throw failure;
  }
  let last = null;
  for (const candidate of list) {
    try {
      const result = await run(candidate.value);
      workingToken = candidate.value;
      workingName = candidate.name;
      return result;
    } catch (error) {
      last = error;
    }
  }
  throw last;
};



export const storage = {
  async put(pathname, body, contentType) {
    if (localDir()) {
      const target = path.join(localDir(), pathname);
      await fsp.mkdir(path.dirname(target), { recursive: true });
      await fsp.writeFile(target, body);
      return;
    }
    const { put } = await blobSdk();
    await withToken(async (token) => {
      const options = { contentType, addRandomSuffix: false, allowOverwrite: true, token };
      try {
        await put(pathname, body, { ...options, access: "private" });
        accessMode = "private";
      } catch (error) {
        // فشل التوكن يعني تجربة الاسم التالي، لا التحويل إلى مخزن عام.
        if (AUTH_ERROR.test(String((error && error.message) || ""))) throw error;
        await put(pathname, body, { ...options, access: "public" });
        accessMode = "public";
      }
    });
  },

  async get(pathname) {
    if (localDir()) {
      try {
        return { bytes: await fsp.readFile(path.join(localDir(), pathname)) };
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
        return null;
      }
    }
    const { get } = await blobSdk();
    return withToken(async (token) => {
      for (const access of ["private", "public"]) {
        try {
          const result = await get(pathname, { access, token, useCache: false });
          if (result?.statusCode === 200) {
            return {
              bytes: Buffer.from(await new Response(result.stream).arrayBuffer()),
              contentType: result.blob.contentType,
            };
          }
        } catch (error) {
          if (AUTH_ERROR.test(String((error && error.message) || ""))) throw error;
        }
      }
      return null;
    });
  },

  async list(prefix) {
    if (localDir()) {
      const rows = [];
      const walk = async (dir, base) => {
        let entries = [];
        try {
          entries = await fsp.readdir(dir, { withFileTypes: true });
        } catch (error) {
          return;
        }
        for (const entry of entries) {
          const full = path.join(dir, entry.name);
          const relative = `${base}${entry.name}`;
          if (entry.isDirectory()) await walk(full, `${relative}/`);
          else rows.push({ pathname: relative });
        }
      };
      await walk(path.join(localDir(), prefix), prefix);
      return rows;
    }
    const { list } = await blobSdk();
    return withToken(async (token) => {
      const { blobs } = await list({ prefix, token, limit: 1000 });
      return blobs.map((blob) => ({ pathname: blob.pathname }));
    });
  },

  async remove(pathnames) {
    if (!pathnames.length) return;
    if (localDir()) {
      for (const name of pathnames) {
        try {
          await fsp.unlink(path.join(localDir(), name));
        } catch (error) {
          /* الملف راح بالفعل */
        }
      }
      return;
    }
    const { del } = await blobSdk();
    await withToken(async (token) => {
      await del(pathnames, { token });
    });
  },
};

export const storageMode = () => (localDir() ? "local" : accessMode || "unknown");

// فحص الصحة: هل يعمل المخزن فعلًا بهذا المشروع؟ لا يُرجع قيمة أي متغيّر، بل
// اسمه وشكله وطوله، وهل نجح معه الوصول. هذا ما يميّز "المتغيّر موجود" من
// "المتغيّر يعمل".
export const tokenReport = async () => {
  const out = [];
  for (const candidate of tokenCandidates()) {
    let works = false;
    if (candidate.shape === "vercel_blob_rw") {
      try {
        const { list } = await blobSdk();
        await list({ prefix: PREFIX, token: candidate.value, limit: 1 });
        works = true;
      } catch (error) {
        works = false;
      }
    }
    out.push({ name: candidate.name, shape: candidate.shape, length: candidate.value.length, works });
  }
  return out;
};

export const probeStorage = async () => {
  if (localDir()) return { ok: true, mode: "local", reason: "", tokenName: "local" };
  const candidates = tokenCandidates();
  if (!candidates.length) return { ok: false, mode: "unknown", reason: "no_token", tokenName: "" };
  try {
    await storage.list(PREFIX);
    return { ok: true, mode: storageMode(), reason: "", tokenName: workingName || candidates[0].name };
  } catch (error) {
    const message = String((error && error.message) || "");
    const reason = (error && error.code) === "no_token" ? "no_token" : AUTH_ERROR.test(message) ? "rejected" : "store";
    return { ok: false, mode: storageMode(), reason, tokenName: "" };
  }
};

// ---------------------------------------------------------------- السجل

export const recordPath = (id) => `${PREFIX}${id}/record.json`;
export const photoPath = (id, slot, ext) => `${PREFIX}${id}/${slot}.${ext}`;
export const assetUrl = (pathname) => `/api/page?asset=${encodeURIComponent(pathname)}`;

export const findRecord = async (id) => {
  if (!ID_PATTERN.test(id)) return null;
  const file = await storage.get(recordPath(id));
  if (!file) return null;
  try {
    const record = JSON.parse(file.bytes.toString("utf8"));
    if (!record || record.id !== id) return null;
    return record;
  } catch (error) {
    return null;
  }
};

export const writeRecord = async (record) => {
  await storage.put(recordPath(record.id), Buffer.from(JSON.stringify(record), "utf8"), "application/json");
};

export const purge = async (id) => {
  const rows = await storage.list(`${PREFIX}${id}/`);
  await storage.remove(rows.map((row) => row.pathname));
};

export const isLive = (record) =>
  Boolean(record) && record.status === "live" && new Date(record.expiresAt).getTime() > Date.now();
