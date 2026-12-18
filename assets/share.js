// ==========================================================================
// المشاركة: ورقة المشاركة الأصلية، وصورة من تصميم الصفحة نفسها.
//
// لا شيء هنا يمرّ على طرف ثالث: الصورة تُرسم على canvas في المتصفح، ورمز QR
// يُولَّد بالكود الموجود في qr.js. لا علامة مائية، ولا اسم ضيف، ولا تتبّع.
//
// على الموبايل تُفتح ورقة المشاركة الأصلية وفيها كل التطبيقات المثبّتة، ومنها
// إنستجرام. ولا يوجد رابط ويب ينشر ستوري على إنستجرام، فلا نضع زرًّا يوهم بذلك:
// البدائل الظاهرة هي واتساب وفيسبوك ونسخ الرابط.
// ==========================================================================

import { drawQr } from "./qr.js";

const esc = (value) =>
  String(value == null ? "" : value).replace(/[&<>"']/g, (character) => {
    if (character === "&") return "&amp;";
    if (character === "<") return "&lt;";
    if (character === ">") return "&gt;";
    if (character === '"') return "&quot;";
    return "&#39;";
  });

const cssVar = (node, name, fallback) => {
  const value = getComputedStyle(node).getPropertyValue(name).trim();
  return value || fallback;
};

// ------------------------------------------------------------------ الرسم

const loadImage = (src) =>
  new Promise((resolve) => {
    if (!src) return resolve(null);
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });

const wrapLines = (ctx, text, maxWidth) => {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  words.forEach((word) => {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  });
  if (line) lines.push(line);
  return lines;
};

const drawCover = (ctx, image, x, y, width, height, radius) => {
  ctx.save();
  ctx.beginPath();
  const r = Math.min(radius, width / 2, height / 2);
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
  ctx.clip();
  if (image) {
    const scale = Math.max(width / image.width, height / image.height);
    const drawWidth = image.width * scale;
    const drawHeight = image.height * scale;
    ctx.drawImage(image, x + (width - drawWidth) / 2, y + (height - drawHeight) / 2, drawWidth, drawHeight);
  } else {
    ctx.fillStyle = "rgba(0,0,0,0.12)";
    ctx.fillRect(x, y, width, height);
  }
  ctx.restore();
};

const drawFrame = (ctx, x, y, width, height, radius, color) => {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 6;
  ctx.beginPath();
  const r = Math.min(radius, width / 2, height / 2);
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
};

/**
 * يرسم صورة المشاركة من تصميم الصفحة نفسها.
 * size: { width, height }، والرسم يتكيّف مع المقاس.
 */
