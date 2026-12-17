// رفع أغنية من هاتف العميل.
//
// المسار ده بياخد الملف خامًا (مش base64 جوّا JSON) لأن حدّ حجم الطلب على Vercel
// ٤٫٥ ميجا، والقاعدة ٦٤ تزوّد التالت. المفتاح في ترويسة، والملف بيتحقق من نوعه
// من أول بايتاته لا من اسمه.
import {
  adminKey,
  AUDIO_EXT_TYPES,
  audioPath,
  json,
  keyMatches,
  MAX_AUDIO_BYTES,
  newId,
  sniffAudio,
  storage,
} from "./_lib.js";

const readRaw = (req) =>
  new Promise((resolve, reject) => {
    if (Buffer.isBuffer(req.body)) return resolve(req.body);
    if (typeof req.body === "string") return resolve(Buffer.from(req.body, "binary"));
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_AUDIO_BYTES) {
        req.destroy();
        reject(Object.assign(new Error("too_large"), { code: "too_large" }));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });

export default async function handler(req, res) {
  try {
    if (req.method !== "POST") {
      res.setHeader("allow", "POST");
      return json(res, 405, { ok: false, error: "method" });
    }
    if (!adminKey()) {
      return json(res, 503, { ok: false, error: "love_off", message: "الاستوديو غير مفعّل." });
    }
    const given = String((req.headers && req.headers["x-ghazal-key"]) || "");
    if (!keyMatches(given, adminKey())) {
      return json(res, 401, { ok: false, error: "key", message: "المفتاح غير صحيح." });
    }

    const buffer = await readRaw(req);
    if (buffer.length > MAX_AUDIO_BYTES) {
      return json(res, 413, { ok: false, error: "big", message: "الملف أكبر من ٤ ميجا. اختار مقطعًا أقصر أو جودة أقل." });
    }
    if (buffer.length < 2048) {
      return json(res, 400, { ok: false, error: "small", message: "الملف صغير جدًا أو فاضي." });
    }
    const ext = sniffAudio(buffer);
    if (!ext) {
      return json(res, 400, {
        ok: false,
        error: "type",
        message: "الملف مش صوت مقروء. المسموح: MP3 أو M4A أو OGG أو WAV.",
      });
    }

    const pathname = audioPath(newId(16), ext);
    await storage.put(pathname, buffer, AUDIO_EXT_TYPES[ext]);
    return json(res, 200, { ok: true, path: pathname, bytes: buffer.length, ext });
  } catch (error) {
    const code = (error && error.code) || "failed";
    if (code === "too_large") {
      return json(res, 413, { ok: false, error: "big", message: "الملف أكبر من ٤ ميجا." });
    }
    console.error("[audio]", code, String((error && error.message) || error));
    return json(res, 502, { ok: false, error: code === "blob_sdk_missing" ? "storage_off" : "failed" });
  }
}
