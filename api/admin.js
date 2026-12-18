// مسار الاستوديو: إنشاء صفحة، تعديلها، عرضها، إلغاؤها، وحذفها.
//
// المفتاح: GHAZAL_ADMIN_KEY وحده. ليس مفتاح المتجر، ولا أي مفتاح آخر في أي
// مشروع آخر. بلا المتغيّر يردّ كل شيء بـ love_off، والصفحة تقول إنها غير مفعّلة.
//
// لا شيء هنا يرسل رسالة إلى أحد: يُنشئ رابطًا ويعيده، والإرسال على واتساب من
// صاحب الموقع نفسه.
import {
  adminKey,
  AUDIO_PATTERN,
  configured,
  findRecord,
  ID_PATTERN,
  isLive,
  json,
  keyMatches,
  newId,
  oneOf,
  PHOTO_TYPES,
  photoPath,
  probeStorage,
  purge,
  readRsvps,
  readNotices,
  blessingDir,
  blessingPath,
  BLESSING_PAGE_MAX,
  guestDir,
  guestPath,
  guestMetaPath,
  guestPublicPath,
  GUEST_MAX,
  readBody,
  siteUrl,
  storage,
  storageMode,
  str,
  TTL_DAYS,
  writeRecord,
} from "./_lib.js";
import { DURATION, FIELDS, HARD_MAX_MESSAGE, HARD_MAX_PHOTOS, OCCASION, OCCASIONS, THEMES, TIER, TRACK } from "../assets/data.js";

const MAX_PHOTO_BYTES = 1_500_000;

const decodePhoto = (value) => {
  const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(value || ""));
  if (!match) return null;
  const buffer = Buffer.from(match[2], "base64");
  if (!buffer.length || buffer.length > MAX_PHOTO_BYTES) return null;
  return { buffer, contentType: `image/${match[1]}`, ext: match[1] === "jpeg" ? "jpg" : match[1] };
};

