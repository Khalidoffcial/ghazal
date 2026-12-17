// ==========================================================================
// صفحة الهدية: تُبنى في المتصفح من بيانات صفحة واحدة.
//
// يُستعمل هذا الملف في موضعين: صفحة المثال (بيانات ثابتة من data.js) وصفحة
// العميل (/p/معرّف، بيانات من /api/page). الشيء المعروض واحد، فلا تنحرف
// المعاينة عن الحقيقة.
// ==========================================================================

import { DEMO, OCCASION, TRACK } from "./data.js";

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

// توزيع الصور: أول صورة طويلة بعرض الصفحة، وما بعدها أزواجًا، وإن بقيت واحدة
// وحدها أخذت العرض كله حتى لا يبقى فراغ في الصف الأخير.
const shotClass = (index, count) => {
  if (count === 1) return "lv-shot--tall";
  if (index === 0) return "lv-shot--tall";
  const rest = count - 1;
  if (rest % 2 === 1 && index === count - 1) return "lv-shot--wide";
  return "";
};

const petalsHtml = (count) => {
  let out = "";
  for (let index = 0; index < count; index += 1) {
    const left = (index * 37) % 100;
    const drift = ((index * 53) % 90) - 45;
    const delay = ((index * 41) % 130) / 10;
    const duration = 13 + ((index * 29) % 11);
    const scale = 0.6 + ((index * 17) % 9) / 10;
    out += `<span class="lv-petal" style="left:${left}%;--lv-drift:${drift}px;animation-delay:${delay}s;animation-duration:${duration}s;transform:scale(${scale})"></span>`;
  }
  return out;
};

const gate = (title, note) =>
  `<div class="lv-gate"><h1>${esc(title)}</h1><p>${esc(note)}</p><a href="/">صفحة غزل</a></div>`;

