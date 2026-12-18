// ==========================================================================
// استوديو غزل: المكان الوحيد الذي تُنشأ فيه صفحة.
//
// لماذا هنا وليس عند العميل: الطلبات تصل على واتساب، والذي يبيع هو الذي يكتب
// الصفحة ويختار المظهر، ثم يبعث الرابط بنفسه. لا شيء في هذا الملف يحاول إرسال
// رسالة إلى أحد: ينسخ، واللصق على واتساب من صاحب الموقع.
//
// المفتاح: GHAZAL_ADMIN_KEY في بيئة الخادم، وحده. بلا المتغيّر تقول الصفحة
// إنها غير مفعّلة، ولا تقبل شيئًا ولا تنشئ صفحة.
// ==========================================================================

import { drawQr } from "./qr.js";
import { DURATIONS, FIELDS, MODE, MODES, OCCASIONS, OCCASION, occasionModes, TIERS, TIER, THEMES, TRACKS } from "./data.js";

const API = "/api/admin";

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

const call = async (action, payload = {}) => {
  const response = await fetch(`${API}?a=${action}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ key: state.key, ...payload }),
  });
  let data = {};
  try {
    data = await response.json();
  } catch (error) {
    data = {};
  }
  return { ok: response.ok && data.ok, status: response.status, data };
};

const copy = async (text) => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (error) {
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const done = document.execCommand("copy");
      document.body.removeChild(area);
      return done;
    } catch (fallback) {
      return false;
    }
  }
};

// ------------------------------------------------------------ تصغير الصور
// صورة الهاتف 4 ميجابايت تصبح 200 كيلوبايت، وهذا ما تحتاجه الصفحة فعلًا.
const loadBitmap = async (file) => {
  if (window.createImageBitmap) {
    try {
      return await window.createImageBitmap(file);
    } catch (error) {
      /* نكمل بالطريق الثاني */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((resolve, reject) => {
      const image = new window.Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("bad_image"));
      image.src = url;
    });
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
};

const shrink = async (file, { max = 1280, quality = 0.82 } = {}) => {
  if (!file) throw new Error("bad_image");
  if (file.size > 12 * 1024 * 1024) throw new Error("too_large");
  const source = await loadBitmap(file);
  const width = source.width || source.naturalWidth;
  const height = source.height || source.naturalHeight;
  if (!width || !height) throw new Error("bad_image");
  const scale = Math.min(1, max / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext("2d");
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  if (source.close) source.close();
  return canvas.toDataURL("image/jpeg", quality);
};

// ميزانية الصور: الطلب كله يروح للخادم في جسم واحد، وسقف Vercel ٤٫٥ ميجا.
// فالميزانية تُقسم على عدد الصور: صفحة فيها ٣٠ صورة بتاخد صورًا أصغر، وصفحة
// فيها ٣ بتاخد صورًا أكبر وأوضح. النتيجة: ٣٠ صورة تفضل خفيفة على الموبايل.
const BUDGET = 3_100_000;
const PER_PHOTO_MAX = 220_000;

const fitToBudget = async (file, budget) => {
  let dataUrl = await shrink(file, { max: 1280, quality: 0.8 });
  if (dataUrl.length <= budget) return dataUrl;
  dataUrl = await shrink(file, { max: 1024, quality: 0.72 });
  if (dataUrl.length <= budget) return dataUrl;
  let quality = 0.66;
  while (dataUrl.length > budget && quality > 0.36) {
    dataUrl = await shrink(file, { max: 900, quality });
    quality -= 0.08;
  }
  return dataUrl;
};

const prepare = async (files, room) => {
  const picked = Array.from(files).slice(0, room);
  const out = [];
  const perPhoto = Math.min(PER_PHOTO_MAX, Math.floor(BUDGET / Math.max(1, picked.length)));
  for (let index = 0; index < picked.length; index += 1) {
    out.push({ name: picked[index].name || "photo", dataUrl: await fitToBudget(picked[index], perPhoto) });
    const noteEl = document.getElementById("f-file-note");
    if (noteEl && picked.length > 1) noteEl.textContent = `بنجهّز الصور… ${index + 1} من ${picked.length}`;
  }
  let total = out.reduce((sum, item) => sum + item.dataUrl.length, 0);
  let quality = 0.72;
  while (total > BUDGET && quality > 0.4) {
    for (let index = 0; index < out.length && total > BUDGET; index += 1) {
      const dataUrl = await shrink(picked[index], { max: 960, quality });
      total -= out[index].dataUrl.length;
      out[index].dataUrl = dataUrl;
      total += dataUrl.length;
    }
    quality -= 0.12;
  }
  return out;
};

// ------------------------------------------------------------ الحالة

const state = {
  key: "",
  enabled: null,
  phase: "boot",
  pages: [],
  photos: [],
  photosDirty: false,
  editing: "",
  form: {
    tier: "music",
    customer: "",
    from: "",
    to: "",
    mode: "congratulation",
    occasion: "love",
    eventDate: "",
    eventTime: "",
    venue: "",
    mapUrl: "",
    message: "",
    theme: "rose",
    musicKind: "track",
    track: "whisper",
    musicUrl: "",
  },
};

const app = document.getElementById("app");

const note = (text, tone = "ok") => {
  const box = document.getElementById("note");
  if (!box) return;
  box.textContent = text;
  box.setAttribute("data-tone", tone);
  box.hidden = false;
};

const clearNote = () => {
  const box = document.getElementById("note");
  if (box) box.hidden = true;
};

const tier = () => TIER(state.form.tier);

// ------------------------------------------------------------ البوابات

const renderDisabled = () => {
  app.innerHTML = `
    <div class="lv-adm">
      <div class="lv-adm__gate">
        <h1>الاستوديو غير مفعّل</h1>
        <p>
          هذه الصفحة تحتاج مفتاحًا في بيئة الخادم باسم <code>GHAZAL_ADMIN_KEY</code>. لم يُضبط بعد،
          فالصفحة لا تقبل أي إدخال ولا تنشئ أي صفحة. أضفه في Vercel ثم أعد النشر.
        </p>
        <p>الصفحات المنشورة تبقى تعمل، ولا يتأثر بها غياب المفتاح.</p>
        <a class="lv-btn lv-btn--ghost lv-btn--mini" href="/">صفحة البيع</a>
      </div>
    </div>`;
};

const renderKeyGate = () => {
  app.innerHTML = `
    <div class="lv-adm">
      <form class="lv-adm__gate" id="key-form">
        <h1>استوديو غزل</h1>
        <p>أدخل مفتاح الاستوديو لعرض الصفحات وإنشاء واحدة جديدة.</p>
        <label class="lv-field">
          <span>المفتاح</span>
          <input type="password" id="key-input" dir="ltr" autocomplete="off" />
        </label>
        <button class="lv-btn" type="submit" id="key-submit" disabled>افتح</button>
        <p class="lv-adm__note" id="note" hidden></p>
      </form>
    </div>`;

  const input = document.getElementById("key-input");
  const submit = document.getElementById("key-submit");
  input.addEventListener("input", () => {
    state.key = input.value;
    submit.disabled = !input.value;
  });
  document.getElementById("key-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    clearNote();
    submit.disabled = true;
    submit.textContent = "جارٍ…";
    const { ok, status, data } = await call("list");
    submit.disabled = false;
    submit.textContent = "افتح";
    if (!ok) {
      note(status === 401 ? "المفتاح غير صحيح." : data.message || "تعذّر الفتح.", "bad");
      return;
    }
    state.pages = data.pages || [];
    state.phase = "studio";
    renderStudio();
  });
  input.focus();
};

// ------------------------------------------------------------ الاستوديو

const formHtml = () => `
  <form class="lv-adm__card" id="page-form">
    <h2>بيانات الصفحة</h2>
    <div class="lv-adm__grid lv-adm__grid--split">
      <label class="lv-field">
        <span>الطابق</span>
        <select id="f-tier">
          ${TIERS.map(
            (item) =>
              `<option value="${item.id}"${state.form.tier === item.id ? " selected" : ""}>${item.name} — ${item.price} ج.م</option>`
          ).join("")}
        </select>
      </label>

      <label class="lv-field">
        <span>اسم الطالب (للتسجيل، لا يظهر في الصفحة)</span>
        <input id="f-customer" value="${esc(state.form.customer)}" />
      </label>

      <label class="lv-field">
        <span>من (اسم المُهدي)</span>
        <input id="f-from" value="${esc(state.form.from)}" />
      </label>

      <label class="lv-field">
        <span>إلى (اسم من تُهدى له)</span>
        <input id="f-to" value="${esc(state.form.to)}" />
      </label>

      <div class="lv-field lv-field--wide">
        <span>دي إيه؟</span>
        <div class="lv-chips" id="f-mode">
          ${MODES.map(
            (item) =>
              `<button class="lv-chip" type="button" data-mode="${item.id}" aria-pressed="${
                state.form.mode === item.id
              }">${item.label}</button>`
          ).join("")}
        </div>
        <span class="lv-field__count" id="f-mode-note">${MODE(state.form.mode).note}</span>
      </div>

      <div class="lv-field lv-field--wide">
        <span>المناسبة</span>
        <div class="lv-chips" id="f-occasions">
          ${OCCASIONS.filter((item) => occasionModes(item).includes(state.form.mode)).map(
            (item) =>
              `<button class="lv-chip" type="button" data-occasion="${item.id}" aria-pressed="${
                state.form.occasion === item.id
              }">${item.label}</button>`
          ).join("")}
        </div>
      </div>

      <div class="lv-adm__grid lv-adm__grid--split lv-field--wide" id="f-extra"></div>

      <label class="lv-field lv-field--wide">
        <span>الرسالة</span>
        <textarea id="f-message">${esc(state.form.message)}</textarea>
        <span class="lv-field__count" id="f-count"></span>
      </label>

      <div class="lv-field lv-field--wide">
        <span id="f-photos-label">الصور</span>
        <div class="lv-thumbs" id="f-thumbs"></div>
        <label class="lv-file" id="f-file-wrap">
          <input type="file" id="f-file" accept="image/*" multiple />
          أضف صورًا
        </label>
      </div>

      <div class="lv-field">
        <span>المظهر</span>
        <div class="lv-swatches" id="f-themes">
          ${THEMES.map(
            (item) =>
              `<button class="lv-swatch" type="button" data-theme="${item.id}" aria-pressed="${
                state.form.theme === item.id
              }"><span class="lv-swatch__dot" style="background:${swatch(item.id)}"></span>${item.label}</button>`
          ).join("")}
        </div>
        <span class="lv-field__count" id="f-theme-note"></span>
      </div>

      <div class="lv-field">
        <span>الموسيقى</span>
        <div class="lv-chips" id="f-music">
          <button class="lv-chip" type="button" data-music="none" aria-pressed="${state.form.musicKind === "none"}">بدون</button>
          <button class="lv-chip" type="button" data-music="upload" aria-pressed="${state.form.musicKind === "upload"}">ملف من الموبايل</button>
          ${TRACKS.map(
            (track) =>
              `<button class="lv-chip" type="button" data-music="${track.id}" aria-pressed="${
                state.form.musicKind === "track" && state.form.track === track.id
              }">${track.title}</button>`
          ).join("")}
        </div>
        <span class="lv-field__count" id="f-music-note"></span>

        <div class="lv-song-upload" id="f-song-wrap" hidden>
          <input type="file" id="f-song" accept="audio/mpeg,audio/mp4,audio/aac,audio/ogg,audio/wav,audio/*,.mp3,.m4a,.ogg,.wav" />
          <span class="lv-field__count" id="f-song-note">MP3 أو M4A أو OGG أو WAV، حتى ٤ ميجا.</span>
        </div>

        <input dir="ltr" id="f-music-url" placeholder="https://" value="${esc(state.form.musicUrl)}" hidden />
        <span class="lv-field__count" id="f-music-hint" hidden></span>
      </div>

      <div class="lv-field">
        <span>مدة بقاء الصفحة</span>
        <select id="f-days">
          ${DURATIONS.map(
            (item) =>
              `<option value="${item.days}" ${Number(state.form.days) === item.days ? "selected" : ""}>${item.label}</option>`
          ).join("")}
        </select>
        <span class="lv-field__count">بعد المدة تُقفل الصفحة، وتُحذف من الموقع: الصور، وأغنية العميل، وتأكيدات الحضور. النسخ المشفّرة قد تبقى في أرشيف التخزين.</span>
      </div>

      <div class="lv-field">
        <span>ألبوم صور الضيوف</span>
        <div class="lv-chips" id="f-album">
          <button class="lv-chip" type="button" data-album="on" aria-pressed="${state.form.guestAlbum !== false}">مفتوح</button>
          <button class="lv-chip" type="button" data-album="off" aria-pressed="${state.form.guestAlbum === false}">مقفول</button>
        </div>
        <span class="lv-field__count" id="f-album-note">${
          state.form.guestAlbum === false
            ? "مفيش ألبوم ولا رفع صور في صفحة الضيف خالص."
            : "الضيف يرفع صور من الصفحة، وتظهر في الألبوم."
        }</span>
      </div>

      <div class="lv-field" id="f-review-wrap" ${state.form.guestAlbum === false ? "hidden" : ""}>
        <span>راجع الصور قبل ظهورها</span>
        <div class="lv-chips" id="f-review">
          <button class="lv-chip" type="button" data-review="off" aria-pressed="${state.form.reviewGuestPhotos !== true}">تظهر على طول</button>
          <button class="lv-chip" type="button" data-review="on" aria-pressed="${state.form.reviewGuestPhotos === true}">أراجعها الأول</button>
        </div>
        <span class="lv-field__count">لو اخترت المراجعة، الصورة تستنى موافقتك. وفي الحالتين تقدر تحذف أي صورة من الاستوديو.</span>
      </div>

      <div class="lv-field">
        <span>رسالة صوتية منك</span>
        <div class="lv-voice-field">
          <button class="lv-btn lv-btn--ghost lv-btn--mini" type="button" id="f-voice-record">سجّل بصوتك</button>
          <button class="lv-btn lv-btn--ghost lv-btn--mini" type="button" id="f-voice-stop" hidden>وقّف</button>
          <button class="lv-btn lv-btn--ghost lv-btn--mini" type="button" id="f-voice-drop" hidden>امسح</button>
          <span class="lv-field__count" id="f-voice-note">حتى ٩٠ ثانية. تُسمع في أول صفحة الضيف، ولوحدها من غير الموسيقى.</span>
        </div>
        <audio id="f-voice-preview" controls hidden style="width:100%;margin-top:8px"></audio>
      </div>

      <div class="lv-field">
        <span>الصفحة تفتح في يوم</span>
        <input type="date" id="f-opens" value="${esc(state.form.opensOn ? state.form.opensOn.slice(0, 10) : "")}" />
        <span class="lv-field__count">لو حدّدت يومًا، الضيف يلاقي هدية مقفولة لحد اليوم ده، وتفتح لوحدها. الأجل يُحسب من يوم الفتح.</span>
      </div>

      <div class="lv-field">
        <span>إيميل صاحب الصفحة (للتنبيهات)</span>
        <input dir="ltr" type="email" id="f-notify" placeholder="name@example.com" value="${esc(state.form.notifyEmail || "")}" />
        <span class="lv-field__count">يوصل عليه إشعار لما ضيف يأكّد حضوره أو يرفع صورة. الضيف ما بيوصلوش أي حاجة.</span>
      </div>
    </div>

    <div class="lv-adm__row">
      <button class="lv-btn" type="submit" id="f-save">أنشئ الصفحة</button>
      <button class="lv-btn lv-btn--ghost lv-btn--mini" type="button" id="f-cancel" hidden>إلغاء التعديل</button>
    </div>
  </form>`;

function swatch(id) {
  if (id === "ivory") return "linear-gradient(160deg,#f8f1e5,#eadbc4)";
  if (id === "midnight") return "linear-gradient(160deg,#080a16,#191634)";
  if (id === "emerald") return "linear-gradient(160deg,#06120f,#0e2a22)";
  return "linear-gradient(160deg,#1b0f17,#3a1a2c)";
}

const renderStudio = () => {
  app.innerHTML = `
    <div class="lv-adm">
      <header class="lv-adm__head">
        <h1 class="lv-adm__title" id="form-title">${state.editing ? "تعديل صفحة" : "صفحة جديدة"}</h1>
        <p class="lv-adm__lead">
          املأ ما وصلك على واتساب، ثم أنشئ الصفحة. الرابط يظهر هنا وحدك، وتنسخه أنت وتبعته للعميل.
          لا شيء يُرسل من هنا إلى أحد.
        </p>
      </header>
      <p class="lv-adm__note" id="note" hidden></p>
      <section class="lv-adm__card" id="result" hidden></section>
      ${formHtml()}
      <section>
        <div class="lv-adm__head">
          <h2 class="lv-adm__title">الصفحات</h2>
          <p class="lv-adm__lead" id="list-count"></p>
        </div>
        <div class="lv-list" id="list"></div>
      </section>
    </div>`;
  wireForm();
  sync();
  renderList();
};

// كل ما يتغيّر مع الطابق أو مع الكتابة: العدّاد، والحدود، والمصغّرات.
const sync = () => {
  const current = tier();
  const form = state.form;

  const count = document.getElementById("f-count");
  if (count) {
    const over = form.message.length > current.messageMax;
    count.textContent = `${form.message.length} / ${current.messageMax}`;
    count.setAttribute("data-over", over ? "true" : "false");
  }

  const photosLabel = document.getElementById("f-photos-label");
  if (photosLabel) photosLabel.textContent = `الصور (${state.photos.length} / ${current.photos})`;

  const fileWrap = document.getElementById("f-file-wrap");
  if (fileWrap) fileWrap.hidden = state.photos.length >= current.photos;

  const thumbs = document.getElementById("f-thumbs");
  if (thumbs) {
    thumbs.innerHTML = state.photos
      .map(
        (photo, index) =>
          `<div class="lv-thumb"><img src="${photo.dataUrl}" alt="" />
            <span class="lv-thumb__row">
              <button type="button" data-move="${index}:-1" aria-label="قدّم الصورة">›</button>
              <button type="button" data-move="${index}:1" aria-label="أخّر الصورة">‹</button>
              <button type="button" data-drop="${index}" aria-label="احذف الصورة">×</button>
            </span>
          </div>`
      )
      .join("");
  }

  document.querySelectorAll("#f-themes [data-theme]").forEach((button) => {
    const allowed = THEMES.slice(0, current.themes).some((item) => item.id === button.getAttribute("data-theme"));
    button.disabled = !allowed;
    button.setAttribute("aria-pressed", String(form.theme === button.getAttribute("data-theme")));
  });

  const themeNote = document.getElementById("f-theme-note");
  if (themeNote) themeNote.textContent = current.themes < THEMES.length ? "المظهر الواحد في هذا الطابق: «وردة»." : "";

  document.querySelectorAll("#f-music [data-music]").forEach((button) => {
    const id = button.getAttribute("data-music");
    const isNone = id === "none";
    button.disabled = !isNone && !current.music;
    const active =
      (isNone && form.musicKind === "none") ||
      (id === "link" && form.musicKind === "link") ||
      (form.musicKind === "track" && form.track === id);
    button.setAttribute("aria-pressed", String(Boolean(active)));
  });

  const musicNote = document.getElementById("f-music-note");
  if (musicNote) musicNote.textContent = current.music ? "" : "الموسيقى تبدأ من طابق «موسيقى ومظهر».";

  const urlKinds = [];
  const musicUrl = document.getElementById("f-music-url");
  if (musicUrl) {
    musicUrl.hidden = !(current.music && urlKinds.includes(form.musicKind));
    musicUrl.placeholder = "https://";
  }
  const hint = document.getElementById("f-music-hint");
  if (hint) {
    const hints = {
      upload: "",
      link: "رابط يفتح في تاب جديد؛ الصفحة مش بتشغّله.",
    };
    hint.textContent = current.music
      ? form.musicKind === "soundcloud"
        ? "هذه الصفحة فيها رابط SoundCloud من قبل. يظل يعمل، ولا يمكن اختيار SoundCloud لصفحة جديدة."
        : hints[form.musicKind] || ""
      : "";
    hint.hidden = !hint.textContent;
  }
  const songWrap = document.getElementById("f-song-wrap");
  if (songWrap) songWrap.hidden = !(current.music && form.musicKind === "upload");
  const songNote = document.getElementById("f-song-note");
  if (songNote && form.musicKind === "upload") {
    songNote.textContent = form.musicName
      ? `مرفوع: ${form.musicName} — ${(form.musicBytes / 1048576).toFixed(1)} ميجا`
      : "MP3 أو M4A أو OGG أو WAV، حتى ٤ ميجا.";
  }

  const save = document.getElementById("f-save");
  if (save) save.textContent = state.editing ? "احفظ التعديل" : "أنشئ الصفحة";
  const cancel = document.getElementById("f-cancel");
  if (cancel) cancel.hidden = !state.editing;
  const title = document.getElementById("form-title");
  if (title) title.textContent = state.editing ? "تعديل صفحة" : "صفحة جديدة";
};

// حقول المناسبة وحدها: فرح يسأل عن مكان ووقت وخريطة، ورسالة حب لا تسأل عن مكان.
const renderExtras = () => {
  const box = document.getElementById("f-extra");
  if (!box) return;
  const occasion = OCCASION(state.form.occasion);
  // حقول الدعوة (المكان والوقت والخريطة) تظهر في وضع الدعوة وحده؛ التهنئة
  // رسالة، لا بطاقة مكان.
  const invitationOnly = ["venue", "eventTime", "mapUrl"];
  const fields =
    state.form.mode === "invitation" ? occasion.fields : occasion.fields.filter((id) => !invitationOnly.includes(id));
  box.innerHTML =
    fields
      .map((id) => {
        const field = FIELDS[id];
        if (id === "mapUrl") {
          return `<label class="lv-field lv-field--wide"><span>${field.label}</span><input dir="ltr" id="f-mapUrl" placeholder="${esc(
            field.placeholder
          )}" value="${esc(state.form.mapUrl)}" /></label>`;
        }
        if (field.type === "date") {
          return `<label class="lv-field"><span>${field.label}</span><input type="date" id="f-${id}" value="${esc(
            state.form[id]
          )}" /></label>`;
        }
        return `<label class="lv-field"><span>${field.label}</span><input id="f-${id}" placeholder="${esc(
          field.placeholder
        )}" value="${esc(state.form[id])}" /></label>`;
      })
      .join("") + `<p class="lv-adm__note lv-field--wide">${esc(occasion.hint || "")}</p>`;

  fields.forEach((id) => {
    const input = document.getElementById(`f-${id}`);
    if (!input) return;
    input.addEventListener("input", () => {
      state.form[id] = input.value;
    });
  });
};

