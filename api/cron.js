// مهمة التنظيف اليومية: تحذف كل صفحة انتهى أجلها، وكل بقايا صور بلا سجل.
//
// الوعد على الصفحة أن الصفحة تُقفل بعد ستة أشهر وتُحذف صورها، فلا بدّ من شيء
// ينفّذ الوعد بلا انتظار زائر. هذه المهمة هي ذلك الشيء: Vercel يستدعيها كل يوم
// (vercel.json)، ويمكن استدعاؤها يدويًا.
//
// الحماية: إن ضُبط CRON_SECRET في البيئة فلا بدّ من ترويسة Vercel نفسها.
// وإن لم يُضبط فالمهمة مفتوحة، ولا خطر في ذلك: لا تحذف إلا ما انتهى أجله أصلًا.
import { findRecord, ID_PATTERN, json, PREFIX, purge, storage } from "./_lib.js";

const authorised = (req) => {
  const secret = String(process.env.CRON_SECRET || "").trim();
  if (!secret) return true;
  const header = String((req.headers && req.headers.authorization) || "");
  return header === `Bearer ${secret}`;
};

export default async function handler(req, res) {
  try {
    if (req.method !== "GET" && req.method !== "POST") {
      res.setHeader("allow", "GET");
      return json(res, 405, { ok: false, error: "method" });
    }
    if (!authorised(req)) return json(res, 401, { ok: false, error: "auth" });

    const rows = await storage.list(PREFIX);
    const ids = new Set();
    for (const row of rows) {
      const match = /^pages\/([A-Za-z0-9_-]{16,40})\//.exec(row.pathname);
      if (match && ID_PATTERN.test(match[1])) ids.add(match[1]);
    }

    const now = Date.now();
    let scanned = 0;
    let removed = 0;
    for (const id of ids) {
      scanned += 1;
      const record = await findRecord(id);
      // سجل مفقود: بقايا صور لصفحة حُذفت. تُمسح هي الأخرى.
      if (!record || new Date(record.expiresAt).getTime() <= now) {
        await purge(id);
        removed += 1;
      }
    }

    return json(res, 200, { ok: true, scanned, removed, at: new Date().toISOString() });
  } catch (error) {
    const code = (error && error.code) || "failed";
    console.error("[cron]", code, String((error && error.message) || error));
    return json(res, 502, { ok: false, error: code === "blob_sdk_missing" ? "storage_off" : "failed" });
  }
}
