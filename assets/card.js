// ==========================================================================
// بطاقة للطباعة: نفس تصميم الصفحة، لكن على ورق.
//
// تُفتح من الاستوديو بزرّ، وتُطبع من المتصفح (طباعة ← حفظ كـPDF) بمقاس A5.
// فيها الاسمان والتاريخ والمكان، وسطر من الرسالة، ورمز QR يفتح الصفحة نفسها.
// ==========================================================================

import { OCCASION } from "./data.js";
import { drawQr } from "./qr.js";

const esc = (value) =>
  String(value == null ? "" : value).replace(/[&<>"']/g, (character) => {
    if (character === "&") return "&amp;";
    if (character === "<") return "&lt;";
    if (character === ">") return "&gt;";
    if (character === '"') return "&quot;";
    return "&#39;";
  });

const arabicDate = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  try {
    return date.toLocaleDateString("ar-EG", { day: "numeric", month: "long", year: "numeric" });
  } catch (error) {
    return "";
  }
};

const start = async () => {
  const root = document.getElementById("card");
  const match = /^\/p\/([A-Za-z0-9_-]{16,40})\/card\/?$/.exec(window.location.pathname);
  if (!match) {
    root.innerHTML = '<p class="card-load">رابط البطاقة غير صحيح.</p>';
    return;
  }
  const previewKey = new URLSearchParams(window.location.search).get("preview") || "";
  let payload = null;
  try {
    const response = await fetch(
      `/api/page?id=${encodeURIComponent(match[1])}${previewKey ? `&preview=${encodeURIComponent(previewKey)}` : ""}`,
      { cache: "no-store" }
    );
    if (!response.ok) throw new Error("closed");
    payload = await response.json();
  } catch (error) {
    root.innerHTML = '<p class="card-load">الصفحة مش مفتوحة، فمفيش بطاقة تتطبع.</p>';
    return;
  }

  const data = payload.data || {};
  const occasion = OCCASION(data.occasion);
  const line = String(occasion.line || "").replace(/\{to\}/g, data.to || "");
  const dateLine = arabicDate(data.eventDate);
  const pageUrl = `${window.location.origin}/p/${match[1]}`;
  const message = String(data.message || "").split(/\n+/).filter(Boolean)[0] || "";

  root.innerHTML = `
    <article class="card" data-theme="${esc(data.theme || "rose")}">
      <span class="card__rule" aria-hidden="true"></span>
      <p class="card__eyebrow">${esc(line)}</p>
      <h1 class="card__names">${esc(data.from)} <span aria-hidden="true">✦</span> ${esc(data.to)}</h1>
      ${message ? `<p class="card__line">${esc(message.slice(0, 120))}</p>` : ""}
      <div class="card__meta">
        ${data.venue ? `<p>${esc(data.venue)}</p>` : ""}
        ${dateLine ? `<p>${esc(dateLine)}${data.eventTime ? ` — ${esc(data.eventTime)}` : ""}</p>` : ""}
      </div>
      <div class="card__qr"><canvas id="card-qr"></canvas><p>امسح الرمز تفتح الصفحة</p></div>
      <span class="card__rule" aria-hidden="true"></span>
    </article>
    <div class="card__actions no-print">
      <button class="card__btn" type="button" id="card-print">اطبع أو احفظ PDF</button>
      <span class="card__hint">مقاس A5. من نافذة الطباعة اختار «حفظ كـPDF».</span>
    </div>`;

  try {
    drawQr(root.querySelector("#card-qr"), pageUrl, { size: 420, quiet: 3, dark: "#1d1418", light: "#ffffff" });
  } catch (error) {
    root.querySelector(".card__qr").hidden = true;
  }
  root.querySelector("#card-print").addEventListener("click", () => window.print());
  document.title = `${data.from} و${data.to} — بطاقة`;
};

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
else start();
