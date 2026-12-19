// المسار العام: يقرأ صفحة بالرابط، ويخدم صورها.
//
// لا يعرف هذا الملف شيئًا عن المفتاح، ولا ينشئ ولا يحذف. كل ما يفعله: صفحة
// حيّة غير ملغاة وغير منتهية تُقرأ، وما عداها 410.
import {
  assetUrl,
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
  githubReady,
  githubStore,
  probeStorage,
  purge,
  str,
  storage,
  tokenCandidates,
} from "./_lib.js";
import { OCCASION } from "../assets/data.js";

const publicView = (record) => ({
  id: record.id,
  // اسم الطالب للاستوديو وحده: الصفحة العامة ما تعرفهوش ولا تحتاجه.
  createdAt: record.createdAt,
  expiresAt: record.expiresAt,
  tier: record.tier,
  data: record.data ? { ...record.data, customer: undefined } : record.data,
  music: record.music || null,
  photos: (record.photos || []).map((slot) => assetUrl(photoPath(record.id, slot, record.photoExt[slot]))),
  // الصفحة تقول إن كانت تطلب تأكيد حضور، فلا يظهر زرّ دعوة في رسالة حب.
  // تأكيد الحضور للدعوات وحدها: التهنئة مالهاش عدّ حضور ولا مكان.
  rsvp: Boolean(record.data && record.data.layout === "invitation"),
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
    // الحكم على القدرة: القراءة شغالة، والكتابة هبطت على مخزن، والقراءة رجّعت نفس
    // اللي اتكتب. وكل مخزن بحالته في backends، فما يتلبّسش فشل مكوّن بانهيار المخزن.
    if (query.a === "health") {
      const probe = await probeStorage();
      return json(res, 200, {
        ok: true,
        storage: probe.ok,
        mode: probe.mode,
        reason: probe.reason,
        auth: probe.auth,
        backends: probe.backends,
        env: envPresence(),
        // تشخيص المخزن الثاني: هل الإعدادات وصلت؟ وهل القراءة بتشتغل؟
        github: await (async () => {
          const ready = githubReady();
          let probe = "not_ready";
          if (ready) {
            try {
              const file = await githubStore.get("README.md");
              probe = file ? `ok:${file.bytes.length}` : "missing";
            } catch (error) {
              probe = `error:${(error && error.code) || "unknown"}`;
            }
          }
          let readProbe = "n/a";
          try {
            const rec = await storage.get("pages/qJqAQhVVQ94SAx8q/record.json");
            readProbe = rec ? `ok:${rec.bytes.length}` : "null";
          } catch (error) {
            readProbe = `error:${(error && error.code) || "unknown"}:${String((error && error.message) || "").slice(0, 60)}`;
          }
          return { ready, repo: Boolean(process.env.GHAZAL_GITHUB_REPO), branch: process.env.GHAZAL_GITHUB_BRANCH || "data", key: Boolean(process.env.GHAZAL_STORE_KEY), probe, readProbe };
        })(),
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
      res.setHeader("cache-control", "public, s-maxage=3600, stale-while-revalidate=86400");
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
      // صفحة مقفولة: صورها مقفولة معاها. الرابط وحده ما يفتحش هدية قبل يومها.
      if (record.opensOn && Date.now() < new Date(record.opensOn).getTime()) {
        return json(res, 403, { ok: false, error: "sealed" });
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
    if (record.deleted) return json(res, 404, { ok: false, error: "not_found" });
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
      res.setHeader("cache-control", "private, no-store");
      return json(res, 200, { ...publicView(record), preview: true });
    }
    if (record.status !== "live") return json(res, 410, { ok: false, error: "revoked" });
    if (new Date(record.expiresAt).getTime() <= Date.now()) {
      await purge(id);
      return json(res, 410, { ok: false, error: "expired" });
    }
    // مقفولة لحد يوم الفتح: الرد ما فيهوش اسم ولا رسالة ولا صورة ولا ألبوم.
    const opensAt = record.opensOn ? new Date(record.opensOn).getTime() : 0;
    if (opensAt && Date.now() < opensAt) {
      res.setHeader("cache-control", "public, s-maxage=30, stale-while-revalidate=60");
      return json(res, 200, {
        id: record.id,
        sealed: true,
        opensOn: record.opensOn,
        expiresAt: record.expiresAt,
      });
    }
    // صفحة منشورة تُخدم من حافة Vercel دقيقة، فطلبات GitHub تفضل قليلة.
    res.setHeader("cache-control", "public, s-maxage=60, stale-while-revalidate=600");
    return json(res, 200, publicView(record));
  } catch (error) {
    const code = (error && error.code) || "failed";
    console.error("[page]", code, String((error && error.message) || error));
    if (code === "storage_unavailable") {
      return json(res, 503, {
        ok: false,
        error: "unavailable",
        message: "الصفحة غير متاحة مؤقتًا: المخزن متوقف الآن. جرّب بعد شوية.",
      });
    }
    return json(res, 502, { ok: false, error: code === "blob_sdk_missing" ? "storage_off" : "failed" });
  }
}
