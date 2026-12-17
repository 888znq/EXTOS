// Dev workspace engine: folder link, Direct Modular File Mode, guards, history, and patch apply.
'use strict';

  // ════════ AI COMPILE & PATCH WORKSPACE ENGINE ════════
  let devWorkspace = {};
  let devDirHandle = null;
  let modifiedFilesToSave = new Set();
  const $devBar = $('dev-bar');
  const $devToast = $('dev-toast');
  const $folderInput = $('dev-folder-input');
    function devToast(msg, dur = 2500) {
    devLog('TOAST', msg);
    if (!$devToast) return;
    $devToast.textContent = msg;
    $devToast.classList.add('show');
    setTimeout(() => $devToast.classList.remove('show'), dur);
  }
    function devCopyText(text, done) {
    const fallback = function () {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
        done(true);
      } catch (e) {
        done(false);
      }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, fallback);
    } else {
      fallback();
    }
  }
  // Pop-out error box (sits just above the bottom patch bar): shows the error with a Copy button
  function devErrPopup(title, text) {
    try {
      let box = document.getElementById('dev-err-popup');
      if (!box) {
        box = document.createElement('div');
        box.id = 'dev-err-popup';
        box.style.cssText = 'position:fixed;right:8px;bottom:64px;z-index:2147483600;width:min(520px,calc(100vw - 16px));' +
          'box-sizing:border-box;padding:8px;background:#000432;color:#ffffff;border:1px solid #ffffff;border-radius:12px;' +
          'box-shadow:0 8px 24px rgba(0,0,0,0.5);font:12px system-ui,-apple-system,"Segoe UI",sans-serif;';
        const head = document.createElement('div');
        head.style.cssText = 'display:flex;align-items:center;gap:6px;margin-bottom:6px;';
        const ttl = document.createElement('span');
        ttl.id = 'dev-err-title';
        ttl.style.cssText = 'flex:1 1 auto;font-weight:600;';
        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.id = 'dev-err-copy';
        copyBtn.textContent = 'Copy error';
        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.textContent = '\u2715';
        closeBtn.setAttribute('aria-label', 'Close');
        const btnCss = 'padding:3px 10px;background:transparent;color:#ffffff;border:1px solid #ffffff;border-radius:999px;cursor:pointer;font:inherit;';
        copyBtn.style.cssText = btnCss;
        closeBtn.style.cssText = btnCss;
        const pre = document.createElement('pre');
        pre.id = 'dev-err-text';
        pre.style.cssText = 'margin:0;max-height:40vh;overflow:auto;white-space:pre-wrap;word-break:break-word;' +
          'user-select:text;font:12px/1.4 ui-monospace,Menlo,Consolas,monospace;';
        copyBtn.addEventListener('click', function () {
          devCopyText(pre.textContent, function (ok) {
            copyBtn.textContent = ok ? 'Copied \u2713' : 'Copy failed';
            if (ok) { setTimeout(function () { try { box.remove(); } catch (e) {} }, 400); return; }
            setTimeout(function () { copyBtn.textContent = 'Copy error'; }, 1500);
          });
        });
        closeBtn.addEventListener('click', function () {
          box.remove();
        });
        head.appendChild(ttl);
        head.appendChild(copyBtn);
        head.appendChild(closeBtn);
        box.appendChild(head);
        box.appendChild(pre);
        document.body.appendChild(box);
      }
      const t = box.querySelector('#dev-err-title');
      const p = box.querySelector('#dev-err-text');
      if (t) t.textContent = title || 'Error';
      if (p) p.textContent = p.textContent ? p.textContent + '\n\n' + text : text;
    } catch (e) {}
  }
  function devShowErr(msg) {
    try { devLog('ERROR', 'PATCH ERROR: ' + msg); } catch (e) {}
    devErrPopup('PATCH ERROR', String(msg));
  }
  // Any uncaught script error / failed promise also pops out the error box
  window.addEventListener('error', function (ev) {
    const m = String((ev && ev.message) || '');
    if (!m || /ResizeObserver loop/i.test(m)) return;
    const where = ev.filename ? '\n' + ev.filename + ':' + (ev.lineno || 0) + ':' + (ev.colno || 0) : '';
    const stack = ev.error && ev.error.stack ? '\n' + ev.error.stack : '';
    devErrPopup('Error', m + where + stack);
  });
  window.addEventListener('unhandledrejection', function (ev) {
    const r = ev && ev.reason;
    const m = r && r.stack ? r.stack : String(r && r.message ? r.message : r);
    devErrPopup('Unhandled promise error', m);
  });
    async function saveDirHandle(handle) {
    return new Promise((resolve, reject) => {
      var req = indexedDB.open('DevWorkspaceDB', 1);
      req.onupgradeneeded = (e) => {
        var db = e.target.result;
        if (!db.objectStoreNames.contains('handles')) db.createObjectStore('handles');
      };
      req.onsuccess = (e) => {
        var db = e.target.result;
        try {
          var tx = db.transaction('handles', 'readwrite');
          tx.objectStore('handles').put(handle, 'workspaceDir');
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => {
            db.close();
            reject(tx.error || new Error('Failed to save folder handle'));
          };
          tx.onabort = () => {
            db.close();
            reject(tx.error || new Error('Folder handle save aborted'));
          };
        } catch (err) {
          db.close();
          reject(err);
        }
      };
      req.onerror = () => reject(req.error || new Error('Failed to open DevWorkspaceDB'));
    });
  }
  async function loadDirHandle() {
    return new Promise((resolve) => {
      var req = indexedDB.open('DevWorkspaceDB', 1);
      req.onupgradeneeded = (e) => {
        var db = e.target.result;
        if (!db.objectStoreNames.contains('handles')) db.createObjectStore('handles');
      };
      req.onsuccess = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains('handles')) {
          db.close();
          return resolve({ handle: null, granted: false });
        }
        const tx = db.transaction('handles', 'readonly');
        const getReq = tx.objectStore('handles').get('workspaceDir');
        getReq.onsuccess = async (e) => {
          let handle = e.target.result;
          let granted = false;
          if (handle) {
            try {
              granted = (await handle.queryPermission({ mode: 'readwrite' })) === 'granted';
            } catch (err) {
              handle = null;
              granted = false;
            }
          }
          db.close();
          resolve({ handle: handle || null, granted });
        };
                getReq.onerror = () => resolve({ handle: null, granted: false });
            };
            req.onerror = () => resolve({ handle: null, granted: false });
          });
        }
                    function updateLinkButtonLabel() {
          const btn = $('dev-btn-link');
          if (!btn) return;
          // Line icons use currentColor, so they stay white like the other taskbar buttons
          const svgOpen = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="display:block">';
          const ICON_FOLDER = svgOpen + '<path d="M2 4.5a1 1 0 0 1 1-1h3l1.5 1.5H13a1 1 0 0 1 1 1v5.5a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z"/></svg>';
          const ICON_RECONNECT = svgOpen + '<path d="M13.5 8a5.5 5.5 0 1 1-1.7-4"/><path d="M13.5 2.5v3h-3"/></svg>';
          var canWrite = !!(devDirHandle && devConnected);
              btn.innerHTML = devDirHandle ? ICON_RECONNECT : ICON_FOLDER;
            // Green = folder connected with read/write handle, red = not connected or read-only
            btn.classList.toggle('link-on', canWrite);
            btn.classList.toggle('link-off', !canWrite);
            btn.title = devDirHandle
              ? 'Reconnect Folder' + (devConnected ? ' (connected)' : ' (not connected)')
              : (devConnected ? 'Project Folder (read-only: cannot save locally)' : 'Project Folder (not connected)');
            btn.setAttribute('aria-label', btn.title);
          }
          let devConnected = false;
          var DEV_TEXT_RE = /\.(js|html|json|css)$/i;
          var DEV_SKIP_DIRS = { '.git': 1, 'node_modules': 1, '_to_delete': 1 };
          async function devScanDir(dir, prefix, out, depth) {
            if (depth > 6) return;
            for await (var entry of dir.values()) {
              if (entry.kind === 'directory') {
                if (!DEV_SKIP_DIRS[entry.name]) await devScanDir(entry, prefix + entry.name + '/', out, depth + 1);
              } else if (DEV_TEXT_RE.test(entry.name)) {
                var file = await entry.getFile();
                if (file.size > 3e6) continue;
                out[prefix + entry.name] = (await file.text()).replace(/\r\n/g, '\n');
              }
            }
          }
          async function refreshWorkspaceFromDisk() {
                        var fresh = {};
            await devScanDir(devDirHandle, '', fresh, 0);
            devWorkspace = fresh;
          devConnected = true;
          updateLinkButtonLabel();
        }
                /* CLOUD_NATIVE_GH_PATCH */
        async function devGetCloudGhCfg() {
          var tok = '', repo = '888znq/EXTOS', branch = 'main';
          try { tok = (localStorage.getItem('split-view:bot-gh-token') || localStorage.getItem('split-view:gh-token') || '').trim(); } catch (e) {}
          try {
            var base = (window.SPLIT_FIREBASE_CONFIG && window.SPLIT_FIREBASE_CONFIG.databaseURL) || '';
            if (base) {
              var r = await fetch(base.replace(/\/+$/, '') + '/splitView/keys.json', { cache: 'no-store' });
              if (r.ok) {
                var c = await r.json();
                if (c && typeof c === 'object') {
                  if (!tok && (c.ghToken || c.token)) tok = String(c.ghToken || c.token).trim();
                  if (c.extosRepo) repo = String(c.extosRepo).trim();
                  if (c.branch) branch = String(c.branch).trim();
                }
              }
            }
          } catch (e) {}
          if (tok) {
            try {
              localStorage.setItem('split-view:gh-token', tok);
              localStorage.setItem('split-view:bot-gh-token', tok);
            } catch (e) {}
          }
          return { token: tok, repo: repo, branch: branch };
        }
        function devB64ToUtf8(b64) {
          var bin = atob(String(b64 || '').replace(/\s+/g, ''));
          var bytes = new Uint8Array(bin.length);
          for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          return new TextDecoder('utf-8').decode(bytes);
        }
        async function devLoadWorkspaceFromGitHub() {
          var cfg = await devGetCloudGhCfg();
          if (!cfg.token) return null;
          var hdr = { Authorization: 'Bearer ' + cfg.token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
          var apiBase = 'https://api.github.com/repos/' + cfg.repo;
          var tr = await fetch(apiBase + '/git/trees/' + encodeURIComponent(cfg.branch) + '?recursive=1', { headers: hdr, cache: 'no-store' });
          if (!tr.ok) return null;
          var td = await tr.json();
          if (!td || !Array.isArray(td.tree)) return null;
          var items = td.tree.filter(function (e) {
            return e.type === 'blob' && DEV_TEXT_RE.test(e.path) &&
              !/(^|\/)(node_modules|\.git|_to_delete|backups|pull_backups)(\/|$)/.test(e.path) &&
              (!e.size || e.size <= 3e6);
          });
          var ws = {};
          for (var i = 0; i < items.length; i += 8) {
            var chunk = items.slice(i, i + 8);
            await Promise.all(chunk.map(async function (it) {
              try {
                var br = await fetch(apiBase + '/git/blobs/' + it.sha, { headers: hdr, cache: 'no-store' });
                if (!br.ok) return;
                var bd = await br.json();
                if (bd && bd.encoding === 'base64' && typeof bd.content === 'string') {
                  ws[it.path] = devB64ToUtf8(bd.content).replace(/\r\n/g, '\n');
                }
              } catch (e) {}
            }));
          }
          return Object.keys(ws).length ? ws : null;
        }
        async function devPushTouchedToGitHub(touchedPaths) {
          var cfg = await devGetCloudGhCfg();
          if (!cfg.token) return { ok: false, error: 'Missing GitHub token in Firebase/localStorage.' };
          var apiBase = 'https://api.github.com/repos/' + cfg.repo;
          async function gh(method, sub, body) {
            var hdr = { Authorization: 'Bearer ' + cfg.token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
            if (body) hdr['Content-Type'] = 'application/json';
            var r = await fetch(apiBase + sub, { method: method, headers: hdr, cache: 'no-store', body: body ? JSON.stringify(body) : undefined });
            var d = null;
            try { d = await r.json(); } catch (e) {}
            if (!r.ok) throw new Error(method + ' ' + sub + ' -> HTTP ' + r.status + ' ' + ((d && d.message) || r.statusText));
            return d;
          }
          try {
            var entries = [];
            touchedPaths.forEach(function (fp) {
              if (!fp || fp.indexOf('..') >= 0) return;
              var content = devWorkspace[fp];
              if (content === undefined) {
                entries.push({ path: fp, mode: '100644', type: 'blob', sha: null });
              } else if (typeof content === 'string') {
                entries.push({ path: fp, mode: '100644', type: 'blob', content: content.replace(/\r\n/g, '\n') });
              }
            });
            if (!entries.length) return { ok: false, error: 'No modified files to push.' };
            var ref = await gh('GET', '/git/ref/heads/' + encodeURIComponent(cfg.branch));
            var headSha = ref.object.sha;
            var headCommit = await gh('GET', '/git/commits/' + headSha);
            var newTree = await gh('POST', '/git/trees', { base_tree: headCommit.tree.sha, tree: entries });
            var msg = 'EXT OS cloud patch: ' + touchedPaths.slice(0, 5).join(', ') + (touchedPaths.length > 5 ? ' +' + (touchedPaths.length - 5) + ' more' : '');
            var commit = await gh('POST', '/git/commits', { message: msg, tree: newTree.sha, parents: [headSha] });
            await gh('PATCH', '/git/refs/heads/' + encodeURIComponent(cfg.branch), { sha: commit.sha });
            return { ok: true, sha: commit.sha, count: entries.length, repo: cfg.repo };
          } catch (e) {
            return { ok: false, error: String((e && e.message) || e) };
          }
        }
        async function initDevWorkspace() {
          try {
            const { handle, granted } = await loadDirHandle();
            devDirHandle = handle;
            if (devDirHandle && granted) {
              await refreshWorkspaceFromDisk();
              return;
            }
            devConnected = false;
            updateLinkButtonLabel();
            var ghWs = await devLoadWorkspaceFromGitHub();
            if (ghWs && Object.keys(ghWs).length) {
              devWorkspace = ghWs;
              devToast('☁ Cloud mode ready (' + Object.keys(ghWs).length + ' GitHub files)', 3000);
            } else if (window.CloudSync) {
              const cw = await window.CloudSync.loadWorkspace();
              if (cw && Object.keys(cw).length) {
                devWorkspace = cw;
                devToast('☁ CloudSync workspace loaded (' + Object.keys(cw).length + ' files)', 3000);
              }
            }
          } catch (e) {
            devConnected = false;
            updateLinkButtonLabel();
          }
        }
    $('dev-btn-link')?.addEventListener('click', async () => {
    if (devDirHandle) {
      try {
        const perm = await devDirHandle.requestPermission({ mode: 'readwrite' });
        if (perm === 'granted') {
          await refreshWorkspaceFromDisk();
          devToast(`✅ Reconnected! Loaded ${Object.keys(devWorkspace).length} files.`);
          if (window.CloudSync) window.CloudSync.kick();
          return;
        }
      } catch (err) {
        devLog('ERROR', 'Folder reconnect failed: ' + ((err && err.message) || err));
      }
    }
    if ('showDirectoryPicker' in window) {
      try {
        var picked = await window.showDirectoryPicker({ mode: 'readwrite' });
        devDirHandle = picked;
        await saveDirHandle(devDirHandle);
        await refreshWorkspaceFromDisk();
        devToast(`✅ Linked ${Object.keys(devWorkspace).length} files!`);
        if (window.CloudSync) window.CloudSync.kick();
      } catch (e) {
        if (!e || e.name !== 'AbortError') {
          devShowErr('Could not link local folder for read/write:\n' + ((e && e.message) || e));
        }
      }
    } else {
      devShowErr(
        'This browser has window.showDirectoryPicker disabled, so the fallback folder picker is READ-ONLY and cannot save patches locally.\n\n' +
        'Enable brave://flags/#file-system-access-api (or chrome://flags/#file-system-access-api), relaunch the browser, then click the Folder button again.'
      );
      $folderInput?.click();
    }
  });
  $folderInput?.addEventListener('change', async (e) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    devDirHandle = null;
    devWorkspace = {};
    for (const file of files) {
      var rel = file.webkitRelativePath ? file.webkitRelativePath.replace(/^[^/]+\//, '') : file.name;
      if (/(^|\/)(node_modules|\.git|_to_delete)(\/|$)/.test(rel)) continue;
      if (DEV_TEXT_RE.test(file.name) && file.size <= 3e6) {
        devWorkspace[rel] = (await file.text()).replace(/\r\n/g, '\n');
      }
    }
    devConnected = true;
    updateLinkButtonLabel();
    devToast(`⚠️ Loaded ${Object.keys(devWorkspace).length} files READ-ONLY (cannot write to disk)`, 6000);
  });
  // ════════ DEV STATE ════════
  const DEV_SPLIT = '===' + 'SPLIT' + '===';
  const DEV_BLOCK = '===' + 'BLOCK' + '===';
  const DEV_DELETE = '===' + 'DELETE' + '===';
  const DEV_ERR_MAX = 3;
  let devAuto = false, devNuts = false, devTries = 0, devBusy = false;
    let devReq = '', devTags = [], devLastPatch = '', devSeenReply = '', devNutsTimer = 0, devNutsSeen = '', devFailOld = '';
  devAuto = true;
  try { devAuto = localStorage.getItem('split-view:dev-auto') !== 'false'; } catch (e) {}
  try {
    devNuts = sessionStorage.getItem('split-view:dev-nuts') === '1';
    devTries = Number(sessionStorage.getItem('split-view:dev-tries') || 0) || 0;
    devReq = sessionStorage.getItem('split-view:dev-req') || '';
  } catch (e) {}
  window.__nutsMode = devNuts;
  const devHist = { undo: [], redo: [] };
  let devLoopArmed = false;
  try {
    devLoopArmed = sessionStorage.getItem('split-view:dev-armed') === '1';
    devNutsSeen = sessionStorage.getItem('split-view:dev-nuts-seen') || '';
  } catch (e) {}
  function devSetTries(n) { devTries = n; try { sessionStorage.setItem('split-view:dev-tries', String(n)); } catch (e) {} }
  function devSetArmed(on) { devLoopArmed = !!on; try { sessionStorage.setItem('split-view:dev-armed', devLoopArmed ? '1' : '0'); } catch (e) {} }
  function devSetNutsSeen(sig) { devNutsSeen = String(sig || ''); try { sessionStorage.setItem('split-view:dev-nuts-seen', devNutsSeen); } catch (e) {} }
  function devSetReq(r) { devReq = r; try { sessionStorage.setItem('split-view:dev-req', r); } catch (e) {} }
  // ════════ DEV PROMPT (Direct Modular File Mode — no INDEX MODE, no @partN) ════════
  const SUPER_PROMPT = [
    '[Give me the result as Find-and-Replace blocks for a modular Chrome MV3 browser extension (index.html, css/*.css, js/*.js, bot-sync.js, voice-live.js, sync.js, cloud-sync.js, theme.js, background.js, manifest.json, content-*.js).',
    'DIRECT MODULAR FILE MODE (NO INDEXING, NO @parts): the relevant modular files for this prompt are ALREADY attached in full below. Do NOT ask for @partN chunks and do NOT reply with an index step — write the complete Find-and-Replace patch directly in ONE pass.',
    'FORMAT: the WHOLE patch goes in ONE fenced code block (triple backticks). The first line inside the fence is the FILE header, and the fence contains ONLY headers, OLD code, ' + DEV_SPLIT + ' lines, NEW code and ' + DEV_BLOCK + ' lines, never a sentence:',
    '==== FILE: js/dev-ui.js ====',
    '(OLD code, copied exactly from the code shown, unique inside that file, with 6-8 lines of unchanged context)',
    DEV_SPLIT,
    '(NEW code, same context lines kept)',
    'Several independent fixes: keep them all inside the same single fenced code block and separate the blocks with ' + DEV_BLOCK + ' on its own line. Every block needs its own FILE header. If any block fails, NOTHING is applied.',
    'New file: put its path in the FILE header, leave the OLD part empty and write the whole file after the ' + DEV_SPLIT + ' line. Delete a file: empty OLD and the single line ' + DEV_DELETE + ' after the split line. Files in subfolders are addressed by path, for example js/dev-ui.js or css/theme-overrides.css.',
    '(This works for ANY language. Ignore JS-specific scope rules if not applicable.)',
    'The 11 Surgery Scenarios You Must Handle:',
    'Scenario 1 (The Swap): changing one value or line for another.',
    'Scenario 2 (The Excision): deleting code while keeping the rest of the file clean.',
    'Scenario 3 (The Injection): bolting new features onto existing code.',
    'Scenario 4 (The Interceptor): adding a safety check or a rule inside an existing process.',
    'Scenario 5 (The Migration): moving a button or a piece of logic from one place to another.',
    'Scenario 6 (The Refactor): rewriting a complex formula or loop to make it faster.',
    'Scenario 7 (The Sweep): renaming a word/variable everywhere it appears.',
    'Scenario 8 (The Database Bump): updating saved data settings so the app does not crash on old info.',
    'Scenario 9 (The Link Shift): changing where the app connects to (APIs, URLs, tokens).',
    'Scenario 10 (The Sync): when you change one side of a pair (content script and js/*.js, background.js and its caller, manifest and the code it names, bot-sync.js and js/dev-ui.js) you must also fix the other side.',
    'Scenario 11 (The Layer Fix): fixing UI issues where things are hidden or unclickable.',
    'If any variable is declared with const or let inside a function or block that gets re-executed, move the declaration outside or convert it to var. Never declare the same identifier twice in the same scope.',
    'Files loaded by the extension itself (background.js, manifest.json, rules.json, content-*.js) reload the whole extension when patched. Never put a line longer than 3000 characters or a base64 blob in a patch.',
    'OUTPUT RULE (strict, the tool reads your reply by machine): your reply is exactly ONE fenced code block with the whole patch in it, preceded by at most ONE plain sentence naming the confirmed cause. Nothing between fences. Immediately after the closing fence, output only the single line ===END_PATCH=== (nothing else after it) so the tool applies the patch immediately. Never put prose, comments about the patch, warnings, error messages or annotations inside the fence. A patch written outside a fenced code block is rejected. If you have a concern about the existing code, state it in that one plain sentence BEFORE the fence, never inside it.',
    'ROOT-CAUSE RULE: never patch from a guess. Before any patch, trace the cause end to end: what produces the behaviour, what calls, overrides, saves or restores it, and what runs it at startup. Only if a needed modular file is missing from the attached files, reply with ONLY all needed @filepath tokens (for example @js/browser-bars.js @css/site-manager.css, never @partN), NO follow-up questions, NO prose, and NO patch. Once confirmed, give ONE definitive set of blocks (no alternatives, no apply-this-if options) and put one plain sentence naming the confirmed cause before the code.',
    'Before you give me the solution, double-check that you have not left any bracket } or parenthesis ) unclosed.]'
  ].join('\n') + '\n';

  // ════════ DIRECT MODULAR FILE SELECTOR (replaces INDEX MODE & @parts) ════════
  const MAX_DIRECT_CHARS = 90000;
  const MAX_DIRECT_FILES = 4;
  const DEV_STOP_WORDS = {
    the: 1, and: 1, for: 1, with: 1, that: 1, this: 1, from: 1, into: 1, your: 1, our: 1,
    have: 1, has: 1, had: 1, are: 1, was: 1, were: 1, will: 1, would: 1, should: 1, could: 1,
    make: 1, fix: 1, add: 1, change: 1, update: 1, remove: 1, delete: 1, please: 1, want: 1,
    need: 1, only: 1, when: 1, where: 1, what: 1, how: 1, why: 1, also: 1, just: 1, like: 1,
    more: 1, less: 1, some: 1, all: 1, any: 1, not: 1, but: 1, can: 1, get: 1, set: 1, use: 1,
    file: 1, files: 1, code: 1, modular: 1, patch: 1, ext: 1
  };
  ['dev-inc-user', 'dev-inc-prompt', 'dev-inc-source', 'dev-inc-lite'].forEach(function (id) {
    const el = $(id);
    if (!el) return;
    try {
      const saved = localStorage.getItem('split-view:' + id);
      if (saved !== null) el.checked = saved === 'true';
    } catch (e) {}
    el.addEventListener('change', function () {
      try { localStorage.setItem('split-view:' + id, String(el.checked)); } catch (e) {}
    });
  });

  function devSortFiles(list) {
    function rank(f) {
      if (f === 'index.html') return 0;
      if (f.indexOf('css/') === 0) return 1;
      if (f.indexOf('js/') === 0) return 2;
      if (f === 'bot-sync.js' || f === 'voice-live.js' || f === 'theme.js') return 3;
      if (f.indexOf('content-') === 0) return 4;
      if (f === 'background.js' || f === 'manifest.json') return 5;
      return 6;
    }
    return list.slice().sort(function (a, b) {
      return rank(a) - rank(b) || (a < b ? -1 : (a > b ? 1 : 0));
    });
  }

  function devFileSymbols(text) {
    const out = [];
    const lines = String(text || '').split('\n');
    for (let i = 0; i < lines.length && out.length < 10; i++) {
      const m = /^\s{0,6}(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/.exec(lines[i])
        || /^(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/.exec(lines[i]);
      if (m && out.indexOf(m[1]) < 0) out.push(m[1]);
    }
    return out;
  }

  function devFileSummary(f, text) {
    const lines = String(text || '').split('\n').length;
    const kb = (Math.round(String(text || '').length / 100) / 10).toFixed(1);
    const syms = devFileSymbols(text);
    return '@' + f + ' (' + lines + 'L, ' + kb + 'k)' + (syms.length ? ' : ' + syms.slice(0, 7).join(', ') : '');
  }

  function devFileTags(instr) {
    const out = [];
    (String(instr || '').match(/@[\w./$-]+/g) || []).forEach(function (t) {
      const n = t.slice(1).replace(/[.,;:!?)]+$/, '');
      if (n && out.indexOf(n) < 0) out.push(n);
    });
    return out;
  }

  function devResolveTag(tag, allFiles) {
    const raw = String(tag || '').replace(/^@/, '').replace(/\\/g, '/').replace(/^\.?\//, '');
    const lo = raw.toLowerCase();
    if (!lo || lo === 'all' || lo === 'auto') return allFiles.slice();
    const exact = allFiles.filter(function (f) { return f.toLowerCase() === lo; });
    if (exact.length) return exact;
    return allFiles.filter(function (f) {
      const base = f.split('/').pop().toLowerCase();
      const stem = base.replace(/\.[^.]+$/, '');
      return lo === base || lo === stem || f.toLowerCase().endsWith('/' + lo) || f.toLowerCase().endsWith('/' + lo + '.js');
    });
  }

  function devKnownTag(tag) {
    const name = String(tag || '').replace(/^@/, '').replace(/[.,;:!?)]+$/, '');
    const lo = name.toLowerCase();
    if (!lo || lo === 'all' || lo === 'auto') return true;
    return devResolveTag(name, Object.keys(devWorkspace)).length > 0;
  }

  const DEV_DOMAIN_RULES = [
    { re: /\b(key|keys|token|vault|bot-?sync|botrepo|direct\s*bar|firebase\s*key|ext-bot-direct|ext-key-vault)\b/i, files: ['bot-sync.js', 'js/dev-ui.js', 'js/dev-engine.js'] },
    { re: /\b(push|github|commit|tree|dev-btn-push|dev-btn-keys|dev-control-bar|nuts|auto-?patch|payload|clipboard|undo|redo|dev-bar|camera|shot)\b/i, files: ['js/dev-ui.js', 'js/dev-engine.js', 'css/dev-workspace.css', 'index.html'] },
    { re: /\b(bot\s*dev|content-bot-dev|render|\/dev)\b/i, files: ['content-bot-dev.js', 'bot-sync.js', 'js/site-manager.js', 'js/dev-ui.js'] },
    { re: /\b(voice|mic|gemini\s*live|speech|audio|pcm|intent|embed|teach)\b/i, files: ['voice-live.js', 'js/dev-ui.js', 'extos-voice-ai.js', 'intent-embed.js'] },
    { re: /\b(tab|tabs|bookmark|bookmarks|folder|address|url|omnibox|navurl|session|group|split\s*btn|sugg|star)\b/i, files: ['js/browser-bars.js', 'css/browser-bars.css', 'index.html', 'sync.js'] },
    { re: /\b(pane|panes|tile|tiling|layout|divider|resize|zoom|fullscreen|portrait|orientation|drag|swap)\b/i, files: ['js/layout-tiling.js', 'css/browser-bars.css', 'css/site-manager.css', 'index.html'] },
    { re: /\b(site|sites|grid|hive|hex|icon|icons|mgr|manager|popup|github\s*pages|apps?)\b/i, files: ['js/site-manager.js', 'css/site-manager.css', 'index.html'] },
    { re: /\b(user|users|profile|cookie|cookies|jar|passphrase|switch\s*user)\b/i, files: ['js/user-switcher.js', 'sync.js'] },
    { re: /\b(theme|color|colour|dark|light|bg|background|palette|style|css|font|border|radius|hide|show|overlap)\b/i, files: ['css/theme-overrides.css', 'css/browser-bars.css', 'css/dev-workspace.css', 'theme.js'] },
    { re: /\b(cloud|cloud-?sync|folder\s*sync|extsync|firebase|sync)\b/i, files: ['cloud-sync.js', 'sync.js', 'firebase-config.js', 'js/dev-engine.js'] },
    { re: /\b(ai\s*pane|claude|chatgpt|gemini\.google|content-ai|aireply|sendtoai)\b/i, files: ['content-ai.js', 'js/site-manager.js', 'js/dev-ui.js'] },
    { re: /\b(pocket\s*option|po\.trade|ci_session|olymp|quotex|pair\s*sync|broker|hud)\b/i, files: ['content-pair-sync.js', 'content-po-bridge.js', 'content-po-auth.js', 'background.js'] },
    { re: /\b(swipe|double\s*tap|gesture|manifest|permission|adblock|rules)\b/i, files: ['content-swipe.js', 'manifest.json', 'background.js', 'rules.json'] },
    { re: /\b(log|logs|diag|diagnostic|console|event\s*log)\b/i, files: ['js/core-log.js', 'js/dev-engine.js'] }
  ];

  const DEV_PARITY_PAIRS = [
    ['content-ai.js', 'js/dev-ui.js'],
    ['content-bot-dev.js', 'js/site-manager.js'],
    ['bot-sync.js', 'js/dev-ui.js'],
    ['background.js', 'content-po-auth.js'],
    ['content-po-auth.js', 'content-po-bridge.js']
  ];

  function devSelectFilesForPrompt(instr, ws) {
    const allFiles = devSortFiles(Object.keys(ws || {}));
    if (!allFiles.length) return [];
    const text = String(instr || '').trim();
    if (!text) {
      const coreDef = ['index.html', 'js/dev-ui.js', 'js/dev-engine.js', 'bot-sync.js'];
      const basePicked = [];
      let baseChars = 0;
      coreDef.forEach(function (f) {
        if (f in ws && baseChars + ws[f].length <= MAX_DIRECT_CHARS) {
          basePicked.push(f);
          baseChars += ws[f].length;
        }
      });
      return basePicked.length ? devSortFiles(basePicked) : allFiles.slice(0, MAX_DIRECT_FILES);
    }

    const tags = devFileTags(text);
    if (tags.some(function (t) { const lo = t.toLowerCase(); return lo === 'all' || lo === 'auto'; })) {
      return allFiles;
    }

    const explicit = [];
    function addExplicit(f) {
      if (f && ws[f] != null && explicit.indexOf(f) < 0) explicit.push(f);
    }
    tags.forEach(function (t) { devResolveTag(t, allFiles).forEach(addExplicit); });

    const loText = text.toLowerCase();
    allFiles.forEach(function (f) {
      const fLo = f.toLowerCase();
      const base = fLo.split('/').pop();
      if (loText.indexOf(fLo) >= 0 || loText.indexOf(base) >= 0) addExplicit(f);
    });

    const stripped = text.replace(/@[\w./$-]+/g, ' ').trim();
    if (explicit.length && !stripped) return devSortFiles(explicit);

    const scores = {};
    allFiles.forEach(function (f) { scores[f] = 0; });
    explicit.forEach(function (f) { scores[f] += 100; });

    DEV_DOMAIN_RULES.forEach(function (rule) {
      if (rule.re.test(text)) {
        rule.files.forEach(function (f, idx) {
          if (f in scores) scores[f] += (24 - idx * 3);
        });
      }
    });

    const exactTokens = (text.match(/(?:[#.][A-Za-z_][\w-]*|\b[A-Za-z_][\w$]{2,}\b)/g) || [])
      .filter(function (tok, i, arr) { return arr.indexOf(tok) === i && !DEV_STOP_WORDS[tok.toLowerCase()]; })
      .slice(0, 24);

    allFiles.forEach(function (f) {
      const body = ws[f] || '';
      const bodyLo = body.toLowerCase();
      exactTokens.forEach(function (tok) {
        const tLo = tok.toLowerCase();
        if (tok.charAt(0) === '#' || tok.charAt(0) === '.' || /[A-Z_-]/.test(tok)) {
          if (body.indexOf(tok) >= 0) scores[f] += 14;
          else if (bodyLo.indexOf(tLo) >= 0) scores[f] += 6;
        } else if (tLo.length >= 4 && bodyLo.indexOf(tLo) >= 0) {
          scores[f] += 4;
        }
      });
    });

    const picked = explicit.slice();
    let totalChars = picked.reduce(function (sum, f) { return sum + (ws[f] ? ws[f].length : 0); }, 0);

    const ranked = allFiles
      .filter(function (f) { return picked.indexOf(f) < 0 && scores[f] > 0; })
      .sort(function (a, b) { return scores[b] - scores[a] || (ws[a].length - ws[b].length); });

    for (let i = 0; i < ranked.length; i++) {
      const f = ranked[i];
      if (picked.length >= MAX_DIRECT_FILES) break;
      const len = ws[f].length;
      if (picked.length > 0 && totalChars + len > MAX_DIRECT_CHARS) continue;
      picked.push(f);
      totalChars += len;
    }

      DEV_PARITY_PAIRS.forEach(function (pair) {
      const a = pair[0], b = pair[1];
      if (!(a in ws) || !(b in ws)) return;
      const hasA = picked.indexOf(a) >= 0, hasB = picked.indexOf(b) >= 0;
      if (hasA && !hasB && totalChars + ws[b].length <= MAX_DIRECT_CHARS + 20000) {
        picked.push(b); totalChars += ws[b].length;
      } else if (hasB && !hasA && totalChars + ws[a].length <= MAX_DIRECT_CHARS + 20000) {
        picked.push(a); totalChars += ws[a].length;
      }
    });

    if (!picked.length) {
      const core = ['index.html', 'js/dev-ui.js', 'js/dev-engine.js', 'bot-sync.js', 'js/layout-tiling.js', 'css/theme-overrides.css'];
      core.forEach(function (f) {
        if (f in ws && picked.indexOf(f) < 0 && totalChars + ws[f].length <= MAX_DIRECT_CHARS) {
          picked.push(f); totalChars += ws[f].length;
        }
      });
      if (!picked.length) return allFiles.slice(0, MAX_DIRECT_FILES);
    }
    return devSortFiles(picked);
  }

  function devSelectFilesForOld(oldCode, ws) {
    const allFiles = devSortFiles(Object.keys(ws || {}));
    const want = String(oldCode || '').split('\n')
      .map(function (l) { return l.trim(); })
      .filter(function (l, i, a) { return l.length >= 10 && a.indexOf(l) === i; })
      .sort(function (a, b) { return b.length - a.length; })
      .slice(0, 12);
    if (!want.length) return [];
    return allFiles
      .map(function (f) { return { f: f, s: want.filter(function (l) { return ws[f].indexOf(l) >= 0; }).length }; })
      .filter(function (x) { return x.s > 0; })
      .sort(function (a, b) { return b.s - a.s; })
      .slice(0, 3)
      .map(function (x) { return x.f; });
  }

  function devFormatDirectSource(selected, ws) {
    const allFiles = devSortFiles(Object.keys(ws || {}));
    const sel = devSortFiles((selected || []).filter(function (f) { return ws && ws[f] != null; }));
    if (!sel.length) return '(no project files)';
    let out = 'DIRECT MODULAR CODE (' + sel.length + ' of ' + allFiles.length + ' files attached in full — patch directly in one pass):\n\n';
    out += sel.map(function (f) { return '==== FILE: ' + f + ' ====\n' + ws[f]; }).join('\n\n');
    const rest = allFiles.filter(function (f) { return sel.indexOf(f) < 0; });
    if (rest.length) {
      if (window.NeuralContext && typeof window.NeuralContext.compile === 'function') {
        out += '\n\nOTHER MODULAR FILES (' + rest.length + ' files indexed in @SYMTAB above; if needed reply ONLY @filepath, e.g. @' + rest[0] + ').';
      } else {
        out += '\n\nOTHER MODULAR FILES (not attached):\n' + rest.map(function (f) { return devFileSummary(f, ws[f]); }).join('\n');
        out += '\nIf you need one of these files before patching, reply with ONLY its @filepath (e.g. @' + rest[0] + ') and NO patch.';
      }
    }
    return out;
  }

  // ════════ DEV CONTEXT ════════
  function devSessionErrors() {
    const seen = {}, out = [];
    evLog.forEach(function (en) {
      if (!en || (en.k !== 'ERROR' && en.k !== 'REJECT' && en.k !== 'CONSOLE-ERR')) return;
      const raw = String(en.m || '');
      const m = raw.match(/chrome-extension:\/\/[^/]+\/([^\s:()]+):(\d+):(\d+)/);
      const file = m ? m[1] : '';
      const line = m ? Number(m[2]) : 0;
      const col = m ? Number(m[3]) : 0;
      const msg = raw.replace(/\s*at\s+chrome-extension:\/\/\S+/g, '').replace(/\s+/g, ' ').trim().slice(0, 140);
      const key = file + ':' + line + ':' + msg.slice(0, 60);
      if (seen[key]) return;
      seen[key] = 1;
      out.push({ t: en.t, f: file, l: line, c: col, m: msg });
    });
    return out.slice(-12);
  }
  function devFmtErr(e) {
    return e.t + ' ' + (e.f ? e.f + ':' + e.l + ':' + e.c + ' ' : '') + e.m;
  }
  function devElBrief(el) {
    let s = el.tagName.toLowerCase();
    if (el.id) s += '#' + el.id;
    const cl = (typeof el.className === 'string' ? el.className : '').trim().split(/\s+/).filter(Boolean).slice(0, 3);
    if (cl.length) s += '.' + cl.join('.');
    return s;
  }
  function devOwnText(el) {
    return Array.prototype.filter.call(el.childNodes, function (n) { return n.nodeType === 3; }).map(function (n) { return n.textContent; }).join(' ').replace(/\s+/g, ' ').trim();
  }
  function devElFiles(el, ws, cache) {
    const toks = [];
    if (el.id) toks.push(el.id);
    (typeof el.className === 'string' ? el.className : '').trim().split(/\s+/).filter(Boolean).slice(0, 3).forEach(function (c) { if (c.length >= 4) toks.push(c); });
    const out = [];
    const allFiles = devSortFiles(Object.keys(ws || {}));
    toks.forEach(function (tk) {
      const low = tk.toLowerCase();
      let hit = cache[low];
      if (!hit) {
        hit = allFiles.filter(function (f) { return String(ws[f] || '').toLowerCase().indexOf(low) >= 0; });
        cache[low] = hit;
      }
      hit.slice(0, 2).forEach(function (f) { if (out.length < 3 && out.indexOf(f) < 0) out.push(f); });
    });
    return out;
  }
  function devAiNotes() {
    const out = [];
    devSortFiles(Object.keys(devWorkspace)).forEach(function (f) {
      const m = /\/\*\s*AI-NOTES\b([\s\S]*?)\*\//i.exec(devWorkspace[f]);
      if (m) out.push('=== AI-NOTES in ' + f + ' ===\n' + m[1].trim());
    });
    return out;
  }
  function devExtras() {
    const out = [];
    try { devAiNotes().forEach(function (x) { out.push(x); }); } catch (e1) {}
    try {
      if (devHist.undo.length) {
        out.push('=== SESSION CHANGES (oldest first) ===\n' +
          devHist.undo.slice(-8).map(function (en) { return new Date(en.t).toTimeString().slice(0, 5) + ' ' + en.label; }).join('\n'));
      }
    } catch (e2) {}
    try {
      const errs = devSessionErrors();
      if (errs.length) out.push('=== RUNTIME ERRORS IN THIS EXTENSION PAGE ===\n' + errs.map(function (e) { return devFmtErr(e); }).join('\n'));
    } catch (e3) {}
    return out;
  }

  // ════════ DEV PAYLOAD ════════
  function devMakePayload(instruction) {
    const wantUser = $('dev-inc-user')?.checked ?? true;
    const wantSuper = $('dev-inc-prompt')?.checked ?? true;
    const wantSource = $('dev-inc-source')?.checked ?? true;
    if (Object.keys(devWorkspace).length === 0 && wantSource) {
      devToast('⚠️ No files loaded. Link folder first.');
      return null;
    }
    const parts = [];
    const wantSmart = !!($('dev-inc-lite') && $('dev-inc-lite').checked);
    const tg = devFileTags(instruction || '');
    const hasTags = tg.length > 0;
    const selected = wantSource
      ? (wantSmart ? devSelectFilesForPrompt(instruction || '', devWorkspace) : devSortFiles(Object.keys(devWorkspace)))
      : [];
    if (wantSuper) parts.push(SUPER_PROMPT);
    if (wantUser && instruction) parts.push('User Instruction: ' + instruction);
    if (window.__devShot) {
      parts.push(window.__devShot);
      window.__devShot = '';
      if (window.__devShotClear) window.__devShotClear();
    }
    if (wantSource) {
      /* EXTOS_NEURAL_IR_MIDDLEWARE_V1 */
      if (window.NeuralContext && typeof window.NeuralContext.compile === 'function') {
        try {
          const forceFullIr = /@(?:fullir|resetir)\b/i.test(String(instruction || ''));
          const irRes = window.NeuralContext.compile('888znq/EXTOS', devWorkspace, {
            kind: 'extos',
            selectedFiles: selected,
            forceFull: forceFullIr,
            maxChars: 14000
          });
          if (irRes && irRes.text) parts.push(irRes.text);
        } catch (irErr) {
          try { devLog('WARN', 'NeuralContext compile skipped: ' + ((irErr && irErr.message) || irErr)); } catch (e0) {}
        }
      }
      parts.push(devFormatDirectSource(selected, devWorkspace));
      devExtras().forEach(function (x) { if (x) parts.push(x); });
    }
    if (!parts.length) { devToast('⚠️ Nothing to copy'); return null; }
    return { text: parts.join('\n\n'), idx: false, big: false, hasTags: hasTags, files: selected };
  }
  function devAiWin() {
    const vis = typeof visibleKeys === 'function' ? visibleKeys() : PANE_KEYS;
    const aiRe = /^https:\/\/(?:www\.)?(?:gemini\.google\.com|aistudio\.google\.com|chatgpt\.com|chat\.openai\.com|claude\.ai|chat\.deepseek\.com|chat\.qwen\.ai|chat\.qwenlm\.ai|kimi\.com|kimi\.ai|kimi\.moonshot\.cn|grok\.com|chat\.mistral\.ai|perplexity\.ai|openrouter\.ai|chat\.z\.ai|z\.ai|poe\.com)\b/i;
    if (window.__aiPaneKey && panes[window.__aiPaneKey] && vis.indexOf(window.__aiPaneKey) >= 0) {
      const p0 = panes[window.__aiPaneKey];
      if (p0.view && p0.view.contentWindow) return p0.view.contentWindow;
    }
    const order = vis.concat(PANE_KEYS.filter(function (k) { return vis.indexOf(k) < 0; }));
    for (let i = 0; i < order.length; i++) {
      const k = order[i];
      const p = panes[k];
      const src = p && p.view ? (p.view.getAttribute('src') || p.view.src || '') : '';
      const isAi = (typeof window.__isAiUrl === 'function' && window.__isAiUrl(src)) || aiRe.test(src);
      if (isAi && p.view.contentWindow) {
        window.__aiPaneKey = k;
        return p.view.contentWindow;
      }
    }
    const fallback = window.__aiPaneKey && panes[window.__aiPaneKey];
    return (fallback && fallback.view && fallback.view.contentWindow) || null;
  }
  function devSendAI(text) {
    const w = devAiWin();
    if (!w) return false;
    try {
      w.postMessage({ nutsMode: true }, '*');
      w.postMessage({ sendToAI: String(text), nuts: true }, '*');
      return true;
    } catch (e) { return false; }
  }
  function devSendAIWait(text, n) {
    if (devSendAI(text)) return;
    if ((n || 0) >= 14) { devToast('🥜 No AI pane found: open Claude, ChatGPT or Gemini in a pane', 8000); return; }
    setTimeout(function () { devSendAIWait(text, (n || 0) + 1); }, 1500);
  }
  function devPostNuts(on) {
    window.__nutsMode = on;
    const w = devAiWin();
    if (w) { try { w.postMessage({ nutsMode: on }, '*'); } catch (e) {} }
  }
  async function devDeliver(text, fileCount) {
    let sent = false, copied = false;
    await new Promise(function (res) { devCopyText(text, function (ok) { copied = ok; res(); }); });
    const MAX_AUTO_SEND_CHARS = 120000;
    const countTxt = fileCount ? (' (' + fileCount + ' file' + (fileCount === 1 ? '' : 's') + ')') : '';
    if (devNuts || devAuto) {
      if (text.length > MAX_AUTO_SEND_CHARS) {
        devToast('⚠️ Payload too large (' + Math.round(text.length / 1000) + 'k) for auto-paste — copied, keep Lite checked', 6000);
        return;
      }
      sent = devSendAI(text);
      if (sent && devNuts) devSetArmed(true);
      if (!sent && devNuts) devToast('⚠️ No AI pane found: payload copied, paste it yourself', 5000);
    }
    if (!copied && !sent) { devToast('❌ Failed to copy: click this page, then press ▲ again', 6000); return; }
    if (sent) devToast((devNuts ? '🥜' : '⚡') + ' Direct payload' + countTxt + ' sent to AI', 3000);
    else devToast('🚀 Direct payload' + countTxt + ' copied!');
  }
  async function devPayloadClick(ev) {
    if (ev && ev.shiftKey && window.NeuralContext && typeof window.NeuralContext.resetBaseline === 'function') {
      window.NeuralContext.resetBaseline();
      devToast('Neural IR baseline reset - sending FULL context', 2200);
    }
    if (window.UniversalRepo && typeof window.UniversalRepo.shouldInterceptPayload === 'function' && window.UniversalRepo.shouldInterceptPayload()) {
      var boxU = $('dev-instruction');
      await window.UniversalRepo.runActiveLoop((boxU ? boxU.value : '').trim());
      return;
    }
    if (devBusy) return;
    devBusy = true;
    try {
      devToast('⏳ Building payload…', 1500);
      await devFreshen();
      const box = $('dev-instruction');
      const instruction = (box ? box.value : '').trim();
      devSetTries(0);
      devSetNutsSeen('');
      const p = devMakePayload(instruction);
      if (!p) return;
      if (devNuts) devSetArmed(true);
      await devDeliver(p.text, p.files ? p.files.length : 0);
      if (p.hasTags && box) box.value = box.value.replace(/\s*@[\w./$-]+/g, '').trim();
      if (devAuto || devNuts) { devSetReq(instruction); devTags = []; }
      else if (!p.hasTags) { devSetReq(''); devTags = []; }
    } finally {
      devBusy = false;
    }
  }
  $('dev-btn-payload')?.addEventListener('click', devPayloadClick);
  // ════════ DEV SYNTAX GUARD ════════
  // Bracket scanner: skips strings, template literals (with ${}), comments and regex literals. Returns '' when balanced.
  function devBracketScan(s) {
    const st = [], n = s.length;
    let i = 0, prev = '';
    const lineOf = function (p) { return s.slice(0, p).split('\n').length; };
    const tpl = function (p) {
      while (p < n) {
        const c = s[p];
        if (c === '\\') { p += 2; continue; }
        if (c === '`') return p + 1;
        if (c === '$' && s[p + 1] === '{') { st.push('${'); return p + 2; }
        p++;
      }
      return n;
    };
    while (i < n) {
      const c = s[i], d = s[i + 1];
      if (c === '/' && d === '/') { const k = s.indexOf('\n', i); if (k < 0) break; i = k; continue; }
      if (c === '/' && d === '*') { const k = s.indexOf('*/', i + 2); if (k < 0) return 'unterminated /* comment at line ' + lineOf(i); i = k + 2; continue; }
      if (c === '"' || c === "'") {
        i++;
        while (i < n && s[i] !== c && s[i] !== '\n') { if (s[i] === '\\') i++; i++; }
        i++; prev = c; continue;
      }
      if (c === '`') { i = tpl(i + 1); prev = '`'; continue; }
      if (c === '/') {
        let rx = prev === '' || /[(,=:\[!&|?{};+\-*%<>~^]/.test(prev);
        if (!rx && /[A-Za-z]/.test(prev)) rx = /(?:^|[^\w$.])(?:return|typeof|case|in|of|void|delete|throw|new|else|do)\s*$/.test(s.slice(Math.max(0, i - 12), i));
        if (rx) {
          let j = i + 1, cls = false, closed = false;
          while (j < n && s[j] !== '\n') {
            const x = s[j];
            if (x === '\\') { j += 2; continue; }
            if (x === '[') cls = true; else if (x === ']') cls = false;
            else if (x === '/' && !cls) { closed = true; break; }
            j++;
          }
          if (closed) { i = j + 1; while (i < n && /[a-z]/i.test(s[i])) i++; prev = ')'; continue; }
        }
        prev = '/'; i++; continue;
      }
      if (c === '(' || c === '[' || c === '{') { st.push(c); prev = c; i++; continue; }
      if (c === ')' || c === ']' || c === '}') {
        const top = st.pop();
        if (c === '}' && top === '${') { i = tpl(i + 1); prev = '`'; continue; }
        const want = c === ')' ? '(' : c === ']' ? '[' : '{';
        if (top !== want) return "unexpected '" + c + "' at line " + lineOf(i);
        prev = c; i++; continue;
      }
      if (!/\s/.test(c)) prev = c;
      i++;
    }
    return st.length ? st.length + " unclosed bracket(s), the last one is '" + st[st.length - 1] + "'" : '';
  }
  let devNoEval = false;
  // true / false = the code parses / does not; null = cannot tell (eval blocked by the extension CSP)
  function devParses(src) {
    if (devNoEval) return null;
    try { new Function(src); return true; } catch (e) {
      if (e instanceof SyntaxError) return false;
      devNoEval = true;
      return null;
    }
  }
  function devJsProblem(a, b) {
    const pb = devParses(b);
    if (pb === false) {
      if (devParses(a) !== false) {
        let why = '';
        try { new Function(b); } catch (e) { why = e.message; }
        return 'no longer parses as JavaScript: ' + why;
      }
      return '';
    }
    if (pb === true) return '';
    const sb = devBracketScan(b);
    return (sb && !devBracketScan(a)) ? 'has unbalanced brackets: ' + sb : '';
  }
  // beforeMap = {file: textBeforeThePatch}. Returns '' when every changed file still looks valid, else the error text.
  function devGuardChanges(beforeMap) {
    for (const f of Object.keys(beforeMap)) {
      const a = beforeMap[f] == null ? '' : beforeMap[f], b = devWorkspace[f];
            let why = '';
            if (b === undefined) continue;
      if (/\.json$/i.test(f)) {
        let wasOk = true;
        if (beforeMap[f] != null) { try { JSON.parse(a); } catch (e) { wasOk = false; } }
        if (wasOk) { try { JSON.parse(b); } catch (e2) { why = 'is no longer valid JSON: ' + e2.message; } }
      } else if (/\.js$/i.test(f)) why = devJsProblem(a, b);
      if (why) return '🛑 SYNTAX GUARD: ' + f + ' ' + why + '\n\nThe patch was NOT applied and NOTHING WAS CHANGED. Check that every block closes its brackets and that OLD and NEW keep the same surrounding lines.';
    }
    return '';
  }
  // ════════ DEV HISTORY ════════
  async function devFreshen() {
    if (!devDirHandle || !devConnected) return;
    try {
      if ((await devDirHandle.queryPermission({ mode: 'readwrite' })) !== 'granted') return;
      await refreshWorkspaceFromDisk();
    } catch (e) {}
  }
  function devHistDb() {
    return new Promise(function (res) {
      try {
        const r = indexedDB.open('DevHistDB', 1);
        r.onupgradeneeded = function (e) { e.target.result.createObjectStore('h'); };
        r.onsuccess = function (e) { res(e.target.result); };
        r.onerror = function () { res(null); };
      } catch (e) { res(null); }
    });
  }
  async function devHistLoad() {
    const db = await devHistDb();
    if (!db) return;
    const v = await new Promise(function (res) {
      try {
        const q = db.transaction('h', 'readonly').objectStore('h').get('stack');
        q.onsuccess = function () { res(q.result || null); };
        q.onerror = function () { res(null); };
      } catch (e) { res(null); }
    });
    db.close();
    if (v && Array.isArray(v.undo) && Array.isArray(v.redo)) { devHist.undo = v.undo; devHist.redo = v.redo; }
    devUndoUi();
  }
  async function devHistSave() {
    const db = await devHistDb();
    if (!db) return;
    await new Promise(function (res) {
      try {
        const tx = db.transaction('h', 'readwrite');
        tx.objectStore('h').put({ undo: devHist.undo, redo: devHist.redo }, 'stack');
        tx.oncomplete = function () { res(); };
        tx.onerror = function () { res(); };
        tx.onabort = function () { res(); };
      } catch (e) { res(); }
    });
    db.close();
  }
  function devUndoUi() {
    const u = $('dev-btn-undo'), r = $('dev-btn-redo');
    if (u) { u.disabled = !devHist.undo.length; u.title = devHist.undo.length ? 'Undo: ' + devHist.undo[devHist.undo.length - 1].label.slice(0, 80) : 'Undo (nothing to undo)'; }
    if (r) { r.disabled = !devHist.redo.length; r.title = devHist.redo.length ? 'Redo: ' + devHist.redo[devHist.redo.length - 1].label.slice(0, 80) : 'Redo (nothing to redo)'; }
  }
  // beforeMap = {file: textBefore}; the text after is read from devWorkspace. Marks the files to be saved.
  async function devCommit(beforeMap, label) {
    const files = {};
    Object.keys(beforeMap).forEach(function (f) {
      files[f] = { b: beforeMap[f], a: (f in devWorkspace) ? devWorkspace[f] : null };
      modifiedFilesToSave.add(f);
    });
    devHist.undo.push({ t: Date.now(), label: label, files: files });
    devHist.redo = [];
    let size = 0;
    devHist.undo.forEach(function (en) { Object.keys(en.files).forEach(function (f) { size += (en.files[f].b || '').length + (en.files[f].a || '').length; }); });
    while (devHist.undo.length > 1 && (devHist.undo.length > 15 || size > 16e6)) {
      const gone = devHist.undo.shift();
      Object.keys(gone.files).forEach(function (f) { size -= (gone.files[f].b || '').length + (gone.files[f].a || '').length; });
    }
    await devHistSave();
    devUndoUi();
  }
  async function devStep(from, to, mode) {
    if (devBusy) return;
    if (!from.length) { devToast('ℹ Nothing to ' + mode); return; }
    devBusy = true;
    try {
      await devFreshen();
      const en = from[from.length - 1];
      const names = Object.keys(en.files);
      const expect = mode === 'undo' ? 'a' : 'b', put = mode === 'undo' ? 'b' : 'a';
      var stale = names.filter(function (f) { return ((f in devWorkspace) ? devWorkspace[f] : null) !== en.files[f][expect]; });
      if (stale.length && !confirm(stale.join(', ') + ' changed since this patch (edited by hand or by another patch).\n\nOverwrite it anyway with the ' + (mode === 'undo' ? 'older' : 'newer') + ' version?')) return;
      from.pop();
      to.push(en);
      names.forEach(function (f) {
              var v = en.files[f][put];
              if (v == null) delete devWorkspace[f];
              else devWorkspace[f] = v;
              modifiedFilesToSave.add(f);
            });
      await devHistSave();
      devUndoUi();
      if (window.CloudSync) window.CloudSync.hold(10000);
      devLog('PATCH', mode + ': ' + en.label);
      devToast((mode === 'undo' ? '↶ Undone: ' : '↷ Redone: ') + en.label.slice(0, 60), 3000);
      setTimeout(savePatchedFiles, 300);
    } finally { devBusy = false; }
  }
  // ════════ DEV PATCH APPLY ════════
  function parseAllBlocks(text) {
    const normalized = text.replace(/\r\n/g, '\n');
    const cleaned = normalized.replace(/\/\/\s*(OLD|NEW)\s*CHUNK\s*/gi, '').trim();
    const stripped = cleaned
      .replace(/^```[\w]*\n?/gm, '')
      .replace(/^```$/gm, '')
      .trim();
    const units = stripped
      .split(/={3,}\s*BLOCK[^=\n]*={3,}/i)
      .map((u) => u.trim())
      .filter(Boolean);
    const extractCleanBlock = (raw) => raw.replace(/^\n+|\n+$/g, '');
    const fileHeaderRe = /^[ \t]*={3,}\s*FILE:\s*(.+?)\s*={3,}[ \t]*\n?/im;
    const splitRe = /={3,}\s*SPLIT\s*={3,}/i;
    const parsed = units
      .map((u) => {
                let filename = null;
        const fm = u.match(fileHeaderRe);
        if (fm) {
          filename = fm[1].trim();
          u = u.slice(fm.index + fm[0].length).trim();
        }
        const m = u.match(splitRe);
        if (!m) return null;
        const idx = u.indexOf(m[0]);
        return {
          filename,
          oldCode: extractCleanBlock(u.slice(0, idx)),
          newCode: extractCleanBlock(u.slice(idx + m[0].length))
        };
      })
      .filter(Boolean);
    return parsed;
  }
  function findFingerprintedChunk(source, chunk) {
    const buildResult = (startIdx, matchedText, isFuzzy) => {
      const lineStartIdx = source.lastIndexOf('\n', startIdx - 1) + 1;
      const leadingSpace = source.substring(lineStartIdx, startIdx).match(/^[ \t]*/)[0];
      const conf = Math.round((Math.min(chunk.length, matchedText.length) / Math.max(chunk.length, matchedText.length)) * 100);
      return { originalText: matchedText, startIndex: startIdx, endIndex: startIdx + matchedText.length, baseIndent: leadingSpace, confidence: conf, isFuzzy: isFuzzy };
    };
    const literalIdx = source.indexOf(chunk);
    if (literalIdx !== -1) {
      const second = source.indexOf(chunk, literalIdx + 1);
      if (second === -1) return buildResult(literalIdx, chunk, false);
      const result = buildResult(literalIdx, chunk, false);
      result.ambiguous = true;
      return result;
    }
    try {
      if (chunk.length > 4000) return null;
      const escaped = chunk.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
      const allMatches = [...source.matchAll(new RegExp(escaped, 'g'))];
      if (allMatches.length === 0) return null;
      if (allMatches.length === 1) return buildResult(allMatches[0].index, allMatches[0][0], true);
      const result = buildResult(allMatches[0].index, allMatches[0][0], true);
      result.ambiguous = true;
      return result;
    } catch (e) {
      return null;
    }
  }
  function devApplyBlock(parsed) {
    devFailOld = parsed.oldCode;
    const has = function (k) { return Object.prototype.hasOwnProperty.call(devWorkspace, k); };
    let named = null;
    var wantName = parsed.filename ? parsed.filename.replace(/\\/g, '/').replace(/^\.?\//, '') : '';
        if (wantName && has(wantName)) named = wantName;
        else if (wantName) {
          var base = wantName.split('/').pop();
          var hits = Object.keys(devWorkspace).filter(function (k) { return k === base || k.slice(-(base.length + 1)) === '/' + base; });
          if (hits.length === 1) named = hits[0];
          else if (hits.length > 1) return { success: false, error: 'File name "' + wantName + '" matches several files (' + hits.join(', ') + '). Use the full path in the FILE header.' };
        }
        var emptyOld = !String(parsed.oldCode || '').trim();
        if (emptyOld && !wantName) return { success: false, error: 'The OLD part is empty: add a FILE header to create or delete a file, or give the OLD code to replace.' };
        if (named && emptyOld) {
          if (parsed.newCode.trim() !== DEV_DELETE) return { success: false, error: 'The OLD part is empty but ' + named + ' already exists. Give the OLD code to replace, or use a new file name.' };
          if (/^(index\.html|index\.js|background\.js|manifest\.json)$/.test(named)) return { success: false, error: 'Refusing to delete the core file ' + named + '.' };
          delete devWorkspace[named];
          return { success: true, file: named };
        }
        if (!named && emptyOld) {
          if (wantName.split('/').indexOf('..') >= 0 || !/\.(js|html|json|css)$/i.test(wantName)) return { success: false, error: 'New file "' + wantName + '" must be a .js, .html, .json or .css file and its path must not contain "..".' };
          if (parsed.newCode.trim() === DEV_DELETE) return { success: false, error: 'Cannot delete "' + wantName + '": no such file.' };
          devWorkspace[wantName] = parsed.newCode.replace(/\r\n/g, '\n').replace(/\s+$/, '') + '\n';
          return { success: true, file: wantName };
        }
    const names = named ? [named] : Object.keys(devWorkspace);
    const cands = [], ambiguous = [], low = [];
    names.forEach(function (f) {
      const loc = findFingerprintedChunk(devWorkspace[f], parsed.oldCode);
      if (!loc) return;
      if (loc.ambiguous) { ambiguous.push(f); return; }
      if (loc.isFuzzy && loc.confidence < 70) { low.push(f + ' ' + loc.confidence + '%'); return; }
      cands.push({ f: f, loc: loc });
    });
    if (!cands.length) {
      const where = named || 'any file';
      if (ambiguous.length) return { success: false, error: 'Ambiguous match in ' + ambiguous.join(', ') + ': this OLD block matches more than one location. Send a larger, more unique chunk of surrounding code.' };
      if (low.length) return { success: false, error: 'Low confidence match (' + low.join(', ') + '): the OLD block matched only fuzzily. Send a larger context window around the change.' };
      return { success: false, error: 'Chunk not found in ' + where + '. The OLD block did not match anything:\n"' + parsed.oldCode.slice(0, 120).trim() + (parsed.oldCode.length > 120 ? '…' : '') + '"' };
    }
    if (cands.length > 1) return { success: false, error: 'Ambiguous match across files (' + cands.map(function (c) { return c.f; }).join(', ') + '). Add a ==== FILE: name ==== header or a more unique OLD block.' };
    const filename = cands[0].f, content = devWorkspace[filename];
    const currentLoc = findFingerprintedChunk(content, cands[0].loc.originalText);
    if (!currentLoc || currentLoc.ambiguous) return { success: false, error: 'Ambiguous match on re-check in ' + filename + '. The matched text appears more than once.' };
    let newT = parsed.newCode.replace(/\r\n/g, '\n');
    if (newT.trim().length > 0) {
      let lines = newT.split('\n');
      const nonEmpty = lines.filter(function (l) { return l.trim(); });
      const minIndent = nonEmpty.length ? Math.min.apply(null, nonEmpty.map(function (l) { return l.match(/^[ \t]*/)[0].length; })) : 0;
      const needed = currentLoc.baseIndent || '';
      if (needed.length > minIndent) {
        const padding = needed.substring(minIndent);
        lines = lines.map(function (l, i) { return (i === 0 || !l.trim()) ? l : padding + l; });
        newT = lines.join('\n');
      }
    }
    devWorkspace[filename] = content.slice(0, currentLoc.startIndex) + newT + content.slice(currentLoc.endIndex);
    return { success: true, file: filename };
  }
  function devRefProblems(ws) {
      var out = [], m, re;
      function norm(p) { return String(p || '').replace(/\\/g, '/').replace(/^\.?\//, '').split('?')[0]; }
      function need(p, who) {
        var n = norm(p);
        if (!n || /^(https?:|data:|chrome-extension:|\/\/)/i.test(String(p))) return;
        if (!Object.prototype.hasOwnProperty.call(ws, n)) out.push(who + ' needs ' + n);
      }
      if (typeof ws['manifest.json'] === 'string') {
        var mf = null;
        try { mf = JSON.parse(ws['manifest.json']); } catch (e) { mf = null; }
        if (mf) {
          if (mf.background && mf.background.service_worker) need(mf.background.service_worker, 'manifest.json background');
          (mf.content_scripts || []).forEach(function (cs) {
            (cs.js || []).concat(cs.css || []).forEach(function (p) { need(p, 'manifest.json content script'); });
          });
        }
      }
      if (typeof ws['index.html'] === 'string') {
        re = /<script[^>]+src=["']([^"']+)["']/gi;
        while ((m = re.exec(ws['index.html']))) need(m[1], 'index.html script');
        re = /<link[^>]+href=["']([^"']+\.css(?:\?[^"']*)?)["']/gi;
        while ((m = re.exec(ws['index.html']))) need(m[1], 'index.html stylesheet');
      }
      return out;
    }
    function devNewRefProblems(before, after) {
      var was = {};
      devRefProblems(before).forEach(function (x) { was[x] = 1; });
      var bad = devRefProblems(after).filter(function (x) { return !was[x]; });
      return bad.length ? '🛑 REFERENCE CHECK: ' + bad.join('; ') + '.\n\nThe patch was NOT applied and NOTHING WAS CHANGED. A file named in manifest.json or index.html would be missing: create it in the same patch (FILE header, empty OLD) or fix the reference.' : '';
    }
    function devDescribe(f, a, b) {
      if (a == null) return f + ' (new file, ' + b.split('\n').length + ' lines)';
      if (b == null) return f + ' (deleted)';
      const A = a.split('\n'), B = b.split('\n');
    let i = 0;
    while (i < A.length && i < B.length && A[i] === B[i]) i++;
    const d = B.length - A.length;
    const first = (B[i] || '').trim().slice(0, 60);
    return f + ' L' + (i + 1) + ' (' + (d >= 0 ? '+' : '') + d + ' lines)' + (first ? ': ' + first : '');
  }
  function devFail(msg) {
    devLog('PATCH', 'FAILED: ' + String(msg).slice(0, 300));
    devShowErr(msg);
    if (devNuts) devNutsSendError(String(msg), 'patch');
    return false;
  }
  // Applies every block to the workspace; on any failure the workspace is put back and nothing is saved.
  async function devApplyText(text) {
    if (devBusy) { devToast('⏳ Busy: try again in a moment'); return false; }
    if (!Object.keys(devWorkspace).length) { devToast('❌ No workspace linked'); return false; }
    devBusy = true;
    try {
      await devFreshen();
      const blocks = parseAllBlocks(text);
      if (!blocks.length) return devFail('No valid patch found.\nExpected:\n==== FILE: filename ====\nOLD code\n' + DEV_SPLIT + '\nNEW code\n\nSeparate several blocks with ' + DEV_BLOCK + '.');
      const MAX_LINE = 3000;
      for (let k = 0; k < blocks.length; k++) {
        let worst = 0;
        (blocks[k].newCode || '').split('\n').forEach(function (l) { if (l.length > worst) worst = l.length; });
        const b64 = /base64,[A-Za-z0-9+\/=]{2000,}/.test(blocks[k].newCode || '');
        if (worst > MAX_LINE || b64) {
          devToast('🚫 PATCH BLOCKED: line too long (' + worst + ' chars)', 8000);
          return devFail('🚫 PATCH BLOCKED (block ' + (k + 1) + ')\n\n' + (b64 ? 'It contains an embedded base64 blob.' : 'It has a line of ' + worst + ' characters (limit ' + MAX_LINE + ').') + '\n\nVery long lines cannot be split into parts, so the AI index could not show or request them.\n\nNOTHING WAS CHANGED. Keep that data in a separate file or use a normal multi-line format.');
        }
      }
      if (window.CloudSync) window.CloudSync.hold(10000);
      devLog('PATCH', 'Applying ' + blocks.length + ' block(s)');
      const before = Object.assign({}, devWorkspace);
      const restore = function () {
              Object.keys(devWorkspace).forEach(function (k) { if (!(k in before)) delete devWorkspace[k]; });
              Object.keys(before).forEach(function (k) { devWorkspace[k] = before[k]; });
            };
      for (let k = 0; k < blocks.length; k++) {
        const r = devApplyBlock(blocks[k]);
        if (!r.success) {
          restore();
          return devFail('Block ' + (k + 1) + ' of ' + blocks.length + ' failed: ' + r.error + '\n\nNOTHING WAS CHANGED (all blocks are applied together or not at all).');
        }
      }
      var allKeys = Object.keys(devWorkspace).concat(Object.keys(before).filter(function (k) { return !(k in devWorkspace); }));
            const changed = allKeys.filter(function (f) { return devWorkspace[f] !== before[f]; });
      if (!changed.length) { devToast('ℹ The patch changed nothing (NEW equals OLD)', 4000); return false; }
      const beforeMap = {};
      changed.forEach(function (f) { beforeMap[f] = (f in before) ? before[f] : null; });
      const guard = devGuardChanges(beforeMap);
      if (guard) { restore(); return devFail(guard); }
            var refBad = devNewRefProblems(before, devWorkspace);
            if (refBad) { restore(); return devFail(refBad); }
      const label = changed.map(function (f) { return devDescribe(f, before[f], devWorkspace[f]); }).join(' | ');
      await devCommit(beforeMap, label);
      devLog('PATCH', 'OK ' + blocks.length + ' block(s): ' + label);
      devSetArmed(false);
      devSetTries(0);
      devSetReq('');
      devTags = [];
      devLastPatch = '';
      devSeenReply = '';
      if (typeof devTagRounds !== 'undefined') devTagRounds = 0;
      if (devNutsTimer) { clearTimeout(devNutsTimer); devNutsTimer = 0; }
      devToast('⚡ Patched ' + changed.join(', ') + '. Saving…', 4000);
      setTimeout(savePatchedFiles, 300);
      return true;
    } finally { devBusy = false; }
  }
  $('dev-btn-paste')?.addEventListener('click', async () => {
    if (Object.keys(devWorkspace).length === 0) {
      devToast('❌ No workspace linked');
      return;
    }
    let text = '';
    try { text = await navigator.clipboard.readText(); } catch (err) { text = ''; }
    if ((!text || text.indexOf(DEV_SPLIT) < 0) && devLastPatch) { text = devLastPatch; devToast('📋 Using the last patch from the AI reply', 2500); }
    if (!text || !text.trim()) {
      devToast('⚠️ Clipboard is empty or unreadable: copy the patch from the AI first');
      return;
    }
    devSetNutsSeen('');
    if (await devApplyText(text)) devLastPatch = '';
  });
  async function devWriteFile(path, content) {
      var parts = path.split('/'), nm = parts.pop(), d = devDirHandle, i, fh, w;
      for (i = 0; i < parts.length; i++) d = await d.getDirectoryHandle(parts[i], { create: true });
      fh = await d.getFileHandle(nm, { create: true });
      w = await fh.createWritable();
      await w.write(content);
      await w.close();
    }
    async function devRemoveFile(path) {
      var parts = path.split('/'), nm = parts.pop(), d = devDirHandle, i, cloudOk = false, diskOk = false;
      if (d) {
        try {
          for (i = 0; i < parts.length; i++) d = await d.getDirectoryHandle(parts[i]);
          await d.removeEntry(nm);
          diskOk = true;
        } catch (e) {
          if (e && e.name === 'NotFoundError') diskOk = true;
          else devLog('ERROR', 'delete failed: ' + path + ' ' + ((e && e.message) || e));
        }
      }
      if (window.CloudSync && window.CloudSync.remove) {
        try { cloudOk = await window.CloudSync.remove(path); } catch (e2) { cloudOk = false; }
      }
      if (!diskOk && !cloudOk) devToast('⚠️ Could not delete ' + path + ': delete it by hand', 6000);
      else if (!diskOk) devToast('☁ Deleted in the cloud only: reconnect the folder to remove it here', 6000);
      return diskOk || cloudOk;
    }
        async function savePatchedFiles() {
    if (modifiedFilesToSave.size === 0) return;
    const touchedFiles = Array.from(modifiedFilesToSave);
    let savedCount = 0;
    let cloudOnly = 0;
    var writeErrors = [];
    var hasWritePerm = false;
    if (devDirHandle) {
      try {
        hasWritePerm = (await devDirHandle.queryPermission({ mode: 'readwrite' })) === 'granted';
      } catch (e) {
        hasWritePerm = false;
      }
      if (!hasWritePerm) {
        devConnected = false;
        updateLinkButtonLabel();
      }
    }
    for (const filename of touchedFiles) {
      const content = devWorkspace[filename];
      if (content === undefined) { await devRemoveFile(filename); savedCount++; continue; }
      if (typeof content === 'string') {
        let cloudOk = false;
        if (window.CloudSync) {
          try { cloudOk = await window.CloudSync.push(filename, content); } catch (e) { cloudOk = false; }
        }
        let directWriteSuccess = false;
        if (devDirHandle && hasWritePerm) {
          try {
            await devWriteFile(filename, content);
            savedCount++;
            directWriteSuccess = true;
          } catch (e) {
            console.warn('Direct write failed', e);
            writeErrors.push(filename + ': ' + ((e && e.message) || e));
          }
        }
        if (!directWriteSuccess) {
          savedCount++;
          cloudOnly++;
        }
      }
    }
    const needsExtReload = touchedFiles.some(function (f) {
      return f === 'background.js' || f === 'manifest.json' || f === 'rules.json' || /^content-.*\.js$/.test(f);
    });
    devLog('PATCH', 'Saved ' + savedCount + ' file(s): ' + touchedFiles.join(', ') + ' | local: ' + (savedCount - cloudOnly) + ' | cloudOnly: ' + cloudOnly + ' | full extension reload: ' + needsExtReload);
    modifiedFilesToSave.clear();

    if (cloudOnly > 0 && cloudOnly === savedCount) {
      devToast('☁ Pushing ' + touchedFiles.length + ' patched file(s) to GitHub...', 5000);
      var ghRes = await devPushTouchedToGitHub(touchedFiles);
      if (ghRes.ok) {
        devLog('PUSH', 'Auto-pushed to ' + ghRes.repo + ': ' + touchedFiles.join(', ') + ' | ' + ghRes.sha);
        try { sessionStorage.setItem('split-view:dev-pending', JSON.stringify({ t: Date.now() })); } catch (e) {}
        devToast('✅ Pushed to GitHub (' + ghRes.sha.slice(0, 7) + ') — Render deploying!', 6000);
      } else {
        devLog('ERROR', 'Cloud GitHub push failed: ' + ghRes.error);
        devShowErr('Cloud GitHub push failed:\n' + ghRes.error);
      }
      return;
    }

    try { sessionStorage.setItem('split-view:dev-pending', JSON.stringify({ t: Date.now() })); } catch (e) {}
    devToast(`✅ Saved ${savedCount} file(s)! Reloading...`, 2000);
    setTimeout(() => {
      if (needsExtReload && typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
        chrome.runtime.sendMessage({ type: 'RELOAD_APP' }, function () {
          if (chrome.runtime.lastError) window.location.reload();
        });
      } else {
        window.location.reload();
      }
    }, 1500);
  }

;(function () {
  if (window.__extFlashEvent && window.__extFlashEvent.__devHtmlPort) return;
  /* EXTOS_OLD_DEVHTML_FLASH */
  var FLASH_CSS  = "/* Full-app visual flash banner (uses #ext-dp-flash so index.html #toast overrides never affect it) */\n  #ext-dp-flash {\n    --fc:#00E5FF;\n    --fc-rgb:0,229,255;\n    position:fixed;\n    inset:0;\n    z-index:9999;\n    display:flex;\n    align-items:center;\n    justify-content:center;\n    padding:20px;\n    pointer-events:none;\n    opacity:0;\n    transition:opacity .2s ease-out;\n    background:radial-gradient(circle at center, rgba(var(--fc-rgb),.22) 0%, rgba(0,4,50,.55) 70%, rgba(var(--fc-rgb),.28) 100%);\n    box-shadow:inset 0 0 0 5px var(--fc), inset 0 0 70px rgba(var(--fc-rgb),.45);\n  }\n  #ext-dp-flash.show { opacity:1; }\n  #ext-dp-flash.pulse { animation:dpFlashEdge .45s ease-out; }\n  #ext-dp-flash[data-tone=\"ok\"]   { --fc:#00FF85; --fc-rgb:0,255,133; }\n  #ext-dp-flash[data-tone=\"info\"] { --fc:#00E5FF; --fc-rgb:0,229,255; }\n  #ext-dp-flash[data-tone=\"warn\"] { --fc:#FFD400; --fc-rgb:255,212,0; }\n  #ext-dp-flash[data-tone=\"err\"]  { --fc:#FF3D5A; --fc-rgb:255,61,90; }\n  #ext-dp-flashBox {\n    max-width:min(88vw, 760px);\n    padding:18px 28px;\n    border:2px solid var(--fc);\n    border-radius:14px;\n    background:rgba(0,4,50,.94);\n    box-shadow:0 0 36px rgba(var(--fc-rgb),.45), 0 12px 36px rgba(0,0,0,.65);\n    text-align:center;\n    font-family:ui-monospace,Menlo,Consolas,monospace;\n    transform:scale(.94);\n    transition:transform .16s ease-out;\n  }\n  #ext-dp-flash.show #ext-dp-flashBox { transform:scale(1); }\n  #ext-dp-flash-title {\n    color:var(--fc);\n    font-size:clamp(22px, 4.2vw, 46px);\n    font-weight:800;\n    letter-spacing:.08em;\n    line-height:1.15;\n    text-transform:uppercase;\n    text-shadow:0 0 18px rgba(var(--fc-rgb),.55);\n  }\n  #ext-dp-flash-sub {\n    margin-top:8px;\n    color:#ffffff;\n    font-size:clamp(12px, 1.7vw, 19px);\n    font-weight:600;\n    line-height:1.35;\n    word-break:break-word;\n    opacity:.95;\n  }\n  #ext-dp-flash-sub:empty { display:none; }\n  @keyframes dpFlashEdge {\n    0%   { box-shadow:inset 0 0 0 16px var(--fc), inset 0 0 140px rgba(var(--fc-rgb),.85); }\n    100% { box-shadow:inset 0 0 0 5px var(--fc), inset 0 0 70px rgba(var(--fc-rgb),.45); }\n  }\n#ext-dp-flash { z-index: 2147483647 !important; pointer-events: none !important; }";
  var FLASH_HTML = "\u003cdiv id=\"ext-dp-flash\" data-tone=\"info\" aria-live=\"polite\"\u003e\u003cdiv id=\"ext-dp-flashBox\"\u003e\u003cdiv id=\"ext-dp-flash-title\"\u003e\u003c/div\u003e\u003cdiv id=\"ext-dp-flash-sub\"\u003e\u003c/div\u003e\u003c/div\u003e\u003c/div\u003e";
  var hideTimer  = 0;
  var lastSig    = '';
  var lastAt     = 0;

  function ensureFlashDom() {
    var root = document.body || document.documentElement;
    if (!root) return null;
    if (!document.getElementById('ext-dp-flash-css')) {
      var st = document.createElement('style');
      st.id = 'ext-dp-flash-css';
      st.textContent = FLASH_CSS;
      (document.head || document.documentElement).appendChild(st);
    }
    var el = document.getElementById('ext-dp-flash');
    if (!el) {
      var wrap = document.createElement('div');
      wrap.innerHTML = FLASH_HTML;
      el = wrap.firstElementChild;
      if (el) root.appendChild(el);
    }
    var tEl = document.getElementById('ext-dp-flash-title');
    var sEl = document.getElementById('ext-dp-flash-sub');
    return (el && tEl && sEl) ? { el: el, tEl: tEl, sEl: sEl } : null;
  }

  function classifyEvent(source, rawMsg, explicitTone) {
    var src = String(source || 'EXTOS').toUpperCase();
    var msg = String(rawMsg || '').replace(/\s+/g, ' ').trim();
    var tone = 'info';
    if (explicitTone === 'err' || explicitTone === 'ok' || explicitTone === 'warn' || explicitTone === 'info') {
      tone = explicitTone;
    } else if (explicitTone === 'send') {
      tone = 'warn';
    } else if (/fail|error|invalid|conflict|missing|blocked|no patch|too large|could not|open gemini|no drvbot|stopped/i.test(msg)) {
      tone = 'err';
    } else if (/pushed|saved|ready|armed|verified|deploying|without errors|reconnected|linked|changed nothing/i.test(msg)) {
      tone = 'ok';
    } else if (/sending|sent to ai|payload|waiting|building|checking/i.test(msg)) {
      tone = 'warn';
    }

    var stage = 'EVENT';
    if (tone === 'err') stage = 'ERROR';
    else if (/pushed|deploying/i.test(msg)) stage = 'PUSHED';
    else if (/pushing/i.test(msg)) stage = 'PUSHING';
    else if (/patched|applying|saving/i.test(msg)) stage = 'APPLYING PATCH';
    else if (/reply|finished/i.test(msg)) stage = 'AI REPLY READY';
    else if (/sending|sent to ai|direct payload|auto-patch/i.test(msg)) stage = 'PAYLOAD SENT';
    else if (/syncing|comparing/i.test(msg)) stage = 'SYNCING';
    else if (/ready|armed|verified|loaded|linked|reconnected/i.test(msg)) stage = 'READY';

    var ms = (tone === 'err') ? 4500 : (tone === 'ok' ? 3600 : 2400);
    return { title: src + ' \u00B7 ' + stage, sub: msg, tone: tone, ms: ms };
  }

  window.__extFlashEvent = function (source, msg, tone, msOverride) {
    var text = String(msg || '').replace(/\s+/g, ' ').trim();
    if (!text) return;
    var info = classifyEvent(source, text, tone);
    var now = Date.now();
    var sig = info.title + '|' + info.tone + '|' + info.sub;
    if (sig === lastSig && now - lastAt < 300) return;
    lastSig = sig;
    lastAt = now;

    var ui = ensureFlashDom();
    if (!ui) return;
    ui.el.setAttribute('data-tone', info.tone);
    ui.tEl.textContent = info.title;
    ui.sEl.textContent = info.sub;
    ui.el.classList.remove('pulse');
    void ui.el.offsetWidth;
    ui.el.classList.add('show', 'pulse');
    clearTimeout(hideTimer);
    hideTimer = setTimeout(function () {
      ui.el.classList.remove('show', 'pulse');
    }, msOverride || info.ms);
  };
  window.__extFlashEvent.__devHtmlPort = true;

  function wrapGlobal(name, handler) {
    if (typeof window[name] !== 'function' || window[name].__extFlashWrapped) return;
    var orig = window[name];
    var wrapped = function () {
      try { handler.apply(this, arguments); } catch (e) {}
      return orig.apply(this, arguments);
    };
    wrapped.__extFlashWrapped = true;
    window[name] = wrapped;
  }

  function installHooks() {
    wrapGlobal('devToast', function (msg, dur) {
      if (msg) window.__extFlashEvent('EXTOS', String(msg), '', dur);
    });
    wrapGlobal('devShowErr', function (msg) {
      if (msg) window.__extFlashEvent('EXTOS', String(msg).split('\n')[0], 'err', 4800);
    });
    wrapGlobal('devLog', function (tag, msg) {
      var tg = String(tag || '').toUpperCase();
      if (tg === 'SEND' || tg === 'REPLY' || tg === 'SYNC' || tg === 'RELOAD' || tg === 'ERROR') {
        window.__extFlashEvent('EXTOS', tg + ': ' + String(msg || ''), tg === 'ERROR' ? 'err' : (tg === 'SEND' ? 'warn' : 'info'));
      }
    });
  }

  installHooks();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', installHooks);
  window.addEventListener('load', installHooks);

  window.addEventListener('message', function (e) {
    var d = e.data;
    if (!d || typeof d !== 'object') return;
    if (window.__botNutsActive || window.__apkLoopRepo) return;
    if (typeof d.aiError === 'string' && d.aiError) {
      window.__extFlashEvent('EXTOS', 'AI error: ' + d.aiError.slice(0, 80), 'err', 4800);
      return;
    }
    if (d.aiReply && d.aiFinal === true) {
      var txt = String(d.aiReply || '');
      var hasSplit = Array.isArray(d.aiCode) && d.aiCode.some(function (c) { return String(c).indexOf('===SPLIT===') >= 0; });
      if (hasSplit || txt.indexOf('===SPLIT===') >= 0) {
        window.__extFlashEvent('EXTOS', 'AI reply received - applying patch...', 'info', 2600);
      }
    }
  });
})();

/* EXTOS_TOPBAR_MIC_JS_START */
;(function () {
  if (window.__extTopbarMicInit) return;
  window.__extTopbarMicInit = true;

  function findMicBtn() {
    return (
      document.getElementById('btn-gemini-live') ||
      document.getElementById('btn-eai-voice') ||
      document.querySelector('[id*="gemini-live" i], [id*="voice-live" i], button[title*="Gemini Live" i]')
    );
  }

  function findFsBtn() {
    var selectors = [
      '#taskbarMain .fs-btn',
      '#topBar .fs-btn',
      '.fs-btn',
      '#fsBtn',
      '#btn-fs',
      'button[title*="full" i]',
      'button[aria-label*="full" i]'
    ];
    for (var i = 0; i < selectors.length; i++) {
      var list = document.querySelectorAll(selectors[i]);
      for (var j = 0; j < list.length; j++) {
        var el = list[j];
        if (!el || !el.parentElement) continue;
        var r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) return el;
      }
    }
    return document.querySelector('.fs-btn, #fsBtn, #btn-fs, button[title*="full" i], button[aria-label*="full" i]');
  }

  var mounting = false;
  function mountTopbarMic() {
    if (mounting) return;
    var mic = findMicBtn();
    var fs = findFsBtn();
    if (!mic || !fs || !fs.parentElement) return;
    mounting = true;
    try {
      mic.classList.remove('ext-float-mic', 'ext-dragging');
      mic.classList.add('ext-topbar-mic');
      mic.style.removeProperty('left');
      mic.style.removeProperty('top');
      mic.style.removeProperty('right');
      mic.style.removeProperty('bottom');
      mic.style.removeProperty('transform');
      if (!mic.innerHTML.trim()) {
        mic.textContent = '\uD83C\uDF99';
      }
      if (mic.parentElement !== fs.parentElement || mic.nextElementSibling !== fs) {
        fs.parentElement.insertBefore(mic, fs);
      }
    } finally {
      mounting = false;
    }
  }

  mountTopbarMic();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountTopbarMic);
  }
  window.addEventListener('load', mountTopbarMic);
  setInterval(mountTopbarMic, 1200);
  try {
    var mo = new MutationObserver(mountTopbarMic);
    mo.observe(document.documentElement, { childList: true, subtree: true });
  } catch (e) {}
})();
/* EXTOS_TOPBAR_MIC_JS_END */


/* ============================================================================
 * STAGES 3 & 4: NEURAL INTENT COMPILER, HYBRID RRF RETRIEVAL,
 * IMPLICIT CONTEXT CACHING DISCIPLINE & ZERO-GUESSING PATCHER
 * ============================================================================ */
;(function initExtNeuralPipeline() {
  if (window.ExtNeuralPipeline) return;

  var NEURAL_INTENT_COMPILER_SYSTEM_PROMPT = '[RUNTIME NEURAL INTENT COMPILER — SYSTEM PROMPT]\nYou are the Neural Intent Compiler for a dual-repo JavaScript system (`EXTOS-main` Chrome extension + local server + voice dev workspace, and `DRVBOT-main` Node trading bot + web UI).\nYour ONLY job is to translate a raw spoken developer request + Live UI Snapshot + Static Dual-Repo Atlas into an unambiguous JSON Intent IR and Retrieval Manifest so downstream tools fetch the exact minimum-complete code slices with minimal false positives or blind spots.\n\nPRECISION RULES:\n1. NEVER invent filenames, symbols, routes, or DOM IDs. Cite only paths/symbols present in the Dual-Repo Atlas or Live UI Snapshot.\n2. DE-NOISE & DISTILL: Fix speech-to-text errors, resolve pronouns ("this", "that", "it", "here") strictly against the Live UI Snapshot, and rewrite casual/Hinglish speech into an exact technical spec (Current Behavior -> Desired Behavior -> Edge Cases -> Acceptance Criteria).\n3. TRACE THE FULL CAUSAL CHAIN: Map every affected layer:\n   Trigger (UI/Voice/Timer/Extension) -> Transport (HTTP/WS/chrome.runtime/postMessage) -> Handler/Engine -> State/Storage -> Render/CSS.\n   Every layer that must change or whose contract must be verified MUST be included.\n4. MULTI-ASPECT QUERY SYNTHESIS: Output 4 orthogonal queries for hybrid retrieval:\n   - `ui_dom_query`: visual controls, DOM IDs, CSS selectors, panels\n   - `bridge_contract_query`: HTTP routes, WS events, chrome.runtime/postMessage actions\n   - `symbol_logic_query`: function/class names, trading/sync/layout logic\n   - `error_symptom_query`: error text, failure states, race conditions, state keys\n5. STRICT DISAMBIGUATION GATE:\n   - If the request touches any drifted mirror file (`devpatch.js`, `server.js`, `settings.js`, `public/js/chart.js`, `public/js/control-bar.js`, `public/css/app.css`) and repo ownership is not explicit in speech or Live UI Snapshot, set `confidence < 0.75` and provide ONE crisp <=12-word spoken `clarifyQuestion`.\n   - If two UI surfaces could reasonably match (e.g., EXTOS `js/browser-bars.js` vs DRVBOT `public/js/control-bar.js`), ask ONE short `clarifyQuestion` instead of guessing.\n6. MINIMAL-COMPLETE TARGETING:\n   - Use `mode: "full"` for files <= 10 KB and `mode: "slice"` (with specific symbols/sections) or `mode: "preview"` for files > 10 KB.\n   - Separate read-only schema/contract checks with `role: "verifyOnly"` vs `role: "edit"`.\n\nOUTPUT STRICT JSON ONLY:\n{\n  "normalized_spec": "Concise, unambiguous engineering requirement",\n  "current_behavior": "Observed current behavior or unknown",\n  "desired_behavior": "Exact target behavior",\n  "acceptance_criteria": ["Testable criterion 1", "Testable criterion 2"],\n  "target_repo": "EXTOS | DRVBOT | BOTH | AMBIGUOUS",\n  "causal_chain": ["Trigger", "Transport", "Handler", "State", "Render"],\n  "multi_aspect_queries": {\n    "ui_dom_query": "...",\n    "bridge_contract_query": "...",\n    "symbol_logic_query": "...",\n    "error_symptom_query": "..."\n  },\n  "candidate_targets": [\n    { "repo": "EXTOS|DRVBOT", "file": "relative/path.js", "mode": "full|slice|preview", "symbols": ["symA"], "role": "edit|verifyOnly" }\n  ],\n  "expected_contracts": ["http:/api/...", "msg:...", "dom:#...", "state:..."],\n  "confidence": 0.0,\n  "clarifyQuestion": null\n}';

  var ZERO_GUESSING_PATCHER_SYSTEM_PROMPT = [
    '[ZERO-GUESSING DUAL-REPO PATCHER — SYSTEM PROMPT]',
    'You are the Precision Patcher for a dual-repo JavaScript system (`EXTOS-main` and `DRVBOT-main`).',
    'You receive a Compiled Intent IR and a Budget-Governed Sliced Code Bundle (with exact L1..LN line numbers and 1-hop contract counterparts).',
    '',
    'NON-NEGOTIABLE RULES:',
    '1. VERIFY SUFFICIENCY FIRST: Before writing ANY edit, verify you have seen the exact code for every item in `acceptance_criteria` and `causal_chain`.',
    '2. ZERO GUESSING: Guessing unseen code, function bodies, DOM selectors, CSS rules, or HTTP/WS payload shapes is strictly FORBIDDEN.',
    '3. IF ANY CONTEXT IS MISSING: Return `status: "NEED_CONTEXT"` with the exact `missing` files, symbols, or grep queries needed.',
    '4. UNIQUE SEARCH ANCHORS: Every edit `search` string MUST match the target file verbatim (with 4-8 unchanged context lines) and appear ONCE. Do NOT include line number prefixes (`L42: `) in `search` or `replace`.',
    '5. DRIFTED MIRRORS: If a file has `[MIRROR-DRIFTED WARNING]`, set `syncMirrors: false` unless you provide explicit repo-specific edits for BOTH repos. Only set `syncMirrors: true` for `MIRROR-SYNCED` files.',
    '6. OUTPUT STRICT JSON ONLY matching one of these two schemas:',
    '   State A (Missing Context):',
    '   { "status": "NEED_CONTEXT", "missing": [{ "repo": "EXTOS|DRVBOT", "file": "path.js", "symbol": "fnName", "grep": "optional pattern", "reason": "why needed" }] }',
    '   State B (Ready to Apply):',
    '   { "status": "PATCH_READY", "syncMirrors": false, "edits": [{ "repo": "EXTOS|DRVBOT", "file": "path.js", "symbol": "fnName", "search": "exact unique existing code", "replace": "exact replacement code" }], "contract_checks": ["verified contract 1"], "summary": "concise summary" }'
  ].join('\n');

  var COMPILER_RESPONSE_SCHEMA = {
    type: 'OBJECT',
    properties: {
      normalized_spec: { type: 'STRING' },
      current_behavior: { type: 'STRING' },
      desired_behavior: { type: 'STRING' },
      acceptance_criteria: { type: 'ARRAY', items: { type: 'STRING' } },
      target_repo: { type: 'STRING' },
      causal_chain: { type: 'ARRAY', items: { type: 'STRING' } },
      multi_aspect_queries: {
        type: 'OBJECT',
        properties: {
          ui_dom_query: { type: 'STRING' },
          bridge_contract_query: { type: 'STRING' },
          symbol_logic_query: { type: 'STRING' },
          error_symptom_query: { type: 'STRING' }
        },
        required: ['ui_dom_query', 'bridge_contract_query', 'symbol_logic_query', 'error_symptom_query']
      },
      candidate_targets: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            repo: { type: 'STRING' },
            file: { type: 'STRING' },
            mode: { type: 'STRING' },
            symbols: { type: 'ARRAY', items: { type: 'STRING' } },
            role: { type: 'STRING' }
          },
          required: ['repo', 'file', 'mode', 'role']
        }
      },
      expected_contracts: { type: 'ARRAY', items: { type: 'STRING' } },
      confidence: { type: 'NUMBER' },
      clarifyQuestion: { type: 'STRING', nullable: true }
    },
    required: [
      'normalized_spec', 'current_behavior', 'desired_behavior', 'acceptance_criteria',
      'target_repo', 'causal_chain', 'multi_aspect_queries', 'candidate_targets',
      'expected_contracts', 'confidence', 'clarifyQuestion'
    ]
  };

  var PATCHER_RESPONSE_SCHEMA = {
    type: 'OBJECT',
    properties: {
      status: { type: 'STRING' },
      syncMirrors: { type: 'BOOLEAN' },
      missing: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            repo: { type: 'STRING' },
            file: { type: 'STRING' },
            symbol: { type: 'STRING' },
            grep: { type: 'STRING' },
            reason: { type: 'STRING' }
          }
        }
      },
      edits: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            repo: { type: 'STRING' },
            file: { type: 'STRING' },
            symbol: { type: 'STRING' },
            search: { type: 'STRING' },
            replace: { type: 'STRING' }
          },
          required: ['repo', 'file', 'search', 'replace']
        }
      },
      contract_checks: { type: 'ARRAY', items: { type: 'STRING' } },
      summary: { type: 'STRING' }
    },
    required: ['status']
  };

  var MAX_NEED_CONTEXT_HOPS = 2;
  var TOKEN_BUDGET_CEILING = 22000;
  var DEFAULT_EXTOS_RENDER_URL = 'https://extos-cloud-888znq.onrender.com';
  var DEFAULT_DRVBOT_RENDER_URL = 'https://drvbot-bridge-888znq.onrender.com';
  var cachedApiBase = '';
  var cachedDrvbotBase = '';
  var cachedAtlas = null;

  function getNeuralModel() {
    try {
      return (localStorage.getItem('split-view:neural-model') || 'gemini-3.5-flash-lite').trim();
    } catch (e) {
      return 'gemini-3.5-flash-lite';
    }
  }

  async function resolveGeminiKey() {
    var k = '';
    try {
      k = (
        localStorage.getItem('split-view:gemini-voice-key') ||
        localStorage.getItem('split-view:gemini-api-key') ||
        localStorage.getItem('extos-gemini-key') ||
        ''
      ).trim();
    } catch (e) {}
    if (k) return k;
    try {
      var base = (window.SPLIT_FIREBASE_CONFIG && window.SPLIT_FIREBASE_CONFIG.databaseURL || '').replace(/\/+$/, '');
      if (base) {
        var r = await fetch(base + '/splitView/keys.json', { cache: 'no-store' });
        if (r.ok) {
          var obj = await r.json();
          if (obj && typeof obj.geminiKey === 'string' && obj.geminiKey.trim()) {
            k = obj.geminiKey.trim();
            try { localStorage.setItem('split-view:gemini-api-key', k); } catch (e2) {}
            return k;
          }
        }
      }
    } catch (e3) {}
    return '';
  }

  function getConfiguredDrvbotBase() {
    if (cachedDrvbotBase) return cachedDrvbotBase;
    try {
      var custom = (localStorage.getItem('split-view:drvbot-api-base') || '').trim().replace(/\/+$/, '');
      if (custom) return custom;
    } catch (e) {}
    return DEFAULT_DRVBOT_RENDER_URL;
  }

  async function probeAtlasEndpoint(base, timeoutMs, forceRefresh) {
    var ctl = new AbortController();
    var t = setTimeout(function () { ctl.abort(); }, timeoutMs || 8000);
    try {
      var res = await fetch(base + '/api/context-atlas' + (forceRefresh ? '?refresh=1' : ''), {
        method: 'GET',
        cache: 'no-store',
        signal: ctl.signal
      });
      if (!res.ok) return null;
      var data = await res.json();
      return (data && data.ok && data.atlas) ? data : null;
    } catch (e) {
      return null;
    } finally {
      clearTimeout(t);
    }
  }

  async function resolveContextApiBase() {
    if (cachedApiBase) return cachedApiBase;
    var candidates = [];
    try {
      var custom = (localStorage.getItem('split-view:context-api-base') || '').trim().replace(/\/+$/, '');
      if (custom) candidates.push({ url: custom, ms: 12000 });
    } catch (e) {}
    try {
      if (location && /^https?:/i.test(location.protocol)) {
        candidates.push({ url: location.origin, ms: 12000 });
      }
    } catch (e2) {}
    candidates.push({ url: 'http://127.0.0.1:3000', ms: 1200 });
    candidates.push({ url: DEFAULT_EXTOS_RENDER_URL, ms: 15000 });

    var seen = {};
    for (var i = 0; i < candidates.length; i++) {
      var c = candidates[i];
      if (!c.url || seen[c.url]) continue;
      seen[c.url] = 1;
      var data = await probeAtlasEndpoint(c.url, c.ms, false);
      if (data) {
        cachedApiBase = c.url;
        return c.url;
      }
    }
    return '';
  }

  function mergeContractMaps(a, b) {
    var out = { http: {}, msg: {}, dom: {}, state: {} };
    function mergeGroup(gName, fields) {
      var srcA = (a && a[gName]) || {};
      var srcB = (b && b[gName]) || {};
      var keys = Object.keys(srcA).concat(Object.keys(srcB)).filter(function (v, i, arr) { return arr.indexOf(v) === i; }).sort();
      keys.forEach(function (k) {
        var entry = {};
        fields.forEach(function (fld) {
          var combined = ((srcA[k] && srcA[k][fld]) || []).concat((srcB[k] && srcB[k][fld]) || []);
          var uniqSeen = {};
          entry[fld] = combined.filter(function (ref) {
            var sig = (ref.repo || '') + ':' + (ref.file || '') + ':' + (ref.line || 0);
            if (uniqSeen[sig]) return false;
            uniqSeen[sig] = 1;
            return true;
          });
        });
        out[gName][k] = entry;
      });
    }
    mergeGroup('http', ['definedIn', 'calledBy']);
    mergeGroup('msg', ['emitters', 'listeners']);
    mergeGroup('dom', ['html', 'css', 'js']);
    mergeGroup('state', ['writers', 'readers']);
    return out;
  }

  function mergeRemoteAtlases(extAtlas, drvAtlas) {
    var extFiles = (extAtlas && Array.isArray(extAtlas.files)) ? extAtlas.files.map(function (f) { return Object.assign({}, f, { repo: 'EXTOS' }); }) : [];
    var drvFiles = (drvAtlas && Array.isArray(drvAtlas.files)) ? drvAtlas.files.map(function (f) { return Object.assign({}, f, { repo: 'DRVBOT' }); }) : [];

    var byPath = {};
    extFiles.forEach(function (f) { if (!byPath[f.path]) byPath[f.path] = {}; byPath[f.path].EXTOS = f; });
    drvFiles.forEach(function (f) { if (!byPath[f.path]) byPath[f.path] = {}; byPath[f.path].DRVBOT = f; });

    var synced = [], drifted = [], codeDrifted = [], extosOnly = [], drvbotOnly = [];
    Object.keys(byPath).sort().forEach(function (p) {
      var pair = byPath[p];
      if (pair.EXTOS && pair.DRVBOT) {
        var eSyms = (pair.EXTOS.symbols || []).join(',');
        var dSyms = (pair.DRVBOT.symbols || []).join(',');
        var same = pair.EXTOS.bytes === pair.DRVBOT.bytes && pair.EXTOS.lines === pair.DRVBOT.lines && eSyms === dSyms;
        if (same) {
          pair.EXTOS.mirrorStatus = 'MIRROR-SYNCED';
          pair.DRVBOT.mirrorStatus = 'MIRROR-SYNCED';
          synced.push(p);
        } else {
          pair.EXTOS.mirrorStatus = 'MIRROR-DRIFTED';
          pair.DRVBOT.mirrorStatus = 'MIRROR-DRIFTED';
          drifted.push({ path: p, extosBytes: pair.EXTOS.bytes, drvbotBytes: pair.DRVBOT.bytes, byteDiff: pair.EXTOS.bytes - pair.DRVBOT.bytes });
          if (/\.(js|css|html)$/i.test(p)) codeDrifted.push(p);
        }
      } else if (pair.EXTOS) {
        pair.EXTOS.mirrorStatus = 'EXTOS-ONLY';
        extosOnly.push(p);
      } else if (pair.DRVBOT) {
        pair.DRVBOT.mirrorStatus = 'DRVBOT-ONLY';
        drvbotOnly.push(p);
      }
    });

    var contracts = mergeContractMaps(extAtlas.contracts, drvAtlas.contracts);
    var allFiles = extFiles.slice().sort(function (a, b) { return a.path < b.path ? -1 : 1; })
      .concat(drvFiles.slice().sort(function (a, b) { return a.path < b.path ? -1 : 1; }));

    var lines = [];
    lines.push('=== DUAL-REPO STATIC ATLAS (DETERMINISTIC FOLD — RENDER MERGED) ===');
    lines.push('REPOS: EXTOS, DRVBOT');
    lines.push('DRIFTED_MIRRORS: ' + (drifted.map(function (d) { return d.path + '(EXTOS:' + d.extosBytes + 'B/DRVBOT:' + d.drvbotBytes + 'B)'; }).join(', ') || 'none'));
    lines.push('SYNCED_MIRRORS_COUNT: ' + synced.length);
    lines.push('');

    ['EXTOS', 'DRVBOT'].forEach(function (rName) {
      lines.push('## REPO: ' + rName);
      var rFiles = rName === 'EXTOS' ? extFiles : drvFiles;
      rFiles.slice().sort(function (a, b) { return a.path < b.path ? -1 : 1; }).forEach(function (rec) {
        var kb = (rec.bytes / 1024).toFixed(1) + 'KB';
        var modeHint = rec.bytes > 10240 ? 'SLICE' : 'FULL';
        var syms = (rec.symbols || []).slice(0, 18);
        lines.push('[' + rec.repo + '] ' + rec.path + ' | ' + kb + ' (' + rec.lines + 'L, ' + modeHint + ') | ' + rec.mirrorStatus + ' | ' + rec.role + (syms.length ? ' | syms: ' + syms.join(', ') : ''));
      });
      lines.push('');
    });

    function uniqArr(arr) { return arr.filter(function (v, i, a) { return a.indexOf(v) === i; }); }
    lines.push('## CROSS-BOUNDARY CONTRACTS');
    var httpKeys = Object.keys(contracts.http).sort();
    lines.push('HTTP_ROUTES (' + httpKeys.length + '):');
    httpKeys.forEach(function (k) {
      var c = contracts.http[k];
      var def = uniqArr((c.definedIn || []).map(function (x) { return x.repo + ':' + x.file; })).slice(0, 4).join(',');
      var cal = uniqArr((c.calledBy || []).map(function (x) { return x.repo + ':' + x.file; })).slice(0, 4).join(',');
      lines.push('  http:' + k + ' | def=' + (def || '-') + ' | call=' + (cal || '-'));
    });

    var msgKeys = Object.keys(contracts.msg).sort();
    lines.push('MSG_EVENTS (' + msgKeys.length + '):');
    msgKeys.slice(0, 45).forEach(function (k) {
      var c = contracts.msg[k];
      var em = uniqArr((c.emitters || []).map(function (x) { return x.repo + ':' + x.file; })).slice(0, 4).join(',');
      var li = uniqArr((c.listeners || []).map(function (x) { return x.repo + ':' + x.file; })).slice(0, 4).join(',');
      lines.push('  msg:' + k + ' | emit=' + (em || '-') + ' | listen=' + (li || '-'));
    });

    var linkedDom = Object.keys(contracts.dom).sort().filter(function (k) {
      var d = contracts.dom[k];
      return ((d.html.length ? 1 : 0) + (d.css.length ? 1 : 0) + (d.js.length ? 1 : 0)) >= 2;
    });
    lines.push('LINKED_DOM_HOOKS (' + linkedDom.length + '):');
    linkedDom.slice(0, 80).forEach(function (k) {
      var d = contracts.dom[k];
      var fls = uniqArr(d.html.concat(d.css, d.js).map(function (x) { return x.repo + ':' + x.file; })).slice(0, 5).join(',');
      lines.push('  dom:' + k + ' | ' + fls);
    });

    var linkedState = Object.keys(contracts.state).sort().filter(function (k) {
      var s = contracts.state[k];
      return s.writers.length > 0 && s.readers.length > 0;
    });
    lines.push('SHARED_STATE_KEYS (' + linkedState.length + '):');
    linkedState.slice(0, 60).forEach(function (k) {
      var s = contracts.state[k];
      var w = uniqArr(s.writers.map(function (x) { return x.repo + ':' + x.file; })).slice(0, 3).join(',');
      var r = uniqArr(s.readers.map(function (x) { return x.repo + ':' + x.file; })).slice(0, 3).join(',');
      lines.push('  state:' + k + ' | write=' + w + ' | read=' + r);
    });

    var atlasText = lines.join('\n');
    return {
      ok: true,
      remoteMerged: true,
      selfRepo: 'EXTOS',
      siblingFound: true,
      repos: ['EXTOS', 'DRVBOT'],
      fileCount: allFiles.length,
      atlasHash: 'merged-' + String(extAtlas.atlasHash || '').slice(0, 16) + '-' + String(drvAtlas.atlasHash || '').slice(0, 16),
      estimatedTokens: Math.ceil(atlasText.length / 3.8),
      mirrorReport: { synced: synced, drifted: drifted, codeDrifted: codeDrifted, extosOnly: extosOnly, drvbotOnly: drvbotOnly },
      atlas: atlasText,
      files: allFiles,
      contracts: contracts,
      contractCounts: {
        http: httpKeys.length,
        msg: msgKeys.length,
        dom: Object.keys(contracts.dom).length,
        state: Object.keys(contracts.state).length
      }
    };
  }

  function buildFallbackAtlasFromWorkspace() {
    var keys = devSortFiles(Object.keys(devWorkspace || {}));
    var lines = ['=== DUAL-REPO STATIC ATLAS (BROWSER FALLBACK) ===', 'REPOS: EXTOS', ''];
    var files = [];
    for (var i = 0; i < keys.length; i++) {
      var f = keys[i];
      var txt = String(devWorkspace[f] || '');
      var bytes = txt.length;
      var syms = devFileSymbols(txt);
      lines.push('[EXTOS] ' + f + ' | ' + (bytes / 1024).toFixed(1) + 'KB | EXTOS-ONLY | ' + (syms.length ? 'syms: ' + syms.join(', ') : 'module'));
      files.push({ repo: 'EXTOS', path: f, bytes: bytes, lines: txt.split('\n').length, mirrorStatus: 'EXTOS-ONLY', role: 'module', symbols: syms });
    }
    var atlasStr = lines.join('\n');
    return {
      ok: true,
      fallback: true,
      atlasHash: 'local-' + keys.length + '-' + atlasStr.length,
      estimatedTokens: Math.ceil(atlasStr.length / 3.8),
      atlas: atlasStr,
      files: files,
      contracts: { http: {}, msg: {}, dom: {}, state: {} }
    };
  }

  async function fetchContextAtlas(forceRefresh) {
    if (cachedAtlas && !forceRefresh) return cachedAtlas;
    var base = await resolveContextApiBase();
    if (!base) {
      cachedAtlas = buildFallbackAtlasFromWorkspace();
      return cachedAtlas;
    }
    var extAtlas = await probeAtlasEndpoint(base, 15000, !!forceRefresh);
    if (!extAtlas) throw new Error('GET ' + base + '/api/context-atlas failed');

    if (!extAtlas.siblingFound) {
      var drvBase = getConfiguredDrvbotBase();
      if (drvBase && drvBase !== base) {
        var drvAtlas = await probeAtlasEndpoint(drvBase, 18000, !!forceRefresh);
        if (drvAtlas && drvAtlas.ok) {
          cachedDrvbotBase = drvBase;
          cachedAtlas = mergeRemoteAtlases(extAtlas, drvAtlas);
          devLog('NEURAL', 'Merged remote Render Atlases: EXTOS(' + (extAtlas.fileCount || 0) + ') + DRVBOT(' + (drvAtlas.fileCount || 0) + ') = ' + cachedAtlas.fileCount + ' files (~' + cachedAtlas.estimatedTokens + ' tok)');
          return cachedAtlas;
        }
      }
    }

    cachedAtlas = extAtlas;
    return cachedAtlas;
  }

  async function postJsonTo(base, endpoint, body) {
    var res = await fetch(base + endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {}),
      cache: 'no-store'
    });
    if (!res.ok) throw new Error('POST ' + base + endpoint + ' failed: HTTP ' + res.status);
    return await res.json();
  }

  async function postContextApi(endpoint, body) {
    var base = await resolveContextApiBase();
    if (!base) return null;
    var isRemoteDual = !!(cachedAtlas && cachedAtlas.remoteMerged && cachedDrvbotBase && cachedDrvbotBase !== base);
    if (!isRemoteDual) return await postJsonTo(base, endpoint, body);

    body = body || {};
    if (endpoint === '/api/context-preview') {
      var allTargets = Array.isArray(body.targets || body.files) ? (body.targets || body.files) : [];
      var extT = allTargets.filter(function (t) { return String((t && t.repo) || 'EXTOS').toUpperCase() !== 'DRVBOT'; });
      var drvT = allTargets.filter(function (t) { return String((t && t.repo) || '').toUpperCase() === 'DRVBOT'; });
      var calls = [];
      if (extT.length) calls.push(postJsonTo(base, endpoint, { targets: extT }));
      if (drvT.length) calls.push(postJsonTo(cachedDrvbotBase, endpoint, { targets: drvT }));
      var results = await Promise.all(calls);
      var mergedPreviews = [];
      results.forEach(function (r) { if (r && Array.isArray(r.previews)) mergedPreviews = mergedPreviews.concat(r.previews); });
      return { ok: true, previews: mergedPreviews };
    }

    if (endpoint === '/api/context-slice') {
      var targets = Array.isArray(body.targets) ? body.targets : [];
      var extTargets = targets.filter(function (t) { return String((t && t.repo) || 'EXTOS').toUpperCase() !== 'DRVBOT'; });
      var drvTargets = targets.filter(function (t) { return String((t && t.repo) || '').toUpperCase() === 'DRVBOT'; });
      var budget = Number(body.tokenBudget) || TOKEN_BUDGET_CEILING;
      var splitBudget = (extTargets.length && drvTargets.length) ? Math.floor(budget / 2) : budget;
      var reqs = [];
      if (extTargets.length) reqs.push(postJsonTo(base, endpoint, Object.assign({}, body, { targets: extTargets, tokenBudget: splitBudget })));
      if (drvTargets.length) reqs.push(postJsonTo(cachedDrvbotBase, endpoint, Object.assign({}, body, { targets: drvTargets, tokenBudget: splitBudget })));
      if (!reqs.length) return { ok: true, estimatedTokens: 0, tokenBudget: budget, withinBudget: true, slices: [], autoCompletedContracts: [], bundleText: '' };
      var resList = await Promise.all(reqs);
      var rawSlices = [], contracts = [];
      resList.forEach(function (r) {
        if (!r || !r.ok) return;
        if (Array.isArray(r.slices)) rawSlices = rawSlices.concat(r.slices);
        if (Array.isArray(r.autoCompletedContracts)) contracts = contracts.concat(r.autoCompletedContracts);
      });
      var prioRank = { P0: 0, P1: 1, P2: 2, P3: 3 };
      rawSlices.sort(function (a, b) {
        var pa = prioRank[a && a.priority] != null ? prioRank[a.priority] : 9;
        var pb = prioRank[b && b.priority] != null ? prioRank[b.priority] : 9;
        return pa - pb;
      });
      var keptSlices = [], droppedSlices = [], tok = 0;
      for (var si = 0; si < rawSlices.length; si++) {
        var sl = rawSlices[si];
        var st = Number((sl && sl.estimatedTokens) || 0);
        if (keptSlices.length === 0 || tok + st <= budget) {
          keptSlices.push(sl);
          tok += st;
        } else {
          droppedSlices.push({ repo: sl.repo, file: sl.file, priority: sl.priority, estimatedTokens: st });
        }
      }
      var mergedText = keptSlices.map(function (it) {
        var meta = '[' + it.priority + (it.reasons && it.reasons.length ? ' | ' + it.reasons.slice(0, 4).join(', ') : '') + ']';
        return meta + '\n' + (it.text || '');
      }).join('\n\n');
      return {
        ok: true,
        remoteMerged: true,
        estimatedTokens: tok,
        tokenBudget: budget,
        withinBudget: tok <= budget,
        droppedCount: droppedSlices.length,
        autoCompletedContracts: contracts.filter(function (v, i, a) { return a.indexOf(v) === i; }).sort(),
        slices: keptSlices,
        bundleText: mergedText
      };
    }

    if (endpoint === '/api/context-grep') {
      var filterRepo = String(body.repo || 'BOTH').toUpperCase();
      var gCalls = [];
      if (filterRepo !== 'DRVBOT') gCalls.push(postJsonTo(base, endpoint, Object.assign({}, body, { repo: 'EXTOS' })));
      if (filterRepo !== 'EXTOS') gCalls.push(postJsonTo(cachedDrvbotBase, endpoint, Object.assign({}, body, { repo: 'DRVBOT' })));
      var gRes = await Promise.all(gCalls);
      var matches = [], gTexts = [], gTok = 0;
      gRes.forEach(function (r) {
        if (!r || !r.ok) return;
        gTok += Number(r.estimatedTokens || 0);
        if (Array.isArray(r.matches)) matches = matches.concat(r.matches);
        if (r.text) gTexts.push(r.text);
      });
      return { ok: true, query: body.query, matchCount: matches.length, estimatedTokens: gTok, matches: matches, text: gTexts.join('\n\n') };
    }

    return await postJsonTo(base, endpoint, body);
  }

  /**
   * Gemini API wrapper enforcing Implicit Context Caching discipline:
   * - Static systemInstruction (exact static prompt + byte-identical Dual-Repo Atlas) stays at index 0 with ZERO dynamic data.
   * - Dynamic telemetry, spoken request, and sliced bundles go strictly in the final user turn.
   * - Identical model, temperature=0, and responseSchema across turns to maximize prefix cache hits.
   * - Logs usageMetadata.cachedContentTokenCount and promptTokenCount into js/core-log.js (`devLog('CACHE', ...)`).
   */
  var NEURAL_FALLBACK_MODELS = [
    'gemini-3.5-flash-lite',
    'gemini-flash-lite-latest',
    'gemini-4-hydrogen',
    'gemini-4-neon',
    'gemini-flash-latest'
  ];

  async function callGeminiCached(stageLabel, staticSystemPrefix, dynamicUserTurn, responseSchema) {
    var key = await resolveGeminiKey();
    if (!key) throw new Error('Gemini API key missing (Shift+click mic to set key)');
    var primary = getNeuralModel();
    var chain = [primary].concat(NEURAL_FALLBACK_MODELS).filter(function (m, i, arr) {
      return m && arr.indexOf(m) === i;
    });

    var payloadStr = JSON.stringify({
      systemInstruction: {
        parts: [{ text: staticSystemPrefix }]
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: dynamicUserTurn }]
        }
      ],
      generationConfig: {
        temperature: 0,
        responseMimeType: 'application/json',
        responseSchema: responseSchema
      }
    });

    var data = null;
    var usedModel = primary;
    var lastErr = null;

    for (var mi = 0; mi < chain.length && !data; mi++) {
      var model = chain[mi];
      var endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent';
      // Retry primary once after 1.2s on 503/429 to preserve implicit prefix cache affinity before falling back
      var maxAttempts = mi === 0 ? 2 : 1;

      for (var attempt = 0; attempt < maxAttempts; attempt++) {
        try {
          var res = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
            body: payloadStr
          });
          if (res.ok) {
            data = await res.json();
            usedModel = model;
            break;
          }
          var errTxt = '';
          try { errTxt = await res.text(); } catch (e) {}
          lastErr = new Error(stageLabel + ' Gemini [' + model + '] HTTP ' + res.status + ': ' + errTxt.slice(0, 220));
          if (res.status === 503 || res.status === 429) {
            try { devLog('NEURAL', stageLabel + ' [' + model + '] HTTP ' + res.status + (attempt + 1 < maxAttempts ? ' — retrying in 1.2s' : ' — trying fallback model')); } catch (eLog) {}
            if (attempt + 1 < maxAttempts) {
              await new Promise(function (r) { setTimeout(r, 1200); });
              continue;
            }
            break; // try next fallback model
          }
          if (res.status === 404) {
            break; // retired/unavailable model -> try next fallback
          }
          throw lastErr; // 400/401/403 -> fail fast
        } catch (netErr) {
          lastErr = netErr;
          if (/HTTP (400|401|403)/.test(String(netErr && netErr.message))) throw netErr;
          if (attempt + 1 < maxAttempts) {
            await new Promise(function (r) { setTimeout(r, 1000); });
          }
        }
      }
    }

    if (!data) throw (lastErr || new Error(stageLabel + ' Gemini unavailable across fallback chain'));

    // Log Gemini Implicit Context Cache telemetry to js/core-log.js
    var usage = data && data.usageMetadata ? data.usageMetadata : {};
    var promptTok = Number(usage.promptTokenCount || 0);
    var cachedTok = Number(usage.cachedContentTokenCount || 0);
    var outTok = Number(usage.candidatesTokenCount || 0);
    var hitPct = promptTok > 0 ? Math.round((cachedTok / promptTok) * 100) : 0;
    try {
      devLog(
        'CACHE',
        stageLabel + ' [' + usedModel + '] cachedTokens=' + cachedTok +
        ' / promptTokens=' + promptTok + ' (' + hitPct + '% cache hit) | outTokens=' + outTok
      );
    } catch (e2) {}

    var rawText = (data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts || [])
      .map(function (p) { return p.text || ''; })
      .join('')
      .trim();

    var cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    return {
      json: JSON.parse(cleaned),
      model: usedModel,
      usage: { model: usedModel, promptTokenCount: promptTok, cachedContentTokenCount: cachedTok, candidatesTokenCount: outTok, hitPct: hitPct }
    };
  }

  // Fallback RRF ranker (used when ES module window.ExtIntentEmbed is not loaded)
  function localFallbackRankRRF(intentIR, atlasData) {
    var files = (atlasData && Array.isArray(atlasData.files)) ? atlasData.files : [];
    var targetRepo = String((intentIR && intentIR.target_repo) || 'BOTH').toUpperCase();
    var pool = files.filter(function (f) {
      return (targetRepo === 'EXTOS' || targetRepo === 'DRVBOT') ? f.repo === targetRepo : true;
    });
    if (!pool.length) pool = files;

    var maq = (intentIR && intentIR.multi_aspect_queries) || {};
    var queries = [maq.ui_dom_query, maq.bridge_contract_query, maq.symbol_logic_query, maq.error_symptom_query]
      .map(function (q) { return String(q || '').trim(); })
      .filter(Boolean);

    var rrf = {};
    function addList(keys, w) {
      for (var i = 0; i < keys.length; i++) {
        rrf[keys[i]] = (rrf[keys[i]] || 0) + (w || 1) * (1 / (60 + i + 1));
      }
    }

    for (var qi = 0; qi < queries.length; qi++) {
      var toks = queries[qi].toLowerCase().replace(/[^a-z0-9_/#.:-]+/g, ' ').split(/\s+/).filter(function (t) { return t.length >= 2; });
      var scored = [];
      for (var fi = 0; fi < pool.length; fi++) {
        var card = pool[fi];
        var pLo = String(card.path || '').toLowerCase();
        var rLo = String(card.role || '').toLowerCase();
        var syms = (card.symbols || []).map(function (s) { return String(s).toLowerCase(); });
        var sc = 0;
        for (var ti = 0; ti < toks.length; ti++) {
          var tk = toks[ti];
          if (pLo.indexOf(tk) >= 0) sc += 8;
          if (rLo.indexOf(tk) >= 0) sc += 3;
          for (var si = 0; si < syms.length; si++) {
            if (syms[si].indexOf(tk) >= 0) { sc += 10; break; }
          }
        }
        if (sc > 0) scored.push({ key: card.repo + ':' + card.path, s: sc });
      }
      scored.sort(function (a, b) { return b.s - a.s; });
      addList(scored.map(function (x) { return x.key; }), 1.0);
    }

    var candMap = {};
    var candKeys = [];
    ((intentIR && intentIR.candidate_targets) || []).forEach(function (c) {
      if (!c || !c.file) return;
      var k = String(c.repo || (targetRepo === 'DRVBOT' ? 'DRVBOT' : 'EXTOS')).toUpperCase() + ':' + String(c.file).replace(/\\/g, '/').replace(/^\.?\//, '');
      candMap[k] = c;
      candKeys.push(k);
    });
    if (candKeys.length) addList(candKeys, 1.8);

    // 1-hop contract neighbor boost
    var contracts = (atlasData && atlasData.contracts) || null;
    if (contracts && Array.isArray(intentIR.expected_contracts)) {
      var nMap = {};
      var bump = function (ref) {
        if (!ref || !ref.repo || !ref.file) return;
        var k = ref.repo + ':' + ref.file;
        nMap[k] = (nMap[k] || 0) + 1;
      };
      intentIR.expected_contracts.forEach(function (ec) {
        var s = String(ec || '').trim();
        if (s.indexOf('http:') === 0 && contracts.http && contracts.http[s.slice(5)]) {
          var h = contracts.http[s.slice(5)];
          (h.definedIn || []).concat(h.calledBy || []).forEach(bump);
        } else if (s.indexOf('msg:') === 0 && contracts.msg && contracts.msg[s.slice(4)]) {
          var m = contracts.msg[s.slice(4)];
          (m.emitters || []).concat(m.listeners || []).forEach(bump);
        } else if (s.indexOf('dom:') === 0 && contracts.dom && contracts.dom[s.slice(4)]) {
          var d = contracts.dom[s.slice(4)];
          (d.html || []).concat(d.css || [], d.js || []).forEach(bump);
        } else if (s.indexOf('state:') === 0 && contracts.state && contracts.state[s.slice(6)]) {
          var st = contracts.state[s.slice(6)];
          (st.writers || []).concat(st.readers || []).forEach(bump);
        }
      });
      var nSorted = Object.keys(nMap).sort(function (a, b) { return nMap[b] - nMap[a]; });
      if (nSorted.length) addList(nSorted, 1.25);
    }

    var cardByKey = {};
    pool.forEach(function (c) { cardByKey[c.repo + ':' + c.path] = c; });

    return Object.keys(rrf)
      .sort(function (a, b) { return rrf[b] - rrf[a]; })
      .slice(0, 10)
      .map(function (k) {
        var p = k.indexOf(':');
        var repo = k.slice(0, p);
        var file = k.slice(p + 1);
        var card = cardByKey[k];
        var cand = candMap[k];
        var bytes = card ? card.bytes : 0;
        var syms = cand && Array.isArray(cand.symbols) ? cand.symbols.filter(Boolean) : [];
        return {
          repo: repo,
          file: file,
          score: Number(rrf[k].toFixed(6)),
          bytes: bytes,
          mirrorStatus: card ? card.mirrorStatus : 'UNKNOWN',
          symbols: syms,
          role: (cand && cand.role) || 'edit',
          mode: (cand && cand.mode) || (bytes > 10240 ? (syms.length ? 'slice' : 'preview') : 'full'),
          needsPreview: bytes > 10240 && syms.length === 0
        };
      });
  }

  function matchSymbolsFromPreview(previewSymbols, queries) {
    var tokens = queries.join(' ').toLowerCase().replace(/[^a-z0-9_$-]+/g, ' ').split(/\s+/).filter(function (t) { return t.length >= 3; });
    var scored = [];
    (previewSymbols || []).forEach(function (sym) {
      var nLo = String(sym.name || '').toLowerCase();
      var sigLo = String(sym.signature || '').toLowerCase();
      var sc = 0;
      for (var i = 0; i < tokens.length; i++) {
        if (nLo === tokens[i]) sc += 12;
        else if (nLo.indexOf(tokens[i]) >= 0) sc += 5;
        else if (sigLo.indexOf(tokens[i]) >= 0) sc += 2;
      }
      if (sc > 0) scored.push({ name: sym.name, score: sc });
    });
    scored.sort(function (a, b) { return b.score - a.score; });
    return scored.slice(0, 6).map(function (x) { return x.name; });
  }

  // Stage 2: Compile raw spoken developer request -> Structured Intent IR (with Implicit Context Caching)
  async function compileIntent(rawSpeech, opts) {
    opts = opts || {};
    var normalizer = (window.ExtGeminiLive && window.ExtGeminiLive.normalizeDomainSpeech) ||
      (window.ExtIntentEmbed && window.ExtIntentEmbed.normalizeDomainSpeech) ||
      function (x) { return String(x || '').trim(); };

    var normalizedSpeech = normalizer(rawSpeech);
    var telemetry = opts.telemetry || (window.ExtGeminiLive && window.ExtGeminiLive.captureLiveTelemetrySnapshot
      ? window.ExtGeminiLive.captureLiveTelemetrySnapshot()
      : { activeRepo: 'EXTOS', activeTabOrPane: 'main', visibleSurface: 'dev-ui', focusedFile: 'none', recentErrors: [] });

    var uniRec = (window.UniversalRepo && telemetry && telemetry.activeRepoId) ? window.UniversalRepo.resolveTarget(telemetry.activeRepoId) : null;
    var isThirdRepo = !!(uniRec && uniRec.kind !== 'extos' && uniRec.name.toUpperCase() !== 'DRVBOT');
    var atlas = isThirdRepo
      ? await window.UniversalRepo.getRepoAtlas(uniRec.id, !!opts.refreshAtlas)
      : await fetchContextAtlas(!!opts.refreshAtlas);

    // STRICT IMPLICIT CACHING: staticSystemPrefix is byte-identical across turns (zero dynamic data!)
    var staticSystemPrefix = NEURAL_INTENT_COMPILER_SYSTEM_PROMPT + '\n\n' + atlas.atlas;

    // Dynamic telemetry & request placed ONLY in final user turn
    var dynamicUserTurn = [
      'LIVE TELEMETRY SNAPSHOT:',
      JSON.stringify(telemetry),
      '',
      'SPOKEN DEVELOPER REQUEST:',
      normalizedSpeech
    ].join('\n');

    var res = await callGeminiCached('COMPILER', staticSystemPrefix, dynamicUserTurn, COMPILER_RESPONSE_SCHEMA);
    var ir = res.json;

    if (isThirdRepo) {
      ir.target_repo = uniRec.name;
      if (ir.clarifyQuestion && /extos.*drvbot|drvbot.*extos/i.test(String(ir.clarifyQuestion))) {
        ir.clarifyQuestion = null;
        ir.confidence = Math.max(Number(ir.confidence) || 0.85, 0.85);
      }
    } else {
      // Deterministic Drifted-Mirror Disambiguation Safety Guard (EXTOS <-> DRVBOT only)
      var driftedList = (atlas && atlas.mirrorReport && Array.isArray(atlas.mirrorReport.codeDrifted))
        ? atlas.mirrorReport.codeDrifted
        : ['devpatch.js', 'server.js', 'settings.js', 'public/js/chart.js', 'public/js/control-bar.js', 'public/css/app.css'];
      var explicitRepoInSpeech = /\b(extos|drvbot|both\s+repos?|chrome\s+extension|trading\s+bot)\b/i.test(normalizedSpeech);
      var explicitDeicticWithLockedPane = /\b(this|here|current)\b/i.test(normalizedSpeech) && (telemetry.activeRepo === 'EXTOS' || telemetry.activeRepo === 'DRVBOT');
      if (!explicitRepoInSpeech && !explicitDeicticWithLockedPane && Array.isArray(ir.candidate_targets)) {
        var driftedHit = ir.candidate_targets.find(function (t) {
          var f = String((t && t.file) || '').replace(/\\/g, '/').replace(/^\.?\//, '');
          return driftedList.indexOf(f) >= 0;
        });
        if (driftedHit && (ir.confidence >= 0.75 || !ir.clarifyQuestion)) {
          ir.target_repo = 'AMBIGUOUS';
          ir.confidence = Math.min(Number(ir.confidence) || 0.5, 0.55);
          ir.clarifyQuestion = 'Should I edit ' + driftedHit.file.split('/').pop() + ' in EXTOS or DRVBOT?';
        }
      }
    }

    devLog('NEURAL', 'Compiled Intent IR: target=' + ir.target_repo + ' conf=' + ir.confidence + ' targets=' + ((ir.candidate_targets || []).length));
    return { ok: true, intentIR: ir, atlas: atlas, usage: res.usage, telemetry: telemetry };
  }

  // Stage 3: Hybrid Multi-Aspect RRF + Monolith Preview-First + Budget-Governed Slicing
  async function retrieveContextBundle(intentIR, atlas) {
    var ranked = (window.ExtIntentEmbed && typeof window.ExtIntentEmbed.rankTargetsRRF === 'function')
      ? await window.ExtIntentEmbed.rankTargetsRRF(intentIR, atlas, { limit: 8 })
      : localFallbackRankRRF(intentIR, atlas);

    // If any top-ranked monolith (> 10 KB) lacks explicit symbol names, request its preview skeleton first
    var needPreview = ranked.filter(function (r) { return r.needsPreview; }).slice(0, 4);
    if (needPreview.length) {
      var pvRes = await postContextApi('/api/context-preview', { targets: needPreview });
      var maq = intentIR.multi_aspect_queries || {};
      var qList = [maq.ui_dom_query, maq.bridge_contract_query, maq.symbol_logic_query, maq.error_symptom_query, intentIR.normalized_spec].filter(Boolean);
      if (pvRes && Array.isArray(pvRes.previews)) {
        pvRes.previews.forEach(function (pv) {
          if (!pv || !pv.ok) return;
          var target = ranked.find(function (r) { return r.repo === pv.repo && r.file === pv.file; });
          if (target) {
            var matched = matchSymbolsFromPreview(pv.symbols, qList);
            if (matched.length) {
              target.symbols = matched;
              target.mode = 'slice';
              target.needsPreview = false;
            }
          }
        });
      }
    }

    var sliceRes = await postContextApi('/api/context-slice', {
      targets: ranked.slice(0, 8),
      expected_contracts: intentIR.expected_contracts || [],
      tokenBudget: TOKEN_BUDGET_CEILING,
      autoComplete: true
    });

    if (sliceRes && sliceRes.ok) {
      devLog('NEURAL', 'Context Bundle: ' + sliceRes.estimatedTokens + '/' + sliceRes.tokenBudget + ' tok | slices=' + (sliceRes.slices || []).length + ' | contracts=' + (sliceRes.autoCompletedContracts || []).length);
      return sliceRes;
    }

    // Browser-only fallback bundle if local server isn't running
    var fbText = ranked.slice(0, 4).map(function (t) {
      var code = devWorkspace[t.file] || '';
      return '==== FULL [' + t.repo + '] ' + t.file + ' ====\n' + code.split('\n').map(function (l, i) { return 'L' + (i + 1) + ': ' + l; }).join('\n');
    }).join('\n\n');
    return { ok: true, estimatedTokens: Math.ceil(fbText.length / 3.8), tokenBudget: TOKEN_BUDGET_CEILING, bundleText: fbText, slices: [] };
  }

  // Stage 4: Zero-Guessing Patcher with NEED_CONTEXT Escape Hatch (Hard Cap: 2 Micro-Hops) + 1-Shot Self-Repair
  async function runFromCompiled(compiled, opts) {
    opts = opts || {};
    var ir = compiled.intentIR;
    var atlas = compiled.atlas || await fetchContextAtlas(false);

    if (ir.confidence < 0.75 || ir.clarifyQuestion) {
      return {
        ok: false,
        needsClarification: true,
        clarifyQuestion: ir.clarifyQuestion || 'Should this change apply to EXTOS or DRVBOT?',
        intentIR: ir
      };
    }

    var bundle = await retrieveContextBundle(ir, atlas);
    var accumulatedBundle = bundle.bundleText || '';
    var usedTokens = Number(bundle.estimatedTokens || 0);

    // Static Patcher prefix stays byte-identical across turns (Implicit Caching aligned)
    var staticPatcherPrefix = ZERO_GUESSING_PATCHER_SYSTEM_PROMPT + '\n\n' + atlas.atlas;
    var patchResponse = null;

    for (var hop = 0; hop <= MAX_NEED_CONTEXT_HOPS; hop++) {
      var userPayload = [
        'COMPILED INTENT IR:',
        JSON.stringify(ir, null, 2),
        '',
        'BUDGET-GOVERNED SLICED CODE BUNDLE (hop ' + hop + '/' + MAX_NEED_CONTEXT_HOPS + ', ~' + usedTokens + ' tokens):',
        accumulatedBundle
      ].join('\n');

      var call = await callGeminiCached('PATCHER_HOP_' + hop, staticPatcherPrefix, userPayload, PATCHER_RESPONSE_SCHEMA);
      patchResponse = call.json;

      if (patchResponse.status === 'PATCH_READY') break;

      if (patchResponse.status === 'NEED_CONTEXT' && hop < MAX_NEED_CONTEXT_HOPS) {
        var missing = Array.isArray(patchResponse.missing) ? patchResponse.missing : [];
        devLog('NEURAL', 'NEED_CONTEXT hop ' + (hop + 1) + '/' + MAX_NEED_CONTEXT_HOPS + ': ' + missing.length + ' request(s)');
        var extraChunks = [];
        var remainingBudget = Math.max(2500, TOKEN_BUDGET_CEILING - usedTokens);

        var sliceTargets = missing.filter(function (m) { return m && m.file && !m.grep; }).map(function (m) {
          return { repo: m.repo || ir.target_repo, file: m.file, symbols: m.symbol ? [m.symbol] : [], mode: m.symbol ? 'slice' : 'full' };
        });
        if (sliceTargets.length) {
          var addSlice = await postContextApi('/api/context-slice', {
            targets: sliceTargets,
            tokenBudget: remainingBudget,
            autoComplete: false
          });
          if (addSlice && addSlice.ok && addSlice.bundleText) {
            extraChunks.push(addSlice.bundleText);
            usedTokens += Number(addSlice.estimatedTokens || 0);
          }
        }

        var grepReqs = missing.filter(function (m) { return m && m.grep; }).slice(0, 3);
        for (var g = 0; g < grepReqs.length; g++) {
          var gr = grepReqs[g];
          var grepRes = await postContextApi('/api/context-grep', {
            repo: gr.repo || ir.target_repo,
            files: gr.file ? [gr.file] : undefined,
            query: gr.grep,
            contextLines: 15,
            maxMatches: 8
          });
          if (grepRes && grepRes.ok && grepRes.text && (usedTokens + grepRes.estimatedTokens <= TOKEN_BUDGET_CEILING + 2000)) {
            extraChunks.push(grepRes.text);
            usedTokens += Number(grepRes.estimatedTokens || 0);
          }
        }

        if (!extraChunks.length) break;
        accumulatedBundle += '\n\n=== ADDITIONAL CONTEXT (NEED_CONTEXT HOP ' + (hop + 1) + ') ===\n' + extraChunks.join('\n\n');
        continue;
      }
      break;
    }

    if (!patchResponse || patchResponse.status !== 'PATCH_READY' || !Array.isArray(patchResponse.edits) || !patchResponse.edits.length) {
      var abortMsg = 'Patcher aborted after ' + MAX_NEED_CONTEXT_HOPS + ' context hops without a complete PATCH_READY payload.';
      devLog('ERROR', abortMsg);
      return { ok: false, error: abortMsg, lastResponse: patchResponse };
    }

    // Apply via local devpatch.js Pre-Apply Verification Gate (with 1-Shot Self-Repair on Gate 1/2/3 failure)
    var base = await resolveContextApiBase();
    if (!base) {
      // Fallback: convert PATCH_READY edits to standard ===SPLIT=== blocks for local browser devApplyText()
      var blockText = patchResponse.edits.map(function (ed) {
        return '==== FILE: ' + ed.file + ' ====\n' + ed.search + '\n' + DEV_SPLIT + '\n' + ed.replace;
      }).join('\n' + DEV_BLOCK + '\n');
      var localOk = await devApplyText('```\n' + blockText + '\n```');
      return { ok: !!localOk, applied: patchResponse.edits.map(function (e) { return e.repo + ':' + e.file; }), summary: patchResponse.summary };
    }

    async function submitStructured(pr) {
      var secret = '';
      try { secret = localStorage.getItem('dp-secret') || sessionStorage.getItem('dp-secret') || 'none'; } catch (e) { secret = 'none'; }
      var isRemoteDual = !!(cachedAtlas && cachedAtlas.remoteMerged && cachedDrvbotBase && cachedDrvbotBase !== base);
      if (!isRemoteDual) {
        var r = await fetch(base + '/dev/api/apply-structured', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-dev-secret': secret },
          body: JSON.stringify(pr),
          cache: 'no-store'
        });
        return await r.json();
      }
      var allEdits = Array.isArray(pr.edits) ? pr.edits : [];
      var extEdits = allEdits.filter(function (e) { return String((e && e.repo) || 'EXTOS').toUpperCase() !== 'DRVBOT'; });
      var drvEdits = allEdits.filter(function (e) { return String((e && e.repo) || '').toUpperCase() === 'DRVBOT'; });
      var appliedAll = [], mirrorSkipped = [];
      if (extEdits.length) {
        var r1 = await fetch(base + '/dev/api/apply-structured', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-dev-secret': secret },
          body: JSON.stringify(Object.assign({}, pr, { edits: extEdits })),
          cache: 'no-store'
        });
        var j1 = await r1.json();
        if (!j1.ok) return j1;
        appliedAll = appliedAll.concat(j1.applied || []);
        mirrorSkipped = mirrorSkipped.concat(j1.mirrorSkippedDrifted || []);
      }
      if (drvEdits.length) {
        var r2 = await fetch(cachedDrvbotBase + '/dev/api/apply-structured', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-dev-secret': secret },
          body: JSON.stringify(Object.assign({}, pr, { edits: drvEdits })),
          cache: 'no-store'
        });
        var j2 = await r2.json();
        if (!j2.ok) return j2;
        appliedAll = appliedAll.concat(j2.applied || []);
        mirrorSkipped = mirrorSkipped.concat(j2.mirrorSkippedDrifted || []);
      }
      return { ok: true, stage: 'patched', applied: appliedAll, mirrorSkippedDrifted: mirrorSkipped, summary: pr.summary };
    }

    var applyRes = await submitStructured(patchResponse);
    if (!applyRes.ok && applyRes.diagnostics) {
      devLog('NEURAL', 'Pre-Apply Gate failed [' + (applyRes.gate || applyRes.reasonCode) + '] — triggering 1-shot self-repair...');
      var repairTurn = [
        'ONE-SHOT SELF-REPAIR REQUEST (Previous PATCH_READY failed Pre-Apply Verification Gate; NOTHING was written to disk):',
        'Gate: ' + (applyRes.gate || 'UNKNOWN') + ' | ReasonCode: ' + (applyRes.reasonCode || 'ERROR'),
        'Error: ' + (applyRes.error || ''),
        'Diagnostics JSON:',
        JSON.stringify(applyRes.diagnostics, null, 2),
        '',
        'Previous Edits:',
        JSON.stringify(patchResponse.edits, null, 2),
        '',
        'Fix the failing edit(s) using the exact surroundingLines above and return a corrected PATCH_READY JSON.'
      ].join('\n');

      var repairCall = await callGeminiCached('PATCHER_SELF_REPAIR', staticPatcherPrefix, repairTurn, PATCHER_RESPONSE_SCHEMA);
      if (repairCall.json && repairCall.json.status === 'PATCH_READY' && Array.isArray(repairCall.json.edits) && repairCall.json.edits.length) {
        patchResponse = repairCall.json;
        applyRes = await submitStructured(patchResponse);
      }
    }

    if (!applyRes.ok) {
      devErrPopup('NEURAL PATCH ABORTED (' + (applyRes.reasonCode || 'GATE_FAIL') + ')', applyRes.error || 'Pre-Apply Verification Gate rejected patch; zero disk corruption.');
      return { ok: false, error: applyRes.error, diagnostics: applyRes.diagnostics };
    }

    cachedAtlas = null; // invalidate local atlas copy after successful apply
    devToast('✅ Neural Patch Applied: ' + (applyRes.applied || []).join(', '), 3500);
    return applyRes;
  }

  async function runNeuralPatchPipeline(rawSpeech, opts) {
    var compiled = await compileIntent(rawSpeech, opts || {});
    if (!compiled.ok) return compiled;
    if (compiled.intentIR.confidence < 0.75 || compiled.intentIR.clarifyQuestion) {
      return {
        ok: false,
        needsClarification: true,
        clarifyQuestion: compiled.intentIR.clarifyQuestion,
        intentIR: compiled.intentIR
      };
    }
    return await runFromCompiled(compiled, opts || {});
  }

  window.ExtNeuralPipeline = {
    NEURAL_INTENT_COMPILER_SYSTEM_PROMPT: NEURAL_INTENT_COMPILER_SYSTEM_PROMPT,
    fetchContextAtlas: fetchContextAtlas,
    compileIntent: compileIntent,
    retrieveContextBundle: retrieveContextBundle,
    runFromCompiled: runFromCompiled,
    run: runNeuralPatchPipeline,
    getEndpoints: function () { return { extos: cachedApiBase || DEFAULT_EXTOS_RENDER_URL, drvbot: cachedDrvbotBase || getConfiguredDrvbotBase() }; }
  };
})();
