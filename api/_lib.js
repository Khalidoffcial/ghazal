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
// ٧٠٠ كيلو = نحو ٩٣٣ كيلو base64، تحت حدّ المستند الواحد بمية كيلو أمانًا.
export const MAX_PHOTO_BYTES = 700_000;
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

const readEnvRaw = (name) => String(process.env[name] || "").trim();

// لا أسماء ثابتة. المخزن قد يُربط ببادئة يختارها صاحب المشروع (HGAZAL مثلًا)،
// فتُحقن بياناته بأسماء HGAZAL_STORE_ID وHGAZAL_READ_WRITE_TOKEN، ولا وجود
// للأسماء القياسية أصلًا. لذلك نُعدّد مفاتيح البيئة ونأخذ ما ينتهي بـ STORE_ID
// أو باسم توكن، ثم نجرّب كل تركيب.
const normalise = (value) => {
  let out = String(value || "").trim();
  if (!out) return "";
  if (out.includes("\n")) {
    const line = out.split(/\r?\n/).map((row) => row.trim()).find((row) => /^[A-Za-z_][A-Za-z0-9_]*\s*=/.test(row));
    if (line) out = line;
  }
  out = out.replace(/^export\s+/i, "").trim();
  // «NAME=value» فقط لو فيه قيمة بعد علامة يساوي. مفتاح base64 ينتهي بـ«=»
  // كان بيتقرأ كأنه إسناد ويُقصّ إلى لا شيء.
  const assign = /^[A-Za-z_][A-Za-z0-9_]*\s*=/.exec(out);
  if (assign && out.slice(assign[0].length).trim()) out = out.slice(assign[0].length).trim();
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

const readEnv = (name) => normalise(process.env[name]);

// شكل النص كما وصل، بلا حرف منه.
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

const familyOf = (value) => {
  if (/^vercel_blob_rw_/.test(value)) return "vercel_blob_rw";
  if (/^vercel_blob_ro_/.test(value)) return "vercel_blob_ro";
  if (/^vercel_blob_/.test(value)) return "vercel_blob";
  if (/^vercel_/.test(value)) return "vercel";
  return "other";
};

const TOKEN_KEY = /(READ_WRITE_TOKEN|BLOB_TOKEN)$/i;
const STORE_KEY = /STORE_ID$/i;

// الاسم القياسي أولًا، ثم البقية.
const orderNames = (names) =>
  names.sort((left, right) => {
    const exact = (name) => (name === "BLOB_READ_WRITE_TOKEN" ? 0 : 1);
    return exact(left) - exact(right) || left.length - right.length || left.localeCompare(right);
  });

export const tokenCandidates = () => {
  const names = orderNames(Object.keys(process.env).filter((name) => TOKEN_KEY.test(name)));
  const out = [];
  for (const name of names) {
    const value = readEnv(name);
    if (!value) continue;
    const family = familyOf(value);
    out.push({
      name,
      value,
      length: value.length,
      shape: family === "vercel_blob_rw" ? "vercel_blob_rw" : "other",
      family,
      normalised: value !== readEnvRaw(name),
      lead: lead(readEnvRaw(name)),
    });
  }
  // التوكن اللي شكله توكن مخزن حقيقي (vercel_blob_rw) قبل أي قيمة غريبة:
  // قيمة بطول ١٠٢ من عائلة تانية اترفضت من المخزن، فمايجوزش تتفضّل عليها.
  const rank = (item) => (item.family === "vercel_blob_rw" ? 0 : item.family === "vercel" ? 1 : 2);
  out.sort((left, right) => rank(left) - rank(right) || left.length - right.length);
  return out;
};

export const storeIdCandidates = () => {
  const names = orderNames(Object.keys(process.env).filter((name) => STORE_KEY.test(name)));
  const out = [];
  for (const name of names) {
    const value = readEnv(name);
    if (value) out.push({ name, value, length: value.length });
  }
  return out;
};

export const envPresence = () => ({
  tokens: tokenCandidates().map((candidate) => ({
    name: candidate.name,
    length: candidate.length,
    family: candidate.family,
    normalised: candidate.normalised,
    lead: candidate.lead,
  })),
  storeIds: storeIdCandidates().map((candidate) => ({ name: candidate.name, length: candidate.length })),
  oidcToken: Boolean(readEnvRaw("VERCEL_OIDC_TOKEN")),
});

// طرق المصادقة: التوكن وحده، ثم لكل معرّف مخزن كل توكن معه، ثم OIDC بلا توكن.
const authModes = () => {
  const tokens = tokenCandidates();
  const ids = storeIdCandidates();
  const modes = [];
  for (const token of tokens) {
    modes.push({ label: token.name, token: token.value, storeId: "" });
  }
  for (const id of ids) {
    for (const token of tokens) {
      modes.push({ label: `${token.name}+${id.name}`, token: token.value, storeId: id.value });
    }
    modes.push({ label: `oidc:${id.name}`, token: "", storeId: id.value });
  }
  return modes;
};

const authOptions = (mode) => {
  const options = {};
  if (mode.token) options.token = mode.token;
  if (mode.storeId) options.storeId = mode.storeId;
  return options;
};

export const configured = () => Boolean(localDir() || tokenCandidates().length || storeIdCandidates().length);
export const blobToken = () => {
  const first = tokenCandidates()[0];
  return first ? first.value : "";
};

let workingLabel = "";
// الأوضاع التي رفضها المخزن صراحةً: لا تُجرَّب تاني في نفس النسخة، فلا تسبق
// الطريق الشغّال ولا تعيد المحاولة على توكن مرفوض.
const rejectedLabels = new Set();
export const rejectedAuth = () => Array.from(rejectedLabels);

const knownFirst = () => {
  const modes = authModes().filter((mode) => !rejectedLabels.has(mode.label));
  if (!workingLabel) return modes;
  const known = modes.find((mode) => mode.label === workingLabel);
  return known ? [known, ...modes.filter((mode) => mode !== known)] : modes;
};

// رفض المصادقة يُعرف من نصّ الخطأ: 401/403، أو «Access denied»، أو توكن غير
// صالح. ما عدا ذلك فشل عادي (حجم، نوع، شبكة) لا يعني أن التوكن مرفوض.
const isAuthError = (error) =>
  /401|403|unauthor|invalid|access denied|forbidden|suspended/i.test(
    String((error && error.message) || error || "")
  );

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
      return result;
    } catch (error) {
      last = error;
      if (isAuthError(error)) rejectedLabels.add(mode.label);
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

// ------------------------------------------------------- Firestore (احتياطي مجاني)
//
// مخزن Vercel Blob ممكن يتوقف (حصة الخطة). ده بديل مجاني على نفس مشروع Firebase
// اللي بيستخدمه المشروع التاني: كل ملف مستند واحد، ومحتواه base64، ومعه نوعه.
// الواجهة هي نفسها storage.put/get/list/remove، فما فوقها لا يعرف من أين يأتي
// الملف.
//
// المصادقة: حساب خدمة في متغيّر بيئة (FIREBASE_SERVICE_ACCOUNT) بصيغة JSON كما
// ينزّله Firebase. لا يُحفظ في المستودع ولا يُطبع. ولو مش موجود، المسار يعلن
// نفسه غير مهيّأ بدل ما يفشل بغموض.
const firebaseCreds = () => {
  const raw = readEnvRaw("FIREBASE_SERVICE_ACCOUNT") || readEnvRaw("GHAZAL_FIREBASE_KEY") || "";
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.client_email || !parsed.private_key) return null;
    return parsed;
  } catch (error) {
    return null;
  }
};

