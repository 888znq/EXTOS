"use strict";
// EXTOS Cloud Server for Render — serves your full EXTOS Split-Pane Browser OS over HTTPS + /ws-bridge live sync.
// Build: npm install   |   Start: npm start (node extos-server.js)
const http = require("http");
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const crypto = require("crypto");

try { require("./config"); } catch (e) { if (e.code !== "MODULE_NOT_FOUND") throw e; }
try { require("./devpatch").attach(http); } catch (e) { console.error("[EXTOS-DEVPATCH] skipped:", e.message); }

const { createWsBridge } = require("./src/ws-bridge");
const { createHotCacheWebhook } = require("./src/hotcache-webhook");
let contextGraphMod = null;
try { contextGraphMod = require("./context-graph"); } catch (e) { contextGraphMod = null; }

const PORT = Number(process.env.PORT) || 3000;
const ROOT = path.resolve(__dirname);
const ADMIN_KEY = String(process.env.ADMIN_KEY || "");
const BOOT_ID = Date.now().toString(36) + crypto.randomBytes(4).toString("hex");
const assetCache = new Map();

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".wasm": "application/wasm",
  ".txt": "text/plain; charset=utf-8"
};

const BLOCKED_RE = /(^|\/)(\.git|\.github|\.devpatch|\.env|config\.js|extos-server\.js|server\.js|supervisor\.js|devpatch\.js|context-graph\.js|autotrade\.js|settings\.js|package(-lock)?\.json)$/i;

function log(type, msg) {
  console.log(`[${new Date().toISOString()}] [EXTOS:${type}] ${msg}`);
}

function sendJson(res, code, obj) {
  res.writeHead(code, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(obj));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", chunk => {
      data += chunk;
      if (data.length > 524288) { reject(new Error("Body too large")); req.destroy(); }
    });
    req.on("end", () => {
      if (!data.trim()) { resolve({}); return; }
      try { resolve(JSON.parse(data)); } catch { reject(new Error("Invalid JSON")); }
    });
    req.on("error", reject);
  });
}

function adminOk(req) {
  if (!ADMIN_KEY) return true;
  const got = Buffer.from(String(req.headers["x-admin-key"] || ""), "utf8");
  const want = Buffer.from(ADMIN_KEY, "utf8");
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

function getCached(absPath) {
  try {
    const st = fs.statSync(absPath);
    if (!st.isFile()) return null;
    const hit = assetCache.get(absPath);
    if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size && hit.ino === st.ino) return hit;
    const raw = fs.readFileSync(absPath);
    const gz = zlib.gzipSync(raw, { level: 6 });
    const etag = `W/"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}-${(st.ino || 0).toString(16)}"`;
    const entry = { mtimeMs: st.mtimeMs, size: st.size, ino: st.ino, raw, gz, etag };
    assetCache.set(absPath, entry);
    return entry;
  } catch {
    assetCache.delete(absPath);
    return null;
  }
}

function serveFile(req, res, relPath) {
  const clean = String(relPath || "").replace(/^\/+/, "");
  if (!clean || BLOCKED_RE.test(clean)) return false;
  const abs = path.resolve(ROOT, clean);
  if (abs !== ROOT && !abs.startsWith(ROOT + path.sep)) return false;
  const ext = path.extname(abs).toLowerCase();
  const mime = MIME[ext];
  if (!mime) return false;
  const item = getCached(abs);
  if (!item) return false;
  if (req.headers["if-none-match"] === item.etag) {
    res.writeHead(304, { "ETag": item.etag, "Cache-Control": "no-cache", "Vary": "Accept-Encoding" });
    res.end();
    return true;
  }
  const useGz = item.raw.length >= 256 && /\bgzip\b/i.test(String(req.headers["accept-encoding"] || ""));
  const hdrs = {
    "Content-Type": mime,
    "Cache-Control": "no-cache",
    "ETag": item.etag,
    "Vary": "Accept-Encoding"
  };
  if (useGz) hdrs["Content-Encoding"] = "gzip";
  res.writeHead(200, hdrs);
  res.end(useGz ? item.gz : item.raw);
  return true;
}

let bridge = null;
const handleHotCacheWebhook = createHotCacheWebhook({ bridge: () => bridge });

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const pathname = u.pathname;

  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Admin-Key, X-Bridge-Secret, x-dev-secret");
  if (req.method === "OPTIONS") { res.writeHead(204); res.end(); return; }

  if (pathname === "/ping") {
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
    res.end("ok");
    return;
  }

  if (pathname === "/bridge/status" || pathname === "/health") {
    return sendJson(res, 200, bridge ? bridge.getStatus() : { ok: true, bootId: BOOT_ID, connected: 0 });
  }

  // Fallback local Context Graph API endpoints (active even if DEV_PATCH=0)
  if (pathname === "/api/context-atlas" || pathname === "/api/context-preview" || pathname === "/api/context-slice" || pathname === "/api/context-grep") {
    if (!contextGraphMod) return sendJson(res, 503, { ok: false, error: "context-graph.js unavailable" });
    try {
      const cg = contextGraphMod.getContextGraph({ root: ROOT });
      if (pathname === "/api/context-atlas" && req.method === "GET") {
        cg.build(u.searchParams.get("refresh") === "1");
        return sendJson(res, 200, cg.getAtlas());
      }
      if (req.method === "POST") {
        const body = await readJsonBody(req);
        if (pathname === "/api/context-preview") return sendJson(res, 200, cg.getPreview(body.targets || body.files || []));
        if (pathname === "/api/context-slice") return sendJson(res, 200, cg.getSliceBundle(body));
        if (pathname === "/api/context-grep") return sendJson(res, 200, cg.grepRepos(body));
      }
      return sendJson(res, 405, { ok: false, error: "Method not allowed" });
    } catch (e) {
      return sendJson(res, 500, { ok: false, error: String((e && e.message) || e) });
    }
  }

  if (req.method === "POST" && pathname === "/bridge/dispatch") {
    if (!adminOk(req)) return sendJson(res, 401, { ok: false, error: "Admin key required" });
    try {
      const body = await readJsonBody(req);
      const out = bridge.broadcast(String(body.type || "extos_event"), body.payload || {}, { role: body.role || null });
      return sendJson(res, 200, { ok: true, ...out });
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: String((e && e.message) || e) });
    }
  }

  if (req.method === "POST" && pathname === "/webhook/github") {
    handleHotCacheWebhook(req, res);
    return;
  }

  if (req.method !== "GET") {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }

  if (pathname === "/" || pathname === "/extos" || pathname === "/extos/") {
    if (serveFile(req, res, "index.html")) return;
  }

  if (serveFile(req, res, pathname)) return;

  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Not found");
});

bridge = createWsBridge({ server, log, bootId: BOOT_ID, serviceName: "extos" });
global.__DEV_BRIDGE_EMIT = (eventType, payload) => {
  try { if (bridge) bridge.broadcast(eventType, payload || {}); } catch {}
};

server.keepAliveTimeout = 65000;
server.headersTimeout = 66000;

if (process.env.RENDER_EXTERNAL_URL) {
  setInterval(() => {
    fetch(process.env.RENDER_EXTERNAL_URL + "/ping").catch(() => {});
  }, 4 * 60 * 1000).unref();
}

function shutdown(sig) {
  log("SHUTDOWN", `${sig} received`);
  if (bridge) bridge.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

server.listen(PORT, () => {
  log("START", `EXTOS Cloud OS listening on :${PORT} | boot=${BOOT_ID}`);
});
