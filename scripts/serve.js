// خادم محلي للتجربة: يخدم الملفات الثابتة، ويمرّر /api إلى الدالتين نفسيهما
// التي تعملان على Vercel. لا شيء فيه خاص بالإنتاج.
//
// التشغيل:
//   GHAZAL_ADMIN_KEY=مفتاح-تجربة GHAZAL_LOCAL_DIR=/tmp/ghazal-store npm run dev
import http from "node:http";
import fsp from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pageHandler from "../api/page.js";
import adminHandler from "../api/admin.js";
import rsvpHandler from "../api/rsvp.js";
import cronHandler from "../api/cron.js";
import audioHandler from "../api/audio.js";
import guestPhotoHandler from "../api/guest-photo.js";
import notifyHandler from "../api/notify.js";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const port = Number(process.env.PORT || 3000);

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".mp3": "audio/mpeg",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

const readBody = async (req) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (!chunks.length) return undefined;
  const text = Buffer.concat(chunks).toString("utf8");
  try {
    return JSON.parse(text);
  } catch (error) {
    return text;
  }
};

const makeRes = (res) => {
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (body) => {
    if (!res.getHeader("content-type")) res.setHeader("content-type", "application/json; charset=utf-8");
    res.end(JSON.stringify(body));
    return res;
  };
  res.send = (body) => {
    res.end(body);
    return res;
  };
  return res;
};

const serveFile = async (res, filePath) => {
  try {
    const body = await fsp.readFile(filePath);
    res.setHeader("content-type", TYPES[path.extname(filePath)] || "application/octet-stream");
    res.end(body);
    return true;
  } catch (error) {
    return false;
  }
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  makeRes(res);

  if (url.pathname.startsWith("/api/")) {
    const name = url.pathname.slice(5);
    const handler = name === "page" ? pageHandler : name === "admin" ? adminHandler : name === "rsvp" ? rsvpHandler : name === "cron" ? cronHandler : name === "audio" ? audioHandler : name === "guest-photo" ? guestPhotoHandler : name === "notify" ? notifyHandler : null;
    if (!handler) {
      res.status(404).json({ ok: false, error: "no_route" });
      return;
    }
    req.query = Object.fromEntries(url.searchParams.entries());
    if (req.method === "POST") {
      const type = String(req.headers["content-type"] || "");
      if (type.startsWith("audio/") || type === "application/octet-stream") {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        req.body = Buffer.concat(chunks);
      } else {
        req.body = await readBody(req);
      }
    }
    await handler(req, res);
    return;
  }

  const clean = decodeURIComponent(url.pathname);
  if (clean === "/") {
    await serveFile(res, path.join(root, "index.html"));
    return;
  }
  if (/^\/p\/[A-Za-z0-9_-]{16,40}\/card\/?$/.test(clean)) {
    await serveFile(res, path.join(root, "card", "index.html"));
    return;
  }
  if (/^\/p\/[A-Za-z0-9_-]{16,40}\/?$/.test(clean)) {
    await serveFile(res, path.join(root, "p", "index.html"));
    return;
  }
  const direct = path.join(root, clean);
  if (direct.startsWith(root) && (await serveFile(res, direct))) return;
  if (await serveFile(res, path.join(direct, "index.html"))) return;
  res.status(404).setHeader("content-type", "text/html; charset=utf-8");
  res.end("<h1>404</h1>");
});

server.listen(port, () => console.log(`ghazal dev on http://localhost:${port}`));
