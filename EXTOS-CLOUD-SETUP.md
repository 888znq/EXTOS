# EXTOS Cloud OS (Render-Ready)

Your complete `EXTOS-main` repository upgraded for zero-reinstall cloud hosting on Render.

## Deploy on Render (1-Time Setup)
1. Push all files from `EXTOS-cloud-ready.zip` to your EXTOS GitHub repository (overwrite existing files).
2. In Render -> New Web Service -> connect your EXTOS GitHub repo:
   - **Build Command:** `npm install`
   - **Start Command:** `npm start` (runs `extos-server.js`, serving your full EXTOS UI at `/` and `/ws-bridge` WebSocket).
   - *(Optional env var: `BRIDGE_SECRET` if you want private WebSocket auth.)*
3. Copy your Render URL (e.g. `https://your-extos.onrender.com`) and paste it into the **EXTOS Cloud URL** field inside the Thin Bridge extension settings.

## What Was Added / Upgraded
- `extos-server.js` — Lightweight Node.js Render server for EXTOS (ETag + gzip caching, `/ws-bridge` WebSocket, `/ping`, `/bridge/status`, `/dev` patch hook).
- `extos-chrome-shim.js` — Transparently shims `chrome.cookies`, `chrome.declarativeNetRequest`, `chrome.windows`, `chrome.tabs`, `chrome.runtime` over `postMessage` RPC to the Thin Bridge extension so **every** EXTOS feature (split-pane framing, PocketOption auth cookies, user cookie switcher, downloads, screenshot capture, voice AI, live reload) keeps working from the cloud.
- `content-*.js` — All 6 content scripts upgraded for 2-level cloud framing inside Thin Bridge (and still 100% compatible if ever loaded standalone).
