// ==========================================================================
// ما يشترك فيه المسارَان: التخزين، والسجل، وأدوات الردّ.
//
// التخزين هو Vercel Blob ولا شيء غيره: لا قاعدة بيانات، ولا حساب للزائر.
// مجلد واحد لكل صفحة تحت معرّف عشوائي، والسجل ملف JSON داخله.
//
// المصادقة: لا نفترض شكلًا ولا اسمًا واحدًا. كل متغيّر توكن موجود يُجرَّب كما هو،
// ثم يُجرَّب مسار OIDC الذي يستعمله Vercel في المشاريع الجديدة (BLOB_STORE_ID مع
// VERCEL_OIDC_TOKEN). أول طريق يعمل يُستعمل ويُسمّى في فحص الصحة، والفشل يُعاد
// بنصّه كما رجعه الـ SDK ليعرف صاحب الموقع السبب بلا تخمين.
// ==========================================================================

import crypto from "node:crypto";
import fsp from "node:fs/promises";
import path from "node:path";

export const TTL_DAYS = 180;
export const PREFIX = "pages/";
export const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
export const ID_PATTERN = /^[A-Za-z0-9_-]{16,40}$/;
export const MAX_PHOTO_BYTES = 1_500_000;
export const PHOTO_TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

// العنوان يُقرأ من الطلب نفسه، فيعمل المشروع على أي نطاق: vercel.app الافتراضي،
// أو نطاق خاص لاحقًا، بلا تعديل سطر.
export const siteUrl = (req) => {
  const headers = (req && req.headers) || {};
  const host = String(headers["x-forwarded-host"] || headers.host || "").split(",")[0].trim();
  if (!host) return "https://ghazal-hub.vercel.app";
  const proto = String(headers["x-forwarded-proto"] || "").split(",")[0].trim();
  if (proto) return `${proto}://${host}`;
  return /^(localhost|127\.|\[::1\])/.test(host) ? `http://${host}` : `https://${host}`;
};

export const adminKey = () => String(process.env.GHAZAL_ADMIN_KEY || "").trim();
const localDir = () => process.env.GHAZAL_LOCAL_DIR || "";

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

// ---------------------------------------------------------------- المصادقة

const TOKEN_NAME = /^(VERCEL_)?BLOB_READ_WRITE_TOKEN(_\d+)?$/i;

// لوحة Vercel تعطي التوكن في صورة سطر ملف بيئة: NAME="vercel_blob_rw_...".
// لصق السطر كله خطأ شائع، والنتيجة توكن سليم في ثوب آخر. يُنظَّف قبل الاستعمال:
// مسافة زائدة، ثم اسم المتغيّر وعلامة =، ثم زوج أقواس واحد، ثم مسافة مرة أخرى.
const normalise = (value) => {
  let out = String(value || "").trim();
  if (!out) return "";
  // ملف بيئة كامل: خُذ أول سطر فيه اسم متغيّر.
  if (out.includes("\n")) {
    const line = out.split(/\r?\n/).map((row) => row.trim()).find((row) => /^[A-Za-z_][A-Za-z0-9_]*\s*=/.test(row));
    if (line) out = line;
  }
  out = out.replace(/^export\s+/i, "").trim();
  const assign = /^[A-Za-z_][A-Za-z0-9_]*\s*=/.exec(out);
  if (assign) out = out.slice(assign[0].length).trim();
  if (out.startsWith("{")) {
    try {
      const parsed = JSON.parse(out);
      const first = Object.values(parsed).find((item) => typeof item === "string");
      if (first) out = String(first).trim();
    } catch (error) {
      /* ليس JSON، يبقى كما هو */
    }
  }
  out = out.replace(/^Bearer\s+/i, "").trim();
  if (out.length >= 2) {
    const first = out[0];
    const last = out[out.length - 1];
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) out = out.slice(1, -1);
  }
  return out.trim();
};

// شكل النص كما وصل، بلا حرف منه: يخبرنا أيّ لصق حدث.
const lead = (value) => {
  const raw = String(value || "").trim();
  if (/^export\s+[A-Za-z_][A-Za-z0-9_]*\s*=/i.test(raw)) return "export-assignment";
  if (/^[A-Za-z_][A-Za-z0-9_]*\s*=/.test(raw)) return "assignment";
  if (raw.startsWith("{")) return "json";
  if (/^Bearer\s/i.test(raw)) return "bearer";
  if (raw.startsWith("vercel_blob_rw_")) return "blob-rw";
  if (raw.startsWith("vercel_blob_")) return "blob-other";
  if (raw.startsWith("vercel_")) return "vercel";
  if (raw.startsWith('"') || raw.startsWith("'")) return "quoted";
  return "other";
};

const readEnv = (name) => normalise(process.env[name]);
const readEnvRaw = (name) => String(process.env[name] || "").trim();

// كل توكن موجود، أيًّا كان شكله. الشكل يُبلَّغ عنه ولا يُستخدم حاجزًا: الشكل
// المتوقّع `vercel_blob_rw_`، وقد يأتي غيره من إصدار مستقبلي أو من وكيل.
export const tokenCandidates = () =>
  Object.keys(process.env)
    .filter((name) => TOKEN_NAME.test(name))
    .sort((left, right) => left.length - right.length || left.localeCompare(right))
    .map((name) => {
      const value = readEnv(name);
      if (!value) return null;
      const normalised = value !== readEnvRaw(name);
      // العائلة من أول كلمات النص وحده، ولا مقطع من السرّ: هل هذا توكن مخزن
      // أصلًا، أم شيء آخر وُضع في المتغيّر بالخطأ.
      let family = "other";
      if (/^vercel_blob_rw_/.test(value)) family = "vercel_blob_rw";
      else if (/^vercel_blob_ro_/.test(value)) family = "vercel_blob_ro";
      else if (/^vercel_blob_/.test(value)) family = "vercel_blob";
      else if (/^vercel_/.test(value)) family = "vercel";
      return {
        name,
        value,
        length: value.length,
        shape: family === "vercel_blob_rw" ? "vercel_blob_rw" : "other",
        family,
        normalised,
        lead: lead(readEnvRaw(name)),
      };
    })
    .filter(Boolean);

