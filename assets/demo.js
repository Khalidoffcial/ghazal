// زر واتساب في شريط صفحة المثال. الرقم من data.js وحده.
import { WHATSAPP_NUMBER, WHATSAPP_TEXT } from "./data.js";

const digits = String(WHATSAPP_NUMBER || "").replace(/\D/g, "");
if (digits) {
  document.querySelectorAll("[data-wa]").forEach((link) => {
    link.href = `https://wa.me/${digits}?text=${encodeURIComponent(WHATSAPP_TEXT)}`;
    link.hidden = false;
  });
}