export const firestoreReady = () => Boolean(firebaseCreds());

const b64url = (input) =>
  Buffer.from(input)
    .toString("base64")
    .replace(/=+$/, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");

let fsToken = { value: "", expires: 0 };

const firestoreToken = async () => {
  const now = Math.floor(Date.now() / 1000);
  if (fsToken.value && fsToken.expires - 60 > now) return fsToken.value;
  const creds = firebaseCreds();
  if (!creds) {
    const failure = new Error("firestore_no_credentials");
    failure.code = "firestore_no_credentials";
    throw failure;
  }
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(
    JSON.stringify({
      iss: creds.client_email,
      scope: "https://www.googleapis.com/auth/datastore",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    })
  );
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  const signature = b64url(signer.sign(creds.private_key));
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${header}.${claims}.${signature}`,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || !data.access_token) {
    const failure = new Error("firestore_auth_failed");
    failure.code = "firestore_auth_failed";
    throw failure;
  }
  fsToken = { value: data.access_token, expires: now + Number(data.expires_in || 3600) };
  return fsToken.value;
};

const FS_ROOT = "ghazalFiles";

// معرّف المستند: المسار نفسه، بلا شرطة مائلة (ممنوعة في معرّفات Firestore).
const docId = (pathname) => b64url(String(pathname));
const fsUrl = (project, rest) => `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/${rest}`;

const fsFetch = async (path, init = {}) => {
  const creds = firebaseCreds();
  if (!creds) {
    const failure = new Error("firestore_no_credentials");
    failure.code = "firestore_no_credentials";
    throw failure;
  }
  const token = await firestoreToken();
  const response = await fetch(fsUrl(creds.project_id, path), {
    ...init,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...(init.headers || {}) },
  });
  return response;
};

const fsDocToFile = (doc) => {
  const fields = (doc && doc.fields) || {};
  if (!fields.data || !fields.data.stringValue) return null;
  return {
    bytes: Buffer.from(fields.data.stringValue, "base64"),
    contentType: (fields.type && fields.type.stringValue) || "application/octet-stream",
  };
};

export const firestoreStore = {
  async put(pathname, body, contentType) {
    const payload = {
      fields: {
        path: { stringValue: String(pathname) },
        type: { stringValue: contentType || "application/octet-stream" },
        data: { stringValue: Buffer.from(body).toString("base64") },
        updatedAt: { timestampValue: new Date().toISOString() },
      },
    };
    const response = await fsFetch(`${FS_ROOT}/${docId(pathname)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      const failure = new Error(`firestore_put_${response.status}`);
      failure.code = "firestore_put_failed";
      throw failure;
    }
  },

  async get(pathname) {
    const response = await fsFetch(`${FS_ROOT}/${docId(pathname)}`);
    if (response.status === 404) return null;
    if (!response.ok) {
      const failure = new Error(`firestore_get_${response.status}`);
      failure.code = "firestore_get_failed";
      throw failure;
    }
    return fsDocToFile(await response.json().catch(() => null));
  },

  async list(prefix) {
    const out = [];
    let pageToken = "";
    for (let page = 0; page < 10; page += 1) {
      const query = `pageSize=300${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`;
      const response = await fsFetch(`${FS_ROOT}?${query}`);
      if (!response.ok) {
        const failure = new Error(`firestore_list_${response.status}`);
        failure.code = "firestore_list_failed";
        throw failure;
      }
      const data = await response.json().catch(() => ({}));
      for (const doc of data.documents || []) {
        const path = doc.fields && doc.fields.path && doc.fields.path.stringValue;
        if (path && String(path).startsWith(prefix)) out.push({ pathname: path });
      }
      pageToken = data.nextPageToken || "";
      if (!pageToken) break;
    }
    return out;
  },

  async remove(pathnames) {
    for (const pathname of pathnames) {
      const response = await fsFetch(`${FS_ROOT}/${docId(pathname)}`, { method: "DELETE" });
      if (!response.ok && response.status !== 404) {
        const failure = new Error(`firestore_delete_${response.status}`);
        failure.code = "firestore_delete_failed";
        throw failure;
      }
    }
  },
};