export const envPresence = () => ({
  BLOB_READ_WRITE_TOKEN: Boolean(readEnv("BLOB_READ_WRITE_TOKEN")),
  BLOB_STORE_ID: Boolean(readEnv("BLOB_STORE_ID")),
  VERCEL_OIDC_TOKEN: Boolean(readEnv("VERCEL_OIDC_TOKEN")),
});

// طرق المصادقة بالترتيب: كل توكن، ثم OIDC.
const authModes = () => {
  const modes = tokenCandidates().map((candidate) => ({
    label: candidate.name,
    token: candidate.value,
    storeId: "",
  }));
  const storeId = readEnv("BLOB_STORE_ID");
  if (storeId || readEnv("VERCEL_OIDC_TOKEN")) {
    modes.push({ label: "oidc", token: "", storeId });
  }
  return modes;
};

const authOptions = (mode) => {
  const options = {};
  if (mode.token) options.token = mode.token;
  if (mode.storeId) options.storeId = mode.storeId;
  return options;
};

// وجود أي طريق مصادقة. لا يعني أنه يعمل؛ أن يعمل يُعرف بـ probeStorage.
export const configured = () => Boolean(localDir() || authModes().length);
export const blobToken = () => {
  const first = tokenCandidates()[0];
  return first ? first.value : "";
};

let workingLabel = "";
let workingMode = null;

const knownFirst = () => {
  const modes = authModes();
  if (!workingLabel) return modes;
  const known = modes.find((mode) => mode.label === workingLabel);
  return known ? [known, ...modes.filter((mode) => mode !== known)] : modes;
};

const withAuth = async (run) => {
  const modes = knownFirst();
  if (!modes.length) {
    const failure = new Error("no_auth");
    failure.code = "no_auth";
    throw failure;
  }
  let last = null;
  for (const mode of modes) {
    try {
      const result = await run(authOptions(mode));
      workingLabel = mode.label;
      workingMode = mode;
      return result;
    } catch (error) {
      last = error;
    }
  }
  throw last;
};

const describeError = (error) => {
  const status = (error && (error.status || error.statusCode)) || "";
  const message = String((error && error.message) || error || "").slice(0, 240);
  return `${status ? `${status}: ` : ""}${message.replace(/vercel_blob_[A-Za-z0-9_]+/g, "vercel_blob_***")}`;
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
let accessMode = "";

export const storage = {
  async put(pathname, body, contentType) {
    if (localDir()) {
      const target = path.join(localDir(), pathname);
      await fsp.mkdir(path.dirname(target), { recursive: true });
      await fsp.writeFile(target, body);
      return;
    }
    const { put } = await blobSdk();
    await withAuth(async (auth) => {
      const options = { contentType, addRandomSuffix: false, allowOverwrite: true, ...auth };
      try {
        await put(pathname, body, { ...options, access: "private" });
        accessMode = "private";
      } catch (error) {
        // فشل المصادقة يعني تجربة الطريق التالي، لا التحويل إلى مخزن عام.
        if (/401|403|unauthor|invalid/i.test(String((error && error.message) || ""))) throw error;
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
    return withAuth(async (auth) => {
      for (const access of ["private", "public"]) {
        try {
          const result = await get(pathname, { access, useCache: false, ...auth });
          if (result?.statusCode === 200) {
            return {
              bytes: Buffer.from(await new Response(result.stream).arrayBuffer()),
              contentType: result.blob.contentType,
            };
          }
        } catch (error) {
          if (/401|403|unauthor|invalid/i.test(String((error && error.message) || ""))) throw error;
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
    return withAuth(async (auth) => {
      const { blobs } = await list({ prefix, limit: 1000, ...auth });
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
    await withAuth(async (auth) => {
      await del(pathnames, { ...auth });
    });
  },
};

export const storageMode = () => (localDir() ? "local" : accessMode || "unknown");

// فحص الصحة: أي طريق مصادقة يعمل فعلًا، وأيها فشل وبأي نص. لا قيمة توكن تُرجع،
// ولا مقطع منها؛ الاسم والطول والشكل، ونص خطأ الـ SDK وحده.
export const probeStorage = async () => {
  if (localDir()) {
    return { ok: true, mode: "local", reason: "", auth: "local", attempts: [] };
  }
  const modes = authModes();
  if (!modes.length) {
    return { ok: false, mode: storageMode(), reason: "no_auth", auth: "", attempts: [] };
  }
  const attempts = [];
  for (const mode of modes) {
    let ok = false;
    let error = "";
    try {
      const { list } = await blobSdk();
      await list({ prefix: PREFIX, limit: 1, ...authOptions(mode) });
      ok = true;
    } catch (failure) {
      error = describeError(failure);
    }
    attempts.push({ auth: mode.label, ok, error });
    if (ok && !workingLabel) {
      workingLabel = mode.label;
      workingMode = mode;
    }
  }
  const good = attempts.find((attempt) => attempt.ok);
  return {
    ok: Boolean(good),
    mode: storageMode(),
    reason: good ? "" : "failed",
    auth: good ? good.auth : "",
    attempts,
  };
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
