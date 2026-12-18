// ==========================================================================
// صفحة الهدية: تُبنى في المتصفح من بيانات صفحة واحدة.
//
// يُستعمل هذا الملف في موضعين: صفحة المثال (بيانات ثابتة من data.js) وصفحة
// العميل (/p/معرّف، بيانات من /api/page). الشيء المعروض واحد، فلا تنحرف
// المعاينة عن الحقيقة.
//
// الحركة هنا ليست زينة: كل ما يتحرّك يتحرّك بـ transform أو opacity وحده،
// وحلقة رسم واحدة على التمرير، ومراقب تقاطع واحد. ومن يطلب تقليل الحركة في
// نظامه يحصل على الصفحة كاملة بلا حركة.
// ==========================================================================

import { DEMO, OCCASION, TRACK } from "./data.js";
import { mountShare } from "./share.js";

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

// أرقام عربية كما يكتبها القارئ العربي، بخانتين.
const pad = (value) => {
  const text = String(Math.max(0, Math.floor(value))).padStart(2, "0");
  try {
    return text.replace(/[0-9]/g, (digit) => "٠١٢٣٤٥٦٧٨٩"[Number(digit)]);
  } catch (error) {
    return text;
  }
};

const reducedMotion = () =>
  typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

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

// ملف المقطع المبني عندنا، من معرّفه في data.js.
const musicKindFile = (music) => {
  if (!music) return "";
  if (music.kind === "track") {
    const found = TRACK(music.track);
    return found ? found.file : "";
  }
  return "";
};