export const renderShareImage = async ({ size, page, node }) => {
  const { width, height } = size;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  const bg = cssVar(node, "--lv-bg", "#1b0f17");
  const bg2 = cssVar(node, "--lv-bg2", "#3a1a2c");
  const ink = cssVar(node, "--lv-ink", "#fdf3ea");
  const soft = cssVar(node, "--lv-soft", "rgba(253,243,234,0.72)");
  const gold = cssVar(node, "--lv-gold", "#e6c79c");
  const line = cssVar(node, "--lv-line", "rgba(230,199,156,0.34)");
  const glow = cssVar(node, "--lv-glow", "rgba(230,160,190,0.34)");
  const display = cssVar(node, "--font-display", "Amiri, serif");
  const body = cssVar(node, "--font-body", "Almarai, sans-serif");

  // الخلفية بتدرّج المظهر، ونفس الهالة التي في أعلى الصفحة.
  const gradient = ctx.createLinearGradient(0, 0, width * 0.3, height);
  gradient.addColorStop(0, bg);
  gradient.addColorStop(0.62, bg2);
  gradient.addColorStop(1, bg);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  const halo = ctx.createRadialGradient(width / 2, -height * 0.05, 0, width / 2, -height * 0.05, height * 0.55);
  halo.addColorStop(0, glow);
  halo.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, width, height);

  const data = page.data || {};
  const occasion = page.occasion || "";
  const dateLine = page.dateLine || "";
  const names = page.names || "";
  const vertical = height > width;

  const padding = Math.round(width * 0.09);
  const contentWidth = width - padding * 2;

  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.direction = "rtl";

  let cursorY = vertical ? Math.round(height * 0.11) : Math.round(height * 0.1);

  // سطر المناسبة
  ctx.fillStyle = gold;
  ctx.font = `700 ${Math.round(width * 0.032)}px ${body}`;
  ctx.fillText(occasion, width / 2, cursorY);

  // الأسماء
  cursorY += Math.round(width * 0.105);
  const nameSize = vertical ? Math.round(width * 0.115) : Math.round(width * 0.085);
  ctx.fillStyle = ink;
  ctx.font = `700 ${nameSize}px ${display}`;
  const nameLines = wrapLines(ctx, names, contentWidth * 0.92);
  nameLines.slice(0, 2).forEach((line, index) => {
    ctx.fillText(line, width / 2, cursorY + index * Math.round(nameSize * 1.05));
  });
  cursorY += (Math.min(nameLines.length, 2) - 1) * Math.round(nameSize * 1.05);

  // خط فاصل
  cursorY += Math.round(width * 0.055);
  ctx.strokeStyle = line;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(width / 2 - contentWidth * 0.16, cursorY);
  ctx.lineTo(width / 2 + contentWidth * 0.16, cursorY);
  ctx.stroke();

  // التاريخ أو الصف
  if (dateLine) {
    cursorY += Math.round(width * 0.055);
    ctx.fillStyle = soft;
    ctx.font = `400 ${Math.round(width * 0.036)}px ${body}`;
    ctx.fillText(dateLine, width / 2, cursorY);
  }

  // الصورة: في الستوري كبيرة، وفي المربّع أصغر لتبقى المساحة للنص.
  const image = await loadImage(page.photo);
  const photoWidth = vertical ? contentWidth : contentWidth * 0.52;
  const photoHeight = vertical ? Math.round(height * 0.5) : Math.round(photoWidth * 0.78);
  const photoX = vertical ? padding : width / 2 - photoWidth / 2;
  const photoY = cursorY + Math.round(width * 0.06);
  drawCover(ctx, image, photoX, photoY, photoWidth, photoHeight, Math.round(width * 0.03));
  drawFrame(ctx, photoX, photoY, photoWidth, photoHeight, Math.round(width * 0.03), gold);

  // الأسفل: رمز QR وحده، بلا كلام كثير.
  const qrSize = Math.round(width * (vertical ? 0.22 : 0.17));
  const qrY = height - padding - qrSize;
  const qrCanvas = document.createElement("canvas");
  drawQr(qrCanvas, page.url, { size: qrSize, quiet: 1, dark: bg, light: "#ffffff" });
  const qrX = width / 2 - qrSize / 2;
  ctx.save();
  ctx.fillStyle = "#ffffff";
  const pad = Math.round(qrSize * 0.06);
  ctx.beginPath();
  const radius = Math.round(qrSize * 0.08);
  const bx = qrX - pad;
  const by = qrY - pad;
  const bw = qrSize + pad * 2;
  ctx.moveTo(bx + radius, by);
  ctx.arcTo(bx + bw, by, bx + bw, by + bw, radius);
  ctx.arcTo(bx + bw, by + bw, bx, by + bw, radius);
  ctx.arcTo(bx, by + bw, bx, by, radius);
  ctx.arcTo(bx, by, bx + bw, by, radius);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.drawImage(qrCanvas, qrX, qrY, qrCanvas.width, qrCanvas.height);

  return canvas;
};

// --------------------------------------------------------------- التنزيل

const download = (canvas, name) =>
  new Promise((resolve) => {
    canvas.toBlob((blob) => {
      if (!blob) return resolve(false);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      resolve(true);
    }, "image/png");
  });

// ------------------------------------------------------------ التركيب