const wireForm = () => {
  const bind = (id, key) => {
    const input = document.getElementById(id);
    if (!input) return;
    input.addEventListener("input", () => {
      state.form[key] = input.value;
      sync();
    });
  };
  bind("f-customer", "customer");
  bind("f-from", "from");
  bind("f-to", "to");
  bind("f-message", "message");
  bind("f-music-url", "musicUrl");
  bind("f-notify", "notifyEmail");

  const daysSelect = document.getElementById("f-days");
  if (daysSelect) {
    daysSelect.addEventListener("change", () => {
      state.form.days = Number(daysSelect.value) || 180;
    });
  }

  renderExtras();

  document.getElementById("f-tier").addEventListener("change", (event) => {
    state.form.tier = event.target.value;
    const current = tier();
    if (current.themes < THEMES.length) state.form.theme = "rose";
    if (!current.music) {
      state.form.musicKind = "none";
      state.form.musicUrl = "";
    }
    state.photos = state.photos.slice(0, current.photos);
    sync();
  });

  document.getElementById("f-mode").addEventListener("click", (event) => {
    const button = event.target.closest("[data-mode]");
    if (!button) return;
    state.form.mode = button.getAttribute("data-mode");

    // لو المناسبة الحالية مش مدعومة في الوضع الجديد، نختار أول مناسبة تدعمه.
    const allowed = OCCASIONS.filter((item) => occasionModes(item).includes(state.form.mode));
    if (!allowed.some((item) => item.id === state.form.occasion) && allowed.length) {
      // المناسبة الحالية مالهاش الوضع الجديد (النجاح مالهاش دعوة مثلًا)، فنقولها
      // صريحة بدل ما نغيّر المناسبة في صمت.
      const previous = OCCASION(state.form.occasion).label;
      state.form.occasion = allowed[0].id;
      note(`«${previous}» مالهاش وضع «${MODE(state.form.mode).label}»، فاخترنا «${OCCASION(state.form.occasion).label}». غيّر المناسبة لو تحب.`, "bad");
    }
    // إعادة رسم النموذج كله: قائمة المناسبات تُفلتر على الوضع، وحقول الدعوة
    // تظهر أو تختفي. القيم محفوظة في state.form، فاللي كتبه ما يضيعش.
    renderStudio();
  });

  document.getElementById("f-occasions").addEventListener("click", (event) => {
    const button = event.target.closest("[data-occasion]");
    if (!button) return;
    state.form.occasion = button.getAttribute("data-occasion");
    document.querySelectorAll("#f-occasions [data-occasion]").forEach((item) => {
      item.setAttribute("aria-pressed", String(item === button));
    });
    renderExtras();
  });

  document.getElementById("f-themes").addEventListener("click", (event) => {
    const button = event.target.closest("[data-theme]");
    if (!button || button.disabled) return;
    state.form.theme = button.getAttribute("data-theme");
    sync();
  });

  document.getElementById("f-album").addEventListener("click", (event) => {
    const button = event.target.closest("[data-album]");
    if (!button) return;
    state.form.guestAlbum = button.getAttribute("data-album") === "on";
    document.querySelectorAll("#f-album [data-album]").forEach((item) => {
      item.setAttribute("aria-pressed", String(item === button));
    });
    const reviewWrap = document.getElementById("f-review-wrap");
    if (reviewWrap) reviewWrap.hidden = state.form.guestAlbum === false;
    sync();
  });

  document.getElementById("f-review").addEventListener("click", (event) => {
    const button = event.target.closest("[data-review]");
    if (!button) return;
    state.form.reviewGuestPhotos = button.getAttribute("data-review") === "on";
    document.querySelectorAll("#f-review [data-review]").forEach((item) => {
      item.setAttribute("aria-pressed", String(item === button));
    });
    sync();
  });

  document.getElementById("f-music").addEventListener("click", (event) => {
    const button = event.target.closest("[data-music]");
    if (!button || button.disabled) return;
    const id = button.getAttribute("data-music");
    if (id === "none") state.form.musicKind = "none";
    else if (["link", "upload"].includes(id)) state.form.musicKind = id;
    else {
      state.form.musicKind = "track";
      state.form.track = id;
    }
    sync();
  });

  // رفع الأغنية: الملف يروح للمخزن أولًا، والصفحة تحفظ مساره فقط.
  const songInput = document.getElementById("f-song");
  if (songInput) {
    songInput.addEventListener("change", async (event) => {
      const file = event.target.files && event.target.files[0];
      const noteEl = document.getElementById("f-song-note");
      event.target.value = "";
      if (!file || !noteEl) return;
      if (file.size > 4_000_000) {
        noteEl.textContent = "الملف أكبر من ٤ ميجا. اختار مقطعًا أقصر أو جودة أقل.";
        return;
      }
      noteEl.textContent = "بنرفع…";
      try {
        const response = await fetch("/api/audio", {
          method: "POST",
          headers: { "x-ghazal-key": state.key, "content-type": file.type || "application/octet-stream" },
          body: file,
        });
        const data = await response.json().catch(() => null);
        if (!response.ok || !data || !data.ok) {
          noteEl.textContent = (data && data.message) || "تعذّر رفع الملف.";
          return;
        }
        state.form.musicPath = data.path;
        state.form.musicName = file.name.slice(0, 60);
        state.form.musicBytes = data.bytes;
        noteEl.textContent = `مرفوع: ${state.form.musicName} — ${(data.bytes / 1048576).toFixed(1)} ميجا`;
      } catch (error) {
        noteEl.textContent = "الشبكة قطعت. جرّب تاني.";
      }
    });
  }

  // ---------------------------------------------------------- الرسالة الصوتية
  // تسجيل من ميكروفون الموبايل نفسه، ومعاينة قبل الحفظ، وحد ٩٠ ثانية.
  const voiceRecord = document.getElementById("f-voice-record");
  const voiceStop = document.getElementById("f-voice-stop");
  const voiceDrop = document.getElementById("f-voice-drop");
  const voiceNote = document.getElementById("f-voice-note");
  const voicePreview = document.getElementById("f-voice-preview");
  let recorder = null;
  let recorderChunks = [];
  let recorderStream = null;
  let recordStarted = 0;
  let recordTimer = null;
  let discardTake = false;

  const showVoice = () => {
    const has = Boolean(state.form.voice && state.form.voice.path);
    if (voiceDrop) voiceDrop.hidden = !has;
    if (voiceRecord) voiceRecord.textContent = has ? "سجّل من جديد" : "سجّل بصوتك";
    if (voicePreview) {
      voicePreview.hidden = !has;
      if (has) voicePreview.src = `/api/page?audio=${encodeURIComponent(state.form.voice.path)}`;
    }
    if (has && voiceNote) {
      const seconds = Math.round(state.form.voice.seconds || 0);
      voiceNote.textContent = `مسجّلة: ${seconds} ثانية. الضيف يسمعها في أول الصفحة، والموسيقى تتنحّى وهي شغالة.`;
    }
  };

  const stopTracks = () => {
    if (recorderStream) recorderStream.getTracks().forEach((track) => track.stop());
    recorderStream = null;
  };

  const startRecording = async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === "undefined") {
      if (voiceNote) voiceNote.textContent = "المتصفح ده مش بيسجّل صوت. جرّب من كروم أو سفاري على الموبايل.";
      return;
    }
    if (voiceNote) voiceNote.textContent = "بنطلب إذن الميكروفون…";
    try {
      recorderStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (error) {
      if (voiceNote) voiceNote.textContent = "من غير إذن الميكروفون مفيش تسجيل. اسمح بالميكروفون من إعدادات المتصفح وجرّب تاني.";
      return;
    }
    recorderChunks = [];
    discardTake = false;
    try {
      // سفاري يسجّل MP4، وكروم وأندرويد WebM. نطلب الصيغة المدعومة أولًا.
      const preferred = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm"].find(
        (type) => typeof MediaRecorder.isTypeSupported === "function" && MediaRecorder.isTypeSupported(type)
      );
      recorder = preferred ? new MediaRecorder(recorderStream, { mimeType: preferred }) : new MediaRecorder(recorderStream);
    } catch (error) {
      stopTracks();
      if (voiceNote) voiceNote.textContent = "تعذّر بدء التسجيل على المتصفح ده.";
      return;
    }
    recorder.addEventListener("dataavailable", (event) => {
      if (event.data && event.data.size) recorderChunks.push(event.data);
    });
    recorder.addEventListener("stop", async () => {
      stopTracks();
      if (recordTimer) clearInterval(recordTimer);
      recordTimer = null;
      if (voiceStop) voiceStop.hidden = true;
      if (voiceRecord) voiceRecord.hidden = false;
      const seconds = Math.round((Date.now() - recordStarted) / 1000);
      if (discardTake) {
        if (voiceNote) voiceNote.textContent = "اتلغى التسجيل.";
        return;
      }
      const blob = new Blob(recorderChunks, { type: recorderChunks[0] ? recorderChunks[0].type : "audio/webm" });
      if (!blob.size) {
        if (voiceNote) voiceNote.textContent = "التسجيل طلع فاضي. جرّب تاني.";
        return;
      }
      if (blob.size > 2_500_000) {
        if (voiceNote) voiceNote.textContent = "التسجيل طويل. خلّيه أقصر من ٩٠ ثانية.";
        return;
      }
      if (voiceNote) voiceNote.textContent = "بنرفع التسجيل…";
      try {
        const response = await fetch("/api/audio", {
          method: "POST",
          headers: { "x-ghazal-key": state.key, "content-type": blob.type || "application/octet-stream" },
          body: blob,
        });
        const data = await response.json().catch(() => null);
        if (!response.ok || !data || !data.ok) {
          if (voiceNote) voiceNote.textContent = (data && data.message) || "تعذّر رفع التسجيل.";
          return;
        }
        state.form.voice = { path: data.path, seconds: Math.min(seconds, 90) };
        showVoice();
      } catch (error) {
        if (voiceNote) voiceNote.textContent = "الشبكة قطعت. جرّب تاني.";
      }
    });
    recordStarted = Date.now();
    recorder.start();
    if (voiceRecord) voiceRecord.hidden = true;
    if (voiceStop) voiceStop.hidden = false;
    if (voiceNote) voiceNote.textContent = "بنسجّل… ٠ ثانية";
    recordTimer = setInterval(() => {
      const seconds = Math.round((Date.now() - recordStarted) / 1000);
      if (voiceNote) voiceNote.textContent = `بنسجّل… ${seconds} ثانية`;
      if (seconds >= 90 && recorder && recorder.state === "recording") recorder.stop();
    }, 500);
  };

  if (voiceRecord) voiceRecord.addEventListener("click", startRecording);
  if (voiceStop)
    voiceStop.addEventListener("click", () => {
      if (recorder && recorder.state === "recording") recorder.stop();
    });
  if (voiceDrop)
    voiceDrop.addEventListener("click", () => {
      state.form.voice = null;
      if (voiceNote) voiceNote.textContent = "امسحت. تقدر تسجّل واحدة تانية.";
      showVoice();
    });
  showVoice();

  const opensInput = document.getElementById("f-opens");
  if (opensInput) {
    opensInput.addEventListener("change", () => {
      // اليوم يتحوّل للحظة كاملة بتوقيت جهاز صاحب الصفحة، لا بتوقيت الخادم.
      state.form.opensOn = opensInput.value ? new Date(`${opensInput.value}T00:00:00`).toISOString() : "";
    });
  }

  document.getElementById("f-thumbs").addEventListener("click", (event) => {
    const move = event.target.closest("[data-move]");
    if (move) {
      const [from, step] = String(move.getAttribute("data-move")).split(":").map(Number);
      const to = from + step;
      if (to < 0 || to >= state.photos.length) return;
      const [item] = state.photos.splice(from, 1);
      state.photos.splice(to, 0, item);
      state.photosDirty = true;
      sync();
      return;
    }
    const button = event.target.closest("[data-drop]");
    if (!button) return;
    state.photos.splice(Number(button.getAttribute("data-drop")), 1);
    sync();
  });

  document.getElementById("f-file").addEventListener("change", async (event) => {
    // نسخة من القائمة قبل تفريغ الحقل: تفريغ value يفرّغ FileList نفسها في
    // المتصفح، فتضيع الصور قبل قراءتها. ده كان سبب إن الرفع ما كانش بيعمل حاجة.
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (!files.length) return;
    const current = tier();
    const room = current.photos - state.photos.length;
    if (room <= 0) {
      note(`هذا الطابق يقبل ${current.photos} صور.`, "bad");
      return;
    }
    clearNote();
    try {
      const added = await prepare(files, room);
      if (added.length) state.photosDirty = true;
      state.photos = state.photos.concat(added).slice(0, current.photos);
      sync();
    } catch (error) {
      note("تعذّر تجهيز الصور. جرّب صورًا أصغر.", "bad");
    }
  });

  document.getElementById("f-cancel").addEventListener("click", resetForm);
  document.getElementById("page-form").addEventListener("submit", save);
};