const blobStore = {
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
        if (isAuthError(error)) throw error;
        await put(pathname, body, { ...options, access: "public" });
        accessMode = "public";
      }
    });
    return { bytes: Buffer.from(body).length };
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
          // التوقف أو الرفض ما يتحوّلش إلى «الملف مش موجود».
          if (isAuthError(error) || /suspended/i.test(String((error && error.message) || ""))) throw error;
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

// ------------------------------------------------- GitHub (المخزن الأساسي المجاني)
//
// مستودع مخصّص لبيانات الصفحات، منفصل عن مستودع الكود، فالمحتوى ما يدخلش أي نشر.
// القراءة والكتابة عبر دوال الموقع فقط: التوكن في متغيّرات البيئة، وما يوصلش
// للمتصفح. ولو GHAZAL_STORE_KEY موجود، المحتوى يتخزّن مشفّرًا (AES-256-GCM)
// فما يكونش مقروءًا حتى لو المستودع نفسه اتفتح.
const githubRepo = () => readEnv("GHAZAL_GITHUB_REPO") || "";
// فرع منفصل عن فرع الكود: الكتابة فيه ما تشغّلش أي نشر، والمحتوى ما يدخلش
// حزمة الموقع أبدًا.
const githubBranch = () => readEnv("GHAZAL_GITHUB_BRANCH") || "data";
const githubToken = () => readEnv("GHAZAL_GITHUB_TOKEN") || readEnvRaw("GHAZAL_GITHUB_TOKEN") || "";
export const githubReady = () => Boolean(githubRepo() && githubToken());

const ghHeaders = () => ({
  authorization: `Bearer ${githubToken()}`,
  accept: "application/vnd.github+json",
  "x-github-api-version": "2022-11-28",
  "user-agent": "ghazal-store",
});

const ghUrl = (pathname, withRef = false) => {
  const [owner, repo] = githubRepo().split("/");
  const clean = String(pathname).replace(/^\/+/, "");
  const base = `https://api.github.com/repos/${owner}/${repo}/contents/${clean}`;
  return withRef ? `${base}?ref=${encodeURIComponent(githubBranch())}` : base;
};

const storeKey = () => readEnv("GHAZAL_STORE_KEY") || "";

const seal = (buffer) => {
  const key = storeKey();
  if (!key) return Buffer.from(buffer);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", crypto.createHash("sha256").update(key).digest(), iv);
  const body = Buffer.concat([cipher.update(Buffer.from(buffer)), cipher.final()]);
  return Buffer.concat([Buffer.from("GZ1"), iv, cipher.getAuthTag(), body]);
};

const unseal = (buffer) => {
  const raw = Buffer.from(buffer);
  if (raw.subarray(0, 3).toString("latin1") !== "GZ1") return raw;
  const key = storeKey();
  if (!key) {
    const failure = new Error("store_key_missing");
    failure.code = "store_key_missing";
    throw failure;
  }
  const iv = raw.subarray(3, 15);
  const tag = raw.subarray(15, 31);
  const body = raw.subarray(31);
  const decipher = crypto.createDecipheriv("aes-256-gcm", crypto.createHash("sha256").update(key).digest(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body), decipher.final()]);
};

const ghFetch = async (url, init = {}) => {
  if (!githubReady()) {
    const failure = new Error("github_not_configured");
    failure.code = "github_not_configured";
    throw failure;
  }
  const response = await fetch(url, { ...init, headers: { ...ghHeaders(), ...(init.headers || {}) } });
  if (response.status === 403 || response.status === 429) {
    const failure = new Error("github_rate_limited");
    failure.code = "github_rate_limited";
    throw failure;
  }
  return response;
};

const ghMeta = async (pathname) => {
  const response = await ghFetch(ghUrl(pathname, true));
  if (response.status === 404) return null;
  if (!response.ok) return null;
  const data = await response.json().catch(() => null);
  return data && data.sha ? data : null;
};

