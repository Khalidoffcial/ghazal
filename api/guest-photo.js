// صور الضيوف: يرفعها ضيف من صفحة حيّة، بلا حساب وبلا مفتاح.
//
// كل صورة تُحفظ معلّقة تحت مجلد الصفحة نفسه، فلا تُحذف وحدها عند التنظيف.
// ولا تظهر في الصفحة إلا بعد موافقة صاحبها من الاستوديو. الحدود هنا لا في
// المتصفح وحده: الحجم، والنوع من أول بايتات الملف، وعدد الصور لكل صفحة.
import {
  assetUrl,
  configured,
  findRecord,
  guestPublicPath,
  guestDir,
  guestMetaPath,
  guestPath,
  GUEST_BYTES,
  GUEST_MAX,
  ID_PATTERN,
  isLive,
  json,
  newId,
  queueNotice,
  readBody,
  storage,
  str,
  writeRecord,
} from "./_lib.js";

// النوع يُقرأ من أول بايتات الملف لا من نصّ الـdata URL: صورة مزعومة باسم jpeg
// ونصّها «this is not a jpeg» تُرفض هنا، فلا تصل ألبوم أحد.
const sniffImage = (buffer) => {
  if (!buffer || buffer.length < 12) return "";
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "jpg";
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return "png";
  if (
    buffer.subarray(0, 4).toString("latin1") === "RIFF" &&
    buffer.subarray(8, 12).toString("latin1") === "WEBP"
  )
    return "webp";
  return "";
};

const decodeImage = (value) => {
  const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(value || ""));
  if (!match) return null;
  const buffer = Buffer.from(match[2], "base64");
  if (!buffer.length || buffer.length > GUEST_BYTES) return null;
  const ext = sniffImage(buffer);
  if (!ext) return null;
  return { buffer, ext };
};

export default async function handler(req, res) {
  try {
    if (!configured()) return json(res, 503, { ok: false, error: "storage_off" });
    if (req.method !== "POST") {
      res.setHeader("allow", "POST");
      return json(res, 405, { ok: false, error: "method" });
    }
    const body = readBody(req);
    if (!body) return json(res, 400, { ok: false, error: "bad_body" });
    if (str(body.hp, 60)) return json(res, 200, { ok: true, quiet: true });

    const id = str(body.id, 40);
    if (!ID_PATTERN.test(id)) return json(res, 400, { ok: false, error: "bad_id" });
    const record = await findRecord(id);
    if (!record) return json(res, 404, { ok: false, error: "not_found" });
    // المسودة لا تستقبل صورًا: لسه مش منشورة، ومحدش شافها.
    if (!isLive(record)) return json(res, 410, { ok: false, error: "closed" });
    // ألبوم الضيوف اختيار في الصفحة نفسها: مقفول يعني لا واجهة ولا مسار.
    if (record.guestAlbum === false) {
      return json(res, 403, { ok: false, error: "album_off", message: "الصفحة دي مالهاش ألبوم صور." });
    }

    const image = decodeImage(body.dataUrl);
    if (!image) {
      return json(res, 400, { ok: false, error: "photo", message: "الصورة غير مقروءة أو أكبر من ١٫٢ ميجا." });
    }

    const existing = await storage.list(guestDir(id));
    const pending = existing.filter((row) => row.pathname.endsWith(".json")).length;
    const approved = (record.guestPhotos || []).length;
    if (pending + approved >= GUEST_MAX) {
      return json(res, 429, { ok: false, error: "full", message: "ألبوم الصفحة وصل حدّه." });
    }

    // بلا مراجعة: الصورة تدخل الألبوم في اللحظة نفسها، بلا خطوة موافقة.
    if (record.reviewGuestPhotos === false) {
      const list = record.guestPhotos || [];
      let index = 1;
      while (list.some((item) => item.slot === `g${index}`)) index += 1;
      const slot = `g${index}`;
      const by = str(body.name, 40);
      const at = new Date().toISOString();
      const type = `image/${image.ext === "jpg" ? "jpeg" : image.ext}`;
      await storage.put(guestPublicPath(id, slot, image.ext), image.buffer, type);
      await writeRecord({ ...record, guestPhotos: [...list, { slot, ext: image.ext, by, at }] });
      await queueNotice(id, { kind: "photo", name: by });
      return json(res, 200, {
        ok: true,
        live: true,
        src: assetUrl(guestPublicPath(id, slot, image.ext)),
        message: "وصلت الصورة، وبقت في الألبوم.",
      });
    }

    const key = newId(12);
    await storage.put(guestPath(id, key, image.ext), image.buffer, `image/${image.ext === "jpg" ? "jpeg" : image.ext}`);
    await storage.put(
      guestMetaPath(id, key),
      Buffer.from(JSON.stringify({ key, ext: image.ext, by: str(body.name, 40), at: new Date().toISOString() }), "utf8"),
      "application/json"
    );

    await queueNotice(id, { kind: "photo", name: str(body.name, 40) });
    return json(res, 200, { ok: true, message: "وصلت الصورة. هتظهر بعد ما صاحب الصفحة يوافق." });
  } catch (error) {
    const code = (error && error.code) || "failed";
    console.error("[guest-photo]", code, String((error && error.message) || error));
    return json(res, 502, { ok: false, error: code === "blob_sdk_missing" ? "storage_off" : "failed" });
  }
}