const resetForm = () => {
  state.editing = "";
  state.photos = [];
  state.photosDirty = false;
  state.form = {
    tier: "music",
    customer: "",
    from: "",
    to: "",
    occasion: "love",
    eventDate: "",
    eventTime: "",
    venue: "",
    mapUrl: "",
    message: "",
    theme: "rose",
    musicKind: "track",
    track: "whisper",
    musicUrl: "",
    musicPath: "",
    musicName: "",
    musicBytes: 0,
    days: DURATIONS[0].days,
    notifyEmail: "",
    guestAlbum: true,
    reviewGuestPhotos: false,
    voice: null,
    opensOn: "",
  };
  renderStudio();
};

// ------------------------------------------------------------ الحفظ

const showResult = (data) => {
  const box = document.getElementById("result");
  if (!box) return;
  box.hidden = false;
  const draft = data.status === "draft";
  box.innerHTML = draft
    ? `
    <h2>الصفحة جاهزة — للمعاينة</h2>
    <code class="lv-link">${esc(data.previewUrl)}</code>
    <div class="lv-adm__row">
      <button class="lv-btn lv-btn--mini" type="button" data-copy="preview">انسخ رابط المعاينة</button>
      <a class="lv-btn lv-btn--ghost lv-btn--mini" href="${esc(data.previewUrl)}" target="_blank" rel="noopener noreferrer">افتح المعاينة</a>
      <button class="lv-btn lv-btn--ghost lv-btn--mini" type="button" data-publish="${esc(data.id)}">انشر بعد الدفع</button>
    </div>
    <p class="lv-adm__note">الرابط ده للمعاينة بس: مش مفتوح لأي حد ومش بيفتح بالرابط العادي. تبعت لصاحبها بعد ما تنشرها. تنتهي ${esc(arabicDate(data.expiresAt))}.</p>`
    : `
    <h2>رابط الصفحة</h2>
    <code class="lv-link">${esc(data.url)}</code>
    <div class="lv-adm__row">
      <button class="lv-btn lv-btn--mini" type="button" data-copy="link">انسخ الرابط</button>
      <button class="lv-btn lv-btn--ghost lv-btn--mini" type="button" data-copy="message">انسخ رسالة جاهزة</button>
      <a class="lv-btn lv-btn--ghost lv-btn--mini" href="${esc(data.url)}" target="_blank" rel="noopener noreferrer">افتحها</a>
    </div>
    <p class="lv-adm__note">تبقى مفتوحة حتى ${esc(arabicDate(data.expiresAt))}. أرسلها للعميل على واتساب.</p>`;

  const message = `أهلاً، صفحتك جاهزة 🎁\n${data.url}\n\nافتحها من الموبايل، ودوس «افتح الرسالة».`;
  const publish = box.querySelector("[data-publish]");
  if (publish) {
    publish.addEventListener("click", async () => {
      publish.disabled = true;
      const { ok, data: result } = await call("publish", { id: data.id });
      if (!ok) {
        publish.disabled = false;
        note(result.message || "تعذّر النشر.", "bad");
        return;
      }
      note("الصفحة اتنشرت.", "ok");
      showResult({ ...data, status: "live", url: result.url || data.url });
      await refresh();
    });
  }
  box.querySelectorAll("[data-copy]").forEach((button) => {
    button.addEventListener("click", async () => {
      const what = button.getAttribute("data-copy");
      const done = await copy(what === "preview" ? data.previewUrl : what === "link" ? data.url : message);
      note(done ? "نسخت." : "تعذّر النسخ. حدّد النص يدويًا.", done ? "ok" : "bad");
    });
  });
  box.scrollIntoView({ behavior: "smooth", block: "start" });
};

