// صفحة البيع: الطوابق تُرسم من data.js، وأزرار واتساب تُبنى من الرقم نفسه،
// والمعاينة داخل إطار الهاتف هي الصفحة الحقيقية لا صورة لها.

import { DEMO, DEMO_PAGES, OCCASIONS, THEMES, TIERS, TRACKS, WHATSAPP_NUMBER, WHATSAPP_TEXT, demoUrl } from "./data.js";
import { mountGift } from "./gift.js";

const waLink = (text) => {
  const digits = String(WHATSAPP_NUMBER || "").replace(/\D/g, "");
  if (!digits) return "";
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
};

const base = waLink(WHATSAPP_TEXT);

// زر العروض: نفس رقم واتساب، ورسالة قصيرة تفتح المحادثة على السؤال.
const offersBase = waLink("عايز أعرف العروض اللي عندكم، وإيه اللي يناسب ميزانيتي");
document.querySelectorAll("[data-wa-offers]").forEach((link) => {
  if (!offersBase) return;
  link.href = offersBase;
  link.hidden = false;
});
document.querySelectorAll("[data-wa]").forEach((link) => {
  if (!base) return;
  link.href = base;
  link.hidden = false;
});

// المناسبات والمظاهر والمقاطع تُرسم من data.js نفسه الذي يبنيه الاستوديو، فلا
// يمكن أن تعد الصفحة بشيء لا يعرفه المنتج.
const fill = (id, html) => {
  const box = document.getElementById(id);
  if (box) box.innerHTML = html;
};

fill(
  "occasions",
  OCCASIONS.map((item) => `<span class="lv-chip lv-chip--flat">${item.label}</span>`).join("")
);

fill(
  "themes",
  THEMES.map(
    (theme) => `
      <span class="lv-sws__item">
        <i class="lv-sw" data-theme="${theme.id}" aria-hidden="true"></i>
        <b>${theme.label}</b>
      </span>`
  ).join("")
);

// دعوة فرح كمثال حيّ على الوضع الأول.
document.querySelectorAll("[data-invite-demo]").forEach((link) => {
  link.href = demoUrl("wedding");
  link.hidden = false;
});

// تهنئة فرح كمثال حيّ على الوضع التاني.
document.querySelectorAll("[data-congrats-demo]").forEach((link) => {
  if (!DEMO_PAGES.congrats) return;
  link.href = demoUrl("congrats");
  link.hidden = false;
});

// صفحة مقفولة كمثال حيّ على «تفتح في يوم».
document.querySelectorAll("[data-sealed-demo]").forEach((link) => {
  if (!DEMO_PAGES.sealed) return;
  link.href = demoUrl("sealed");
  link.hidden = false;
});

// صفحات المثال: لكل مناسبة صفحة حقيقية على الموقع، تُفتح زي أي صفحة عميل.
fill(
  "demos",
  OCCASIONS.map(
    (item) => `<a class="lv-demo-link" href="${demoUrl(item.id)}">
        <b>${item.label}</b>
        <span>افتح الصفحة</span>
      </a>`
  ).join("")
);

fill(
  "tracks",
  TRACKS.map((track) => `<span class="lv-chip lv-chip--flat">${track.title}</span>`).join("")
);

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