export const githubStore = {
  async put(pathname, body, contentType) {
    const payload = seal(Buffer.from(body));
    const existing = await ghMeta(pathname);
    const response = await ghFetch(ghUrl(pathname), {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        message: `store: ${pathname}`,
        content: payload.toString("base64"),
        branch: githubBranch(),
        ...(existing ? { sha: existing.sha } : {}),
      }),
    });
    if (!response.ok) {
      const failure = new Error(`github_put_${response.status}`);
      failure.code = "github_put_failed";
      throw failure;
    }
    return { bytes: payload.length };
  },

  // حجم الملف كما يراه GitHub. المحتوى نفسه لا يُقرأ هنا: GitHub يعيد ترميز
  // بعض الملفات الصغيرة كأنها نص، فيتغيّر المحتوى المشفّر. الحجم هو الشاهد
  // الذي لا يتغيّر.
  async stat(pathname) {
    const meta = await ghMeta(pathname);
    return meta ? { size: Number(meta.size) || 0 } : null;
  },

  async get(pathname) {
    const response = await ghFetch(ghUrl(pathname, true));
    if (response.status === 404) return null;
    if (!response.ok) {
      const failure = new Error(`github_get_${response.status}`);
      failure.code = "github_get_failed";
      throw failure;
    }
    const data = await response.json().catch(() => null);
    if (!data || !data.content) return null;
    return { bytes: unseal(Buffer.from(String(data.content).replace(/\n/g, ""), "base64")) };
  },

  async list(prefix) {
    // شجرة الفرع كاملة في طلب واحد: مسار الصفحة جوه مجلد، و«contents» بيرجّع
    // المجلدات لا الملفات اللي جواها.
    const [owner, repo] = githubRepo().split("/");
    const response = await ghFetch(
      `https://api.github.com/repos/${owner}/${repo}/git/trees/${encodeURIComponent(githubBranch())}?recursive=1`
    );
    if (!response.ok) {
      const failure = new Error(`github_list_${response.status}`);
      failure.code = "github_list_failed";
      throw failure;
    }
    const data = await response.json().catch(() => null);
    const tree = (data && data.tree) || [];
    const clean = String(prefix).replace(/^\/+/, "");
    return tree
      .filter((item) => item && item.type === "blob" && String(item.path).startsWith(clean))
      .map((item) => ({ pathname: item.path }));
  },

  // كتابة دفعة واحدة في كوميت واحد: عشر صور = كوميت واحد بدل عشر.
  async putMany(items) {
    if (!items.length) return;
    const [owner, repo] = githubRepo().split("/");
    const branch = githubBranch();
    const api = `https://api.github.com/repos/${owner}/${repo}/git`;
    const ref = await ghFetch(`${api}/ref/heads/${branch}`);
    if (!ref.ok) {
      const failure = new Error("github_ref_failed");
      failure.code = "github_ref_failed";
      throw failure;
    }
    const headSha = (await ref.json()).object.sha;
    const head = await ghFetch(`${api}/commits/${headSha}`);
    const baseTree = head.ok ? (await head.json()).tree.sha : null;
    const tree = [];
    for (const item of items) {
      const blob = await ghFetch(`${api}/blobs`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ content: seal(Buffer.from(item.body)).toString("base64"), encoding: "base64" }),
      });
      if (!blob.ok) {
        const failure = new Error("github_blob_failed");
        failure.code = "github_blob_failed";
        throw failure;
      }
      tree.push({ path: String(item.pathname).replace(/^\/+/, ""), mode: "100644", type: "blob", sha: (await blob.json()).sha });
    }
    const treeRes = await ghFetch(`${api}/trees`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ base_tree: baseTree, tree }),
    });
    if (!treeRes.ok) {
      const failure = new Error("github_tree_failed");
      failure.code = "github_tree_failed";
      throw failure;
    }
    const commitRes = await ghFetch(`${api}/commits`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        message: `store: ${items.length} file${items.length === 1 ? "" : "s"}`,
        tree: (await treeRes.json()).sha,
        parents: [headSha],
      }),
    });
    if (!commitRes.ok) {
      const failure = new Error("github_commit_failed");
      failure.code = "github_commit_failed";
      throw failure;
    }
    const moved = await ghFetch(`${api}/refs/heads/${branch}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sha: (await commitRes.json()).sha }),
    });
    if (!moved.ok) {
      const failure = new Error("github_move_failed");
      failure.code = "github_move_failed";
      throw failure;
    }
  },

  async remove(pathnames) {
    for (const pathname of pathnames) {
      const meta = await ghMeta(pathname);
      if (!meta) continue;
      const response = await ghFetch(ghUrl(pathname), {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message: `remove: ${pathname}`, sha: meta.sha, branch: githubBranch() }),
      });
      if (!response.ok && response.status !== 404) {
        const failure = new Error(`github_delete_${response.status}`);
        failure.code = "github_delete_failed";
        throw failure;
      }
    }
  },
};

// ------------------------------------------------------------------ الواجهة
//
// Blob أولًا، وFirestore لو Blob اترفض أو اتوقف. والقرار عند التشغيل لا عند
// النشر: لو Blob رجع، الصفحة تستخدمه تاني من غير نشر جديد.
let blobDown = false;

export const storageState = () => ({
  mode: localDir()
    ? "local"
    : blobDown && githubReady()
    ? "github"
    : blobDown && firestoreReady()
    ? "firestore"
    : blobDown
    ? "down"
    : "blob",
  blobDown,
  github: githubReady(),
  firestore: firestoreReady(),
});

const looksSuspended = (error) => {
  const text = String((error && error.message) || error || "");
  return /suspended|quota|exceeded|access denied|401|403|payment/i.test(text);
};

const deadStore = (error) =>
  looksSuspended(error) || (error && (error.code === "no_auth" || error.code === "blob_sdk_missing"));

const unavailable = () => {
  const failure = new Error("storage_unavailable");
  failure.code = "storage_unavailable";
  return failure;
};

// المخازن بترتيبها. كل واحد ممكن يكون مش متاح.
const readStores = () => [blobStore, githubReady() ? githubStore : null, firestoreReady() ? firestoreStore : null].filter(Boolean);
const writeStores = () => [blobStore, githubReady() ? githubStore : null, firestoreReady() ? firestoreStore : null].filter(Boolean);

// آخر نص فشل في طريق الكتابة، بكلامه هو. الحقل التشخيصي في فحص الصحة يقرأه،
// فما يقولش «المخزن مش متاح» وهو عارف السبب.
let lastWriteError = "";
let lastWriteStore = "";
let lastWriteBytes = 0;
export const lastWriteFailure = () => lastWriteError;
export const lastWriteBackend = () => lastWriteStore;
export const lastWriteSize = () => lastWriteBytes;

export const storage = {
  async put(pathname, body, contentType) {
    lastWriteError = "";
    lastWriteStore = "";
    lastWriteBytes = 0;
    // الصفحة اللي سجلها على GitHub تفضل عليه: ما ينفعش سجل في Blob وصور في
    // GitHub.
    if (!localDir() && githubReady()) {
      const onGithub = await githubStore.get(pathname).catch(() => null);
      if (onGithub) {
        const result = await githubStore.put(pathname, body, contentType);
        lastWriteError = "";
        lastWriteStore = "github";
        lastWriteBytes = (result && result.bytes) || 0;
        return result;
      }
    }
    let last = null;
    for (const store of writeStores()) {
      try {
        const result = await store.put(pathname, body, contentType);
        if (store === blobStore) blobDown = false;
        lastWriteError = "";
        lastWriteStore = store === blobStore ? "blob" : store === githubStore ? "github" : "firestore";
        lastWriteBytes = (result && result.bytes) || 0;
        return result;
      } catch (error) {
        last = error;
        lastWriteError = describeError(error);
        if (store === blobStore && deadStore(error)) {
          blobDown = true;
          continue;
        }
        if (store === blobStore) throw error;
      }
    }
    throw last && last.code ? last : unavailable();
  },

  async get(pathname) {
    let answered = false;
    let last = null;
    for (const store of readStores()) {
      try {
        const result = await store.get(pathname);
        if (result) return result;
        answered = true;
      } catch (error) {
        last = error;
        if (store === blobStore && deadStore(error)) blobDown = true;
      }
    }
    // كل المخازن ردّت «مفيش»: الملف مش موجود فعلًا.
    if (answered) return null;
    throw last && last.code ? last : unavailable();
  },

  async putMany(items) {
    if (!items.length) return;
    if (localDir()) {
      for (const item of items) await blobStore.put(item.pathname, item.body, item.contentType);
      return;
    }
    // نفس قاعدة السلطة: لو أي ملف من الدفعة موجود على GitHub، الدفعة كلها تروح
    // هناك.
    if (githubReady()) {
      const existing = await githubStore.get(items[0].pathname).catch(() => null);
      if (existing) return githubStore.putMany(items);
    }
    for (const store of writeStores()) {
      try {
        if (store.putMany) return await store.putMany(items);
        for (const item of items) await store.put(item.pathname, item.body, item.contentType);
        return;
      } catch (error) {
        if (store === blobStore && deadStore(error)) {
          blobDown = true;
          continue;
        }
        if (store === blobStore) throw error;
      }
    }
    throw unavailable();
  },

  async list(prefix) {
    const seen = new Map();
    let answered = false;
    for (const store of readStores()) {
      try {
        const rows = await store.list(prefix);
        answered = true;
        for (const row of rows) seen.set(row.pathname, row);
      } catch (error) {
        if (store === blobStore && deadStore(error)) blobDown = true;
      }
    }
    if (!answered) throw unavailable();
    return Array.from(seen.values());
  },

  async remove(pathnames) {
    // الحذف من كل المخازن: الصفحة تختفي من الموقع مهما كان مكانها.
    let done = false;
    let last = null;
    for (const store of writeStores()) {
      try {
        await store.remove(pathnames);
        done = true;
      } catch (error) {
        last = error;
        if (store === blobStore && deadStore(error)) blobDown = true;
      }
    }
    if (!done && last) throw last;
  },
};


export const storageMode = () => (localDir() ? "local" : accessMode || "unknown");

// مسار فحص فريد لكل نداء. الفحص القديم كتب مسارًا ثابتًا، فكان يقرأ نسخة قديمة
// من مخزن آخر ويقول «المخزن متوقف» وهو يعمل. المسار الفريد لا يُقرأ إلا ما كتبه
// هو، ويُحذف بعد الفحص فلا يتراكم شيء في الأرشيف.
const probePath = (kind) => `probe/${kind}-${Date.now().toString(36)}-${crypto.randomBytes(4).toString("hex")}.txt`;

// حالة Blob للكتابة على سطرها: محاولة مباشرة بأول توكن، من غير withAuth، فلا
// تُلوّث قائمة الطرق المرفوضة ولا تُسقط قراءات Blob في نفس النسخة، وترجع نص
// رفض المخزن كما هو. وهي الكتابة الوحيدة في الفحص اللي ما بتمسّش حالة النسخة.
const probeBlobWrite = async (pathname, body) => {
  const token = tokenCandidates()[0];
  if (!token) return { ok: false, error: "no_auth" };
  let sdk = null;
  try {
    sdk = await blobSdk();
  } catch (error) {
    return { ok: false, error: describeError(error) };
  }
  const base = { contentType: "text/plain", addRandomSuffix: false, allowOverwrite: true, token: token.value };
  for (const access of ["private", "public"]) {
    try {
      await sdk.put(pathname, Buffer.from(body, "utf8"), { ...base, access });
      await sdk.del([pathname], { token: token.value }).catch(() => {});
      return { ok: true, error: "" };
    } catch (error) {
      const fatal = isAuthError(error) || /suspended|quota|exceeded|forbidden/i.test(String((error && error.message) || ""));
      if (fatal || access === "public") return { ok: false, error: describeError(error) };
    }
  }
  return { ok: false, error: "write_failed" };
};

// قراءة من مخزن واحد: هل يجيب أصلًا. مسار غير موجود يجيب «مفيش» وده نجاح؛
// الرفض وحده فشل.
const probeRead = async (store, pathname) => {
  try {
    await store.get(pathname);
    return { ok: true, error: "" };
  } catch (error) {
    return { ok: false, error: describeError(error) };
  }
};

// فحص الكتابة بنفس طريق إنشاء الصفحة: كتابة، ثم قراءة من نفس المسار الفريد،
// ثم حذف. ويقول على أي مخزن هبطت الكتابة. محاولتان: تعارض لحظي في الفرع مش
// معناه إن المخزن واقف.
let roundTrip = null;
let roundTripAt = 0;
// فحص الكتابة بيكتب كوميت على فرع البيانات، وكل كوميت بيطلب نشرًا على Vercel.
// عشر دقايق بين الفحوص تكفي للتشخيص وما تستهلكش حصة النشر اليومية.
const WRITE_PROBE_TTL = 600_000;

const writeOnce = async () => {
  const pathname = probePath("health");
  const body = `ghazal probe ${Date.now()}`;
  try {
    await storage.put(pathname, Buffer.from(body, "utf8"), "text/plain");
  } catch (error) {
    return { ok: false, error: lastWriteFailure() || describeError(error), landedOn: "none" };
  }
  // نتحقّق من المخزن اللي قبل الكتابة نفسه: محتواه وحجمه. ومحاولتان، فتعثّر
  // لحظي مش انهيار. وحجم الملف هو الشاهد عند GitHub: محتوى الملفات المشفّرة
  // الصغيرة قد يعيد GitHub ترميزه كنص، فيتغيّر المحتوى ولا يتغيّر الحجم.
  const landedOn = lastWriteBackend() || "unknown";
  const written = lastWriteSize();
  let ok = false;
  let error = "";
  let tries = 0;
  if (landedOn === "github") {
    for (let attempt = 0; attempt < 2 && !ok; attempt += 1) {
      tries += 1;
      try {
        const meta = await githubStore.stat(pathname);
        ok = Boolean(meta) && written > 0 && meta.size === written;
        if (!ok) error = meta ? "size_mismatch" : "missing_after_write";
      } catch (failure) {
        error = describeError(failure);
      }
      if (!ok && attempt === 0) await new Promise((resolve) => setTimeout(resolve, 250));
    }
  } else if (landedOn === "blob") {
    for (let attempt = 0; attempt < 2 && !ok; attempt += 1) {
      tries += 1;
      try {
        const back = await blobStore.get(pathname);
        const text = back ? Buffer.from(back.bytes).toString("utf8") : "";
        ok = text === body;
        if (!ok) error = back ? "read_back_mismatch" : "missing_after_write";
      } catch (failure) {
        error = describeError(failure);
      }
      if (!ok && attempt === 0) await new Promise((resolve) => setTimeout(resolve, 250));
    }
  } else {
    error = "unknown_backend";
  }
  if (landedOn === "github") await githubStore.remove([pathname]).catch(() => {});
  else if (landedOn === "blob") await blobStore.remove([pathname]).catch(() => {});
  else await storage.remove([pathname]).catch(() => {});
  return { ok, error, landedOn, bytes: written, readBack: { tries, error } };
};

const writeRoundTrip = () => {
  if (roundTrip && Date.now() - roundTripAt < WRITE_PROBE_TTL) return roundTrip;
  roundTripAt = Date.now();
  roundTrip = (async () => {
    let result = await writeOnce();
    if (!result.ok) {
      const second = await writeOnce();
      if (second.ok) result = second;
    }
    return result;
  })();
  return roundTrip;
};

// فحص الصحة: أي طريق مصادقة يعمل فعلًا، وأيها فشل وبأي نص. لا قيمة توكن تُرجع،
// ولا مقطع منها؛ الاسم والطول والشكل، ونص خطأ الـ SDK وحده.
//
// الحكم النهائي على القدرة لا على مكوّن واحد: الموقع يعمل إذا قُرئت صفحة
// وكُتبت وأُعيدت قراءتها، ولو كان أحد المخزنين رافضًا للكتابة. والمكوّن الذي
// يرفض يُسمّى باسمه في backends، فما يتلبّسش فشل مكوّن بانهيار المخزن كله.
export const probeStorage = async () => {
  if (localDir()) {
    const write = await writeRoundTrip();
    return {
      ok: write.ok,
      mode: "local",
      reason: write.ok ? "" : "write_failed",
      auth: "local",
      attempts: [],
      write: write.ok,
      writeError: write.error,
      backends: { reads: { local: { ok: true, error: "" } }, writes: { landedOn: "local", ok: write.ok, error: write.error } },
    };
  }
  const modes = authModes();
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
    if (ok && !workingLabel) workingLabel = mode.label;
  }
  const good = attempts.find((attempt) => attempt.ok);
  // قراءة Blob معروفة من محاولات القائمة نفسها: قائمة نجحت = قراءة نجحت.
  const blobRead = good
    ? { ok: true, error: "" }
    : { ok: false, error: (attempts[0] && attempts[0].error) || (modes.length ? "rejected" : "no_auth") };
  const reads = {
    blob: blobRead,
    github: githubReady() ? await probeRead(githubStore, probePath("read")) : { ok: false, error: "not_configured" },
    firestore: firestoreReady() ? await probeRead(firestoreStore, probePath("read")) : { ok: false, error: "not_configured" },
  };
  const write = await writeRoundTrip();
  // حالة Blob للكتابة على سطرها: لو الكتابة نفسها هبطت على Blob فهي مقبولة؛
  // وإلا نسأل Blob وحده، من غير ما نلمس حالة المصادقة في النسخة.
  const blobWrite = write.landedOn === "blob" ? { ok: true, error: "" } : await probeBlobWrite(probePath("blob"), `ghazal blob probe ${Date.now()}`);
  const githubWrite =
    write.landedOn === "github"
      ? { tested: true, ok: true, error: "" }
      : write.landedOn === "blob"
      ? { tested: false, ok: null, error: "not_tested" }
      : { tested: true, ok: false, error: write.error || "unknown" };
  const anyRead = reads.blob.ok || reads.github.ok || reads.firestore.ok;
  const ok = anyRead && write.ok;
  return {
    ok,
    mode: storageMode(),
    reason: ok ? "" : anyRead ? "write_failed" : "read_failed",
    auth: good ? good.auth : "",
    attempts,
    write: write.ok,
    writeError: write.error,
    backends: {
      reads,
      writes: { landedOn: write.landedOn, ok: write.ok, error: write.error, readBack: write.readBack || null },
      blob: blobWrite,
      github: githubWrite,
    },
  };
};

// ---------------------------------------------------------------- السجل

// ---------------------------------------------------------------- موسيقى العميل
//
// ملف الصوت الذي يرفعه العميل يُخزَّن كصورة: مخزن خاص، لا رابط عام، ويُقرأ من
// مسارنا وحده. المعرّف عشوائي 16 بايت، فلا يُخمَّن المسار.
export const AUDIO_PREFIX = "music/";
export const MAX_AUDIO_BYTES = 4_000_000;
export const AUDIO_TYPES = {
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/aac": "m4a",
  "audio/ogg": "ogg",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/wave": "wav",
};
export const AUDIO_EXT_TYPES = { mp3: "audio/mpeg", m4a: "audio/mp4", ogg: "audio/ogg", wav: "audio/wav", webm: "audio/webm" };
export const AUDIO_PATTERN = /^music\/[A-Za-z0-9_-]{16,40}\/(song|voice)\.(mp3|m4a|ogg|wav|webm)$/;
export const audioPath = (id, ext) => `${AUDIO_PREFIX}${id}/song.${ext}`;
export const audioUrl = (pathname) => `/api/page?audio=${encodeURIComponent(pathname)}`;
export const audioDir = (pathname) => String(pathname).slice(0, String(pathname).lastIndexOf("/") + 1);

// النوع من أول بايتات الملف لا من الترويسة وحدها: ملف باسم mp3 وليس mp3 لا يُقبل.
export const sniffAudio = (buffer) => {
  if (!buffer || buffer.length < 2048) return "";
  const head = buffer.subarray(0, 12);
  if (head.subarray(0, 3).toString("latin1") === "ID3") return "mp3";
  if (head[0] === 0xff && (head[1] & 0xe0) === 0xe0) return "mp3";
  if (head.subarray(4, 8).toString("latin1") === "ftyp") return "m4a";
  if (head.subarray(0, 4).toString("latin1") === "OggS") return "ogg";
  if (head.subarray(0, 4).toString("latin1") === "RIFF" && head.subarray(8, 12).toString("latin1") === "WAVE") return "wav";
  // تسجيل المتصفح: كروم وأندرويد يخرجان WebM، وسفاري يخرج MP4 (يُقرأ أعلاه).
  if (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return "webm";
  return "";
};

// صور الضيوف: تُرفع إلى مجلد الصفحة نفسها (فتُحذف معها)، وتبقى «معلّقة» حتى
// يوافق صاحبها، ولا يراها أحد قبل الموافقة.
export const GUEST_MAX = 15;
// ٦٠٠ كيلو: الصورة تُحفظ مستندًا واحدًا في Firestore، وحدّ المستند ١ ميجا
// (base64 يزوّد الثلث تقريبًا)، فأي صورة أكبر كانت هتكسر الصفحة.
export const GUEST_BYTES = 600_000;
export const guestDir = (id) => `${PREFIX}${id}/guest/`;
export const guestPath = (id, key, ext) => `${guestDir(id)}${key}.${ext}`;
export const guestMetaPath = (id, key) => `${guestDir(id)}${key}.json`;
export const guestPublicPath = (id, slot, ext) => `${PREFIX}${id}/${slot}.${ext}`;

// ---------------------------------------------------------------- التنبيهات
//
// كل ما يحدث في صفحة (تأكيد حضور، صورة ضيف) يُكتب إشعارًا داخل مجلدها. الإشعار
// لا يضيع لو البريد مش مضبوط: يبقى في المخزن، ويُرسل حين يُضبط مفتاح المزوّد.
// ولا يُرسل شيء إلى الضيف أبدًا.
export const notifyDir = (id) => `${PREFIX}${id}/notify/`;

export const queueNotice = async (id, notice) => {
  try {
    await storage.put(
      `${notifyDir(id)}${newId(10)}.json`,
      Buffer.from(JSON.stringify({ ...notice, at: new Date().toISOString() }), "utf8"),
      "application/json"
    );
  } catch (error) {
    /* التنبيه لا يُسقط تأكيد الضيف */
  }
};

export const readNotices = async (id) => {
  const rows = await storage.list(notifyDir(id));
  const out = [];
  for (const row of rows) {
    try {
      const file = await storage.get(row.pathname);
      if (!file) continue;
      out.push({ pathname: row.pathname, ...JSON.parse(file.bytes.toString("utf8")) });
    } catch (error) {
      /* إشعار واحد تالف لا يوقف الباقي */
    }
  }
  return out.sort((a, b) => String(a.at).localeCompare(String(b.at)));
};

export const recordPath = (id) => `${PREFIX}${id}/record.json`;
export const photoPath = (id, slot, ext) => `${PREFIX}${id}/${slot}.${ext}`;
export const assetUrl = (pathname) => `/api/page?asset=${encodeURIComponent(pathname)}`;

export const findRecord = async (id) => {
  if (!ID_PATTERN.test(id)) return null;
  let file = null;
  try {
    file = await storage.get(recordPath(id));
  } catch (error) {
    if (error && error.code === "storage_unavailable") {
      // المخزن الأول متوقف: لو الصفحة اتشالت من المخزن الثاني فيه علامة حذف،
      // فالجواب ٤٠٤. ولو مفيش علامة، ما نعرفش → «غير متاحة مؤقتًا».
      const tomb = await storage.get(`graves/${id}.json`).catch(() => null);
      if (tomb) return { deleted: true, id };
      throw error;
    }
    throw error;
  }
  if (!file) {
    const tomb = await storage.get(`graves/${id}.json`).catch(() => null);
    if (tomb) return { deleted: true, id };
    return null;
  }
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

// ---------------------------------------------------------------- الحضور
//
// كل تأكيد ملفّه وحده: لا قراءة-ثم-كتابة على ملف واحد، فلا يضيع تأكيد لأن
// اثنين ضغطوا في اللحظة نفسها. اسم الملف يبدأ بـ y أو n، فعدّ المؤكدين قائمةٌ
// بلا قراءة أي ملف، وأسماء الضيوف لا تُقرأ إلا في الاستوديو.
export const RSVP_PREFIX = "rsvp/";
export const RSVP_MAX = 500;
export const RSVP_NAME_MAX = 40;
export const RSVP_NOTE_MAX = 200;

export const rsvpDir = (id) => `${RSVP_PREFIX}${id}/`;
export const rsvpPath = (id, attending, key, guests = 1) => `${rsvpDir(id)}${attending === "yes" ? "y" : "n"}-${key}-g${Math.max(0, Math.min(10, Number(guests) || 0))}.json`;

// العدّ من أسماء الملفات وحدها: كل ملف فيه عدد أفراده، فلا حاجة لقراءة محتوى
// كل تأكيد. العدّ بالناس لا بالردود: «جاي مع ٣» يعني أربعة، واللي مش جاي صفر.
export const rsvpCounts = async (id) => {
  const rows = await storage.list(rsvpDir(id));
  let yes = 0;
  let no = 0;
  let people = 0;
  for (const row of rows) {
    const name = row.pathname.slice(row.pathname.lastIndexOf("/") + 1);
    if (!name.endsWith(".json")) continue;
    const match = /-g(\d+)\.json$/.exec(name);
    const guests = match ? Number(match[1]) : 1;
    if (name.startsWith("y-")) {
      yes += 1;
      people += Math.max(1, guests);
    } else if (name.startsWith("n-")) {
      no += 1;
    }
  }
  return { yes, no, people, total: yes + no };
};

export const writeRsvp = async (id, entry, key) => {
  await storage.put(
    rsvpPath(id, entry.attending, key || newId(12), entry.guests),
    Buffer.from(JSON.stringify(entry), "utf8"),
    "application/json"
  );
};

// اسم واحد = تأكيد واحد: لو نفس الاسم رجع يعدّل، نستبدل تأكيده القديم.
export const findRsvpByName = async (id, name) => {
  const wanted = String(name || "").trim().replace(/\s+/g, " ");
  const rows = await storage.list(rsvpDir(id));
  for (const row of rows) {
    if (!row.pathname.endsWith(".json")) continue;
    try {
      const file = await storage.get(row.pathname);
      if (!file) continue;
      const entry = JSON.parse(file.bytes.toString("utf8"));
      if (String(entry.name || "").trim().replace(/\s+/g, " ") === wanted) {
        return { entry, pathname: row.pathname };
      }
    } catch (error) {
      /* تأكيد تالف لا يوقف البحث */
    }
  }
  return null;
};

export const removeRsvp = async (pathname) => {
  if (!pathname || !/^rsvp\/[A-Za-z0-9_-]{16,40}\/(y|n)-[A-Za-z0-9_-]{8,24}-g\d+\.json$/.test(String(pathname))) return false;
  await storage.remove([String(pathname)]);
  return true;
};

export const readRsvps = async (id) => {
  const rows = await storage.list(rsvpDir(id));
  const out = [];
  for (let index = 0; index < rows.length; index += 20) {
    const slice = rows.slice(index, index + 20);
    const batch = await Promise.all(
      slice.map(async (row) => {
        try {
          const file = await storage.get(row.pathname);
          if (!file) return null;
          const entry = JSON.parse(file.bytes.toString("utf8"));
          if (!entry || typeof entry !== "object") return null;
          // المسار يُرفق مع التأكيد، فالحذف يحتاجه ولا يُخمَّن من الاسم.
          return { ...entry, path: row.pathname };
        } catch (error) {
          return null;
        }
      })
    );
    for (const item of batch) if (item) out.push(item);
  }
  return out.sort((a, b) => String(a.at || "").localeCompare(String(b.at || "")));
};

// الحذف يشمل التأكيدات: صفحة أُلغيت أو انتهت لا تُبقي أسماء ضيوفها.
export const purge = async (id) => {
  let record = null;
  try {
    record = await findRecord(id);
  } catch (error) {
    record = null;
  }
  const rows = await storage.list(`${PREFIX}${id}/`);
  const guests = await storage.list(rsvpDir(id));
  const all = [...rows, ...guests].map((row) => row.pathname);
  // أغنية رفعها العميل تُحذف مع صفحتها، فلا تبقى أغنية لصفحة انتهت.
  const music = record && record.music;
  const voice = record && record.voice;
  if (voice && AUDIO_PATTERN.test(String(voice.path || ""))) {
    const voiceRows = await storage.list(audioDir(voice.path));
    for (const row of voiceRows) all.push(row.pathname);
  }
  if (music && music.kind === "upload" && AUDIO_PATTERN.test(String(music.path || ""))) {
    const songRows = await storage.list(audioDir(music.path));
    for (const row of songRows) all.push(row.pathname);
  }
  if (all.length) await storage.remove(all);
};

export const isLive = (record) =>
  Boolean(record) && record.status === "live" && new Date(record.expiresAt).getTime() > Date.now();