const save = async (event) => {
  event.preventDefault();
  clearNote();
  const form = state.form;
  const current = tier();

  if (!form.from.trim() || !form.to.trim()) return note("الاسمان مطلوبان.", "bad");
  if (form.message.trim().length < 10) return note("الرسالة قصيرة جدًا.", "bad");
  if (form.message.length > current.messageMax) {
    return note(`الرسالة أطول من حدّ هذا الطابق (${current.messageMax} حرفًا).`, "bad");
  }
  if (form.mapUrl.trim() && !/^https?:\/\/\S+$/i.test(form.mapUrl.trim())) {
    return note("رابط الخريطة يجب أن يبدأ بـ https://", "bad");
  }
  if (form.musicKind === "link" && !/^https?:\/\/\S+$/i.test(form.musicUrl.trim())) {
    return note("رابط الموسيقى يجب أن يبدأ بـ https://", "bad");
  }
  if (form.musicKind === "upload" && !form.musicPath) {
    return note("ارفع ملف الصوت أولًا.", "bad");
  }

  const saveButton = document.getElementById("f-save");
  saveButton.disabled = true;
  saveButton.textContent = "جارٍ…";

  const payload = {
    id: state.editing || undefined,
    tier: form.tier,
    days: Number(form.days) || DURATIONS[0].days,
    notifyEmail: String(form.notifyEmail || "").trim(),
    guestAlbum: form.guestAlbum !== false,
    reviewGuestPhotos: form.reviewGuestPhotos === true,
    voice: form.voice || null,
    opensOn: form.opensOn || "",
    data: {
      customer: form.customer,
      from: form.from,
      to: form.to,
      mode: form.mode,
      occasion: form.occasion,
      eventDate: form.eventDate,
      eventTime: form.eventTime,
      venue: form.venue,
      mapUrl: form.mapUrl,
      grade: form.grade || "",
      message: form.message,
      theme: current.themes < THEMES.length ? "rose" : form.theme,
    },
    // تعديل بلا لمس الصور: ما نبعتهاش أصلًا، فلا تُمسح صورة لم تُقرأ.
    photos:
      state.editing && !state.photosDirty
        ? null
        : state.photos.map((photo) => ({ name: photo.name, dataUrl: photo.dataUrl })),
    music:
      form.musicKind === "track"
        ? { kind: "track", track: form.track }
        : form.musicKind === "upload"
        ? { kind: "upload", path: form.musicPath, name: form.musicName, bytes: form.musicBytes }
        : form.musicKind === "soundcloud"
        ? { kind: "soundcloud", url: form.musicUrl }
        : form.musicKind === "link"
        ? { kind: "link", url: form.musicUrl }
        : null,
    photos: state.photos.map((photo, index) => ({ slot: `p${index + 1}`, dataUrl: photo.dataUrl })),
  };

  const editing = state.editing;
  const { ok, data } = await call(editing ? "update" : "create", payload);
  if (!ok) {
    saveButton.disabled = false;
    saveButton.textContent = editing ? "احفظ التعديل" : "أنشئ الصفحة";
    note(data.message || "تعذّر حفظ الصفحة.", "bad");
    return;
  }

  state.editing = "";
  state.photos = [];
  state.form = {
    tier: form.tier,
    customer: "",
    from: "",
    to: "",
    occasion: "love",
    eventDate: "",
    eventTime: "",
    venue: "",
    mapUrl: "",
    message: "",
    theme: "rose",
    musicKind: "track",
    track: "whisper",
    musicUrl: "",
    musicPath: "",
    musicName: "",
    musicBytes: 0,
    days: 180,
    notifyEmail: "",
  };
  renderStudio();
  note(editing ? "حُفظت التعديلات، والرابط كما هو." : "الصفحة جاهزة.", "ok");
  showResult(data);
  await refresh();
};

