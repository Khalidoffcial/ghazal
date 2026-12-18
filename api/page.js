// المسار العام: يقرأ صفحة بالرابط، ويخدم صورها.
//
// لا يعرف هذا الملف شيئًا عن المفتاح، ولا ينشئ ولا يحذف. كل ما يفعله: صفحة
// حيّة غير ملغاة وغير منتهية تُقرأ، وما عداها 410.
import {
  assetUrl,
  blessingDir,
  AUDIO_EXT_TYPES,
  AUDIO_PATTERN,
  configured,
  findRecord,
  ID_PATTERN,
  isLive,
  json,
  PHOTO_TYPES,
  photoPath,
  envPresence,
  probeStorage,
  purge,
  str,
  storage,
  tokenCandidates,
} from "./_lib.js";
import { OCCASION } from "../assets/data.js";

const publicView = (record) => ({
  id: record.id,
  createdAt: record.createdAt,
  expiresAt: record.expiresAt,
  tier: record.tier,
  data: record.data,
  music: record.music || null,
  photos: (record.photos || []).map((slot) => assetUrl(photoPath(record.id, slot, record.photoExt[slot]))),
  // الصفحة تقول إن كانت تطلب تأكيد حضور، فلا يظهر زرّ دعوة في رسالة حب.
  rsvp: Boolean(OCCASION(record.data && record.data.occasion).rsvp),
  // صور وافق صاحب الصفحة عليها فقط. المعلّقة لا تظهر هنا أبدًا.
  guestPhotos: (record.guestPhotos || []).map((item) => assetUrl(photoPath(record.id, item.slot, item.ext))),
  // ألبوم الضيوف مفتوح أو مقفول، وهل تُراجع الصور قبل ظهورها. الصفحة القديمة
  // بلا الحقلين تبقى كما كانت: ألبوم مفتوح، وبمراجعة.
  guestAlbum: record.guestAlbum !== false,
  reviewGuestPhotos: record.reviewGuestPhotos !== false,
  // رسالة صوتية من صاحب الصفحة: تُعزف وحدها، ولها مكانها في أول الصفحة.
  voice: record.voice && record.voice.path ? { url: `/api/page?audio=${encodeURIComponent(record.voice.path)}`, seconds: record.voice.seconds || 0 } : null,
  // الصفحة تُفتح في يوم محدّد: قبل اليوم ده مفيش محتوى خالص.
  opensOn: record.opensOn || "",
  sealed: false,
});

// لوحة التهنئة: ما وافق عليه صاحب الصفحة، أو كل ما كُتب لو اختار النشر الفوري.
const readBlessings = async (record) => {
  const mode = record.blessings || "off";
  if (mode === "off") return [];
  try {
    const rows = await storage.list(blessingDir(record.id));
    const out = [];
    for (const row of rows) {
      if (!row.pathname.endsWith(".json")) continue;
      const file = await storage.get(row.pathname);
      if (!file) continue;
      try {
        const item = JSON.parse(file.bytes.toString("utf8"));
        if (mode === "review" && !item.approved) continue;
        out.push({ name: String(item.name || "").slice(0, 40), text: String(item.text || "").slice(0, 200), at: item.at || "" });
      } catch (error) {
        /* كلمة واحدة تالفة لا تُسقط اللوحة */
      }
    }
    out.sort((a, b) => String(a.at).localeCompare(String(b.at)));
    return out.slice(-80);
  } catch (error) {
    return [];
  }
};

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

    // فحص صحة: أي طريق مصادقة يعمل، وما نص فشل غيره. لا قيمة توكن ولا مقطع منها.
    if (query.a === "health") {
      const probe = await probeStorage();
      return json(res, 200, {
        ok: true,
        storage: probe.ok,
        mode: probe.mode,
        reason: probe.reason,
        auth: probe.auth,
        env: envPresence(),
        attempts: probe.attempts,
        write: probe.write,
        writeError: probe.writeError,
      });
    }

    // ---------------------------------------------------------- أغنية مرفوعة
    // نفس حماية الصور: مسار مطابق للنمط، ومخزن خاص، ولا قراءة من أي مسار آخر.
    if (query.audio) {
      const pathname = String(query.audio);
      if (!AUDIO_PATTERN.test(pathname)) return json(res, 400, { ok: false, error: "bad_audio" });
      const file = await storage.get(pathname);
      if (!file) return json(res, 404, { ok: false, error: "not_found" });
      const ext = pathname.slice(pathname.lastIndexOf(".") + 1);
      res.setHeader("content-type", AUDIO_EXT_TYPES[ext] || "audio/mpeg");
      res.setHeader("cache-control", "private, max-age=86400");
      res.setHeader("accept-ranges", "none");
      res.setHeader("x-content-type-options", "nosniff");
      res.setHeader("x-robots-tag", "noindex, nofollow, noarchive");
      return res.status(200).send(file.bytes);
    }

    // ---------------------------------------------------------- صورة
    if (query.asset) {
      const match = /^pages\/([A-Za-z0-9_-]{16,40})\/(p[0-9]{1,2}|g[0-9]{1,2})\.(jpg|png|webp)$/.exec(String(query.asset));
      if (!match) return json(res, 400, { ok: false, error: "bad_asset" });
      const record = await findRecord(match[1]);
      if (!record) return json(res, 404, { ok: false, error: "not_found" });
      if (!isLive(record)) {
        if (record.expiresAt && new Date(record.expiresAt).getTime() <= Date.now()) await purge(record.id);
        return json(res, 410, { ok: false, error: "closed" });
      }
      // الصورة يجب أن تكون في سجل هذه الصفحة نفسها، لا أي مسار في المخزن.
      const slots = [...(record.photos || []), ...(record.guestPhotos || []).map((item) => item.slot)];
      if (!slots.includes(match[2])) return json(res, 404, { ok: false, error: "not_found" });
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
    // المسودة تُقرأ بمفتاح المعاينة وحده، فلا تصبح صفحة عامة قبل النشر.
    if (record.status === "draft") {
      const given = str(query.preview, 40);
      if (!record.previewKey || given !== record.previewKey) {
        return json(res, 410, { ok: false, error: "draft" });
      }
      if (new Date(record.expiresAt).getTime() <= Date.now()) {
        await purge(id);
        return json(res, 410, { ok: false, error: "expired" });
      }
      const previewView = publicView(record);
      previewView.blessingsMode = record.blessings || "off";
      previewView.blessings = await readBlessings(record);
      return json(res, 200, { ...previewView, preview: true });
    }
    if (record.status !== "live") return json(res, 410, { ok: false, error: "revoked" });
    if (new Date(record.expiresAt).getTime() <= Date.now()) {
      await purge(id);
      return json(res, 410, { ok: false, error: "expired" });
    }
    // مقفولة لحد يوم الفتح: الرد ما فيهوش اسم ولا رسالة ولا صورة ولا ألبوم.
    const opensAt = record.opensOn ? new Date(record.opensOn).getTime() : 0;
    if (opensAt && Date.now() < opensAt) {
      return json(res, 200, {
        id: record.id,
        sealed: true,
        opensOn: record.opensOn,
        expiresAt: record.expiresAt,
      });
    }
    const view = publicView(record);
    view.blessingsMode = record.blessings || "off";
    view.blessings = await readBlessings(record);
    return json(res, 200, view);
  } catch (error) {
    const code = (error && error.code) || "failed";
    console.error("[page]", code, String((error && error.message) || error));
    return json(res, 502, { ok: false, error: code === "blob_sdk_missing" ? "storage_off" : "failed" });
  }
}