export const mountGift = (container, payload, options = {}) => {
  const data = (payload && payload.data) || {};
  const photos = (payload && payload.photos) || [];
  const music = (payload && payload.music) || null;
  const preview = Boolean(options.preview);
  const occasion = OCCASION(data.occasion);
  const dateLine = arabicDate(data.eventDate);
  const track = music && music.kind === "track" ? TRACK(music.track) : null;

  const gallery = photos.length
    ? `<div class="lv-gallery">${photos
        .map(
          (src, index) =>
            `<figure class="lv-shot ${shotClass(index, photos.length)} lv-reveal" style="transition-delay:${
              index * 70
            }ms"><div class="lv-shot__frame"><img src="${esc(src)}" alt="" loading="lazy" decoding="async"></div></figure>`
        )
        .join("")}</div>`
    : "";

  // الدعوة: بطاقة المكان والزمن، وزر خريطة عادي. لا إطار من طرف ثالث.
  const venue = data.venue || "";
  const time = data.eventTime || "";
  const mapUrl = data.mapUrl || "";
  const details =
    venue || time || mapUrl
      ? `<section class="lv-details lv-reveal">
          ${venue ? `<p class="lv-details__venue">${esc(venue)}</p>` : ""}
          <div class="lv-details__row">
            ${dateLine ? `<div><span>التاريخ</span><b>${esc(dateLine)}</b></div>` : ""}
            ${time ? `<div><span>الوقت</span><b>${esc(time)}</b></div>` : ""}
          </div>
          ${
            mapUrl
              ? `<a class="lv-details__map" href="${esc(mapUrl)}" target="_blank" rel="noopener noreferrer nofollow">افتح الموقع على الخريطة</a>`
              : ""
          }
        </section>`
      : "";

  const invitation = data.layout === "invitation";
  const coverLine = String(occasion.line || "").replace(/\{to\}/g, data.to || "");
  const sign = occasion.sign || "من";
  const closing = occasion.closing || "";

  const musicButton =
    preview
      ? ""
      : music && music.kind === "link"
      ? `<a class="lv-audio" href="${esc(music.url)}" target="_blank" rel="noopener noreferrer nofollow"><span class="lv-audio__bars"><span></span><span></span><span></span><span></span></span>شغّل أغنيتكم</a>`
      : track
      ? `<button class="lv-audio" type="button" data-playing="false" aria-label="شغّل الموسيقى"><span class="lv-audio__bars"><span></span><span></span><span></span><span></span></span><span class="lv-audio__label">شغّل الموسيقى</span></button>`
      : "";

  container.innerHTML = `
    <div class="lv" data-theme="${esc(data.theme || "rose")}" data-layout="${invitation ? "invitation" : "letter"}" data-occasion="${esc(data.occasion || "love")}">
      <div class="lv-petals" aria-hidden="true">${petalsHtml(14)}</div>
      <div class="lv-motif" aria-hidden="true"></div>
      ${track ? `<audio src="${esc(track.file)}" loop preload="none"></audio>` : ""}
      <section class="lv-cover">
        <span class="lv-rule" aria-hidden="true"></span>
        <p class="lv-eyebrow">${esc(coverLine)}</p>
        <h1 class="lv-names">
          <span class="lv-names__one">${esc(data.from)}</span>
          <span class="lv-amp" aria-hidden="true"></span>
          <span class="lv-names__one">${esc(data.to)}</span>
        </h1>
        ${dateLine && !invitation ? `<p class="lv-cover__date">${esc(dateLine)}</p>` : ""}
        ${
          preview
            ? ""
            : `<button class="lv-open" type="button"><span class="lv-open__dot" aria-hidden="true"></span>افتح الرسالة</button>`
        }
        <span class="lv-rule" aria-hidden="true"></span>
      </section>
      <div class="lv-body" hidden>
        ${invitation ? details : ""}
        <article class="lv-letter lv-reveal">
          <span class="lv-letter__mark" aria-hidden="true">”</span>
          <p class="lv-message"></p>
          <p class="lv-sign">${esc(sign)} <strong>${esc(data.from)}</strong></p>
        </article>
        ${!invitation ? details : ""}
        ${gallery}
        <section class="lv-close lv-reveal">
          <span class="lv-rule" aria-hidden="true"></span>
          ${closing ? `<p class="lv-close__line">${esc(closing)}</p>` : ""}
          <p class="lv-close__to">من ${esc(data.from)} إلى ${esc(data.to)}</p>
          <span class="lv-heart" aria-hidden="true"></span>
          <p class="lv-foot">صُنعت على <a href="/">غزل</a></p>
        </section>
        ${musicButton}
      </div>
    </div>`;

  // النصّ يُكتب بـ textContent: الرسالة قد تحوي ما يشبه الوسوم، ولا شيء منها
  // يُفسَّر كـ HTML.
  container.querySelector(".lv-message").textContent = data.message || "";

  const cover = container.querySelector(".lv-cover");
  const body = container.querySelector(".lv-body");
  const openButton = container.querySelector(".lv-open");
  const audio = container.querySelector("audio");
  const musicButtonEl = container.querySelector(".lv-audio");

  const reveal = () => {
    const nodes = container.querySelectorAll(".lv-reveal");
    if (!("IntersectionObserver" in window)) {
      nodes.forEach((node) => node.setAttribute("data-shown", "true"));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.setAttribute("data-shown", "true");
            observer.unobserve(entry.target);
          }
        });
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 }
    );
    nodes.forEach((node) => observer.observe(node));
  };

  const setPlaying = (playing) => {
    if (!musicButtonEl || !track) return;
    musicButtonEl.setAttribute("data-playing", playing ? "true" : "false");
    const label = musicButtonEl.querySelector(".lv-audio__label");
    if (label) label.textContent = playing ? "الموسيقى" : "شغّل الموسيقى";
    musicButtonEl.setAttribute("aria-label", playing ? "أوقف الموسيقى" : "شغّل الموسيقى");
  };

  if (preview) {
    body.hidden = false;
    reveal();
    return;
  }

  // الشاشة مقفولة على الغلاف حتى تُفتح الرسالة: لا تمرير خلفها.
  const previousOverflow = document.body.style.overflow;
  document.body.style.overflow = "hidden";

  const open = () => {
    cover.classList.add("lv-cover--leaving");
    if (audio) {
      const attempt = audio.play();
      if (attempt && attempt.catch) {
        attempt.then(() => setPlaying(true)).catch(() => setPlaying(false));
      }
    }
    window.setTimeout(() => {
      cover.remove();
      body.hidden = false;
      document.body.style.overflow = previousOverflow;
      reveal();
    }, 780);
  };

  if (openButton) openButton.addEventListener("click", open, { once: true });

  if (musicButtonEl && track) {
    musicButtonEl.addEventListener("click", () => {
      if (!audio) return;
      if (audio.paused) {
        const attempt = audio.play();
        if (attempt && attempt.then) attempt.then(() => setPlaying(true)).catch(() => setPlaying(false));
      } else {
        audio.pause();
        setPlaying(false);
      }
    });
  }
};

// ------------------------------------------------------------------ التشغيل

const start = async () => {
  const container = document.getElementById("gift");
  if (!container) return;
  const mode = document.body.getAttribute("data-mode");

  if (mode === "demo") {
    mountGift(container, DEMO);
    return;
  }

  const match = /^\/p\/([A-Za-z0-9_-]{16,40})\/?$/.exec(window.location.pathname);
  if (!match) {
    container.innerHTML = gate("لا توجد صفحة بهذا الرابط", "الرابط قد يكون ناقصًا.");
    return;
  }
  try {
    const response = await fetch(`/api/page?id=${encodeURIComponent(match[1])}`, { cache: "no-store" });
    if (response.status === 410) {
      container.innerHTML = gate("انتهت هذه الصفحة", "الصفحات تبقى مفتوحة ستة أشهر، ثم تُقفل وتُحذف صورها.");
      return;
    }
    if (!response.ok) {
      container.innerHTML = gate("لا توجد صفحة بهذا الرابط", "الرابط قد يكون ناقصًا، أو أُغلق بطلب من صاحبه.");
      return;
    }
    mountGift(container, await response.json());
  } catch (error) {
    container.innerHTML = gate("تعذّر فتح الصفحة", "تحقّق من الاتصال وحاول مرة أخرى.");
  }
};

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
else start();