// تصغير صورة الضيف قبل رفعها: الهاتف ينتج صورًا أكبر من الحدّ، والحدّ على
// الخادم. هذا لا يغني عن التحقق هناك، لكنه يجعل الرفع ينجح من أول مرة.
const shrinkImage = (file, { max = 1280, quality = 0.82 } = {}) =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const width = image.naturalWidth || image.width;
      const height = image.naturalHeight || image.height;
      const scale = Math.min(1, max / Math.max(width, height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const context = canvas.getContext("2d");
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", quality));
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("image"));
    };
    image.src = url;
  });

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
  const pageId = String((payload && payload.id) || "");
  const calm = reducedMotion();

  // تأكيد الحضور للدعوات وحدها، ولا يظهر في المعاينة لأن المعاينة بلا صفحة.
  const wantsRsvp = Boolean(payload && payload.rsvp) && !preview;

  const guestShots = (payload && payload.guestPhotos) || [];
  const allPhotos = [...photos, ...guestShots];
  const gallery = allPhotos.length
    ? `<div class="lv-gallery">${allPhotos
        .map(
          (src, index) =>
            `<figure class="lv-shot ${shotClass(index, allPhotos.length)} lv-reveal"><div class="lv-shot__frame"><img src="${esc(
              src
            )}" alt="" loading="lazy" decoding="async" data-photo="${index}"></div></figure>`
        )
        .join("")}</div>`
    : "";

  // الدعوة: بطاقة المكان والزمن، وزر خريطة عادي. لا إطار من طرف ثالث.
  const venue = data.venue || "";
  const time = data.eventTime || "";
  const mapUrl = data.mapUrl || "";
  const details =
    venue || time || mapUrl || dateLine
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

  // العدّاد: يظهر فقط إذا كان الموعد في المستقبل. يوم المناسبة نفسه يقول
  // «النهاردة» بدل أصفار تتحرّك بلا معنى.
  let countdown = "";
  if (data.eventDate) {
    const target = new Date(`${data.eventDate}T20:00:00`);
    if (!Number.isNaN(target.getTime())) {
      const left = target.getTime() - Date.now();
      if (left > 0) {
        countdown = `<section class="lv-count lv-reveal" data-target="${target.toISOString()}" aria-live="off">
            <p class="lv-count__label">باقي على الفرح</p>
            <div class="lv-count__row">
              <div><b data-unit="d">٠٠</b><span>يوم</span></div>
              <div><b data-unit="h">٠٠</b><span>ساعة</span></div>
              <div><b data-unit="m">٠٠</b><span>دقيقة</span></div>
              <div><b data-unit="s">٠٠</b><span>ثانية</span></div>
            </div>
          </section>`;
      } else if (left > -36 * 3600 * 1000) {
        countdown = `<section class="lv-count lv-reveal"><p class="lv-count__label">النهاردة ♥</p></section>`;
      }
    }
  }

  // الألبوم اختيار في الصفحة: لو مقفول، مايظهرش أي واجهة رفع للضيف.
  const albumOpen = !preview && pageId && payload.guestAlbum !== false;
  const albumCard = albumOpen
      ? `<section class="lv-album lv-reveal" id="lv-album">
          <p class="lv-album__label">ألبوم الصور</p>
          <p class="lv-album__q">عندك صورة من الفرح؟ ضيفها.</p>
          <label class="lv-album__pick">
            <input type="file" accept="image/jpeg,image/png,image/webp" id="lv-album-file">
            <span>اختار صورة من جهازك</span>
          </label>
          <p class="lv-album__note" role="status"></p>
          <p class="lv-album__hint">${
            payload.reviewGuestPhotos === false
              ? "صورتك بتظهر في الألبوم على طول."
              : "الصورة بتظهر بعد ما صاحب الصفحة يوافق عليها."
          }</p>
        </section>`
      : "";

  // لوحة التهنئة: كلمات الناس، لا عدّ حضور. كارت لكل واحد، والاسم فوق الكلمة.
  const blessings = Array.isArray(payload && payload.blessings) ? payload.blessings : [];
  const wallMode = (payload && payload.blessingsMode) || "off";
  const wallOpen = wallMode !== "off" && !preview;
  const wallCards = blessings
    .map(
      (item) => `<figure class="lv-wish">
        <blockquote class="lv-wish__text">${esc(item.text)}</blockquote>
        <figcaption class="lv-wish__name">${esc(item.name)}</figcaption>
      </figure>`
    )
    .join("");

  const wallCard = wallOpen
    ? `<section class="lv-wall lv-reveal" id="lv-wall">
        <p class="lv-wall__label">كلمات الناس</p>
        <h2 class="lv-wall__title">تهاني الضيوف</h2>
        <p class="lv-wall__count" id="lv-wall-count">${blessings.length ? `${blessings.length} كلمة` : "لسه مفيش كلام، كن أول واحد."}</p>
        <div class="lv-wishes" id="lv-wishes">${wallCards}</div>
        <form class="lv-wish-form" id="lv-wish-form">
          <input class="lv-wish-form__name" id="lv-wish-name" name="name" maxlength="40" placeholder="اسمك" autocomplete="name" />
          <textarea class="lv-wish-form__text" id="lv-wish-text" name="text" maxlength="200" rows="3" placeholder="اكتب تهنئتك في سطرين"></textarea>
          <button class="lv-btn lv-wish-form__send" type="submit" id="lv-wish-send">ابعتها</button>
          <p class="lv-wish-form__note" id="lv-wish-note" role="status"></p>
        </form>
      </section>`
    : "";

  const rsvpCard = wantsRsvp
    ? `<section class="lv-rsvp lv-reveal" id="lv-rsvp">
        <p class="lv-rsvp__eyebrow">تأكيد الحضور</p>
        <h2 class="lv-rsvp__q">هتيجي تحتفل معانا؟</h2>
        <div class="lv-rsvp__choices" role="group" aria-label="هتيجي؟">
          <button type="button" class="lv-choice" data-attend="yes" aria-pressed="true">جاي ♥</button>
          <button type="button" class="lv-choice" data-attend="no" aria-pressed="false">مش هقدر</button>
        </div>
        <form class="lv-rsvp__form" novalidate>
          <label class="lv-ask">
            <span>اسمك</span>
            <input name="name" type="text" maxlength="40" autocomplete="name" enterkeyhint="next" required>
          </label>
          <label class="lv-ask lv-ask--guests">
            <span>عدد الأشخاص</span>
            <select name="guests">
              <option value="1">أنا لوحدي</option>
              <option value="2">٢</option>
              <option value="3">٣</option>
              <option value="4">٤</option>
              <option value="5">٥</option>
            </select>
          </label>
          <label class="lv-ask">
            <span>بركة للعروسين <i>(اختياري)</i></span>
            <textarea name="blessing" rows="2" maxlength="300" placeholder="ربنا يتمم بخير…"></textarea>
          </label>
          <input class="lv-hp" name="hp" type="text" tabindex="-1" autocomplete="off" aria-hidden="true">
          <button class="lv-rsvp__send" type="submit">أكّد الحضور</button>
          <p class="lv-rsvp__note" role="status"></p>
        </form>
        <p class="lv-rsvp__count" data-count hidden></p>
      </section>`
    : "";

  const invitation = data.layout === "invitation";
  const coverLine = String(occasion.line || "").replace(/\{to\}/g, data.to || "");
  const sign = occasion.sign || "من";
  const closing = occasion.closing || "";

  // ---------------------------------------------------------------- الموسيقى
  //
  // مصدران للصفحات الجديدة: مقطع من عندنا، أو ملف يرفعه العميل.
  // SoundCloud بقي هنا للصفحات القديمة وحدها: صفحات أُنشئت قبل القرار، ولا
  // يمكن إنشاء واحدة جديدة به. (يوتيوب وSpotify أُخرجا تمامًا.)
  const kind = music ? music.kind : "none";
  const FALLBACK = TRACK("whisper") ? TRACK("whisper").file : "";
  const trackFile = musicKindFile(music);
  // صفحة SoundCloud تحمل معها مقطعًا من عندنا جاهزًا: لو الرابط تعذّر أو لم
  // يكن مقطعًا صالحًا، تعزف الصفحة هذا بدل أن تبقى صامتة.
  const audioSrc =
    kind === "upload"
      ? `/api/page?audio=${encodeURIComponent(music.path || "")}`
      : kind === "soundcloud"
      ? FALLBACK
      : trackFile;
  const card =
    kind === "soundcloud"
      ? `<section class="lv-song lv-reveal">
          <p class="lv-song__label">أغنيتكم على SoundCloud</p>
          <iframe class="lv-song__sc" title="SoundCloud" width="100%" height="166" scrolling="no" frameborder="no" allow="autoplay"
            src="https://w.soundcloud.com/player/?url=${encodeURIComponent(music.url || "")}&color=%23e6c79c&auto_play=false&hide_related=true&show_comments=false&show_user=false&show_reposts=false&visual=false&api=1"></iframe>
        </section>`
      : "";

  const musicButton =
    preview || kind === "none"
      ? ""
      : kind === "link"
      ? `<a class="lv-audio" href="${esc(music.url || "")}" target="_blank" rel="noopener noreferrer nofollow"><span class="lv-audio__bars"><span></span><span></span><span></span><span></span></span><span class="lv-audio__label">افتح الأغنية</span></a>`
      : `<button class="lv-audio" type="button" data-playing="false" aria-label="شغّل الموسيقى"><span class="lv-audio__bars"><span></span><span></span><span></span><span></span></span><span class="lv-audio__label">شغّل الموسيقى</span></button>`;

  // رسالة صوتية من صاحب الصفحة: أول حاجة في الصفحة بعد الفتح، وليها مشغّلها
  // الخاص. مش خلفية ولا مزيكا — دي رسالته هو.
  const voice = payload && payload.voice;
  const voiceCard =
    voice && voice.url && !preview
      ? `<section class="lv-voice lv-reveal" id="lv-voice">
          <p class="lv-voice__label">رسالة صوتية من ${esc(data.from)}</p>
          <button class="lv-voice__btn" type="button" id="lv-voice-btn" aria-label="شغّل الرسالة الصوتية">
            <span class="lv-voice__icon" aria-hidden="true"></span>
            <span class="lv-voice__text" id="lv-voice-text">اسمع الرسالة</span>
          </button>
          <p class="lv-voice__hint">دي مش الموسيقى، دي صوته هو.</p>
          <audio id="lv-voice-audio" src="${esc(voice.url)}" preload="none"></audio>
        </section>`
      : "";

  container.innerHTML = `
    <div class="lv" data-theme="${esc(data.theme || "rose")}" data-layout="${invitation ? "invitation" : "letter"}" data-occasion="${esc(data.occasion || "love")}">
      <div class="lv-progress" aria-hidden="true"><span></span></div>
      <div class="lv-petals" aria-hidden="true">${petalsHtml(calm ? 0 : 14)}</div>
      <div class="lv-motif" aria-hidden="true"></div>
      ${audioSrc && !preview ? `<audio src="${esc(audioSrc)}" data-fallback="${esc(FALLBACK)}" loop preload="none"></audio>` : ""}
      <section class="lv-cover">
        <span class="lv-rule" aria-hidden="true"></span>
        <p class="lv-eyebrow">${esc(coverLine)}</p>
        <h1 class="lv-names">
          <span class="lv-names__one">${esc(data.from)}</span>
          <span class="lv-amp" aria-hidden="true"></span>
          <span class="lv-names__one">${esc(data.to)}</span>
        </h1>
        ${
          data.grade
            ? `<p class="lv-grade"><span class="lv-grade__star" aria-hidden="true">✦</span><b>${esc(
                data.grade
              )}</b><span class="lv-grade__star" aria-hidden="true">✦</span></p>`
            : ""
        }
        ${dateLine && !invitation ? `<p class="lv-cover__date">${esc(dateLine)}</p>` : ""}
        ${
          preview
            ? ""
            : `<button class="lv-open" type="button"><span class="lv-open__dot" aria-hidden="true"></span>افتح الرسالة</button>`
        }
        <span class="lv-rule" aria-hidden="true"></span>
      </section>
      <div class="lv-body" hidden>
        ${voiceCard}
        ${invitation ? details : ""}
        <article class="lv-letter lv-reveal">
          <span class="lv-letter__mark" aria-hidden="true">”</span>
          <div class="lv-message"></div>
          <p class="lv-sign">${esc(sign)} <strong>${esc(data.from)}</strong></p>
        </article>
        ${!invitation ? details : ""}
        ${countdown}
        ${gallery}
        ${card}
        ${rsvpCard}
        ${albumCard}
        ${wallCard}
        <section class="lv-close lv-reveal">
          <span class="lv-rule" aria-hidden="true"></span>
          ${closing ? `<p class="lv-close__line">${esc(closing)}</p>` : ""}
          <p class="lv-close__to">من ${esc(data.from)} إلى ${esc(data.to)}</p>
          <span class="lv-heart" aria-hidden="true"></span>
        </section>
        ${preview ? "" : '<div class="lv-share-mount"></div>'}
        ${musicButton}
        <div class="lv-scroll-cue" aria-hidden="true"><span></span></div>
      </div>
    </div>`;

  // الرسالة فقرة فقرة: كل فقرة تظهر وحدها مع التمرير، فيُقرأ النص بإيقاعه لا
  // دفعة واحدة. النصّ يُكتب بـ textContent، فلا يُفسَّر منه وسم.
  const messageBox = container.querySelector(".lv-message");
  const paragraphs = String(data.message || "")
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
  paragraphs.forEach((line) => {
    const node = document.createElement("p");
    node.className = "lv-para lv-reveal";
    node.textContent = line;
    messageBox.appendChild(node);
  });

  // ------------------------------------------------------------ الكتابة الحيّة
  // الرسالة تُكتب حرفًا حرفًا حيث تكون الرسالة هي الموضوع: الرسائل والمعايدات
  // والنجاح. ولا في الدعوات: الضيف في دعوة يقرأ بسرعة. والنص كامل محجوز في
  // مكانه من أول لحظة، فلا يقفز التنسيق مع كل حرف.
  const typesItself = !preview && !calm && !invitation && paragraphs.length > 0;
  if (typesItself) {
    const items = Array.from(messageBox.querySelectorAll(".lv-para")).map((node) => {
      const text = node.textContent;
      node.textContent = "";
      node.classList.add("lv-para--type");
      const ghost = document.createElement("span");
      ghost.className = "lv-para__ghost";
      ghost.textContent = text;
      const live = document.createElement("span");
      live.className = "lv-para__live";
      node.append(ghost, live);
      return { live, text };
    });

    const caret = document.createElement("i");
    caret.className = "lv-caret";
    caret.setAttribute("aria-hidden", "true");

    let index = 0;
    let position = 0;
    let carry = 0;
    let last = 0;
    let done = false;
    let started = false;
    const SPEED = 24;

    const finish = () => {
      if (done) return;
      done = true;
      caret.remove();
      items.forEach((item) => {
        item.live.textContent = item.text;
      });
    };

    const step = (now) => {
      if (done) return;
      if (!last) last = now;
      carry += now - last;
      last = now;
      while (carry >= SPEED && index < items.length) {
        carry -= SPEED;
        const item = items[index];
        position += 1;
        item.live.textContent = item.text.slice(0, position);
        if (index === 0 || item.live.querySelector(".lv-caret") !== caret) item.live.appendChild(caret);
        if (position >= item.text.length) {
          index += 1;
          position = 0;
        }
      }
      if (index < items.length) requestAnimationFrame(step);
      else finish();
    };

    const start = () => {
      if (started) return;
      started = true;
      items[0].live.appendChild(caret);
      requestAnimationFrame(step);
    };

    // اللمس يخلّص الرسالة كلها: محدش يستنى نص مكتوب.
    messageBox.addEventListener("click", finish);
    messageBox.addEventListener("touchstart", finish, { passive: true });

    if ("IntersectionObserver" in window) {
      const watcher = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            watcher.disconnect();
            start();
          }
        },
        { threshold: 0.35 }
      );
      watcher.observe(messageBox);
    } else {
      start();
    }
  }

  const body = container.querySelector(".lv-body");
  const cover = container.querySelector(".lv-cover");
  const openButton = container.querySelector(".lv-open");
  const audio = container.querySelector("audio");
  const musicButtonEl = container.querySelector(".lv-audio");
  const bar = container.querySelector(".lv-progress span");

  // ---------------------------------------------------------------- الظهور
  const reveal = () => {
    const nodes = Array.from(container.querySelectorAll(".lv-reveal"));
    nodes.forEach((node, index) => {
      if (!node.style.getPropertyValue("--lv-i")) node.style.setProperty("--lv-i", String(index % 6));
    });
    if (calm || !("IntersectionObserver" in window)) {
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
      { rootMargin: "0px 0px -10% 0px", threshold: 0.08 }
    );
    nodes.forEach((node) => observer.observe(node));
  };

  // ------------------------------------------------------- التمرير والعمق
  // حلقة واحدة: شريط تقدّم، وإزاحة خفيفة للصور. لا شيء يُحسب في مستمع التمرير
  // نفسه، ولا شيء يُقرأ من التنسيق داخل الحلقة.
  const shots = Array.from(container.querySelectorAll(".lv-shot__frame"));
  const cue = container.querySelector(".lv-scroll-cue");
  let queued = false;

  const frame = () => {
    queued = false;
    const doc = document.documentElement;
    const height = doc.scrollHeight - window.innerHeight;
    const progress = height > 0 ? Math.min(1, Math.max(0, window.scrollY / height)) : 0;
    if (bar) bar.style.transform = `scaleX(${progress})`;
    if (cue) cue.setAttribute("data-hidden", progress > 0.02 ? "true" : "false");
    if (calm) return;
    const middle = window.innerHeight / 2;
    shots.forEach((shot) => {
      const rect = shot.getBoundingClientRect();
      if (rect.bottom < -80 || rect.top > window.innerHeight + 80) return;
      const offset = Math.max(-16, Math.min(16, (rect.top + rect.height / 2 - middle) * -0.05));
      const image = shot.firstElementChild;
      if (image) image.style.transform = `translate3d(0, ${offset.toFixed(2)}px, 0) scale(1.08)`;
    });
  };

  const onScroll = () => {
    if (queued) return;
    queued = true;
    window.requestAnimationFrame(frame);
  };

  // ---------------------------------------------------------------- العدّاد
  const counter = container.querySelector(".lv-count[data-target]");
  let ticker = 0;
  if (counter) {
    const target = new Date(counter.getAttribute("data-target")).getTime();
    const units = {
      d: counter.querySelector('[data-unit="d"]'),
      h: counter.querySelector('[data-unit="h"]'),
      m: counter.querySelector('[data-unit="m"]'),
      s: counter.querySelector('[data-unit="s"]'),
    };
    const tick = () => {
      const left = Math.max(0, target - Date.now());
      const total = Math.floor(left / 1000);
      if (units.d) units.d.textContent = pad(total / 86400);
      if (units.h) units.h.textContent = pad((total % 86400) / 3600);
      if (units.m) units.m.textContent = pad((total % 3600) / 60);
      if (units.s) units.s.textContent = pad(total % 60);
      if (left <= 0) window.clearInterval(ticker);
    };
    tick();
    ticker = window.setInterval(tick, 1000);
  }

  // ------------------------------------------------------------- تأكيد الحضور
  const rsvpSection = container.querySelector("#lv-rsvp");
  if (rsvpSection && !preview) {
    const form = rsvpSection.querySelector("form");
    const note = rsvpSection.querySelector(".lv-rsvp__note");
    const countLine = rsvpSection.querySelector("[data-count]");
    const guestsField = rsvpSection.querySelector(".lv-ask--guests");
    const sendButton = rsvpSection.querySelector(".lv-rsvp__send");
    let attending = "yes";

    const setCount = (counts) => {
      if (!counts || !countLine) return;
      const total = Number(counts.yes || 0);
      countLine.hidden = total === 0;
      if (total === 0) return;
      countLine.textContent =
        total === 1 ? "شخص واحد أكّد حضوره" : `${pad(total)} أشخاص أكّدوا حضورهم`;
    };

    fetch(`/api/rsvp?id=${encodeURIComponent(pageId)}`, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((counts) => setCount(counts))
      .catch(() => {});

    rsvpSection.querySelectorAll(".lv-choice").forEach((button) => {
      button.addEventListener("click", () => {
        attending = button.getAttribute("data-attend") || "yes";
        rsvpSection.querySelectorAll(".lv-choice").forEach((other) => {
          other.setAttribute("aria-pressed", other === button ? "true" : "false");
        });
        if (guestsField) guestsField.hidden = attending !== "yes";
        if (sendButton) sendButton.textContent = attending === "yes" ? "أكّد الحضور" : "ابعت الاعتذار";
      });
    });

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const nameInput = form.querySelector('[name="name"]');
      const name = String((nameInput && nameInput.value) || "").trim();
      if (name.length < 2) {
        note.textContent = "اكتب اسمك الأول على الأقل.";
        note.setAttribute("data-tone", "warn");
        if (nameInput) nameInput.focus();
        return;
      }
      sendButton.disabled = true;
      note.textContent = "بنبعت…";
      note.removeAttribute("data-tone");
      try {
        const response = await fetch("/api/rsvp", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            id: pageId,
            name,
            attending,
            guests: Number(form.querySelector('[name="guests"]').value) || 1,
            blessing: String(form.querySelector('[name="blessing"]').value || ""),
            hp: String(form.querySelector('[name="hp"]').value || ""),
          }),
        });
        const result = await response.json().catch(() => null);
        if (!response.ok || !result || !result.ok) {
          note.textContent = (result && result.message) || "مقدرناش نسجّل. جرّب تاني.";
          note.setAttribute("data-tone", "warn");
          sendButton.disabled = false;
          return;
        }
        setCount(result);
        rsvpSection.setAttribute("data-done", "true");
        form.innerHTML = `<p class="lv-rsvp__thanks">${
          attending === "yes" ? "وصلنا ♥ نستناك." : "وصلنا. هنقولهم إنك مش هتقدر."
        }</p>`;
        note.textContent = "";
      } catch (error) {
        note.textContent = "الشبكة قطعت. جرّب تاني.";
        note.setAttribute("data-tone", "warn");
        sendButton.disabled = false;
      }
    });
  }

  // ------------------------------------------------------------ صور الضيوف
  const albumInput = container.querySelector("#lv-album-file");
  if (albumInput && pageId) {
    const note = container.querySelector(".lv-album__note");
    albumInput.addEventListener("change", async (event) => {
      const file = event.target.files && event.target.files[0];
      if (!file || !note) return;
      event.target.value = "";
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
        note.textContent = "الصور بس: JPG أو PNG أو WebP.";
        return;
      }
      note.textContent = "بنرفع…";
      try {
        const dataUrl = await shrinkImage(file);
        const response = await fetch("/api/guest-photo", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ id: pageId, dataUrl }),
        });
        const result = await response.json().catch(() => null);
        if (!response.ok || !result || !result.ok) {
          note.textContent = (result && result.message) || "مقدرناش نرفع. جرّب صورة أصغر.";
          return;
        }
        note.textContent = result.message || "وصلت الصورة.";
        // صورتك ظهرت خلاص: تُضاف هنا بلا إعادة تحميل.
        if (result.live && result.src) {
          allPhotos.push(result.src);
          let gallery = container.querySelector(".lv-gallery");
          if (!gallery) {
            gallery = document.createElement("div");
            gallery.className = "lv-gallery";
            const anchor = container.querySelector("#lv-album");
            if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(gallery, anchor);
            else container.appendChild(gallery);
          }
          const figure = document.createElement("figure");
          figure.className = "lv-shot lv-shot--wide lv-reveal";
          figure.innerHTML = `<div class="lv-shot__frame"><img src="${result.src}" alt="" loading="lazy" data-photo="${
            allPhotos.length - 1
          }"></div>`;
          gallery.appendChild(figure);
        }
      } catch (error) {
        note.textContent = "مقدرناش نقرا الصورة. جرّب واحدة تانية.";
      }
    });
  }

  // ----------------------------------------------------------------- الصور
  // المشاركة: زرّ واحد يفتح ورقة المشاركة الأصلية، وصورتان من تصميم الصفحة.
  const shareMount = container.querySelector(".lv-share-mount");
  if (shareMount && pageId && !preview) {
    const occasionInfo = OCCASION(data.occasion);
    mountShare(shareMount, {
      page: {
        url: `${location.origin}/p/${pageId}`,
        title: `${data.from} و${data.to} — غزل`,
        shareText: `${occasionInfo.label} من ${data.from} لـ${data.to}`,
        names: `${data.from} و${data.to}`,
        occasion: occasionInfo.label,
        dateLine: data.grade || dateLine,
        photo: allPhotos[0] || "",
      },
      node: container.querySelector(".lv"),
    });
  }

  const photoNodes = Array.from(container.querySelectorAll("[data-photo]"));
  let lightbox = null;
  const closeBox = () => {
    if (!lightbox) return;
    lightbox.remove();
    lightbox = null;
    document.body.style.overflow = "";
  };
  const openBox = (index) => {
    closeBox();
    const src = allPhotos[index];
    if (!src) return;
    lightbox = document.createElement("div");
    lightbox.className = "lv-box";
    lightbox.setAttribute("role", "dialog");
    lightbox.setAttribute("aria-label", "صورة");
    lightbox.innerHTML = `<img alt=""><button class="lv-box__close" type="button" aria-label="إغلاق">✕</button>${
      allPhotos.length > 1
        ? `<button class="lv-box__nav lv-box__nav--prev" type="button" aria-label="السابقة">‹</button><button class="lv-box__nav lv-box__nav--next" type="button" aria-label="التالية">›</button>`
        : ""
    }`;
    lightbox.querySelector("img").src = src;
    let current = index;
    const show = (next) => {
      current = (next + allPhotos.length) % allPhotos.length;
      lightbox.querySelector("img").src = photos[current];
    };
    lightbox.querySelector(".lv-box__close").addEventListener("click", closeBox);
    lightbox.addEventListener("click", (event) => {
      if (event.target === lightbox) closeBox();
    });
    const prev = lightbox.querySelector(".lv-box__nav--prev");
    const next = lightbox.querySelector(".lv-box__nav--next");
    if (prev) prev.addEventListener("click", () => show(current - 1));
    if (next) next.addEventListener("click", () => show(current + 1));
    document.body.appendChild(lightbox);
    document.body.style.overflow = "hidden";
  };
  photoNodes.forEach((node) => {
    node.addEventListener("click", () => openBox(Number(node.getAttribute("data-photo")) || 0));
  });
  window.addEventListener("keydown", (event) => {
    if (!lightbox) return;
    if (event.key === "Escape") closeBox();
  });

  // ---------------------------------------------------------------- الموسيقى
  const scFrame = container.querySelector(".lv-song__sc");
  let scWidget = null;
  let scPlaying = false;
  let source = scFrame ? "sc" : audio ? "audio" : "none";

  const setPlaying = (playing) => {
    if (!musicButtonEl) return;
    musicButtonEl.setAttribute("data-playing", playing ? "true" : "false");
    const label = musicButtonEl.querySelector(".lv-audio__label");
    if (label) label.textContent = playing ? "الموسيقى" : "شغّل الموسيقى";
    musicButtonEl.setAttribute("aria-label", playing ? "أوقف الموسيقى" : "شغّل الموسيقى");
  };

  // SoundCloud: مشغّلهم الرسمي هو الذي يعزف، ونحن نأمره فقط. لو تعذّر تحميل
  // واجهتهم، الزرّ يقف عند حدّه ولا يدّعي أنه شغّل شيئًا.
  const loadSoundcloud = () =>
    new Promise((resolve) => {
      if (window.SC && window.SC.Widget) return resolve(window.SC);
      const script = document.createElement("script");
      script.src = "https://w.soundcloud.com/player/api.js";
      script.async = true;
      script.onload = () => resolve(window.SC || null);
      script.onerror = () => resolve(null);
      document.head.appendChild(script);
    });

  // الرابط الذي لا يعزف (مقطع محذوف، محجوب، أو ليس مقطعًا) يُكتشف من مدة
  // المشغّل نفسها، فتعود الصفحة للمقطع المبني عندنا.
  const useFallback = () => {
    if (!audio) return;
    source = "audio";
    const attempt = audio.play();
    if (attempt && attempt.catch) attempt.then(() => setPlaying(true)).catch(() => setPlaying(false));
  };

  const startSoundcloud = async () => {
    if (!scFrame) return false;
    if (!scWidget) {
      const SC = await loadSoundcloud();
      if (!SC || !SC.Widget) return false;
      scWidget = SC.Widget(scFrame);
    }
    scWidget.play();
    return true;
  };

  // ملف العميل: لو تعذّر تشغيله لأي سبب (ملف تالف، صيغة لا يدعمها المتصفح،
  // شبكة)، تعود الصفحة لمقطع من عندنا بدل أن تبقى صامتة.
  if (audio) {
    audio.addEventListener("error", () => {
      const fallback = audio.getAttribute("data-fallback");
      if (!fallback) return;
      if (audio.currentSrc && audio.currentSrc.indexOf(fallback) !== -1) return;
      audio.src = fallback;
      audio.load();
      const attempt = audio.play();
      if (attempt && attempt.catch) attempt.then(() => setPlaying(true)).catch(() => setPlaying(false));
    });
  }

  if (preview) {
    body.hidden = false;
    reveal();
    window.addEventListener("scroll", onScroll, { passive: true });
    frame();
    return;
  }

  // الشاشة مقفولة على الغلاف حتى تُفتح الرسالة: لا تمرير خلفها.
  const previousOverflow = document.body.style.overflow;
  document.body.style.overflow = "hidden";

  const open = () => {
    cover.classList.add("lv-cover--leaving");
    // اللمسة نفسها هي الإذن: المتصفح يسمح بالصوت بعد تفاعل الضيف، لا قبله.
    if (audio && source === "audio") {
      const attempt = audio.play();
      if (attempt && attempt.catch) {
        attempt.then(() => setPlaying(true)).catch(() => setPlaying(false));
      }
    }
    if (scFrame) {
      startSoundcloud().then((started) => {
        scPlaying = started;
        setPlaying(started);
        if (!started) {
          useFallback();
          return;
        }
        // الرابط قد يحتاج وقتًا ليُفتح. ننتظر حتى يعطي المشغّل موضعًا حقيقيًا،
        // وبعد نحو ١٢ ثانية بلا موضع نعتبره فاشلًا ونعزف مقطعنا.
        let tries = 0;
        const watch = window.setInterval(() => {
          if (source !== "sc" || !scWidget) {
            window.clearInterval(watch);
            return;
          }
          tries += 1;
          try {
            scWidget.getPosition((position) => {
              if (position > 0) {
                window.clearInterval(watch);
                return;
              }
              if (tries >= 3) {
                window.clearInterval(watch);
                useFallback();
              }
            });
          } catch (error) {
            window.clearInterval(watch);
            useFallback();
          }
        }, 4000);
      });
    }
    window.setTimeout(() => {
      cover.remove();
      body.hidden = false;
      document.body.style.overflow = previousOverflow;
      reveal();
      window.addEventListener("scroll", onScroll, { passive: true });
      frame();
    }, 780);
  };

  if (openButton) openButton.addEventListener("click", open, { once: true });

  if (musicButtonEl && (scFrame || audio)) {
    musicButtonEl.addEventListener("click", async () => {
      // المصدر قد يتغيّر بعد التحميل (رابط تعذّر → مقطعنا)، فالفحص وقت الضغط
      // لا وقت التركيب.
      if (source === "sc") {
        if (!scPlaying) {
          const started = await startSoundcloud();
          scPlaying = started;
          setPlaying(started);
          if (!started) useFallback();
          return;
        }
        if (scWidget) scWidget.pause();
        scPlaying = false;
        setPlaying(false);
        return;
      }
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

  // ------------------------------------------------------------ لوحة التهنئة
  const wishForm = container.querySelector("#lv-wish-form");
  if (wishForm && pageId) {
    const wishNote = container.querySelector("#lv-wish-note");
    const wishList = container.querySelector("#lv-wishes");
    const wishCount = container.querySelector("#lv-wall-count");
    const sendButton = container.querySelector("#lv-wish-send");
    let wishes = blessings.length;
    wishForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const name = String((container.querySelector("#lv-wish-name") || {}).value || "").trim();
      const text = String((container.querySelector("#lv-wish-text") || {}).value || "").trim();
      if (!name) {
        if (wishNote) wishNote.textContent = "اكتب اسمك الأول.";
        return;
      }
      if (text.length < 4) {
        if (wishNote) wishNote.textContent = "اكتب كلمة أطول شوية.";
        return;
      }
      if (sendButton) sendButton.disabled = true;
      if (wishNote) wishNote.textContent = "بنبعت…";
      try {
        const response = await fetch("/api/blessing", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ id: pageId, name, text }),
        });
        const result = await response.json().catch(() => null);
        if (!response.ok || !result || !result.ok) {
          if (wishNote) wishNote.textContent = (result && result.message) || "مقدرناش نبعت. جرّب تاني.";
          return;
        }
        if (wishNote) wishNote.textContent = result.message || "وصلت كلمتك.";
        wishForm.reset();
        // نشر فوري: الكارت يظهر في مكانه من غير إعادة تحميل.
        if (result.live && result.item && wishList) {
          const figure = document.createElement("figure");
          figure.className = "lv-wish lv-reveal";
          figure.setAttribute("data-shown", "true");
          const quote = document.createElement("blockquote");
          quote.className = "lv-wish__text";
          quote.textContent = result.item.text;
          const caption = document.createElement("figcaption");
          caption.className = "lv-wish__name";
          caption.textContent = result.item.name;
          figure.append(quote, caption);
          wishList.appendChild(figure);
          wishes += 1;
          if (wishCount) wishCount.textContent = `${wishes} كلمة`;
        }
      } catch (error) {
        if (wishNote) wishNote.textContent = "الشبكة قطعت. جرّب تاني.";
      } finally {
        if (sendButton) sendButton.disabled = false;
      }
    });
  }

  // ------------------------------------------------------------ الرسالة الصوتية
  // لما الصوت يتشغّل، الموسيقى تتنحّى؛ ولما يخلص، ترجع لو كانت شغالة.
  const voiceAudio = container.querySelector("#lv-voice-audio");
  const voiceBtn = container.querySelector("#lv-voice-btn");
  if (voiceAudio && voiceBtn) {
    const voiceText = container.querySelector("#lv-voice-text");
    let musicWasPlaying = false;
    const duck = () => {
      musicWasPlaying = Boolean(audio) && !audio.paused;
      if (musicWasPlaying) {
        audio.pause();
        setPlaying(false);
      }
    };
    const unduck = () => {
      if (!musicWasPlaying || !audio) return;
      musicWasPlaying = false;
      const attempt = audio.play();
      if (attempt && attempt.then) attempt.then(() => setPlaying(true)).catch(() => setPlaying(false));
    };
    voiceBtn.addEventListener("click", () => {
      if (voiceAudio.paused) {
        duck();
        const attempt = voiceAudio.play();
        if (attempt && attempt.then) attempt.catch(() => {});
      } else {
        voiceAudio.pause();
      }
    });
    voiceAudio.addEventListener("play", () => {
      voiceBtn.classList.add("is-playing");
      if (voiceText) voiceText.textContent = "بتشتغل… دوس توقف";
    });
    voiceAudio.addEventListener("pause", () => {
      voiceBtn.classList.remove("is-playing");
      if (voiceText) voiceText.textContent = "اسمع الرسالة";
      unduck();
    });
    voiceAudio.addEventListener("ended", () => {
      voiceBtn.classList.remove("is-playing");
      if (voiceText) voiceText.textContent = "اسمعها تاني";
      unduck();
    });
  }
};

