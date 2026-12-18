// مسار الحضور: الضيف يؤكّد من الصفحة بلا أي مفتاح، وصاحب الصفحة يقرأ الأسماء
// في الاستوديو وحده.
//
// لا يُرجع هذا المسار اسم ضيف لأحد. العدّ وحده عام، لأن الصفحة تعرض «فلان
// وفلانة جايّين» كرقم، لا كقائمة تُقرأ من أي زائر.
import {
  configured,
  findRecord,
  ID_PATTERN,
  isLive,
  json,
  oneOf,
  queueNotice,
  readBody,
  findRsvpByName,
  removeRsvp,
  rsvpCounts,
  RSVP_MAX,
  RSVP_NAME_MAX,
  RSVP_NOTE_MAX,
  str,
  writeRsvp,
} from "./_lib.js";
import { OCCASION } from "../assets/data.js";

const bad = (res, error, message) => json(res, 400, { ok: false, error, message });

export default async function handler(req, res) {
  try {
    if (!configured()) return json(res, 503, { ok: false, error: "storage_off" });
    const query = req.query || {};

    if (req.method === "GET") {
      const id = str(query.id, 40);
      if (!ID_PATTERN.test(id)) return json(res, 400, { ok: false, error: "bad_id" });
      return json(res, 200, { ok: true, ...(await rsvpCounts(id)) });
    }

    if (req.method !== "POST") {
      res.setHeader("allow", "GET, POST");
      return json(res, 405, { ok: false, error: "method" });
    }

    const body = readBody(req);
    if (!body) return bad(res, "bad_body", "الطلب غير مقروء.");

    // مصيدة مخفية لا يراها ضيف ولا يملأها قارئ شاشة. من يملأها ليس ضيفًا،
    // فيُردّ عليه كأنه نجح ولا يُكتب له شيء.
    if (str(body.hp, 60)) return json(res, 200, { ok: true, yes: 0, no: 0, quiet: true });

    const id = str(body.id, 40);
    if (!ID_PATTERN.test(id)) return bad(res, "bad_id", "رابط الصفحة غير صحيح.");

    const record = await findRecord(id);
    if (!record) return json(res, 404, { ok: false, error: "not_found" });
    if (!isLive(record)) return json(res, 410, { ok: false, error: "closed" });

    const occasion = OCCASION(record.data && record.data.occasion);
    if (!occasion.rsvp) return bad(res, "no_rsvp", "هذه الصفحة لا تطلب تأكيد حضور.");

    const name = str(body.name, RSVP_NAME_MAX);
    if (name.length < 2) return bad(res, "name", "اكتب اسمك حتى يعرفوك.");
    // لا تأكيد بلا جواب صريح: الطلب الفاضي ما يتحسبش «جاي».
    const rawAttending = str(body.attending, 6);
    if (rawAttending !== "yes" && rawAttending !== "no") return bad(res, "attending", "اختار: جاي أو مش هقدر.");
    const attending = rawAttending;
    const wanted = Number(body.guests);
    const guests = attending === "yes" ? Math.max(1, Math.min(10, Number.isFinite(wanted) ? Math.round(wanted) : 1)) : 0;
    const blessing = str(body.blessing, RSVP_NOTE_MAX);

    const before = await rsvpCounts(id);
    if (before.total >= RSVP_MAX) {
      return json(res, 429, { ok: false, error: "full", message: "القائمة وصلت حدّها. كلّم صاحب الدعوة." });
    }

    // نفس الاسم يعدّل تأكيده بدل ما يضيف واحدًا جديدًا.
    const existing = await findRsvpByName(id, name);
    if (existing) await removeRsvp(existing.pathname);
    await writeRsvp(
      id,
      { name, attending, guests, blessing, at: new Date().toISOString() },
      existing ? String(existing.pathname).split("-")[1].replace(/\.json$/, "") : ""
    );
    await queueNotice(id, { kind: "rsvp", name, attending, guests, blessing });
    return json(res, 200, { ok: true, ...(await rsvpCounts(id)) });
  } catch (error) {
    const code = (error && error.code) || "failed";
    console.error("[rsvp]", code, String((error && error.message) || error));
    return json(res, 502, { ok: false, error: code === "blob_sdk_missing" ? "storage_off" : "failed" });
  }
}