const refresh = async () => {
  const { ok, data } = await call("list");
  if (!ok) return;
  state.pages = data.pages || [];
  renderList();
};

// ------------------------------------------------------------ القائمة

const stamp = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  try {
    return date.toLocaleString("ar-EG", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  } catch (error) {
    return "";
  }
};

const guestsHtml = (data) => {
  if (!data.entries.length) return `<p class="lv-guests__empty">لا تأكيدات بعد.</p>`;
  const rows = data.entries
    .map(
      (entry) => `<li class="lv-guest" data-attend="${entry.attending === "yes" ? "yes" : "no"}">
        <span class="lv-guest__name">${esc(entry.name)}${
        Number(entry.guests) > 1 ? ` <i>+${Number(entry.guests) - 1}</i>` : ""
      }</span>
        <span class="lv-guest__state">${entry.attending === "yes" ? "جاي" : "مش هقدر"}</span>
        ${entry.blessing ? `<p class="lv-guest__note">${esc(entry.blessing)}</p>` : ""}
        <time class="lv-guest__time">${esc(stamp(entry.at))}</time>
        <button class="lv-btn lv-btn--ghost lv-btn--mini" type="button" data-act="delrsvp" data-path="${esc(
          entry.path || ""
        )}">احذف</button>
      </li>`
    )
    .join("");
  return `<p class="lv-guests__head"><b>${data.people != null ? data.people : data.yes}</b> شخص جاي · <b>${data.no}</b> معتذر · ${data.total} ردّ</p>
    <ul class="lv-guests__list">${rows}</ul>
    <button class="lv-btn lv-btn--ghost lv-btn--mini" type="button" data-act="copy-guests">انسخ الأسماء</button>`;
};

