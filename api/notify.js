// إرسال إشعارات الصفحة إلى بريد صاحبها.
//
// المصدر: مزوّد بريد عبر HTTP. المفتاح من البيئة (RESEND_API_KEY أو
// GHAZAL_MAIL_KEY)، والمرسل من GHAZAL_MAIL_FROM. بلا مفتاح لا نرسل ولا ندّعي
// الإرسال: الإشعارات تبقى في المخزن، والردّ يقول «المزوّد غير مضبوط».
//
// واتساب غير موجود هنا بقصد: إرسال رسائل واتساب آليًا يحتاج WhatsApp Business
// API وحسابًا تجاريًا معتمدًا ورقمًا مخصّصًا، وليس هذا ما يفعله هذا الملف.
import { configured, json, readNotices, storage, PREFIX, ID_PATTERN, str } from "./_lib.js";

const provider = () => {
  const key = String(process.env.RESEND_API_KEY || process.env.GHAZAL_MAIL_KEY || "").trim();
  const from = String(process.env.GHAZAL_MAIL_FROM || "Ghazal <onboarding@resend.dev>").trim();
  return { key, from };
};

const escapeHtml = (value) =>
  String(value == null ? "" : value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const sendOne = async ({ key, from, to, subject, html }) => {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ from, to: [to], subject, html }),
  });
  return response.ok;
};

const notifyPage = async (id) => {
  const record = await (async () => {
    const file = await storage.get(`${PREFIX}${id}/record.json`);
    if (!file) return null;
    try {
      return JSON.parse(file.bytes.toString("utf8"));
    } catch (error) {
      return null;
    }
  })();
  if (!record) return { id, sent: 0, pending: 0 };
  const notices = await readNotices(id);
  if (!notices.length) return { id, sent: 0, pending: 0 };
  const to = String(record.notifyEmail || "").trim();
  const { key, from } = provider();
  if (!to || !key) return { id, sent: 0, pending: notices.length, reason: !to ? "no_address" : "provider_missing" };

  let sent = 0;
  for (const notice of notices) {
    const lines =
      notice.kind === "rsvp"
        ? [
            `<b>${escapeHtml(notice.name || "ضيف")}</b> ${notice.attending === "yes" ? "أكّد حضوره" : "اعتذر"}`,
            notice.guests > 1 ? `عدد الأشخاص: ${Number(notice.guests)}` : "",
            notice.blessing ? `بركة: ${escapeHtml(notice.blessing)}` : "",
          ]
        : [`<b>${escapeHtml(notice.name || "ضيف")}</b> رفع صورة تنتظر موافقتك`];
    const html = `<div dir="rtl" style="font-family:system-ui,sans-serif;line-height:1.8">
      <p>صفحة ${escapeHtml(record.data && record.data.to)} — ${escapeHtml(record.data && record.data.from)}</p>
      <p>${lines.filter(Boolean).join("<br>")}</p>
      <p><a href="https://ghazal-hub.vercel.app/admin">افتح الاستوديو</a></p>
    </div>`;
    const ok = await sendOne({ key, from, to, subject: "غزل — جديد على صفحتك", html });
    if (!ok) break;
    await storage.remove([notice.pathname]);
    sent += 1;
  }
  return { id, sent, pending: notices.length - sent };
};

export default async function handler(req, res) {
  try {
    if (!configured()) return json(res, 503, { ok: false, error: "storage_off" });
    const query = req.query || {};
    const one = str(query.id, 40);
    if (one) {
      if (!ID_PATTERN.test(one)) return json(res, 400, { ok: false, error: "bad_id" });
      const result = await notifyPage(one);
      return json(res, 200, { ok: true, ...result, provider: Boolean(provider().key) });
    }
    const rows = await storage.list(PREFIX);
    const ids = new Set();
    for (const row of rows) {
      const match = /^pages\/([A-Za-z0-9_-]{16,40})\//.exec(row.pathname);
      if (match) ids.add(match[1]);
    }
    let sent = 0;
    let pending = 0;
    for (const id of ids) {
      const result = await notifyPage(id);
      sent += result.sent;
      pending += result.pending;
    }
    return json(res, 200, { ok: true, pages: ids.size, sent, pending, provider: Boolean(provider().key) });
  } catch (error) {
    const code = (error && error.code) || "failed";
    console.error("[notify]", code, String((error && error.message) || error));
    return json(res, 502, { ok: false, error: code === "blob_sdk_missing" ? "storage_off" : "failed" });
  }
}
