// bot-sync.js — Bare-metal Bot Repo Cache (GitHub REST + IndexedDB + RAM Parts Indexer + Direct Push)
(function () {
  'use strict';

                var LS_TOKEN = 'split-view:bot-gh-token';
        var LS_GEMINI = 'split-view:gemini-api-key';
        var LS_REPO = 'split-view:bot-gh-repo';
        var LS_BRANCH = 'split-view:bot-gh-branch';
        var LS_ACTIVE = 'split-view:bot-direct-on';
        var LS_CLOUD_OK = 'split-view:bot-keys-cloud';
        var DB_NAME = 'BotRepoCache';
        var STORE = 'files';
        var cloudKeysSaved = false;
        var keysArmed = false;
        try { cloudKeysSaved = localStorage.getItem(LS_CLOUD_OK) === '1'; } catch (e) {}

  function fbKeysUrl() {
    var cfg = window.SPLIT_FIREBASE_CONFIG || {};
    if (!cfg.databaseURL) return '';
    return cfg.databaseURL.replace(/\/+$/, '') + '/splitView/keys.json';
  }

  function findGeminiLsKey() {
    try {
      if (localStorage.getItem(LS_GEMINI)) return LS_GEMINI;
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i) || '';
        if (/gemini.*key|api.*key/i.test(k) && localStorage.getItem(k)) return k;
      }
    } catch (e) {}
    return LS_GEMINI;
  }

  async function saveKeysToCloud(obj) {
    var u = fbKeysUrl();
    if (!u) return false;
    try {
      var r = await fetch(u, { method: 'PUT', body: JSON.stringify(obj), cache: 'no-store' });
      return r.ok;
    } catch (e) { return false; }
  }

    async function loadKeysFromCloud() {
    var u = fbKeysUrl();
    if (!u) return undefined;
    try {
      var r = await fetch(u, { cache: 'no-store' });
      if (!r.ok) return undefined;
      return await r.json();
    } catch (e) { return undefined; }
  }

  var TOK_SPLIT = '===' + 'SPLIT' + '===';
  var TOK_BLOCK = '===' + 'BLOCK' + '===';
  var TOK_FILE_OPEN = '==== ' + 'FILE: ';
  var TOK_FILE_CLOSE = ' ====';
  var RE_BLOCK = new RegExp('^' + TOK_BLOCK + '$', 'm');
  var RE_SPLIT = new RegExp('^' + TOK_SPLIT + '\\s*\\n?', 'm');
  var RE_FILE = new RegExp('^====\\s*' + 'FILE:\\s*(.+?)\\s*====\\s*\\n', 'm');

  var TEXT_EXT = /\.(js|mjs|cjs|ts|html|htm|css|json|md|txt|yml|yaml)$/i;
  var SKIP_PATH = /(^|\/)(node_modules|\.git|dist|build)\/|package-lock\.json$/i;

  var files = {};      // path -> string content (in RAM)
  var shas = {};       // path -> git blob sha
  var parts = [];      // [{ id: 'part1', path, start, end, label, code }]
  var partMap = {};    // 'part1' -> part obj

  var active = false;
  try { active = localStorage.getItem(LS_ACTIVE) === '1'; } catch (e) {}

    var aiWin = null;
  var loopStage = 'idle'; // idle | index | lite | pushing
  var loopInstruction = '';
  var syncing = false;

        var bar, toggleBtn, syncBtn, keyBtn, runBtn, inp, statusEl;
    var barOpen = false;
    var kvBox, kvGhInp, kvGmInp, kvRepoInp, kvBranchInp, kvSaveBtn, kvCheckBtn, kvCloseBtn;
    var kvFbPill, kvGhPill, kvGmPill, kvMsg, kvBanner;
    var kvBannerTimer = 0, kvHideTimer = 0, kvResolver = null, kvBusy = false;

  function getCfg() {
    var token = '', geminiKey = '', repo = '888znq/DRVBOT', branch = 'main';
    try {
      token = (localStorage.getItem(LS_TOKEN) || localStorage.getItem('split-view:gh-token') || '').trim();
      geminiKey = (localStorage.getItem(findGeminiLsKey()) || localStorage.getItem('split-view:gemini-voice-key') || localStorage.getItem('extos-gemini-key') || '').trim();
      repo = (localStorage.getItem(LS_REPO) || '888znq/DRVBOT').trim() || '888znq/DRVBOT';
      branch = (localStorage.getItem(LS_BRANCH) || 'main').trim() || 'main';
    } catch (e) {}
    return { token: token, geminiKey: geminiKey, repo: repo, branch: branch };
  }

        function applyKeysLocal(k) {
      if (!k || typeof k !== 'object') return;
      try {
        if (k.ghToken) {
          var gt = String(k.ghToken).trim();
          localStorage.setItem(LS_TOKEN, gt);
          localStorage.setItem('split-view:gh-token', gt);
          localStorage.removeItem('split-view:gh-reprompt');
        }
        if (k.geminiKey) {
          var gk = String(k.geminiKey).trim();
          var existingKey = findGeminiLsKey();
          localStorage.setItem(LS_GEMINI, gk);
          localStorage.setItem('split-view:gemini-voice-key', gk);
          localStorage.setItem('extos-gemini-key', gk);
          if (existingKey && existingKey !== LS_GEMINI) localStorage.setItem(existingKey, gk);
        }
        if (k.repo) localStorage.setItem(LS_REPO, String(k.repo).trim());
        if (k.branch) localStorage.setItem(LS_BRANCH, String(k.branch).trim());
      } catch (e) {}
    }

    async function verifyGhArmed(token, repo) {
      if (!token) return { ok: false, msg: 'Missing', offline: false };
      try {
        var r = await fetch('https://api.github.com/repos/' + (repo || '888znq/DRVBOT'), {
          headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' },
          cache: 'no-store'
        });
        return r.ok ? { ok: true, msg: 'Armed', offline: false } : { ok: false, msg: 'HTTP ' + r.status, offline: false };
      } catch (e) {
        return { ok: false, msg: 'Offline', offline: true };
      }
    }

    async function verifyGoogleArmed(key) {
      if (!key) return { ok: false, msg: 'Missing', offline: false };
      try {
        var r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', {
          headers: { 'x-goog-api-key': key },
          cache: 'no-store'
        });
        return r.ok ? { ok: true, msg: 'Armed', offline: false } : { ok: false, msg: 'HTTP ' + r.status, offline: false };
      } catch (e) {
        return { ok: false, msg: 'Offline', offline: true };
      }
    }

    function setKvPill(el, state, text) {
      if (!el) return;
      el.setAttribute('data-st', state || 'idle');
      el.textContent = text;
    }

    function setKvMsg(text, kind) {
      if (!kvMsg) return;
      kvMsg.textContent = text;
      kvMsg.style.color = kind === 'err' ? '#ff6b6b' : (kind === 'ok' ? '#00ff85' : '#ffd400');
    }

    function showKeyBanner(text, kind, autoHideMs) {
      if (!kvBanner) return;
      clearTimeout(kvBannerTimer);
      kvBanner.textContent = text;
      kvBanner.setAttribute('data-st', kind || 'wait');
      kvBanner.classList.add('show');
      if (autoHideMs > 0) {
        kvBannerTimer = setTimeout(function () {
          if (kvBanner) kvBanner.classList.remove('show');
        }, autoHideMs);
      }
    }

    function hideKeyBanner() {
      clearTimeout(kvBannerTimer);
      if (kvBanner) kvBanner.classList.remove('show');
    }

    function allowOneTimeKeySave() {
      keysArmed = false;
      cloudKeysSaved = false;
      try { localStorage.setItem(LS_CLOUD_OK, '0'); } catch (e) {}
      openKeyVault();
      setKvMsg('Enter GitHub token / Gemini key / bot repo and tap Save & Verify.', 'wait');
    }

    function openKeyVault() {
      mountUi();
      if (!kvBox) return;
      clearTimeout(kvHideTimer);
      var c = getCfg();
      if (kvGhInp) kvGhInp.value = c.token;
      if (kvGmInp) kvGmInp.value = c.geminiKey;
      if (kvRepoInp) kvRepoInp.value = c.repo;
      if (kvBranchInp) kvBranchInp.value = c.branch;
      kvBox.classList.add('show');
      updateBarVisibility();
    }

    function closeKeyVault(ok) {
      clearTimeout(kvHideTimer);
      if (kvBox) kvBox.classList.remove('show');
      updateBarVisibility();
      if (kvResolver) {
        var fn = kvResolver;
        kvResolver = null;
        fn(!!ok);
      }
    }

    async function verifyKeysAndAutoHide(expected, isBoot) {
      if (isBoot) showKeyBanner('\u23F3 Checking Firebase + GitHub & Google APIs...', 'wait', 0);
      setKvPill(kvFbPill, 'wait', 'Firebase: Checking...');
      setKvPill(kvGhPill, 'wait', 'GitHub: Checking...');
      setKvPill(kvGmPill, 'wait', 'Google: Checking...');

      var cloud = await loadKeysFromCloud();
      if (cloud === undefined) {
        setKvPill(kvFbPill, 'err', 'Firebase: Offline');
        var loc = getCfg();
        if (isBoot && cloudKeysSaved && loc.token && loc.geminiKey) {
          showKeyBanner('\u26A0 Firebase offline (using cached keys)', 'err', 3000);
          updateBarVisibility();
          return { fbOk: false, gh: { ok: false, offline: true }, gm: { ok: false, offline: true }, allArmed: false, offline: true };
        }
        hideKeyBanner();
        setKvMsg('\u26A0 Could not reach Firebase to verify keys.', 'err');
        return { fbOk: false, gh: { ok: false, offline: true }, gm: { ok: false, offline: true }, allArmed: false, offline: true };
      }

      var gh = String((cloud && cloud.ghToken) || '').trim();
      var gm = String((cloud && cloud.geminiKey) || '').trim();
      var repo = String((cloud && (cloud.drvbotRepo || cloud.repo)) || '888znq/DRVBOT').trim() || '888znq/DRVBOT';
      var branch = String((cloud && cloud.branch) || 'main').trim() || 'main';
      var fbOk = !!(gh && gm && (!expected || (gh === expected.ghToken && gm === expected.geminiKey)));

      if (cloud && (gh || gm)) {
        applyKeysLocal({ ghToken: gh, geminiKey: gm, repo: repo, branch: branch });
        if (isBoot) {
          if (kvGhInp) kvGhInp.value = gh;
          if (kvGmInp) kvGmInp.value = gm;
          if (kvRepoInp) kvRepoInp.value = repo;
          if (kvBranchInp) kvBranchInp.value = branch;
        }
      }

      setKvPill(kvFbPill, fbOk ? 'ok' : 'err', fbOk ? 'Firebase: Verified \u2713' : (gh || gm ? 'Firebase: Incomplete' : 'Firebase: Empty'));

      var checks = await Promise.all([verifyGhArmed(gh, repo), verifyGoogleArmed(gm)]);
      var ghRes = checks[0];
      var gmRes = checks[1];
      setKvPill(kvGhPill, ghRes.ok ? 'ok' : 'err', ghRes.ok ? 'GitHub: Armed \u2713' : ('GitHub: ' + ghRes.msg));
      setKvPill(kvGmPill, gmRes.ok ? 'ok' : 'err', gmRes.ok ? 'Google: Armed \u2713' : ('Google: ' + gmRes.msg));

      var allArmed = !!(fbOk && ghRes.ok && gmRes.ok);
      keysArmed = allArmed;
      cloudKeysSaved = !!(fbOk && gh && gm);
      try { localStorage.setItem(LS_CLOUD_OK, allArmed ? '1' : '0'); } catch (e) {}

      if (allArmed) {
        setStatus('\uD83D\uDD11 Armed: GH + Google verified', 'ok');
        setKvMsg('\u2713 Saved in Firebase & both APIs armed — auto-hiding...', 'ok');
        showKeyBanner('\u2713 ARMED: Firebase + GitHub + Google verified', 'ok', 2600);
        if (isBoot) {
          closeKeyVault(true);
        } else {
          clearTimeout(kvHideTimer);
          kvHideTimer = setTimeout(function () { closeKeyVault(true); }, 1400);
        }
      } else if (isBoot && fbOk && (ghRes.offline || gmRes.offline)) {
        showKeyBanner('\u26A0 Firebase keys loaded (API check offline)', 'err', 3000);
        updateBarVisibility();
      } else {
        hideKeyBanner();
        setKvMsg('\u26A0 Enter valid GitHub + Google keys and tap Save & Verify.', 'err');
      }
      return { fbOk: fbOk, gh: ghRes, gm: gmRes, allArmed: allArmed, offline: false };
    }

    async function saveAndVerifyFromVault() {
      if (kvBusy) return false;
      var gh = String((kvGhInp && kvGhInp.value) || '').trim();
      var gm = String((kvGmInp && kvGmInp.value) || '').trim();
      var repo = String((kvRepoInp && kvRepoInp.value) || '888znq/DRVBOT').trim() || '888znq/DRVBOT';
      var branch = String((kvBranchInp && kvBranchInp.value) || 'main').trim() || 'main';
      if (!gh || !gm) {
        setKvMsg('\u26A0 Both GitHub Token and Google API Key are required.', 'err');
        if (!gh) setKvPill(kvGhPill, 'err', 'GitHub: Missing');
        if (!gm) setKvPill(kvGmPill, 'err', 'Google: Missing');
        return false;
      }
      kvBusy = true;
      if (kvSaveBtn) { kvSaveBtn.disabled = true; kvSaveBtn.textContent = 'Saving & Verifying...'; }
      try {
        var payload = {
          ghToken: gh,
          geminiKey: gm,
          repo: repo,
          branch: branch,
          updatedAt: Date.now()
        };
        applyKeysLocal(payload);
        setKvPill(kvFbPill, 'wait', 'Firebase: Saving...');
        setKvMsg('\u2601 Writing keys to Firebase...', 'wait');
        var ok = await saveKeysToCloud(payload);
        if (!ok) {
          setKvPill(kvFbPill, 'err', 'Firebase: Save failed');
          setKvMsg('\u26A0 Firebase write failed. Check connection/rules.', 'err');
          return false;
        }
        var res = await verifyKeysAndAutoHide(payload, false);
        if (res.allArmed) {
          setTimeout(function () { sync(false); }, 200);
        }
        return !!res.allArmed;
      } finally {
        kvBusy = false;
        if (kvSaveBtn) { kvSaveBtn.disabled = false; kvSaveBtn.textContent = 'Save & Verify'; }
      }
    }

    function promptConfig() {
      openKeyVault();
      return new Promise(function (resolve) {
        if (kvResolver) kvResolver(false);
        kvResolver = resolve;
      });
    }

  function setStatus(txt, kind) {
    /* DRVBOT_VISUAL_EVENT_FLASH */
    if (typeof window.__extFlashEvent === 'function' && txt && !/Fetching\s+\d+\/\d+/i.test(String(txt))) {
      window.__extFlashEvent('DRVBOT', String(txt), kind);
    }
    if (!statusEl) return;
    statusEl.textContent = txt;
    statusEl.style.color = kind === 'err' ? '#ff6b6b' : (kind === 'ok' ? '#00ff85' : '#ffffff');
  }

  // ── IndexedDB (BotRepoCache) ──
  function openDb() {
    return new Promise(function (resolve) {
      var req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function (e) {
        var d = e.target.result;
        if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE, { keyPath: 'path' });
      };
      req.onsuccess = function (e) { resolve(e.target.result); };
      req.onerror = function () { resolve(null); };
    });
  }

  async function dbLoadAll() {
    var d = await openDb();
    if (!d) return [];
    return new Promise(function (resolve) {
      var tx = d.transaction(STORE, 'readonly');
      var req = tx.objectStore(STORE).getAll();
      req.onsuccess = function () { d.close(); resolve(req.result || []); };
      req.onerror = function () { d.close(); resolve([]); };
    });
  }

  async function dbPut(entry) {
    var d = await openDb();
    if (!d) return;
    return new Promise(function (resolve) {
      var tx = d.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(entry);
      tx.oncomplete = tx.onerror = function () { d.close(); resolve(); };
    });
  }

  async function dbDelete(path) {
    var d = await openDb();
    if (!d) return;
    return new Promise(function (resolve) {
      var tx = d.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(path);
      tx.oncomplete = tx.onerror = function () { d.close(); resolve(); };
    });
  }

  // ── UTF-8 Base64 helpers ──
  function b64ToUtf8(b64) {
    var bin = atob(String(b64 || '').replace(/\s+/g, ''));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function utf8ToB64(str) {
    var bytes = new TextEncoder().encode(str);
    var bin = '';
    for (var i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(bin);
  }

  async function ghFetch(path, opts) {
    var c = getCfg();
    if (!c.token) throw new Error('No GitHub token set. Shift+click Sync to enter it.');
    var o = opts || {};
    var headers = Object.assign({
      'Accept': 'application/vnd.github+json',
      'Authorization': 'Bearer ' + c.token,
      'X-GitHub-Api-Version': '2022-11-28'
    }, o.headers || {});
    var res = await fetch('https://api.github.com' + path, Object.assign({}, o, { headers: headers, cache: 'no-store' }));
    var data = null;
    try { data = await res.json(); } catch (e) {}
    if (!res.ok) throw new Error((data && data.message) ? (res.status + ': ' + data.message) : ('GitHub HTTP ' + res.status));
    return data;
  }

  // ── Step 3: Direct Modular File Selector (no INDEX MODE / no @parts) ──
  var BOT_DOMAIN_RULES = [
    { re: /\b(chart|canvas|tcpro|tc\b|pro\b|zoom|pan|crosshair|plot|axis|redraw|marker)\b/i, files: ['public/js/chart.js', 'public/js/state.js', 'public/css/app.css'] },
    { re: /\b(css|style|color|colour|theme|font|border|radius|layout|mobile|responsive|ui|hide|show)\b/i, files: ['public/css/app.css', 'public/index.html'] },
    { re: /\b(table|row|rows|peak|peaks|rev\b|mom\b|badge|broker|olymp|quotex|pocket|signal\s*list)\b/i, files: ['public/js/tables-broker.js', 'public/js/worker-scanner.js', 'engine.js'] },
    { re: /\b(scan|scanner|worker|cycle|minc|maxc|scanint|ssmin|r0|session|streak|rank|champion|lock|pct|signal)\b/i, files: ['engine.js', 'public/js/worker-scanner.js', 'public/js/tables-broker.js', 'settings.js'] },
    { re: /\b(autotrade|auto\s*trade|trade|trader|stake|amount|balance|profit|loss|maxloss|mindur|pnl|atpanel|atday)\b/i, files: ['autotrade.js', 'public/js/autotrade-ui.js', 'settings.js', 'src/http-routes.js'] },
    { re: /\b(bar|pill|rangepill|tradepill|control|drag|reorder|pairs?\s*modal|admin\s*key|toolbar)\b/i, files: ['public/js/control-bar.js', 'public/css/app.css', 'public/js/admin-fetch.js', 'settings.js', 'src/http-routes.js'] },
    { re: /\b(setting|settings|default|botsettings|firebase|reset|schema|persist)\b/i, files: ['settings.js', 'botsettings.js', 'src/http-routes.js', 'public/js/control-bar.js'] },
    { re: /\b(tick|ticks|batch|delta|sync|poll|state|rollover|buffer|preroll)\b/i, files: ['src/tick-store.js', 'src/http-routes.js', 'public/js/sync-client.js', 'public/js/state.js'] },
    { re: /\b(backfill|gap|gaps|ticks_history|chunk|retry)\b/i, files: ['src/backfill.js', 'src/tick-store.js', 'src/market-hours.js'] },
    { re: /\b(ws|websocket|live\s*feed|deriv|reconnect|subscribe|ping)\b/i, files: ['src/live-feed.js', 'src/constants.js', 'src/market-hours.js'] },
    { re: /\b(fx|forex|metal|gold|holiday|weekend|closed)\b/i, files: ['src/market-hours.js', 'src/constants.js'] },
    { re: /\b(monitor|status|cpu|ram|rss|lag|uptime)\b/i, files: ['src/monitor-page.js', 'src/http-routes.js', 'src/tick-store.js'] },
    { re: /\b(http|route|routes|endpoint|server|port|static|gzip|etag|startup|shutdown)\b/i, files: ['src/http-routes.js', 'server.js'] }
  ];
  var BOT_PARITY_PAIRS = [
    ['engine.js', 'public/js/worker-scanner.js'],
    ['autotrade.js', 'public/js/autotrade-ui.js'],
    ['settings.js', 'public/js/control-bar.js'],
    ['src/http-routes.js', 'public/js/sync-client.js']
  ];
  var BOT_PROTECTED = /^(devpatch\.js|supervisor\.js|public\/dev\.html|package-lock\.json|config\.js)$/i;

  function botSortPaths(list) {
    return list.slice().sort(function (a, b) {
      function r(f) { return f === 'server.js' ? 0 : (f.indexOf('src/') === 0 ? 1 : (f.indexOf('public/') !== 0 ? 2 : 3)); }
      return r(a) - r(b) || (a < b ? -1 : (a > b ? 1 : 0));
    });
  }

  function botEditablePaths() {
    return botSortPaths(Object.keys(files).filter(function (fp) { return !BOT_PROTECTED.test(fp); }));
  }

  function botResolveTag(tag, allPaths) {
    var raw = String(tag || '').replace(/^@/, '').replace(/[.,;:!?)]+$/, '').replace(/\\/g, '/').replace(/^\.?\//, '');
    var lo = raw.toLowerCase();
    if (!lo || lo === 'all' || lo === 'auto') return allPaths.slice();
    var exact = allPaths.filter(function (f) { return f.toLowerCase() === lo; });
    if (exact.length) return exact;
    return allPaths.filter(function (f) {
      var base = f.split('/').pop().toLowerCase();
      var stem = base.replace(/\.[^.]+$/, '');
      return lo === base || lo === stem || f.toLowerCase().endsWith('/' + lo);
    });
  }

  function selectBotFiles(instruction) {
    var allPaths = botEditablePaths();
    if (!allPaths.length) return [];
    var text = String(instruction || '').trim();
    var tags = (text.match(/@[\w./$-]+/g) || []).map(function (t) { return t.slice(1).replace(/[.,;:!?)]+$/, ''); });
    if (tags.some(function (t) { var lo = t.toLowerCase(); return lo === 'all' || lo === 'auto'; })) return allPaths;

    var explicit = [];
    function addEx(f) { if (f && files[f] != null && explicit.indexOf(f) < 0) explicit.push(f); }
    tags.forEach(function (t) { botResolveTag(t, allPaths).forEach(addEx); });
    var loText = text.toLowerCase();
    allPaths.forEach(function (f) {
      var base = f.split('/').pop().toLowerCase();
      if (loText.indexOf(f.toLowerCase()) >= 0 || loText.indexOf(base) >= 0) addEx(f);
    });
    if (explicit.length && !text.replace(/@[\w./$-]+/g, ' ').trim()) return botSortPaths(explicit);

    var scores = {};
    allPaths.forEach(function (f) { scores[f] = 0; });
    explicit.forEach(function (f) { scores[f] += 100; });
    BOT_DOMAIN_RULES.forEach(function (rule) {
      if (rule.re.test(text)) {
        rule.files.forEach(function (f, i) { if (f in scores) scores[f] += (24 - i * 3); });
      }
    });
    var toks = (text.match(/(?:\/[a-z][\w-]*|[#.][A-Za-z_][\w-]*|\b[A-Za-z_][\w$]{3,}\b)/g) || []).slice(0, 20);
    allPaths.forEach(function (f) {
      var body = String(files[f] || ''), bodyLo = body.toLowerCase();
      toks.forEach(function (tk) {
        if (body.indexOf(tk) >= 0) scores[f] += 10;
        else if (bodyLo.indexOf(tk.toLowerCase()) >= 0) scores[f] += 4;
      });
    });

        var MAX_BOT_CHARS = 85000;
    var MAX_BOT_FILES = 4;
    var picked = explicit.slice();
    var totalChars = picked.reduce(function (s, f) { return s + String(files[f] || '').length; }, 0);
    var ranked = allPaths.filter(function (f) { return picked.indexOf(f) < 0 && scores[f] > 0; })
      .sort(function (a, b) { return scores[b] - scores[a] || (String(files[a]).length - String(files[b]).length); });
    for (var i = 0; i < ranked.length && picked.length < MAX_BOT_FILES; i++) {
      var fp = ranked[i], len = String(files[fp] || '').length;
      if (picked.length > 0 && totalChars + len > MAX_BOT_CHARS) continue;
      picked.push(fp); totalChars += len;
    }
    BOT_PARITY_PAIRS.forEach(function (pair) {
      var a = pair[0], b = pair[1];
      if (!(a in files) || !(b in files)) return;
      if (picked.indexOf(a) >= 0 && picked.indexOf(b) < 0 && totalChars + files[b].length <= MAX_BOT_CHARS + 20000) { picked.push(b); totalChars += files[b].length; }
      else if (picked.indexOf(b) >= 0 && picked.indexOf(a) < 0 && totalChars + files[a].length <= MAX_BOT_CHARS + 20000) { picked.push(a); totalChars += files[a].length; }
    });
    if (!picked.length) {
      ['server.js', 'src/http-routes.js', 'public/index.html', 'public/js/state.js'].forEach(function (f) {
        if (f in files && picked.indexOf(f) < 0 && totalChars + files[f].length <= MAX_BOT_CHARS) {
          picked.push(f); totalChars += files[f].length;
        }
      });
    }
    return botSortPaths(picked.length ? picked : allPaths.slice(0, MAX_BOT_FILES));
  }

  function rebuildIndex() {
    parts = [];
    partMap = {};
    var paths = botEditablePaths();
    setStatus('\u26A1 ' + paths.length + ' modular files (RAM)', 'ok');
  }

  // ── Step 2: Sync Repo via GitHub REST API + SHA Diff ──
  async function sync(interactive) {
    if (syncing) return;
    var c = getCfg();
    if (!c.token) {
      if (interactive) {
        if (!promptConfig()) return;
        c = getCfg();
      } else {
        setStatus('Shift+click ↻ to set GH token');
        return;
      }
    }
    syncing = true;
    setStatus('↻ Syncing ' + c.repo + '...');
    try {
      var treeData = await ghFetch('/repos/' + c.repo + '/git/trees/' + encodeURIComponent(c.branch) + '?recursive=1');
      var tree = (treeData && Array.isArray(treeData.tree)) ? treeData.tree : [];
      var wanted = {};
      var toFetch = [];

      for (var i = 0; i < tree.length; i++) {
        var it = tree[i];
        if (!it || it.type !== 'blob' || !it.path || !it.sha) continue;
        if (SKIP_PATH.test(it.path) || !TEXT_EXT.test(it.path)) continue;
        if (typeof it.size === 'number' && it.size > 500000) continue;
        wanted[it.path] = it.sha;
        if (shas[it.path] !== it.sha || typeof files[it.path] !== 'string') {
          toFetch.push(it);
        }
      }

      // Remove deleted files
      var oldPaths = Object.keys(files);
      for (var j = 0; j < oldPaths.length; j++) {
        if (!wanted[oldPaths[j]]) {
          delete files[oldPaths[j]];
          delete shas[oldPaths[j]];
          await dbDelete(oldPaths[j]);
        }
      }

      // Download only changed blobs
      for (var k = 0; k < toFetch.length; k++) {
        var b = toFetch[k];
        setStatus('↻ Fetching ' + (k + 1) + '/' + toFetch.length + ': ' + b.path);
        var blob = await ghFetch('/repos/' + c.repo + '/git/blobs/' + b.sha);
        var content = b64ToUtf8(blob.content || '').replace(/\r\n/g, '\n');
        files[b.path] = content;
        shas[b.path] = b.sha;
        await dbPut({ path: b.path, sha: b.sha, content: content });
      }

      rebuildIndex();
    } catch (e) {
      setStatus('⚠ ' + String((e && e.message) || e).slice(0, 60), 'err');
    } finally {
      syncing = false;
    }
  }

  // ── Direct Modular Prompt Builder (no INDEX MODE, no @parts) ──
  function buildDirectPrompt(instruction, explicitPaths) {
    var allPaths = botEditablePaths();
    var sel = (Array.isArray(explicitPaths) && explicitPaths.length) ? botSortPaths(explicitPaths) : selectBotFiles(instruction);
    var blocks = sel.map(function (fp) {
      return TOK_FILE_OPEN + fp + TOK_FILE_CLOSE + '\n' + String(files[fp] || '');
    });
    var rest = allPaths.filter(function (fp) { return sel.indexOf(fp) < 0; });
    var restNote = rest.length
      ? '\n\nOTHER MODULAR FILES (not attached — if needed, reply with ONLY @filepath and NO patch):\n' + rest.map(function (f) { return '@' + f; }).join(' ')
      : '';
    return (
      'DIRECT MODULAR FILE MODE (Bot Repo: ' + getCfg().repo + ' — NO INDEXING, NO @parts)\n' +
      'The relevant modular files are attached in full below. Output ONLY one fenced code block with exact patch blocks:\n' +
      TOK_FILE_OPEN + '<path>' + TOK_FILE_CLOSE + '\n<OLD>\n' + TOK_SPLIT + '\n<NEW>\n' +
      'Separate multiple blocks with ' + TOK_BLOCK + '.\n\n' +
      'REQUEST: ' + instruction + '\n\n' +
      blocks.join('\n\n') + restNote +
      '\n\nIMPORTANT: Immediately after the closing triple-backtick fence of your patch, output only the single line ===END_PATCH=== so the patch applies immediately.'
    );
  }

    // ── Step 4: Parse Patch, Syntax Check & Direct GitHub Commit ──
  function stripPatchFences(text) {
    var lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
    var fenced = [], cur = null;
    for (var i = 0; i < lines.length; i++) {
      var t = lines[i].trim();
      if (cur === null) {
        if (/^```/.test(t)) cur = [];
        continue;
      }
      if (t === '```') {
        fenced.push(cur.join('\n'));
        cur = null;
        continue;
      }
      cur.push(lines[i]);
    }
    if (cur && cur.length) fenced.push(cur.join('\n'));
    var hits = fenced.filter(function (f) { return f.indexOf(TOK_SPLIT) >= 0; });
    if (hits.length) return hits.join('\n' + TOK_BLOCK + '\n');
    return String(text || '').replace(/\r\n/g, '\n').replace(/^```[\w-]*\n?/gm, '').replace(/^```$/gm, '');
  }

  function parsePatch(text) {
    var clean = stripPatchFences(text).replace(/^[ \t]*===END_PATCH===[ \t]*$/gm, '');
    var rawBlocks = clean.split(/^[ \t]*={3,}\s*BLOCK[^=\n]*={3,}[ \t]*$/im);
    var units = [];
    for (var u = 0; u < rawBlocks.length; u++) {
      var parts = rawBlocks[u].split(/(?=(?:^|\n)[ \t]*={2,}\s*FILE:\s*.+?\s*={2,}[ \t]*(?:\n|$))/im);
      for (var p = 0; p < parts.length; p++) {
        if (parts[p] && parts[p].trim()) units.push(parts[p].trim());
      }
    }
    var fileRe = /^[ \t]*={2,}\s*FILE:\s*(.+?)\s*={2,}[ \t]*\n?/im;
    var splitRe = /^[ \t]*={3,}\s*SPLIT\s*={3,}[ \t]*\n?/im;
    var srRe = /^[ \t]*<{5,}\s*SEARCH[^\n]*\n([\s\S]*?)\n[ \t]*={5,}[ \t]*\n([\s\S]*?)\n[ \t]*>{5,}\s*REPLACE[^\n]*(?:\n|$)/gm;
    var out = [];
    for (var i = 0; i < units.length; i++) {
      var b = units[i];
      var fm = fileRe.exec(b);
      if (!fm) continue;
      var fp = fm[1].trim().replace(/^[`'"@\s]+/, '').replace(/[`'"\s]+$/, '').replace(/\\/g, '/').replace(/^\.?\//, '');
      if (!fp) continue;
      var rest = b.slice(fm.index + fm[0].length);
      var sm = splitRe.exec(rest);
      if (sm) {
        out.push({
          path: fp,
          oldStr: rest.slice(0, sm.index).replace(/^\n+|\n+$/g, ''),
          newStr: rest.slice(sm.index + sm[0].length).replace(/^\n+|\n+$/g, '')
        });
        continue;
      }
      srRe.lastIndex = 0;
      var m;
      while ((m = srRe.exec(rest)) !== null) {
        out.push({
          path: fp,
          oldStr: m[1].replace(/^\n+|\n+$/g, ''),
          newStr: m[2].replace(/^\n+|\n+$/g, '')
        });
      }
    }
    return out;
  }

  function validateSyntax(path, code) {
    if (/\.json$/i.test(path)) {
      JSON.parse(code);
    } else if (/\.(js|mjs|cjs)$/i.test(path)) {
      var isEsm = /\.mjs$/i.test(path) || /(?:^|\n)[ \t]*(?:import\s+(?:[\w*{}\s,]+\s+from\s+)?['"]|export\s+(?:default|const|let|var|function|async|class|\{|\*))/m.test(String(code || ''));
      if (isEsm) {
        if (typeof devBracketScan === 'function') {
          var mb = devBracketScan(code);
          if (mb) throw new Error('Syntax error in ' + path + ': ' + mb);
        }
        return;
      }
      try {
        new Function(code);
      } catch (e) {
        if (e instanceof SyntaxError) throw e;
        if (typeof devBracketScan === 'function') {
          var sb = devBracketScan(code);
          if (sb) throw new Error('Syntax error in ' + path + ': ' + sb);
        }
      }
    }
  }

  function replaceUnique(cur, oldStr, newStr, fp) {
    var hay = String(cur || '').replace(/\r\n/g, '\n');
    var needle = String(oldStr || '').replace(/\r\n/g, '\n');
    var repl = String(newStr || '').replace(/\r\n/g, '\n');
    var pos = hay.indexOf(needle);
    if (pos >= 0) {
      if (hay.indexOf(needle, pos + 1) >= 0) throw new Error('Ambiguous match in ' + fp);
      return hay.slice(0, pos) + repl + hay.slice(pos + needle.length);
    }
    var hLines = hay.split('\n');
    var nLines = needle.split('\n');
    var nTrim = nLines.map(function (l) { return l.trim(); });
    if (nTrim.length > 0 && nTrim.some(function (l) { return l.length > 0; })) {
      var hits = [];
      for (var i = 0; i <= hLines.length - nTrim.length; i++) {
        var ok = true;
        for (var j = 0; j < nTrim.length; j++) {
          if (hLines[i + j].trim() !== nTrim[j]) { ok = false; break; }
        }
        if (ok) {
          hits.push(i);
          if (hits.length > 1) break;
        }
      }
      if (hits.length === 1) {
        var idx = hits[0];
        return hLines.slice(0, idx).concat(repl.split('\n'), hLines.slice(idx + nTrim.length)).join('\n');
      }
      if (hits.length > 1) throw new Error('Ambiguous match in ' + fp);
    }
    if (needle.length <= 4000) {
      var esc = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
      var matches = Array.from(hay.matchAll(new RegExp(esc, 'g')));
      if (matches.length === 1) {
        var m = matches[0];
        return hay.slice(0, m.index) + repl + hay.slice(m.index + m[0].length);
      }
      if (matches.length > 1) throw new Error('Ambiguous match in ' + fp);
    }
    throw new Error('Chunk not found in ' + fp);
  }

  async function applyAndPush(replyText) {
    /* DRVBOT_ATOMIC_GH_PUSH */
    loopStage = 'pushing';
    var staged = {};
    try {
      var blocks = parsePatch(replyText);
      if (!blocks.length) return false;
      setStatus('\u2B06 Applying ' + blocks.length + ' block(s)...');

      for (var i = 0; i < blocks.length; i++) {
        var b = blocks[i];
        if (!b.path || b.path.indexOf('..') >= 0 || BOT_PROTECTED.test(b.path)) {
          throw new Error('Protected or invalid path: ' + b.path);
        }
        var cur = (b.path in staged) ? staged[b.path] : (files[b.path] || '');
        if (!b.oldStr.trim()) {
          staged[b.path] = b.newStr.replace(/\s+$/, '') + '\n';
        } else {
          staged[b.path] = replaceUnique(cur, b.oldStr, b.newStr, b.path);
        }
      }

      var changedPaths = Object.keys(staged).filter(function (fp) { return staged[fp] !== files[fp]; });
      if (!changedPaths.length) {
        setStatus('\u2139 Patch changed nothing', 'ok');
        return false;
      }
      for (var v = 0; v < changedPaths.length; v++) {
        validateSyntax(changedPaths[v], staged[changedPaths[v]]);
      }

      var c = getCfg();
      if (!c.token) throw new Error('Missing GitHub token');
      setStatus('\u2B06 Pushing ' + changedPaths.length + ' file(s) to ' + c.repo + '...');

      var ref = await ghFetch('/repos/' + c.repo + '/git/ref/heads/' + encodeURIComponent(c.branch));
      var headSha = ref.object.sha;
      var headCommit = await ghFetch('/repos/' + c.repo + '/git/commits/' + headSha);
      var entries = changedPaths.map(function (fp) {
        return { path: fp, mode: '100644', type: 'blob', content: staged[fp].replace(/\r\n/g, '\n') };
      });
      var newTree = await ghFetch('/repos/' + c.repo + '/git/trees', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ base_tree: headCommit.tree.sha, tree: entries })
      });
      var msg = 'EXT OS Direct Patch: ' + changedPaths.slice(0, 5).join(', ') +
        (changedPaths.length > 5 ? ' +' + (changedPaths.length - 5) + ' more' : '');
      var commit = await ghFetch('/repos/' + c.repo + '/git/commits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: msg, tree: newTree.sha, parents: [headSha] })
      });
      await ghFetch('/repos/' + c.repo + '/git/refs/heads/' + encodeURIComponent(c.branch), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sha: commit.sha })
      });

      var treeShas = {};
      if (newTree && Array.isArray(newTree.tree)) {
        newTree.tree.forEach(function (it) { if (it && it.path && it.sha) treeShas[it.path] = it.sha; });
      }
      for (var p = 0; p < changedPaths.length; p++) {
        var fp = changedPaths[p];
        files[fp] = staged[fp];
        if (treeShas[fp]) shas[fp] = treeShas[fp];
        await dbPut({ path: fp, sha: shas[fp] || '', content: staged[fp] });
      }

      rebuildIndex();
      setStatus('\u2705 Pushed ' + changedPaths.length + ' file(s) (' + commit.sha.slice(0, 7) + ') - Render deploying', 'ok');
      return true;
    } catch (e) {
      setStatus('\u26A0 Patch failed: ' + String((e && e.message) || e).slice(0, 65), 'err');
      return false;
    } finally {
      loopStage = 'idle';
      window.__botNutsActive = false;
    }
  }

      var lastReplySig = '';

    function copyBotText(text) {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).catch(function () {});
        }
      } catch (e) {}
    }

    function resolveAiWin() {
      var aiRe = /^https:\/\/(?:www\.)?(?:gemini\.google\.com|aistudio\.google\.com|chatgpt\.com|chat\.openai\.com|claude\.ai|chat\.deepseek\.com|chat\.qwen\.ai|chat\.qwenlm\.ai|kimi\.com|kimi\.ai|kimi\.moonshot\.cn|grok\.com|chat\.mistral\.ai|perplexity\.ai|openrouter\.ai|chat\.z\.ai|z\.ai|poe\.com)\b/i;
      var panesEls = document.querySelectorAll('#panesWrapper .pane');
      // Prefer a currently visible AI pane first
      for (var i = 0; i < panesEls.length; i++) {
        if (panesEls[i].hidden) continue;
        var fr = panesEls[i].querySelector('iframe');
        var src = fr ? (fr.getAttribute('src') || fr.src || '') : '';
        var isAi = (typeof window.__isAiUrl === 'function' && window.__isAiUrl(src)) || aiRe.test(src);
        if (isAi && fr.contentWindow) {
          aiWin = fr.contentWindow;
          return aiWin;
        }
      }
      try {
        if (aiWin && !aiWin.closed) return aiWin;
      } catch (e) {}
      return null;
    }

    function sendToAiPane(text) {
      var payload = String(text || '');
      copyBotText(payload);
      if (payload.length > 120000) {
        setStatus('⚠ Payload too large (' + Math.round(payload.length / 1000) + 'k) — copied, use @file tags', 'err');
        return false;
      }
      var w = resolveAiWin();
      if (!w) {
        setStatus('⚠ Open Gemini pane first (payload copied)', 'err');
        return false;
      }
      try {
        w.postMessage({ nutsMode: true }, '*');
        w.postMessage({ sendToAI: payload, nuts: true }, '*');
        return true;
      } catch (e) {
        setStatus('⚠ Could not post to Gemini pane (copied)', 'err');
        return false;
      }
    }

    async function runLoop(promptText) {
      /* DRVBOT_AUTO_SYNC_LOOP */
      if (loopStage === 'pushing') { setStatus('\u23F3 Patch push already running...', 'err'); return; }
      var q = String(promptText || (inp && inp.value) || '').trim();
      if (!q) { setStatus('Enter or speak a prompt first', 'err'); return; }
      if (getCfg().token) {
        setStatus('\u21BB Syncing latest DRVBOT...');
        await sync(false);
      }
      var avail = botEditablePaths();
      if (!avail.length) { setStatus('No DRVBOT files synced - check GitHub token', 'err'); return; }
      if (inp) inp.value = q;
      loopInstruction = q;
      lastReplySig = '';
      var picked = selectBotFiles(q);
      loopStage = 'direct';
      window.__botNutsActive = true;
      setStatus('\u26A1 Sending ' + picked.length + ' modular file(s) -> Gemini...');
      if (!sendToAiPane(buildDirectPrompt(q, picked))) {
        loopStage = 'idle';
        window.__botNutsActive = false;
      }
    }

    // Listen for AI pane ready, errors & replies
    window.addEventListener('message', function (e) {
      var d = e.data;
      if (!d || typeof d !== 'object') return;
      if (d.aiPaneReady && e.source) { aiWin = e.source; return; }
      if (typeof d.aiError === 'string' && d.aiError && loopStage === 'direct') {
        loopStage = 'idle';
        window.__botNutsActive = false;
        setStatus('⚠ ' + d.aiError.slice(0, 65), 'err');
        return;
      }
      if (window.__apkLoopRepo || window.__uniLoopRepo || (!active && loopStage !== 'direct') || !d.aiReply || d.aiFinal !== true) return;
      if (e.source) aiWin = e.source;

      if (loopStage === 'direct') {
        var codes = Array.isArray(d.aiCode) ? d.aiCode.filter(function (c) { var s = String(c || ''); return s.indexOf(TOK_SPLIT) >= 0 || /<<<<<<<\\s*SEARCH/i.test(s); }) : [];
        var reply = String(d.aiReply || '');
        var patchSrc = codes.length ? codes.join('\n' + TOK_BLOCK + '\n') : reply;
        var sig = patchSrc.length + ':' + patchSrc.slice(0, 60) + ':' + patchSrc.slice(-60);
        if (sig === lastReplySig) return;
        lastReplySig = sig;

        if (typeof window.__extFlashEvent === 'function') window.__extFlashEvent('DRVBOT', 'AI reply received - parsing patch...', 'info');
        if (parsePatch(patchSrc).length) {
          applyAndPush(patchSrc);
        } else {
          var allPaths = botEditablePaths();
          var rawTags = (reply.match(/@[\w./$-]+/g) || []);
          var extraFiles = [];
          rawTags.forEach(function (t) {
            botResolveTag(t, allPaths).forEach(function (f) {
              if (extraFiles.indexOf(f) < 0) extraFiles.push(f);
            });
          });
          /* DRVBOT_BARE_PATH_RECOVERY */
          allPaths.forEach(function (fp) {
            if (fp && reply.indexOf(fp) >= 0 && extraFiles.indexOf(fp) < 0) extraFiles.push(fp);
          });
          if (!extraFiles.length && /@part\d+\b/i.test(reply)) {
            setStatus('\u26A1 Redirecting @partN -> exact DRVBOT files...');
            if (!sendToAiPane('There are no @partN chunks. Reply ONLY with exact @filepath names from the DRVBOT repo (no questions), or output the patch now.')) {
              loopStage = 'idle';
              window.__botNutsActive = false;
            }
            return;
          }
          if (extraFiles.length) {
            setStatus('\u26A1 Sending ' + extraFiles.length + ' requested file(s) -> Gemini');
            if (!sendToAiPane(buildDirectPrompt(loopInstruction, extraFiles))) {
              loopStage = 'idle';
              window.__botNutsActive = false;
            }
          } else {
            loopStage = 'idle';
            window.__botNutsActive = false;
            setStatus('\u26A0 No patch block found', 'err');
          }
        }
      }
    });

        // ── Compact #000432 Floating Direct Bar + Temp Verified Key Vault ──
    function mountUi() {
      if (bar || !document.body) return;
      var st = document.createElement('style');
      st.textContent =
        '#ext-bot-direct{position:fixed;right:10px;bottom:52px;z-index:2147483540;display:none;align-items:center;gap:4px;' +
        'padding:4px 6px;border-radius:10px;background:#000432;color:#ffffff;border:1px solid #ffffff;' +
        'font:600 11px system-ui,-apple-system,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,0.5);}' +
        '#ext-bot-direct.show{display:flex;}' +
        '#ext-bot-direct button{height:24px;padding:0 8px;border-radius:6px;border:1px solid #ffffff;background:transparent;' +
        'color:#ffffff;font:600 11px system-ui,sans-serif;cursor:pointer;}' +
        '#ext-bot-direct button.on{background:#00ff85;color:#000432;border-color:#00ff85;}' +
        '#ext-bot-direct input{width:170px;height:24px;padding:0 6px;border-radius:6px;border:1px solid rgba(255,255,255,0.6);' +
        'background:#000432;color:#ffffff;font:11px system-ui,sans-serif;outline:none;}' +
        '#ext-bot-direct .bd-st{max-width:190px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500;padding:0 4px;}' +
        '#ext-key-vault{position:fixed;right:10px;bottom:52px;z-index:2147483545;width:320px;box-sizing:border-box;display:none;flex-direction:column;gap:7px;' +
        'padding:10px 12px;border-radius:12px;background:#000432;color:#ffffff;border:1px solid #ffffff;' +
        'font:500 11px system-ui,-apple-system,sans-serif;box-shadow:0 10px 28px rgba(0,0,0,0.65);}' +
        '#ext-key-vault.show{display:flex;}' +
        '#ext-key-vault .kv-hd{display:flex;align-items:center;justify-content:space-between;font-weight:700;font-size:12px;}' +
        '#ext-key-vault .kv-x{width:22px;height:22px;border-radius:6px;border:1px solid rgba(255,255,255,0.5);background:transparent;color:#ffffff;cursor:pointer;font:700 11px system-ui,sans-serif;}' +
        '#ext-key-vault .kv-lbl{display:flex;flex-direction:column;gap:3px;font-size:10px;opacity:0.9;}' +
        '#ext-key-vault input{width:100%;box-sizing:border-box;height:26px;padding:0 7px;border-radius:6px;border:1px solid rgba(255,255,255,0.55);' +
        'background:rgba(255,255,255,0.08);color:#ffffff;font:11px ui-monospace,Menlo,Consolas,monospace;outline:none;}' +
        '#ext-key-vault .kv-row2{display:flex;gap:6px;}' +
        '#ext-key-vault .kv-row2 .kv-lbl{flex:1 1 0;min-width:0;}' +
        '#ext-key-vault .kv-pills{display:flex;flex-wrap:wrap;gap:4px;}' +
        '#ext-key-vault .kv-pill{padding:2px 6px;border-radius:999px;border:1px solid rgba(255,255,255,0.4);font:600 10px system-ui,sans-serif;}' +
        '#ext-key-vault .kv-pill[data-st="ok"]{border-color:#00ff85;color:#00ff85;}' +
        '#ext-key-vault .kv-pill[data-st="err"]{border-color:#ff6b6b;color:#ff6b6b;}' +
        '#ext-key-vault .kv-pill[data-st="wait"]{border-color:#ffd400;color:#ffd400;}' +
        '#ext-key-vault .kv-acts{display:flex;gap:6px;}' +
        '#ext-key-vault .kv-btn{flex:1 1 0;height:28px;border-radius:7px;border:1px solid #ffffff;background:transparent;color:#ffffff;font:700 11px system-ui,sans-serif;cursor:pointer;}' +
        '#ext-key-vault .kv-btn.pri{background:#00ff85;color:#000432;border-color:#00ff85;}' +
        '#ext-key-vault .kv-btn:disabled{opacity:0.5;cursor:default;}' +
        '#ext-key-vault .kv-msg{font-size:10.5px;min-height:14px;color:#ffd400;}' +
        '#ext-key-banner{position:fixed;right:10px;bottom:52px;z-index:2147483546;display:none;align-items:center;padding:6px 10px;border-radius:999px;' +
        'background:#000432;color:#ffffff;border:1px solid #ffffff;font:700 11px system-ui,-apple-system,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,0.55);}' +
        '#ext-key-banner.show{display:flex;}' +
        '#ext-key-banner[data-st="ok"]{border-color:#00ff85;color:#00ff85;}' +
        '#ext-key-banner[data-st="err"]{border-color:#ff6b6b;color:#ff6b6b;}' +
        '#ext-key-banner[data-st="wait"]{border-color:#ffd400;color:#ffd400;}';
      document.head.appendChild(st);

    bar = document.createElement('div');
    bar.id = 'ext-bot-direct';

    toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.title = 'Toggle Direct RAM Bot Loop (bypasses Render /dev iframe)';
    toggleBtn.addEventListener('click', function () {
      active = !active;
      try { localStorage.setItem(LS_ACTIVE, active ? '1' : '0'); } catch (e) {}
      paintToggle();
    });

    inp = document.createElement('input');
    inp.type = 'text';
    inp.placeholder = 'Direct bot prompt...';
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') runLoop(inp.value);
    });

    runBtn = document.createElement('button');
    runBtn.type = 'button';
    runBtn.textContent = '\u25B6';
    runBtn.title = 'Run 0ms Direct Bot Loop';
    runBtn.addEventListener('click', function () { runLoop(inp.value); });

                keyBtn = document.createElement('button');
          keyBtn.type = 'button'; keyBtn.style.display = 'none';
          keyBtn.textContent = '\uD83D\uDD11';
          keyBtn.title = 'Save & Verify GitHub Token + Google API Key in Firebase';
          keyBtn.addEventListener('click', function () { openKeyVault(); });

          syncBtn = document.createElement('button');
          syncBtn.type = 'button';
          syncBtn.textContent = '\u21BB';
          syncBtn.title = 'Sync bot repo from GitHub';
          syncBtn.addEventListener('click', function () { sync(true); });

          statusEl = document.createElement('span');
          statusEl.className = 'bd-st';
          statusEl.textContent = 'Loading cache...';

          bar.appendChild(toggleBtn);
          bar.appendChild(inp);
          bar.appendChild(runBtn);
          bar.appendChild(keyBtn);
          bar.appendChild(syncBtn);
          bar.appendChild(statusEl);
          document.body.appendChild(bar);
          paintToggle();
          mountKeyVault();
        }

        function mountKeyVault() {
          if (kvBox || !document.body) return;
          kvBox = document.createElement('div');
          kvBox.id = 'ext-key-vault'; kvBox.style.setProperty('display', 'none', 'important');

          var hd = document.createElement('div');
          hd.className = 'kv-hd';
          var title = document.createElement('span');
          title.textContent = '\uD83D\uDD11 Firebase API Key Setup (Auto-Hides When Armed)';
          kvCloseBtn = document.createElement('button');
          kvCloseBtn.type = 'button';
          kvCloseBtn.className = 'kv-x';
          kvCloseBtn.textContent = '\u2715';
          kvCloseBtn.title = 'Hide temporarily';
          kvCloseBtn.addEventListener('click', function () { closeKeyVault(false); });
          hd.appendChild(title);
          hd.appendChild(kvCloseBtn);

          function mkField(labelTxt, type, placeholder) {
            var wrap = document.createElement('label');
            wrap.className = 'kv-lbl';
            var sp = document.createElement('span');
            sp.textContent = labelTxt;
            var el = document.createElement('input');
            el.type = type;
            el.placeholder = placeholder;
            el.autocomplete = 'off';
            el.spellcheck = false;
            wrap.appendChild(sp);
            wrap.appendChild(el);
            return { wrap: wrap, el: el };
          }

          var ghF = mkField('GitHub API Token (contents: write)', 'password', 'github_pat_...');
          kvGhInp = ghF.el;
          var gmF = mkField('Google / Gemini API Key', 'password', 'AIza...');
          kvGmInp = gmF.el;

          var row2 = document.createElement('div');
          row2.className = 'kv-row2';
          var repoF = mkField('Bot Repo', 'text', '888znq/DRVBOT');
          kvRepoInp = repoF.el;
          var brF = mkField('Branch', 'text', 'main');
          kvBranchInp = brF.el;
          row2.appendChild(repoF.wrap);
          row2.appendChild(brF.wrap);

          var pills = document.createElement('div');
          pills.className = 'kv-pills';
          kvFbPill = document.createElement('span');
          kvFbPill.className = 'kv-pill';
          kvFbPill.textContent = 'Firebase: --';
          kvGhPill = document.createElement('span');
          kvGhPill.className = 'kv-pill';
          kvGhPill.textContent = 'GitHub: --';
          kvGmPill = document.createElement('span');
          kvGmPill.className = 'kv-pill';
          kvGmPill.textContent = 'Google: --';
          pills.appendChild(kvFbPill);
          pills.appendChild(kvGhPill);
          pills.appendChild(kvGmPill);

          var acts = document.createElement('div');
          acts.className = 'kv-acts';
          kvSaveBtn = document.createElement('button');
          kvSaveBtn.type = 'button';
          kvSaveBtn.className = 'kv-btn pri';
          kvSaveBtn.textContent = 'Save & Verify';
          kvSaveBtn.addEventListener('click', function () { saveAndVerifyFromVault(); });

          kvCheckBtn = document.createElement('button');
          kvCheckBtn.type = 'button';
          kvCheckBtn.className = 'kv-btn';
          kvCheckBtn.textContent = 'Re-Verify';
          kvCheckBtn.addEventListener('click', function () { verifyKeysAndAutoHide(null, false); });

          acts.appendChild(kvSaveBtn);
          acts.appendChild(kvCheckBtn);

          kvMsg = document.createElement('div');
          kvMsg.className = 'kv-msg';
          kvMsg.textContent = 'Saves to Firebase, reads back, and live-tests both APIs.';

          kvBox.appendChild(hd);
          kvBox.appendChild(ghF.wrap);
          kvBox.appendChild(gmF.wrap);
          kvBox.appendChild(row2);
          kvBox.appendChild(pills);
          kvBox.appendChild(acts);
          kvBox.appendChild(kvMsg);
          document.body.appendChild(kvBox);

          kvBanner = document.createElement('div');
          kvBanner.id = 'ext-key-banner';
          document.body.appendChild(kvBanner);
        }

                        function updateBarVisibility() {
              if (!bar) return;
              var vaultOpen = !!(kvBox && kvBox.classList.contains('show'));
              var vis = barOpen && !vaultOpen;
                            bar.style.display = vis ? 'flex' : 'none';
                            bar.classList.toggle('show', vis);
            }

        function paintToggle() {
      if (!toggleBtn) return;
      toggleBtn.classList.toggle('on', active);
      toggleBtn.textContent = active ? '\u26A1 Direct' : 'Direct';
      inp.style.display = active ? '' : 'none';
      runBtn.style.display = active ? '' : 'none';
    }

    async function init() {
      mountUi();
      var cached = await dbLoadAll();
      for (var i = 0; i < cached.length; i++) {
        files[cached[i].path] = cached[i].content;
        shas[cached[i].path] = cached[i].sha;
      }
      if (cached.length) rebuildIndex();
      var res = await verifyKeysAndAutoHide(null, true);
      updateBarVisibility();
      if (res && res.allArmed) {
        setTimeout(function () { sync(false); }, 600);
      }
    }

    window.BotRepo = {
      files: files,
      shas: shas,
      sync: sync,
      runLoop: runLoop,
      applyAndPush: applyAndPush,
      isActive: function () { return active; },
      isArmed: function () { return keysArmed; },
      setPrompt: function (txt) { if (inp) inp.value = String(txt || ''); },
            getGeminiKey: function () { return getCfg().geminiKey; },
        getGhToken: function () { return getCfg().token; },
        config: promptConfig,
        openKeyVault: openKeyVault,
        reopenKeyVault: allowOneTimeKeySave,
        verifyKeys: function () { return verifyKeysAndAutoHide(null, false); },
        showUi: function () { barOpen = true; updateBarVisibility(); },
                hideUi: function () { barOpen = false; updateBarVisibility(); },
                toggleUi: function () {
                  mountUi();
                  if (kvBox && kvBox.classList.contains('show')) { barOpen = true; closeKeyVault(false); }
                  else { barOpen = !barOpen; updateBarVisibility(); }
                  return barOpen;
                }
      };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
