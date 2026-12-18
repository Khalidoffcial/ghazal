// لوحة التهنئة: ضيف يكتب اسمه وكلمة قصيرة، فتظهر على الصفحة.
//
// لا حساب ولا مفتاح. النصّ يُقصّ ويُنقّى هنا قبل الحفظ (لا وسوم ولا محارف
// تحكّم)، والصفحة تعرضه كنصّ لا كوسم. ولكل زائر سقف قليل في نافذة قصيرة،
// فلوحة عامة لا تتحوّل إلى ساحة سبام.
import {
  BLESSING_NAME_MAX,
  BLESSING_PAGE_MAX,
  BLESSING_TEXT_MAX,
  blessingDir,
  blessingPath,
  configured,
  findRecord,
  ID_PATTERN,
  isLive,
  json,
  newId,
  queueNotice,
  readBody,
  storage,
  str,
} from "./_lib.js";

// سقف لكل زائر: ثلاث كلمات في عشر دقائق، ولكل صفحة. في الذاكرة، ويزول مع
// النسخة — حاجز أول لا نظام كامل.
const WINDOW_MS = 10 * 60 * 1000;
const PER_WINDOW = 3;
const seen = new Map();

const cleanText = (value, max) =>
  String(value == null ? "" : value)
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/[<>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

const allowed = (id, who) => {
  const key = `${id}|${who}`;
  const now = Date.now();
  const list = (seen.get(key) || []).filter((at) => now - at < WINDOW_MS);
  if (list.length >= PER_WINDOW) return false;
  list.push(now);
  seen.set(key, list);
  if (seen.size > 5000) seen.clear();
  return true;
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
    if (!isLive(record)) return json(res, 410, { ok: false, error: "closed" });

    const mode = record.blessings || "off";
    if (mode === "off") return json(res, 403, { ok: false, error: "wall_off", message: "الصفحة دي مالهاش لوحة تهنئة." });

    const name = cleanText(body.name, BLESSING_NAME_MAX);
    const text = cleanText(body.text, BLESSING_TEXT_MAX);
    if (!name) return json(res, 400, { ok: false, error: "name", message: "اكتب اسمك الأول." });
    if (text.length < 4) return json(res, 400, { ok: false, error: "short", message: "اكتب كلمة أطول شوية." });

    const rows = await storage.list(blessingDir(id));
    if (rows.length >= BLESSING_PAGE_MAX) {
      return json(res, 429, { ok: false, error: "full", message: "اللوحة اتملّت." });
    }

    const ip = String((req.headers && (req.headers["x-forwarded-for"] || req.headers["x-real-ip"])) || "").split(",")[0].trim();
    if (!allowed(id, ip || "anon")) {
      return json(res, 429, { ok: false, error: "slow", message: "استنى شوية قبل ما تكتب تاني." });
    }

    const key = newId(12);
    const item = { key, name, text, at: new Date().toISOString(), approved: mode === "open" };
    await storage.put(blessingPath(id, key), Buffer.from(JSON.stringify(item), "utf8"), "application/json");
    await queueNotice(id, { kind: "blessing", name });

    return json(res, 200, {
      ok: true,
      live: mode === "open",
      message:
        mode === "open"
          ? "وصلت كلمتك، وبقت على الصفحة."
          : "وصلت كلمتك. هتظهر بعد ما صاحب الصفحة يشوفها.",
      item: mode === "open" ? { name, text, at: item.at } : null,
    });
  } catch (error) {
    const code = (error && error.code) || "failed";
    console.error("[blessing]", code, String((error && error.message) || error));
    return json(res, 502, { ok: false, error: code === "blob_sdk_missing" ? "storage_off" : "failed" });
  }
}