// ------------------------------------------------------------------ التشغيل

// ------------------------------------------------------------------ المقفولة
// قبل يوم الفتح: لا اسم ولا رسالة ولا صورة — بس إنها هدية وتفتح امتى.
const sealedScreen = (opensOn) => {
  const when = opensOn ? arabicDate(opensOn) : "";
  return `
    <div class="lv lv-sealed" data-theme="rose">
      <div class="lv-sealed__box">
        <span class="lv-sealed__lock" aria-hidden="true">✧</span>
        <p class="lv-sealed__eyebrow">هدية مقفولة</p>
        <h1 class="lv-sealed__title">تُفتح ${esc(when || "قريبًا")}</h1>
        <p class="lv-sealed__note">صاحبها اختار يوم الفتح. لحد اليوم ده مفيش رسالة ولا صور ولا ألبوم — تفتح لوحدها في يومها.</p>
      </div>
    </div>`;
};

const start = async () => {
  const container = document.getElementById("gift");
  if (!container) return;
  const mode = document.body.getAttribute("data-mode");

  if (mode === "demo") {
    mountGift(container, DEMO);
    return;
  }

  const match = /^\/p\/([A-Za-z0-9_-]{16,40})\/?$/.exec(window.location.pathname);
  const previewKey = new URLSearchParams(window.location.search).get("preview") || "";
  if (!match) {
    container.innerHTML = gate("لا توجد صفحة بهذا الرابط", "الرابط قد يكون ناقصًا.");
    return;
  }
  try {
    const query = `/api/page?id=${encodeURIComponent(match[1])}${
      previewKey ? `&preview=${encodeURIComponent(previewKey)}` : ""
    }`;
    const response = await fetch(query, { cache: "no-store" });
    if (response.status === 410) {
      const body = await response.json().catch(() => ({}));
      if (body && body.error === "draft") {
        container.innerHTML = gate("الصفحة لم تُنشر بعد", "صاحبها لسه بيراجعها. افتحها من رابط المعاينة اللي عنده.");
        return;
      }
      container.innerHTML = gate("انتهت هذه الصفحة", "انتهت المدة اللي اختارها صاحبها، فتُقفل وتُحذف صورها.");
      return;
    }
    if (!response.ok) {
      container.innerHTML = gate("لا توجد صفحة بهذا الرابط", "الرابط قد يكون ناقصًا، أو أُغلق بطلب من صاحبه.");
      return;
    }
    const payload = await response.json();
    payload.id = match[1];
    // هدية مقفولة: مفيش اسم ولا رسالة ولا صورة، بس يوم الفتح.
    if (payload.sealed) {
      container.innerHTML = sealedScreen(payload.opensOn);
      return;
    }
    mountGift(container, payload);
    if (payload.preview) {
      const badge = document.createElement("p");
      badge.className = "lv-preview-badge";
      badge.textContent = "معاينة — الصفحة لم تُنشر بعد";
      document.body.appendChild(badge);
    }
  } catch (error) {
    container.innerHTML = gate("تعذّر فتح الصفحة", "تحقّق من الاتصال وحاول مرة أخرى.");
  }
};

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
else start();