export const mountShare = (container, options) => {
  if (!container) return;
  const { page, node } = options;
  const url = page.url;

  const canNative = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(`${page.shareText}\n${url}`)}`;
  const facebook = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;

  container.innerHTML = `
    <section class="lv-share lv-reveal" id="lv-share">
      <p class="lv-share__label">شارك الصفحة</p>
      <button class="lv-btn lv-share__main" type="button" id="lv-share-open">شارك من موبايلك</button>
      <div class="lv-share__row">
        <a class="lv-share__alt" href="${esc(whatsapp)}" target="_blank" rel="noopener noreferrer nofollow">واتساب</a>
        <a class="lv-share__alt" href="${esc(facebook)}" target="_blank" rel="noopener noreferrer nofollow">فيسبوك</a>
        <button class="lv-share__alt" type="button" id="lv-share-copy">انسخ الرابط</button>
      </div>
      <p class="lv-share__note" id="lv-share-note">
        على الموبايل بتفتح قائمة المشاركة وفيها كل التطبيقات، وإنستجرام معاها. مفيش زر ينشر ستوري على إنستجرام من المتصفح،
        فاختارها من القائمة.
      </p>

      <p class="lv-share__label lv-share__label--second">صورة من الصفحة</p>
      <div class="lv-share__row">
        <button class="lv-share__alt" type="button" id="lv-share-story">ستوري ١٠٨٠×١٩٢٠</button>
        <button class="lv-share__alt" type="button" id="lv-share-post">بوست ١٠٨٠×١٠٨٠</button>
      </div>
      <p class="lv-share__note" id="lv-share-img-note">الصورة بتترسم من تصميم الصفحة نفسه، وفيها رمز QR يرجع للصفحة.</p>
    </section>`;

  const note = container.querySelector("#lv-share-note");
  const imgNote = container.querySelector("#lv-share-img-note");

  const open = container.querySelector("#lv-share-open");
  if (!canNative) open.textContent = "انسخ الرابط وابعته";
  open.addEventListener("click", async () => {
    if (canNative) {
      try {
        await navigator.share({ title: page.title, text: page.shareText, url });
        return;
      } catch (error) {
        if (error && error.name === "AbortError") return;
      }
    }
    const done = await copyLink(url);
    if (note) note.textContent = done ? "الرابط اتنسخ. الصقه في أي تطبيق." : "انسخ الرابط من شريط المتصفح.";
  });

  container.querySelector("#lv-share-copy").addEventListener("click", async () => {
    const done = await copyLink(url);
    if (note) note.textContent = done ? "الرابط اتنسخ." : "مقدرناش ننسخ، انسخه من شريط المتصفح.";
  });

  const makeImage = async (button, size, label) => {
    button.addEventListener("click", async () => {
      button.disabled = true;
      if (imgNote) imgNote.textContent = "بنرسم الصورة…";
      try {
        await document.fonts.ready;
        const canvas = await renderShareImage({ size, page, node });
        // على الموبايل: نفس ورقة المشاركة، لكن بالصورة نفسها.
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
        const file = blob ? new File([blob], `ghazal-${size.width}x${size.height}.png`, { type: "image/png" }) : null;
        if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
          try {
            await navigator.share({ files: [file], title: page.title, text: page.shareText });
            if (imgNote) imgNote.textContent = "الصورة جاهزة.";
            return;
          } catch (error) {
            if (error && error.name === "AbortError") {
              if (imgNote) imgNote.textContent = "الصورة جاهزة.";
              return;
            }
          }
        }
        const saved = await download(canvas, `ghazal-${label}.png`);
        if (imgNote) imgNote.textContent = saved ? "الصورة نزلت على جهازك." : "مقدرناش نحفظ الصورة.";
      } catch (error) {
        if (imgNote) imgNote.textContent = "مقدرناش نرسم الصورة.";
      } finally {
        button.disabled = false;
      }
    });
  };

  makeImage(container.querySelector("#lv-share-story"), { width: 1080, height: 1920 }, "story");
  makeImage(container.querySelector("#lv-share-post"), { width: 1080, height: 1080 }, "post");
};

const copyLink = async (text) => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (error) {
    const field = document.createElement("textarea");
    field.value = text;
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.appendChild(field);
    field.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch (failure) {
      ok = false;
    }
    field.remove();
    return ok;
  }
};