const rowHtml = (page) => {
  const live = page.status === "live";
  const occasion = OCCASION(page.data.occasion);
  return `
    <article class="lv-item" data-id="${esc(page.id)}">
      <div class="lv-item__top">
        <h3 class="lv-item__names">${esc(page.data.from)} <span aria-hidden="true">→</span> ${esc(page.data.to)}</h3>
        <span class="lv-badge ${page.status === "draft" ? "lv-badge--draft" : live ? "lv-badge--live" : "lv-badge--dead"}">${
          page.status === "draft" ? "مسودة" : live ? "مفتوحة" : "ملغاة"
        }</span>
        <span class="lv-badge">${esc(TIER(page.tier).name)}</span>
        <span class="lv-badge">${esc(occasion.label)}</span>
      </div>
      <p class="lv-item__meta">
        ${page.data.customer ? `الطالب: ${esc(page.data.customer)} · ` : ""}
        ${esc(arabicDate(page.createdAt))} · تنتهي ${esc(arabicDate(page.expiresAt))} · ${page.photos.length} صور
        ${page.music ? (page.music.kind === "link" ? " · موسيقى: رابط" : " · موسيقى") : ""}
      </p>
      <p class="lv-item__msg">${esc(page.data.message)}</p>
      <div class="lv-item__photos" data-photos></div>
      <div class="lv-qr" data-qr hidden></div>
      <div class="lv-guests" data-guestphotos><p class="lv-guests__empty">بنقرأ صور الضيوف…</p></div>
      ${
        occasion.rsvp
          ? `<div class="lv-guests" data-guests hidden><p class="lv-guests__empty">بنقرأ التأكيدات…</p></div>`
          : ""
      }
      <div class="lv-item__actions">
        ${
          page.status === "draft"
            ? '<button class="lv-btn lv-btn--mini" type="button" data-act="publish">انشر الصفحة</button>'
            : '<button class="lv-btn lv-btn--ghost lv-btn--mini" type="button" data-act="copy">انسخ الرابط</button>'
        }
        ${
          page.status === "draft" && page.previewUrl
            ? '<button class="lv-btn lv-btn--ghost lv-btn--mini" type="button" data-act="copy-preview">انسخ رابط المعاينة</button>'
            : ""
        }
        <button class="lv-btn lv-btn--ghost lv-btn--mini" type="button" data-act="qr">رمز QR</button>
        <button class="lv-btn lv-btn--ghost lv-btn--mini" type="button" data-act="card">بطاقة للطباعة</button>
        <button class="lv-btn lv-btn--ghost lv-btn--mini" type="button" data-act="guestphotos">صور الضيوف</button>
        <button class="lv-btn lv-btn--ghost lv-btn--mini" type="button" data-act="message">انسخ رسالة</button>
        ${
          occasion.rsvp
            ? '<button class="lv-btn lv-btn--ghost lv-btn--mini" type="button" data-act="guests">تأكيدات الحضور</button>'
            : ""
        }
        <button class="lv-btn lv-btn--ghost lv-btn--mini" type="button" data-act="edit">تعديل</button>
        ${live ? '<button class="lv-btn lv-btn--ghost lv-btn--mini" type="button" data-act="revoke">ألغِ الرابط</button>' : ""}
        <button class="lv-btn lv-btn--ghost lv-btn--mini" type="button" data-act="extend">مدّد الأجل</button>
        <button class="lv-btn lv-btn--ghost lv-btn--mini" type="button" data-act="delete">حذف</button>
      </div>
    </article>`;
};

