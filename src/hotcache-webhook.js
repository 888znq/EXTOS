"use strict";
// BARE_METAL_HOTCACHE_V1 — GitHub Push Webhook -> GraphQL Batch Blob Fetch -> Firebase RTDB + WS Bridge
const crypto = require("crypto");

const DEFAULT_FB_URL = "https://system-data-bf026-default-rtdb.asia-southeast1.firebasedatabase.app";
const TEXT_EXT = /\.(js|mjs|cjs|ts|tsx|jsx|html|htm|css|json|md|txt|yml|yaml|svg|xml|gradle|kts|properties|pro|kt|java|py|sh|ps1)$/i;
const SKIP_PATH = /(^|\/)(node_modules|\.git|dist|build|backups|pull_backups|_to_delete|\.devpatch)\/|package-lock\.json$/i;
const MAX_FILES_PER_PUSH = 35;

function readRawBody(req, maxBytes) {
  const limit = maxBytes || (2 * 1024 * 1024);
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", chunk => {
      total += chunk.length;
      if (total > limit) {
        reject(new Error("Webhook body too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function verifySignature(rawBuf, sigHeader, secret) {
  if (!secret) return true;
  if (!sigHeader || !sigHeader.startsWith("sha256=")) return false;
  const expected = "sha256=" + crypto.createHmac("sha256", secret).update(rawBuf).digest("hex");
  const a = Buffer.from(sigHeader, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function escapeGqlStr(s) {
  return String(s || "").replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n");
}

async function fetchBlobsGraphQL(owner, name, oid, paths, token) {
  if (!paths.length || !token) return {};
  const fields = paths.map((fp, i) =>
    `f${i}: object(expression: "${escapeGqlStr(oid + ":" + fp)}") { ... on Blob { oid text byteSize isBinary } }`
  ).join("\n");
  const query = `query { repository(owner: "${escapeGqlStr(owner)}", name: "${escapeGqlStr(name)}") {\n${fields}\n} }`;
  const resp = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      "Authorization": "bearer " + token,
      "Content-Type": "application/json",
      "User-Agent": "EXTOS-HotCache-Webhook/1.0"
    },
    body: JSON.stringify({ query })
  });
  if (!resp.ok) throw new Error("GitHub GraphQL HTTP " + resp.status);
  const json = await resp.json();
  const repoObj = json && json.data && json.data.repository;
  const upserts = [];
  if (!repoObj) return upserts;
  paths.forEach((fp, i) => {
    const b = repoObj["f" + i];
    if (b && !b.isBinary && typeof b.text === "string" && (b.byteSize || 0) <= 600000) {
      upserts.push({ path: fp, content: b.text.replace(/\r\n/g, "\n"), sha: b.oid || "" });
    }
  });
  return upserts;
}

async function publishToFirebase(repoId, delta) {
  const base = String(process.env.FIREBASE_DB_URL || DEFAULT_FB_URL).replace(/\/+$/, "");
  const auth = String(process.env.FIREBASE_AUTH || "").trim();
  const key = repoId.replace(/\//g, "~").replace(/[.#$\[\]]/g, "_");
  const url = `${base}/hotcache/deltas/${encodeURIComponent(key)}.json${auth ? "?auth=" + encodeURIComponent(auth) : ""}`;
  const resp = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(delta)
  });
  return { ok: resp.ok, status: resp.status };
}

function createHotCacheWebhook({ bridge }) {
  return async function handleHotCacheWebhook(req, res) {
    const send = (code, obj) => {
      res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
      res.end(JSON.stringify(obj));
    };
    try {
      const rawBuf = await readRawBody(req);
      const secret = String(process.env.GH_WEBHOOK_SECRET || "").trim();
      if (!verifySignature(rawBuf, String(req.headers["x-hub-signature-256"] || ""), secret)) {
        return send(401, { ok: false, error: "Invalid webhook signature" });
      }
      const event = String(req.headers["x-github-event"] || "").toLowerCase();
      if (event === "ping") return send(200, { ok: true, pong: true });
      if (event !== "push") return send(200, { ok: true, ignored: event || "unknown" });

      const payload = JSON.parse(rawBuf.toString("utf8") || "{}");
      const fullName = payload && payload.repository && payload.repository.full_name;
      const headOid = String(payload.after || "");
      const ref = String(payload.ref || "");
      if (!fullName || !headOid || /^0+$/.test(headOid)) {
        return send(200, { ok: true, ignored: "no-head" });
      }
      const branch = ref.replace(/^refs\/heads\//, "") || "main";
      const [owner, name] = fullName.split("/");

      const touchedSet = new Set();
      const deletedSet = new Set();
      const commits = Array.isArray(payload.commits) ? payload.commits : [];
      for (const c of commits) {
        for (const p of (c.added || [])) { deletedSet.delete(p); touchedSet.add(p); }
        for (const p of (c.modified || [])) { deletedSet.delete(p); touchedSet.add(p); }
        for (const p of (c.removed || [])) { touchedSet.delete(p); deletedSet.add(p); }
      }

      const fetchPaths = Array.from(touchedSet)
        .filter(p => TEXT_EXT.test(p) && !SKIP_PATH.test(p))
        .slice(0, MAX_FILES_PER_PUSH);
      const deletes = Array.from(deletedSet).filter(p => !SKIP_PATH.test(p));

      const token = String(process.env.GH_TOKEN || process.env.GITHUB_TOKEN || "").trim();
      let upserts = [];
      if (fetchPaths.length && token) {
        upserts = await fetchBlobsGraphQL(owner, name, headOid, fetchPaths, token);
      }

      const delta = {
        repo: fullName,
        branch,
        headOid,
        upserts,
        deletes,
        truncated: touchedSet.size > MAX_FILES_PER_PUSH,
        ts: Date.now()
      };

      const br = typeof bridge === "function" ? bridge() : bridge;
      if (br && typeof br.broadcast === "function") {
        br.broadcast("hotcache_delta", delta);
      }
      const fbRes = await publishToFirebase(fullName, delta).catch(() => ({ ok: false, status: 0 }));
      return send(200, {
        ok: true,
        repo: fullName,
        headOid: headOid.slice(0, 7),
        upserts: upserts.length,
        deletes: deletes.length,
        firebase: fbRes.ok,
        firebaseStatus: fbRes.status
      });
    } catch (err) {
      return send(500, { ok: false, error: String((err && err.message) || err) });
    }
  };
}

module.exports = { createHotCacheWebhook };