// عنوان المقطع يُستخرج ولا يُخزَّن كما جاء: المضيف يُفحص، والمعرّف يُستخرج،
// فما يُحفظ في السجل هو ما نعرف كيف نعرضه، لا نصّ أدخله أحد.
const soundcloudUrl = (value) => {
  const raw = str(value, 500);
  const match = /^https?:\/\/(?:www\.|m\.)?soundcloud\.com\/[^\s]+$/i.exec(raw);
  if (!match) return "";
  return raw.replace(/^http:\/\//i, "https://");
};

const cleanMusic = (raw, tier) => {
  if (!tier.music || !raw || typeof raw !== "object") return null;
  const kind = str(raw.kind, 12);
  if (kind === "track") {
    const track = TRACK(str(raw.track, 20));
    return track ? { kind: "track", track: track.id } : null;
  }
  if (kind === "link") {
    const url = str(raw.url, 500);
    return /^https?:\/\/[^\s]+$/i.test(url) ? { kind: "link", url } : null;
  }
  if (kind === "upload") {
    const path = str(raw.path, 120);
    if (!AUDIO_PATTERN.test(path)) return null;
    return { kind: "upload", path, name: str(raw.name, 60), bytes: Number(raw.bytes) || 0 };
  }
  if (kind === "soundcloud") {
    const url = soundcloudUrl(raw.url);
    return url ? { kind: "soundcloud", url } : null;
  }
  return null;
};

const cleanData = (raw, tier) => {
  const data = raw && typeof raw === "object" ? raw : {};
  const from = str(data.from, 40);
  const to = str(data.to, 40);
  const message = str(data.message, HARD_MAX_MESSAGE);
  if (!from || !to) return { error: "names" };
  if (message.length < 10) return { error: "message" };
  if (message.length > tier.messageMax) return { error: "message_long" };

  const occasion = OCCASION(oneOf(data.occasion, OCCASIONS.map((item) => item.id), "love"));
  // الحقول الإضافية تُقرأ فقط إن كانت المناسبة تطلبها، وإلا فهي فارغة. الشكل
  // يُشتق من المناسبة هنا لا من المتصفح.
  const has = (field) => occasion.fields.includes(field);
  const mapUrl = has("mapUrl") ? str(data.mapUrl, FIELDS.mapUrl.max) : "";
  if (mapUrl && !/^https?:\/\/[^\s]+$/i.test(mapUrl)) return { error: "map" };

  return {
    data: {
      customer: str(data.customer, 60),
      from,
      to,
      occasion: occasion.id,
      layout: occasion.layout,
      venue: has("venue") ? str(data.venue, FIELDS.venue.max) : "",
      grade: has("grade") ? str(data.grade, FIELDS.grade.max) : "",
      eventDate: has("eventDate") && /^\d{4}-\d{2}-\d{2}$/.test(String(data.eventDate || "")) ? String(data.eventDate) : "",
      eventTime: has("eventTime") ? str(data.eventTime, FIELDS.eventTime.max) : "",
      mapUrl,
      message,
      theme: tier.themes < THEMES.length ? THEMES[0].id : oneOf(data.theme, THEMES.map((item) => item.id), THEMES[0].id),
    },
  };
};

const adminRow = (record, origin) => ({
  id: record.id,
  url: `${origin}/p/${record.id}`,
  createdAt: record.createdAt,
  expiresAt: record.expiresAt,
  days: record.days || 180,
  notifyEmail: record.notifyEmail || "",
  status: record.status === "draft" ? "draft" : isLive(record) ? "live" : "revoked",
  previewUrl: record.previewKey ? `${origin}/p/${record.id}?preview=${record.previewKey}` : "",
  tier: record.tier,
  data: record.data,
  music: record.music || null,
  photos: record.photos || [],
  // ألبوم الضيوف: مفتوح افتراضيًا، والمراجعة قبل الظهور مغلقة افتراضيًا.
  // الصفحات القديمة بلا الحقلين تبقى كما كانت: ألبوم مفتوح ومراجعة مطلوبة.
  guestAlbum: record.guestAlbum !== false,
  reviewGuestPhotos: record.reviewGuestPhotos !== false,
  opensOn: record.opensOn || "",
  voice: record.voice || null,
  blessings: record.blessings || "off",
});

const save = async (req, res, origin, existingId) => {
  const body = readBody(req);
  if (!body) return json(res, 400, { ok: false, error: "bad_body" });

  const tier = TIER(str(body.tier, 20));
  const cleaned = cleanData(body.data, tier);
  if (cleaned.error === "names") return json(res, 400, { ok: false, error: "names", message: "الاسمان مطلوبان." });
  if (cleaned.error === "message") return json(res, 400, { ok: false, error: "message", message: "الرسالة قصيرة جدًا." });
  if (cleaned.error === "map") {
    return json(res, 400, { ok: false, error: "map", message: "رابط الخريطة يجب أن يكون رابط https عاديًا." });
  }
  if (cleaned.error === "message_long") {
    return json(res, 400, {
      ok: false,
      error: "message_long",
      message: `الرسالة أطول من حدّ طابق «${tier.name}» (${tier.messageMax} حرفًا).`,
    });
  }

  const rawPhotos = Array.isArray(body.photos) ? body.photos : [];
  if (rawPhotos.length > tier.photos || rawPhotos.length > HARD_MAX_PHOTOS) {
    return json(res, 400, { ok: false, error: "photos", message: `طابق «${tier.name}» يقبل ${tier.photos} صور.` });
  }
  const uploads = [];
  for (const item of rawPhotos) {
    const decoded = decodePhoto(item && item.dataUrl);
    if (!decoded) {
      return json(res, 400, { ok: false, error: "bad_photo", message: "صورة غير مقروءة أو أكبر من الحدّ." });
    }
    uploads.push(decoded);
  }

  const music = cleanMusic(body.music, tier);
  if (body.music && body.music.kind && !music) {
    const messages = {
      link: "رابط الموسيقى يجب أن يبدأ بـ https://",
      soundcloud: "الرابط مش رابط SoundCloud. الصق رابط المقطع من soundcloud.com.",
      upload: "الملف المرفوع غير مقبول. ارفعه مرة أخرى.",
    };
    return json(res, 400, { ok: false, error: "music", message: messages[body.music.kind] || "الموسيقى غير مقبولة." });
  }
  // ملف مرفوع لا يُقبل بالثقة: لازم يكون موجودًا فعلًا في المخزن.
  if (music && music.kind === "upload") {
    const file = await storage.get(music.path);
    if (!file) return json(res, 400, { ok: false, error: "music", message: "الملف المرفوع مش موجود. ارفعه مرة أخرى." });
    music.bytes = file.bytes.length;
  }

  // المدة تُقرأ من الطلب وتُقيَّد بالقائمة، فلا يُقبل أجل مخترع.
  const days = DURATION(body.days).days;

  const id = existingId || newId();
  const previous = existingId ? await findRecord(id) : null;
  if (existingId && !previous) return json(res, 404, { ok: false, error: "not_found" });

  // ألبوم الضيوف: مفتوح أو مقفول، والمراجعة قبل الظهور. الغياب يعني «زي ما هو»
  // عند التعديل، و«مفتوح + بلا مراجعة» عند الإنشاء. الصفحة القديمة بلا الحقلين
  // كانت تطلب الموافقة، فتبقى كذلك.
  const flag = (value, fallback) => {
    if (value === undefined || value === null) return fallback;
    return value === true || value === "true" || value === 1 || value === "1";
  };
  const guestAlbum = flag(body.guestAlbum, previous ? previous.guestAlbum !== false : true);
  const reviewGuestPhotos = flag(body.reviewGuestPhotos, previous ? previous.reviewGuestPhotos !== false : false);

  // لوحة التهنئة: مقفولة / تظهر على طول / بمراجعة. الافتراضي للمناسبات اللي
  // ليها لوحة هو المراجعة، لأن أول من يكتب فيها ممكن يكون غريب.
  const wallDefault = cleaned && cleaned.data && OCCASION(cleaned.data.occasion).blessings ? "review" : "off";
  const wallRaw = str(body.blessings, 10);
  const blessingsMode = ["off", "open", "review"].includes(wallRaw)
    ? wallRaw
    : previous && ["off", "open", "review"].includes(previous.blessings)
    ? previous.blessings
    : wallDefault;

  // يوم الفتح: يُقرأ لحظة كاملة كما حسبها متصفح صاحب الصفحة، فتُفتح في يومه هو
  // لا في يوم الخادم. والأجل يُحسب من يوم الفتح، فلا تنتهي قبل أن تُفتح.
  const opensRaw = str(body.opensOn, 40);
  let opensOn = "";
  if (opensRaw) {
    const parsed = new Date(opensRaw);
    if (!Number.isNaN(parsed.getTime())) opensOn = parsed.toISOString();
  }

  // الرسالة الصوتية: المسار يجب أن يكون ملفًا موجودًا فعلًا في المخزن.
  let voice = previous && previous.voice ? previous.voice : null;
  if (body.voice === null) voice = null;
  else if (body.voice && typeof body.voice === "object" && AUDIO_PATTERN.test(String(body.voice.path || ""))) {
    const file = await storage.get(String(body.voice.path));
    if (file) {
      voice = {
        path: String(body.voice.path),
        seconds: Math.max(0, Math.min(180, Math.round(Number(body.voice.seconds) || 0))),
        bytes: file.bytes.length,
      };
    }
  }

  // عند التعديل تُمسح صور الصفحة القديمة أولًا، فالمجموعة الجديدة هي الحقيقة.
  // صور الضيوف لا تُمسح معها: هي ليست من نموذج التعديل، وضياعها بتعديل الاسم
  // خطأ. حذفها له زرّه.
  if (existingId) {
    const oldSlots = (previous && previous.photos) || [];
    const oldExt = (previous && previous.photoExt) || {};
    const oldPaths = oldSlots.map((slot) => photoPath(id, slot, oldExt[slot])).filter(Boolean);
    if (oldPaths.length) await storage.remove(oldPaths);
  }

  const photoExt = {};
  const slots = [];
  for (let index = 0; index < uploads.length; index += 1) {
    const slot = `p${index + 1}`;
    await storage.put(photoPath(id, slot, uploads[index].ext), uploads[index].buffer, uploads[index].contentType);
    slots.push(slot);
    photoExt[slot] = uploads[index].ext;
  }

  const now = new Date().toISOString();
  const record = {
    v: 1,
    id,
    createdAt: (previous && previous.createdAt) || now,
    updatedAt: now,
    expiresAt: new Date((opensOn ? new Date(opensOn).getTime() : Date.now()) + days * 86400000).toISOString(),
    days,
    // الصفحة الجديدة تُولد مسودة: تُرى بالمعاينة، ولا يفتحها أحد غير صاحبها
    // حتى ينشرها. التعديل يحفظ حالة الصفحة كما هي.
    status: previous ? previous.status : "draft",
    previewKey: (previous && previous.previewKey) || newId(12),
    // بريد صاحب الصفحة: يُتحقق شكله هنا، ويُحفظ معها. لا يُرسل للضيف شيء.
    notifyEmail: /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(str(body.notifyEmail, 120))
      ? str(body.notifyEmail, 120)
      : (previous && previous.notifyEmail) || "",
    tier: tier.id,
    data: cleaned.data,
    music,
    photos: slots,
    photoExt,
    guestAlbum,
    reviewGuestPhotos,
    opensOn,
    voice,
    blessings: blessingsMode,
  };
  await writeRecord(record);

  // استبدال أغنية بأخرى: القديمة تُحذف، فلا تبقى أغنية يتيمة في المخزن.
  const before = previous && previous.music;
  if (before && before.kind === "upload" && (!music || music.kind !== "upload" || music.path !== before.path)) {
    if (AUDIO_PATTERN.test(String(before.path || ""))) {
      const rows = await storage.list(String(before.path).replace(/[^/]+$/, ""));
      if (rows.length) await storage.remove(rows.map((row) => row.pathname));
    }
  }

  return json(res, 200, {
    ok: true,
    id,
    url: `${origin}/p/${id}`,
    previewUrl: `${origin}/p/${id}?preview=${record.previewKey}`,
    status: record.status,
    expiresAt: record.expiresAt,
    days: record.days,
    tier: tier.id,
  });
};

export default async function handler(req, res) {
  try {
    if (req.method === "GET") {
      if ((req.query || {}).a === "state") {
        // "storage" هنا يعني أن المخزن يعمل فعلًا، لا أن المتغيّر موجود. كان
        // الحقلان يتناقضان مع فحص الصحة لأن هذا كان يقيس الوجود وحده.
        const probe = await probeStorage();
        return json(res, 200, {
          ok: true,
          admin: Boolean(adminKey()),
          configured: configured(),
          storage: probe.ok,
          mode: probe.mode,
          reason: probe.reason,
        });
      }
      return json(res, 400, { ok: false, error: "unknown_action" });
    }

    if (req.method !== "POST") {
      res.setHeader("allow", "GET, POST");
      return json(res, 405, { ok: false, error: "method" });
    }

    if (!adminKey()) {
      return json(res, 503, {
        ok: false,
        error: "love_off",
        message: "الاستوديو غير مفعّل: أضف GHAZAL_ADMIN_KEY في بيئة الخادم ثم أعد النشر.",
      });
    }
    const body = readBody(req);
    if (!body) return json(res, 400, { ok: false, error: "bad_body" });
    if (!keyMatches(body.key, adminKey())) {
      return json(res, 401, { ok: false, error: "key", message: "المفتاح غير صحيح." });
    }
    if (!configured()) {
      return json(res, 503, { ok: false, error: "storage_off", message: "التخزين غير مهيّأ: لا يوجد أي توكن مخزن ولا مسار OIDC." });
    }
    // توكن موجود لكنه مرفوض: القول الصريح أفضل من رسالة عامة، ومعها نص ردّ المخزن.
    const probe = await probeStorage();
    if (!probe.ok) {
      const first = (probe.attempts || []).find((attempt) => attempt.error);
      return json(res, 503, {
        ok: false,
        error: "storage_denied",
        message: `التخزين لا يعمل: ${first ? first.error : "لا طريق مصادقة يعمل"}. صحّح قيمة توكن المخزن في Vercel ثم أعد النشر.`,
        probe: { reason: probe.reason, auth: probe.auth, attempts: probe.attempts },
      });
    }

    const origin = siteUrl(req);
    const action = str((req.query && req.query.a) || body.action, 16) || "list";

    if (action === "create") return await save(req, res, origin, "");
    if (action === "update") {
      const id = str(body.id, 40);
      if (!ID_PATTERN.test(id)) return json(res, 400, { ok: false, error: "bad_id" });
      return await save(req, res, origin, id);
    }

    // تأكيدات الحضور: أسماء الضيوف وبركاتهم، لصاحب الصفحة وحده.
    if (action === "rsvps") {
      const id = str(body.id, 40);
      if (!ID_PATTERN.test(id)) return json(res, 400, { ok: false, error: "bad_id" });
      const record = await findRecord(id);
      if (!record) return json(res, 404, { ok: false, error: "not_found" });
      const entries = await readRsvps(id);
      const yes = entries.filter((entry) => entry.attending === "yes").length;
      const no = entries.length - yes;
      return json(res, 200, {
        ok: true,
        id,
        url: `${origin}/p/${id}`,
        to: (record.data && record.data.to) || "",
        from: (record.data && record.data.from) || "",
        yes,
        no,
        total: entries.length,
        entries,
      });
    }

    if (action === "list") {
      const rows = await storage.list("pages/");
      const records = [];
      let purged = 0;
      for (const row of rows) {
        if (!/^pages\/[A-Za-z0-9_-]{16,40}\/record\.json$/.test(row.pathname)) continue;
        const id = row.pathname.split("/")[1];
        const record = await findRecord(id);
        if (!record) continue;
        if (new Date(record.expiresAt).getTime() <= Date.now()) {
          await purge(id);
          purged += 1;
          continue;
        }
        records.push(record);
      }
      records.sort((left, right) => String(right.createdAt).localeCompare(String(left.createdAt)));
      return json(res, 200, {
        ok: true,
        count: records.length,
        purged,
        mode: storageMode(),
        pages: records.slice(0, 200).map((record) => adminRow(record, origin)),
      });
    }

    // مدّ الأجل: يُحسب من الأبعد بين الآن والأجل الحالي، فلا يخسر صاحبها وقتًا
    // باقيًا لو مدّد قبل الانتهاء.
    if (action === "extend") {
      const id = str(body.id, 40);
      if (!ID_PATTERN.test(id)) return json(res, 400, { ok: false, error: "bad_id" });
      const record = await findRecord(id);
      if (!record) return json(res, 404, { ok: false, error: "not_found" });
      const add = DURATION(body.days || record.days).days;
      const current = new Date(record.expiresAt).getTime();
      const from = Math.max(Date.now(), Number.isFinite(current) ? current : Date.now());
      const next = { ...record, expiresAt: new Date(from + add * 86400000).toISOString(), days: add };
      await writeRecord(next);
      return json(res, 200, { ok: true, id, expiresAt: next.expiresAt, days: next.days });
    }

    // ---------------------------------------------------------- صور الضيوف
    if (action === "notices") {
      const id = str(body.id, 40);
      if (!ID_PATTERN.test(id)) return json(res, 400, { ok: false, error: "bad_id" });
      const notices = await readNotices(id);
      return json(res, 200, {
        ok: true,
        pending: notices.length,
        provider: Boolean(String(process.env.RESEND_API_KEY || process.env.GHAZAL_MAIL_KEY || "").trim()),
        items: notices.slice(-10).map((item) => ({ kind: item.kind, name: item.name, at: item.at })),
      });
    }

    if (action === "guestPhotos") {
      const id = str(body.id, 40);
      if (!ID_PATTERN.test(id)) return json(res, 400, { ok: false, error: "bad_id" });
      const record = await findRecord(id);
      if (!record) return json(res, 404, { ok: false, error: "not_found" });
      const rows = await storage.list(guestDir(id));
      const metas = rows.filter((row) => row.pathname.endsWith(".json"));
      const pending = [];
      for (const row of metas) {
        try {
          const file = await storage.get(row.pathname);
          if (!file) continue;
          const meta = JSON.parse(file.bytes.toString("utf8"));
          const image = await storage.get(guestPath(id, meta.key, meta.ext));
          if (!image) continue;
          pending.push({
            key: meta.key,
            ext: meta.ext,
            by: meta.by || "",
            at: meta.at || "",
            dataUrl: `data:image/${meta.ext === "jpg" ? "jpeg" : meta.ext};base64,${image.bytes.toString("base64")}`,
          });
        } catch (error) {
          /* صورة واحدة تالفة لا تُسقط القائمة */
        }
      }
      return json(res, 200, {
        ok: true,
        id,
        pending,
        approved: (record.guestPhotos || []).length,
        items: (record.guestPhotos || []).map((item) => ({ slot: item.slot, by: item.by || "", at: item.at || "" })),
        album: record.guestAlbum !== false,
        review: record.reviewGuestPhotos !== false,
        limit: GUEST_MAX,
      });
    }

    if (action === "approvePhoto" || action === "rejectPhoto") {
      const id = str(body.id, 40);
      // اسم الحقل photoKey لا key: «key» محجوز لمفتاح الاستوديو.
      const key = str(body.photoKey, 24);
      if (!ID_PATTERN.test(id) || !/^[A-Za-z0-9_-]{8,24}$/.test(key)) return json(res, 400, { ok: false, error: "bad_id" });
      const record = await findRecord(id);
      if (!record) return json(res, 404, { ok: false, error: "not_found" });
      const metaFile = await storage.get(guestMetaPath(id, key));
      if (!metaFile) return json(res, 404, { ok: false, error: "not_found" });
      const meta = JSON.parse(metaFile.bytes.toString("utf8"));

      if (action === "rejectPhoto") {
        await storage.remove([guestMetaPath(id, key), guestPath(id, key, meta.ext)]);
        return json(res, 200, { ok: true, rejected: true });
      }

      const guestPhotos = record.guestPhotos || [];
      if (guestPhotos.length >= GUEST_MAX) {
        return json(res, 429, { ok: false, error: "full", message: "الألبوم وصل حدّه." });
      }
      let index = 1;
      while (guestPhotos.some((item) => item.slot === `g${index}`)) index += 1;
      const slot = `g${index}`;
      const image = await storage.get(guestPath(id, key, meta.ext));
      if (!image) return json(res, 404, { ok: false, error: "not_found" });
      await storage.put(guestPublicPath(id, slot, meta.ext), image.bytes, `image/${meta.ext === "jpg" ? "jpeg" : meta.ext}`);
      const next = {
        ...record,
        guestPhotos: [...guestPhotos, { slot, ext: meta.ext, by: meta.by || "", at: meta.at || "" }],
      };
      await writeRecord(next);
      await storage.remove([guestMetaPath(id, key), guestPath(id, key, meta.ext)]);
      return json(res, 200, { ok: true, slot, approved: next.guestPhotos.length });
    }

    if (action === "publish") {
      const id = str(body.id, 40);
      if (!ID_PATTERN.test(id)) return json(res, 400, { ok: false, error: "bad_id" });
      const record = await findRecord(id);
      if (!record) return json(res, 404, { ok: false, error: "not_found" });
      if (new Date(record.expiresAt).getTime() <= Date.now()) {
        return json(res, 410, { ok: false, error: "expired", message: "انتهى أجل الصفحة قبل النشر." });
      }
      const next = { ...record, status: "live", publishedAt: record.publishedAt || new Date().toISOString() };
      await writeRecord(next);
      return json(res, 200, { ok: true, id, url: `${origin}/p/${id}`, status: "live" });
    }

    if (action === "revoke" || action === "delete") {
      const id = str(body.id, 40);
      if (!ID_PATTERN.test(id)) return json(res, 400, { ok: false, error: "bad_id" });
      const record = await findRecord(id);
      if (!record) return json(res, 404, { ok: false, error: "not_found" });
      if (action === "delete") {
        await purge(id);
        return json(res, 200, { ok: true, deleted: true, id });
      }
      // الإلغاء يقتل الرابط ويحذف الصور معه: طلب الإغلاق غالبًا طلبُ خصوصية،
      // وإبقاء الصور في التخزين بعد إغلاق الصفحة لا يخدم أحدًا.
      await purge(id);
      await writeRecord({ ...record, status: "revoked", revokedAt: new Date().toISOString(), photos: [], photoExt: {} });
      return json(res, 200, { ok: true, revoked: true, id });
    }

    // حذف صورة ضيف ظاهرة: الحذف هو صمّام الأمان حين تُنشر الصور بلا مراجعة.
    if (action === "deleteGuestPhoto") {
      const id = str(body.id, 40);
      const slot = str(body.slot, 4);
      if (!ID_PATTERN.test(id) || !/^g[0-9]{1,2}$/.test(slot)) return json(res, 400, { ok: false, error: "bad_id" });
      const record = await findRecord(id);
      if (!record) return json(res, 404, { ok: false, error: "not_found" });
      const item = (record.guestPhotos || []).find((row) => row.slot === slot);
      if (!item) return json(res, 404, { ok: false, error: "not_found" });
      await storage.remove([guestPublicPath(id, slot, item.ext)]);
      const next = { ...record, guestPhotos: (record.guestPhotos || []).filter((row) => row.slot !== slot) };
      await writeRecord(next);
      return json(res, 200, { ok: true, removed: slot, approved: next.guestPhotos.length });
    }

    // ------------------------------------------------------ لوحة التهنئة
    if (action === "blessings") {
      const id = str(body.id, 40);
      if (!ID_PATTERN.test(id)) return json(res, 400, { ok: false, error: "bad_id" });
      const record = await findRecord(id);
      if (!record) return json(res, 404, { ok: false, error: "not_found" });
      const rows = await storage.list(blessingDir(id));
      const items = [];
      for (const row of rows) {
        if (!row.pathname.endsWith(".json")) continue;
        const file = await storage.get(row.pathname);
        if (!file) continue;
        try {
          const item = JSON.parse(file.bytes.toString("utf8"));
          items.push({ key: item.key, name: item.name || "", text: item.text || "", at: item.at || "", approved: Boolean(item.approved) });
        } catch (error) {
          /* كلمة تالفة لا تُسقط القائمة */
        }
      }
      items.sort((left, right) => String(right.at).localeCompare(String(left.at)));
      return json(res, 200, {
        ok: true,
        mode: record.blessings || "off",
        items,
        pending: items.filter((item) => !item.approved).length,
        approved: items.filter((item) => item.approved).length,
        limit: BLESSING_PAGE_MAX,
      });
    }

    if (action === "approveBlessing" || action === "deleteBlessing") {
      const id = str(body.id, 40);
      const key = str(body.blessingKey, 24);
      if (!ID_PATTERN.test(id) || !/^[A-Za-z0-9_-]{8,24}$/.test(key)) return json(res, 400, { ok: false, error: "bad_id" });
      const record = await findRecord(id);
      if (!record) return json(res, 404, { ok: false, error: "not_found" });
      const file = await storage.get(blessingPath(id, key));
      if (!file) return json(res, 404, { ok: false, error: "not_found" });
      if (action === "deleteBlessing") {
        await storage.remove([blessingPath(id, key)]);
        return json(res, 200, { ok: true, removed: key });
      }
      const item = JSON.parse(file.bytes.toString("utf8"));
      await storage.put(blessingPath(id, key), Buffer.from(JSON.stringify({ ...item, approved: true }), "utf8"), "application/json");
      return json(res, 200, { ok: true, approved: key });
    }

    if (action === "photo") {
      const id = str(body.id, 40);
      const slot = str(body.slot, 4);
      if (!ID_PATTERN.test(id) || !/^[pg][0-9]{1,2}$/.test(slot)) return json(res, 400, { ok: false, error: "bad_request" });
      const record = await findRecord(id);
      if (!record) return json(res, 404, { ok: false, error: "not_found" });
      const guestItem = slot.startsWith("g") ? (record.guestPhotos || []).find((item) => item.slot === slot) : null;
      const ext = slot.startsWith("g") ? guestItem && guestItem.ext : (record.photoExt || {})[slot];
      if (!ext) return json(res, 404, { ok: false, error: "not_found" });
      const file = await storage.get(photoPath(id, slot, ext));
      if (!file) return json(res, 404, { ok: false, error: "not_found" });
      const type = file.contentType && PHOTO_TYPES[file.contentType] ? file.contentType : "image/jpeg";
      res.setHeader("content-type", type);
      res.setHeader("cache-control", "no-store");
      res.setHeader("x-content-type-options", "nosniff");
      res.setHeader("x-robots-tag", "noindex, nofollow, noarchive");
      return res.status(200).send(file.bytes);
    }

    return json(res, 400, { ok: false, error: "unknown_action" });
  } catch (error) {
    const code = (error && error.code) || "failed";
    console.error("[admin]", code, String((error && error.message) || error));
    return json(res, 502, { ok: false, error: code === "blob_sdk_missing" ? "storage_off" : "failed" });
  }
}