const loadThumbs = async (page, box) => {
  for (const slot of page.photos) {
    try {
      const response = await fetch(`${API}?a=photo`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ key: state.key, id: page.id, slot }),
      });
      if (!response.ok) continue;
      const url = URL.createObjectURL(await response.blob());
      const image = document.createElement("img");
      image.src = url;
      image.alt = "";
      box.appendChild(image);
    } catch (error) {
      /* صورة واحدة تالفة لا تُسقط الصف */
    }
  }
};

const renderList = () => {
  const list = document.getElementById("list");
  const count = document.getElementById("list-count");
  if (!list) return;
  if (!state.pages.length) {
    list.innerHTML = "";
    if (count) count.textContent = "لا صفحات بعد.";
    return;
  }
  if (count) count.textContent = `${state.pages.length} صفحة.`;
  list.innerHTML = state.pages.map(rowHtml).join("");
  state.pages.forEach((page) => {
    const row = list.querySelector(`[data-id="${page.id}"] [data-photos]`);
    if (row && page.photos.length) loadThumbs(page, row);
    // قسم صور الضيوف ظاهر دائمًا: وجوده أو غيابه مايكونش لغزًا.
    loadGuestPhotos(page);
  });
};

const guestThumb = async (box, id, slot) => {
  const image = box.querySelector(`[data-guestthumb="${slot}"]`);
  if (!image) return;
  try {
    const response = await fetch(`${API}?a=photo`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ key: state.key, id, slot }),
    });
    if (!response.ok) return;
    image.src = URL.createObjectURL(await response.blob());
  } catch (error) {
    /* صورة واحدة تالفة لا تُسقط القسم */
  }
};

const renderGuestPhotos = (box, data, pageId) => {
  if (!box) return;
  if (!data || !data.ok) {
    box.innerHTML = '<p class="lv-guests__empty">تعذّر قراءة صور الضيوف.</p>';
    return;
  }
  if (data.album === false) {
    box.innerHTML = '<p class="lv-guests__head">صور الضيوف: الألبوم مقفول في الصفحة دي، ومفيش رفع فيها.</p>';
    return;
  }
  const head = `<p class="lv-guests__head">صور الضيوف: ${data.approved} في الصفحة من ${data.limit}${
    data.pending.length ? ` · ${data.pending.length} بانتظار موافقتك` : ""
  }${data.review ? "" : " · بتظهر على طول"}</p>`;

  const approved = (data.items || [])
    .map(
      (item) => `<figure class="lv-guestphoto" data-slot="${esc(item.slot)}">
        <img alt="" data-guestthumb="${esc(item.slot)}">
        <div class="lv-guestphoto__row">
          <button class="lv-btn lv-btn--ghost lv-btn--mini" type="button" data-act="deletephoto" data-slot="${esc(
            item.slot
          )}">احذف من الصفحة</button>
        </div>
      </figure>`
    )
    .join("");

  const pending = (data.pending || [])
    .map(
      (item) => `<figure class="lv-guestphoto" data-key="${esc(item.key)}">
        <img src="${esc(item.dataUrl)}" alt="">
        <div class="lv-guestphoto__row">
          <button class="lv-btn lv-btn--mini" type="button" data-act="approvephoto" data-key="${esc(item.key)}">موافق</button>
          <button class="lv-btn lv-btn--ghost lv-btn--mini" type="button" data-act="rejectphoto" data-key="${esc(
            item.key
          )}">رفض</button>
        </div>
      </figure>`
    )
    .join("");

  const empty = data.review ? "لا توجد صور بانتظار الموافقة." : "لا توجد صور من الضيوف لسه.";
  box.innerHTML = `${head}${approved ? `<div class="lv-guestphotos">${approved}</div>` : ""}${
    pending ? `<div class="lv-guestphotos">${pending}</div>` : ""
  }${!approved && !pending ? `<p class="lv-guests__empty">${empty}</p>` : ""}`;

  (data.items || []).forEach((item) => guestThumb(box, pageId, item.slot));
};

const loadGuestPhotos = async (page) => {
  const row = document.querySelector(`[data-id="${page.id}"] [data-guestphotos]`);
  if (!row) return;
  const { ok, data } = await call("guestPhotos", { id: page.id });
  renderGuestPhotos(row, ok ? data : null, page.id);
};

const startEdit = async (page) => {
  clearNote();
  state.editing = page.id;
  state.form = {
    tier: page.tier || "music",
    customer: page.data.customer || "",
    from: page.data.from || "",
    to: page.data.to || "",
    mode: page.data.mode || (page.data.layout === "invitation" ? "invitation" : "congratulation"),
    occasion: page.data.occasion || "love",
    eventDate: page.data.eventDate || "",
    eventTime: page.data.eventTime || "",
    venue: page.data.venue || "",
    mapUrl: page.data.mapUrl || "",
    grade: page.data.grade || "",
    message: page.data.message || "",
    theme: page.data.theme || "rose",
    musicKind: page.music
      ? ["upload", "soundcloud", "link", "track"].includes(page.music.kind)
        ? page.music.kind
        : "track"
      : "none",
    track: (page.music && page.music.track) || "whisper",
    musicUrl: (page.music && page.music.url) || "",
    musicPath: (page.music && page.music.path) || "",
    musicName: (page.music && page.music.name) || "",
    musicBytes: (page.music && page.music.bytes) || 0,
    days: page.days || DURATIONS[0].days,
    guestAlbum: page.guestAlbum !== false,
    reviewGuestPhotos: page.reviewGuestPhotos === true,
    voice: page.voice || null,
    opensOn: page.opensOn || "",
    notifyEmail: page.notifyEmail || "",
  };
  const loaded = [];
  const missing = [];
  for (const slot of page.photos) {
    try {
      const response = await fetch(`${API}?a=photo`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ key: state.key, id: page.id, slot }),
      });
      if (!response.ok) continue;
      const blob = await response.blob();
      const dataUrl = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.readAsDataURL(blob);
      });
      if (dataUrl) loaded.push({ name: slot, dataUrl });
      else missing.push(slot);
    } catch (error) {
      missing.push(slot);
    }
  }
  // صورة واحدة لم تُقرأ = النموذج ناقص. الحفظ من نموذج ناقص معناه حذف صور،
  // فنرفض فتح التعديل بدل ما نضحّي بصورة.
  if (missing.length) {
    state.editing = "";
    note("تعذّر تحميل صور الصفحة كلها. ما فتحناش التعديل عشان ما نمسحش صورة بالغلط — جرّب تاني.", "bad");
    return;
  }
  state.photos = loaded;
  state.photosDirty = false;
  renderStudio();
  note("الصفحة محمّلة في النموذج. احفظ لتصبح التعديلات على الرابط نفسه.", "ok");
  window.scrollTo({ top: 0, behavior: "smooth" });
};

