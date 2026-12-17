// المسار العام: يقرأ صفحة بالرابط، ويخدم صورها.
//
// لا يعرف هذا الملف شيئًا عن المفتاح، ولا ينشئ ولا يحذف. كل ما يفعله: صفحة
// حيّة غير ملغاة وغير منتهية تُقرأ، وما عداها 410.
import {
  assetUrl,
  configured,
  findRecord,
  ID_PATTERN,
  isLive,
  json,
  PHOTO_TYPES,
  photoPath,
  purge,
  str,
  storage,
  storageMode,
} from "./_lib.js";

const publicView = (record) => ({
  id: record.id,
  createdAt: record.createdAt,
  expiresAt: record.expiresAt,
  tier: record.tier,
  data: record.data,
  music: record.music || null,
  photos: (record.photos || []).map((slot) => assetUrl(photoPath(record.id, slot, record.photoExt[slot]))),
});

export default async function handler(req, res) {
  try {
    if (req.method !== "GET") {
      res.setHeader("allow", "GET");
      return json(res, 405, { ok: false, error: "method" });
    }
    if (!configured()) {
      return json(res, 503, { ok: false, error: "storage_off" });
    }

    const query = req.query || {};

    // فحص صحة: هل يصل الخادم إلى المخزن بهذا التوكن؟ لا يُرجع اسمًا ولا محتوى،
    // فقط نعم أو لا، ليعرف صاحب الموقع أين المشكلة قبل أن يبحث في السجلات.
    if (query.a === "health") {
      let readable = false;
      let reason = "";
      try {
        const rows = await storage.list("pages/");
        readable = Array.isArray(rows);
      } catch (error) {
        const message = String((error && error.message) || "");
        if (/401|403|token|auth/i.test(message)) reason = "token";
        else if (/not found|does not exist|store/i.test(message)) reason = "store";
        else reason = "unknown";
      }
      return json(res, 200, { ok: true, storage: readable, mode: storageMode(), reason });
    }

    // ---------------------------------------------------------- صورة
    if (query.asset) {
      const match = /^pages\/([A-Za-z0-9_-]{16,40})\/(p[0-9]{1,2})\.(jpg|png|webp)$/.exec(String(query.asset));
      if (!match) return json(res, 400, { ok: false, error: "bad_asset" });
      const record = await findRecord(match[1]);
      if (!record) return json(res, 404, { ok: false, error: "not_found" });
      if (!isLive(record)) {
        if (record.expiresAt && new Date(record.expiresAt).getTime() <= Date.now()) await purge(record.id);
        return json(res, 410, { ok: false, error: "closed" });
      }
      // الصورة يجب أن تكون في سجل هذه الصفحة نفسها، لا أي مسار في المخزن.
      if (!(record.photos || []).includes(match[2])) return json(res, 404, { ok: false, error: "not_found" });
      const file = await storage.get(query.asset);
      if (!file) return json(res, 404, { ok: false, error: "not_found" });
      const type =
        file.contentType && PHOTO_TYPES[file.contentType]
          ? file.contentType
          : Object.entries(PHOTO_TYPES).find(([, ext]) => ext === match[3])?.[0] || "image/jpeg";
      res.setHeader("content-type", type);
      res.setHeader("cache-control", "private, max-age=3600");
      res.setHeader("x-content-type-options", "nosniff");
      res.setHeader("x-robots-tag", "noindex, nofollow, noarchive");
      return res.status(200).send(file.bytes);
    }

    // ---------------------------------------------------------- صفحة
    const id = str(query.id, 40);
    if (!ID_PATTERN.test(id)) return json(res, 400, { ok: false, error: "bad_id" });
    const record = await findRecord(id);
    if (!record) return json(res, 404, { ok: false, error: "not_found" });
    if (record.status !== "live") return json(res, 410, { ok: false, error: "revoked" });
    if (new Date(record.expiresAt).getTime() <= Date.now()) {
      await purge(id);
      return json(res, 410, { ok: false, error: "expired" });
    }
    return json(res, 200, publicView(record));
  } catch (error) {
    const code = (error && error.code) || "failed";
    console.error("[page]", code, String((error && error.message) || error));
    return json(res, 502, { ok: false, error: code === "blob_sdk_missing" ? "storage_off" : "failed" });
  }
}
