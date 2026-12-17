// صفحة البيع: الطوابق تُرسم من data.js، وأزرار واتساب تُبنى من الرقم نفسه،
// والمعاينة داخل إطار الهاتف هي الصفحة الحقيقية لا صورة لها.

import { DEMO, TIERS, WHATSAPP_NUMBER, WHATSAPP_TEXT } from "./data.js";
import { mountGift } from "./gift.js";

const waLink = (text) => {
  const digits = String(WHATSAPP_NUMBER || "").replace(/\D/g, "");
  if (!digits) return "";
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
};

const base = waLink(WHATSAPP_TEXT);
document.querySelectorAll("[data-wa]").forEach((link) => {
  if (!base) return;
  link.href = base;
  link.hidden = false;
});

const tiersBox = document.getElementById("tiers");
if (tiersBox) {
  tiersBox.innerHTML = TIERS.map((tier, index) => {
    const pick = index === 1;
    const href = waLink(`${WHATSAPP_TEXT} — طابق ${tier.name}`) || base;
    return `
      <article class="lv-tier${pick ? " lv-tier--pick" : ""}">
        ${pick ? '<span class="lv-tier__flag">الأكثر طلبًا</span>' : ""}
        <h3 class="lv-tier__name">${tier.name}</h3>
        <p class="lv-tier__tag">${tier.tagline}</p>
        <p class="lv-tier__price"><b>${tier.price}</b><span>ج.م</span></p>
        <ul>${tier.bullets.map((bullet) => `<li>${bullet}</li>`).join("")}</ul>
        <div class="lv-tier__foot">
          ${
            href
              ? `<a class="lv-btn ${pick ? "" : "lv-btn--ghost"} lv-btn--mini" href="${href}" target="_blank" rel="noopener noreferrer">اطلب «${tier.name}»</a>`
              : ""
          }
        </div>
      </article>`;
  }).join("");
}

const preview = document.getElementById("phone-preview");
if (preview) {
  // الصفحة الحقيقية بمقاس هاتف 390×844 ثم تُصغَّر كلها بتحويل واحد، فيظهر
  // الغلاف كاملًا كما يراه من يستلمه، لا مقصوصًا.
  const stage = document.createElement("div");
  stage.className = "lv-phone__stage";
  preview.appendChild(stage);
  mountGift(stage, { ...DEMO, photos: [], music: null }, { preview: true });
}