document.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-act]");
  if (!button) return;
  const row = button.closest("[data-id]");
  if (!row) return;
  const id = row.getAttribute("data-id");
  const page = state.pages.find((item) => item.id === id);
  if (!page) return;
  const act = button.getAttribute("data-act");

  if (act === "copy") {
    const done = await copy(page.url);
    note(done ? "نسخت الرابط." : "تعذّر النسخ.", done ? "ok" : "bad");
    return;
  }
  if (act === "copy-preview") {
    const done = await copy(page.previewUrl || "");
    note(done ? "نسخت رابط المعاينة." : "تعذّر النسخ.", done ? "ok" : "bad");
    return;
  }
  if (act === "publish") {
    if (!window.confirm(`نشر صفحة «${page.data.to}»؟ بعد النشر يفتحها أي شخص يملك الرابط.`)) return;
    button.disabled = true;
    const { ok, data } = await call("publish", { id });
    if (!ok) {
      button.disabled = false;
      note(data.message || "تعذّر النشر.", "bad");
      return;
    }
    note("الصفحة اتنشرت.", "ok");
    await refresh();
    return;
  }
  if (act === "message") {
    const done = await copy(`أهلاً، صفحتك جاهزة 🎁\n${page.url}\n\nافتحها من الموبايل، ودوس «افتح الرسالة».`);
    note(done ? "نسخت الرسالة." : "تعذّر النسخ.", done ? "ok" : "bad");
    return;
  }
  if (act === "guestphotos") {
    button.disabled = true;
    await loadGuestPhotos(page);
    button.disabled = false;
    return;
  }
  if (act === "deletephoto") {
    const box = row.querySelector("[data-guestphotos]");
    const slot = button.getAttribute("data-slot");
    if (!window.confirm("تحذف الصورة دي من الصفحة؟ مش هترجع تاني.")) return;
    button.disabled = true;
    const { ok, data } = await call("deleteGuestPhoto", { id, slot });
    if (!ok) {
      button.disabled = false;
      note(data.message || "تعذّر الحذف.", "bad");
      return;
    }
    const figure = box ? box.querySelector(`[data-slot="${slot}"]`) : null;
    if (figure) figure.remove();
    note("الصورة اتحذفت من الصفحة.", "ok");
    await loadGuestPhotos(page);
    return;
  }

  if (act === "approvephoto" || act === "rejectphoto") {
    const box = row.querySelector("[data-guestphotos]");
    const key = button.getAttribute("data-key");
    button.disabled = true;
    const { ok, data } = await call(act === "approvephoto" ? "approvePhoto" : "rejectPhoto", { id, photoKey: key });
    if (!ok) {
      button.disabled = false;
      note(data.message || "تعذّر.", "bad");
      return;
    }
    const figure = box ? box.querySelector(`[data-key="${key}"]`) : null;
    if (figure) figure.remove();
    if (box && !box.querySelectorAll(".lv-guestphoto").length) await loadGuestPhotos(page);
    note(act === "approvephoto" ? "الصورة ظهرت في الصفحة." : "الصورة اترفضت واتمسحت.", "ok");
    if (act === "approvephoto") await refresh();
    return;
  }
  if (act === "card") {
    const target = page.status === "draft" && page.previewUrl ? page.previewUrl : page.url;
    const url = `${target.replace(/\/p\/([A-Za-z0-9_-]{16,40}).*$/, "/p/$1/card")}${
      page.status === "draft" && page.previewUrl ? `?preview=${page.previewUrl.split("preview=")[1] || ""}` : ""
    }`;
    window.open(url, "_blank", "noopener");
    return;
  }
  if (act === "qr") {
    const box = row.querySelector("[data-qr]");
    if (!box) return;
    if (!box.hidden) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    box.innerHTML = "";
    const canvas = document.createElement("canvas");
    try {
      drawQr(canvas, page.url, { size: 720, quiet: 4, dark: "#141018", light: "#ffffff" });
    } catch (error) {
      box.innerHTML = '<p class="lv-guests__empty">الرابط أطول من أن يُحوَّل إلى رمز.</p>';
      return;
    }
    const frame = document.createElement("div");
    frame.className = "lv-qr__frame";
    frame.appendChild(canvas);
    const caption = document.createElement("p");
    caption.className = "lv-qr__note";
    caption.textContent = "امسحه بالكاميرا، أو نزّل الصورة واطبعها على الدعوة.";
    const download = document.createElement("a");
    download.className = "lv-btn lv-btn--ghost lv-btn--mini";
    download.textContent = "نزّل الصورة";
    download.href = canvas.toDataURL("image/png");
    download.download = `ghazal-${page.id}.png`;
    box.appendChild(frame);
    box.appendChild(caption);
    box.appendChild(download);
    return;
  }
  if (act === "guests") {
    const box = row.querySelector("[data-guests]");
    if (!box) return;
    const open = box.hidden;
    box.hidden = !open;
    button.textContent = open ? "إخفاء التأكيدات" : "تأكيدات الحضور";
    if (!open) return;
    box.innerHTML = '<p class="lv-guests__empty">بنقرأ التأكيدات…</p>';
    const { ok, data } = await call("rsvps", { id });
    if (!ok) {
      box.innerHTML = '<p class="lv-guests__empty">تعذّر قراءة التأكيدات.</p>';
      return;
    }
    box.innerHTML = guestsHtml(data);
    return;
  }
  if (act === "delrsvp") {
    const box = row.querySelector("[data-guests]");
    const pathname = button.getAttribute("data-path");
    if (!pathname) return;
    if (!window.confirm("تحذف التأكيد ده؟")) return;
    button.disabled = true;
    const { ok, data } = await call("deleteRsvp", { id, rsvpPath: pathname });
    if (!ok) {
      button.disabled = false;
      note(data.message || "تعذّر الحذف.", "bad");
      return;
    }
    if (box) box.innerHTML = guestsHtml(data);
    note("التأكيد اتحذف.", "ok");
    return;
  }
  if (act === "copy-guests") {
    const box = row.querySelector("[data-guests]");
    const names = Array.from(box ? box.querySelectorAll(".lv-guest__name") : [])
      .map((node) => node.textContent.trim())
      .join("\n");
    const done = await copy(names || "لا أسماء بعد.");
    note(done ? "نسخت الأسماء." : "تعذّر النسخ.", done ? "ok" : "bad");
    return;
  }
  if (act === "edit") {
    await startEdit(page);
    return;
  }
  if (act === "revoke") {
    if (!window.confirm(`إلغاء رابط «${page.data.to}»؟ الرابط يتوقف حالًا وتُحذف صوره.`)) return;
    button.disabled = true;
    const { ok, data } = await call("revoke", { id });
    if (!ok) {
      button.disabled = false;
      note(data.message || "تعذّر الإلغاء.", "bad");
      return;
    }
    note("أُلغي الرابط وحُذفت صوره.", "ok");
    await refresh();
    return;
  }
  if (act === "extend") {
    button.disabled = true;
    const { ok, data } = await call("extend", { id, days: page.days || 180 });
    if (!ok) {
      button.disabled = false;
      note(data.message || "تعذّر مدّ الأجل.", "bad");
      return;
    }
    note(`صارت تنتهي في ${arabicDate(data.expiresAt)}.`, "ok");
    await refresh();
    return;
  }
  if (act === "delete") {
    if (!window.confirm(`حذف صفحة «${page.data.to}» نهائيًا؟ لا رجعة في هذا.`)) return;
    button.disabled = true;
    const { ok, data } = await call("delete", { id });
    if (!ok) {
      button.disabled = false;
      note(data.message || "تعذّر الحذف.", "bad");
      return;
    }
    note("حُذفت الصفحة.", "ok");
    await refresh();
  }
});

// ------------------------------------------------------------ البدء

const boot = async () => {
  try {
    const response = await fetch(`${API}?a=state`, { cache: "no-store" });
    const data = await response.json();
    state.enabled = Boolean(data && data.admin);
  } catch (error) {
    state.enabled = false;
  }
  if (!state.enabled) renderDisabled();
  else renderKeyGate();
};

boot();
