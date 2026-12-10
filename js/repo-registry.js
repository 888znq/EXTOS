// js/repo-registry.js - Universal Multi-Repo Registry, IndexedDB Cache, HTML/JS Guard,
// Unified AI Patch Loop, and GitHub Pages / Render Auto-Reload for EXT OS.
(function () {
  'use strict';

  var GH_OWNER = '888znq';
  var LS_REG = 'split-view:repo-registry:v1';
  var LS_ACTIVE = 'split-view:active-repo-target';
  var LS_OVERRIDES = 'split-view:repo-overrides:v1';
  var DB_NAME = 'UniversalRepoCache';
  var DB_VER = 1;
  var STORE_FILES = 'files';
  var STORE_UNDO = 'undo';

  var TOK_SPLIT = '===' + 'SPLIT' + '===';
  var TOK_BLOCK = '===' + 'BLOCK' + '===';
  var TOK_DELETE = '===' + 'DELETE' + '===';
  var TOK_FILE_OPEN = '==== FILE: ';
  var TOK_FILE_CLOSE = ' ====';

  var TEXT_EXT = /\.(js|mjs|cjs|ts|html|htm|css|json|md|txt|yml|yaml|svg)$/i;
  var SKIP_PATH = /(^|\/)(node_modules|\.git|dist|build|backups|pull_backups|_to_delete|\.devpatch)\/|package-lock\.json$/i;
  var PROTECTED_RE = /^(devpatch\.js|supervisor\.js|public\/dev\.html|package-lock\.json|config\.js)$/i;

  var registry = {};
  var overrides = {};
  var repoFiles = {};
  var repoShas = {};
  var promptsByRepo = {};
  var syncingRepo = {};
  var selectedId = '__auto__';
  var SYNC_MIN_GAP_MS = 25000;
  var SYNC_POLL_MS = 90000;
  var lastRegistrySyncAt = 0;
  var lastTokenUsed = '';
  var syncRegPromise = null;
  var initialSyncDone = false;

  var loopState = {
    repoId: '',
    instruction: '',
    tries: 0,
    lastReplySig: '',
    busy: false,
    tagRounds: 0
  };

  function toast(msg, ms) {
    if (typeof window.devToast === 'function') window.devToast(msg, ms || 3000);
    else try { console.log('[UNI-REPO]', msg); } catch (e) {}
  }
  function flash(src, msg, tone, ms) {
    if (typeof window.__extFlashEvent === 'function') window.__extFlashEvent(src, msg, tone, ms);
    else toast(src + ': ' + msg, ms || 3000);
  }
  function ulog(kind, msg) {
    if (typeof window.devLog === 'function') window.devLog(kind, msg);
  }
  function getPanesMap() {
    try { return (typeof panes !== 'undefined' && panes) ? panes : (window.panes || {}); } catch (e) { return {}; }
  }
  function getFocusPaneKey() {
    try { return (typeof focusKey !== 'undefined' && focusKey) ? focusKey : (window.focusKey || ''); } catch (e) { return ''; }
  }
  function getVisiblePaneKeys() {
    try {
      if (typeof visibleKeys === 'function') return visibleKeys();
      if (typeof window.visibleKeys === 'function') return window.visibleKeys();
    } catch (e) {}
    return Object.keys(getPanesMap());
  }

  function fbBase() {
    var cfg = window.SPLIT_FIREBASE_CONFIG || {};
    return String(cfg.databaseURL || '').replace(/\/+$/, '');
  }

  function getGhToken() {
    try {
      return (localStorage.getItem('split-view:bot-gh-token') || localStorage.getItem('split-view:gh-token') || '').trim();
    } catch (e) { return ''; }
  }

  async function fetchCloudGhToken() {
    var base = fbBase();
    if (!base) return '';
    try {
      var res = await fetch(base + '/splitView/keys.json', { cache: 'no-store' });
      if (!res.ok) return '';
      var obj = await res.json();
      var k = (obj && typeof (obj.ghToken || obj.token) === 'string') ? String(obj.ghToken || obj.token).trim() : '';
      if (k) {
        try {
          if (!localStorage.getItem('split-view:bot-gh-token')) localStorage.setItem('split-view:bot-gh-token', k);
        } catch (e2) {}
      }
      return k;
    } catch (e) { return ''; }
  }

  function loadSaved() {
    try {
      var r = JSON.parse(localStorage.getItem(LS_REG) || '{}');
      if (r && typeof r === 'object') registry = r;
    } catch (e) {}
    try {
      var o = JSON.parse(localStorage.getItem(LS_OVERRIDES) || '{}');
      if (o && typeof o === 'object') overrides = o;
    } catch (e2) {}
    try {
      selectedId = (localStorage.getItem(LS_ACTIVE) || '__auto__').trim() || '__auto__';
    } catch (e3) { selectedId = '__auto__'; }
    ensureDefaults();
  }

  function saveRegistry() {
    try { localStorage.setItem(LS_REG, JSON.stringify(registry)); } catch (e) {}
    try { localStorage.setItem(LS_OVERRIDES, JSON.stringify(overrides)); } catch (e2) {}
  }

  function ensureDefaults() {
    if (!registry['888znq/EXTOS']) {
      registry['888znq/EXTOS'] = {
        id: '888znq/EXTOS', owner: GH_OWNER, name: 'EXTOS', branch: 'main',
        kind: 'extos', url: (location && /^https?:/i.test(location.protocol)) ? location.origin : 'https://extos-cloud-888znq.onrender.com',
        private: true, hasContextApi: true
      };
    }
    if (!registry['888znq/DRVBOT']) {
      var drvUrl = 'https://drvbot-bridge-888znq.onrender.com';
      try { drvUrl = (localStorage.getItem('split-view:drvbot-api-base') || drvUrl).trim().replace(/\/+$/, ''); } catch (e) {}
      registry['888znq/DRVBOT'] = {
        id: '888znq/DRVBOT', owner: GH_OWNER, name: 'DRVBOT', branch: 'main',
        kind: 'render', url: drvUrl, private: true, hasContextApi: true
      };
    }
  }

  function normUrl(u) {
    var s = String(u || '').trim();
    if (!s) return '';
    if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
    return s.replace(/\/+$/, '');
  }

  function pagesUrlFor(owner, name) {
    var host = owner.toLowerCase() + '.github.io';
    if (name.toLowerCase() === host) return 'https://' + host;
    return 'https://' + host + '/' + encodeURIComponent(name);
  }

  function classifyRepo(raw) {
    if (!raw || !raw.name) return null;
    var owner = (raw.owner && raw.owner.login) || GH_OWNER;
    var name = String(raw.name);
    var full = owner + '/' + name;
    var ov = overrides[full] || {};
    var up = name.toUpperCase();
    var home = normUrl(ov.renderUrl || raw.homepage || '');
    var kind = ov.kind || 'repo';
    var url = '';

    if (up === 'EXTOS') {
      kind = 'extos';
      url = (location && /^https?:/i.test(location.protocol)) ? location.origin : (home || 'https://extos-cloud-888znq.onrender.com');
    } else if (up === 'DRVBOT') {
      kind = 'render';
      url = home || 'https://drvbot-bridge-888znq.onrender.com';
    } else if (home && /onrender\.com/i.test(home)) {
      kind = 'render';
      url = home;
    } else if (raw.has_pages) {
      kind = 'gh-pages';
      url = pagesUrlFor(owner, name);
    } else if (home) {
      kind = 'web';
      url = home;
    }

    var prev = registry[full] || {};
    return {
      id: full,
      owner: owner,
      name: name,
      branch: ov.branch || raw.default_branch || prev.branch || 'main',
      kind: kind,
      url: url || prev.url || '',
      private: !!raw.private,
      hasPages: !!raw.has_pages,
      hasContextApi: prev.hasContextApi === true || up === 'EXTOS' || up === 'DRVBOT',
      updatedAt: raw.pushed_at || raw.updated_at || prev.updatedAt || ''
    };
  }

  function ingestGithubRepos(list, pruneMissing) {
    if (!Array.isArray(list)) return;
    var prevIds = Object.keys(registry);
    var seenIds = {};
    var addedNames = [];
    list.forEach(function (r) {
      var rec = classifyRepo(r);
      if (!rec) return;
      seenIds[rec.id] = true;
      if (!registry[rec.id]) addedNames.push(rec.name);
      registry[rec.id] = rec;
    });
    if (pruneMissing && list.length > 0) {
      Object.keys(registry).forEach(function (id) {
        if (id === '888znq/EXTOS' || id === '888znq/DRVBOT') return;
        if (seenIds[id] || overrides[id]) return;
        delete registry[id];
      });
    }
    ensureDefaults();
    saveRegistry();
    refreshAllTargetSelects();
    if (initialSyncDone && prevIds.length > 0 && addedNames.length > 0) {
      toast('\u2728 Synced new repo(s): ' + addedNames.slice(0, 3).join(', ') + (addedNames.length > 3 ? ' +' + (addedNames.length - 3) : ''), 3200);
    }
    initialSyncDone = true;
  }

  async function loadOverridesFromFirebase() {
    var base = fbBase();
    if (!base) return;
    try {
      var r = await fetch(base + '/splitView/repos.json', { cache: 'no-store' });
      if (!r.ok) return;
      var data = await r.json();
      if (!data || typeof data !== 'object') return;
      Object.keys(data).forEach(function (k) {
        var normK = k.replace(/~/g, '/');
        if (data[k] && typeof data[k] === 'object') {
          overrides[normK] = Object.assign({}, overrides[normK] || {}, data[k]);
          if (registry[normK]) {
            if (data[k].renderUrl) { registry[normK].url = normUrl(data[k].renderUrl); registry[normK].kind = 'render'; }
            if (data[k].branch) registry[normK].branch = data[k].branch;
          } else if (/^[\w.-]+\/[\w.-]+$/.test(normK)) {
            var parts = normK.split('/');
            var synth = classifyRepo({
              owner: { login: parts[0] },
              name: parts[1],
              default_branch: data[k].branch || 'main',
              homepage: data[k].renderUrl || data[k].url || '',
              has_pages: !!data[k].hasPages,
              private: !!data[k].private
            });
            if (synth) registry[synth.id] = synth;
          }
        }
      });
      saveRegistry();
      refreshAllTargetSelects();
    } catch (e) {}
  }

  async function saveOverrideToFirebase(repoId, patch) {
    overrides[repoId] = Object.assign({}, overrides[repoId] || {}, patch || {});
    if (registry[repoId]) {
      if (patch.renderUrl) { registry[repoId].url = normUrl(patch.renderUrl); registry[repoId].kind = 'render'; }
      if (patch.branch) registry[repoId].branch = patch.branch;
    }
    saveRegistry();
    refreshAllTargetSelects();
    var base = fbBase();
    if (!base) return;
    try {
      var key = repoId.replace(/\//g, '~');
      await fetch(base + '/splitView/repos/' + encodeURIComponent(key) + '.json', {
        method: 'PUT',
        body: JSON.stringify(overrides[repoId]),
        cache: 'no-store'
      });
    } catch (e) {}
  }

  async function syncRegistry(force) {
    if (syncRegPromise) return syncRegPromise;
    var curTok = getGhToken();
    var tokenChanged = curTok !== lastTokenUsed;
    if (!force && !tokenChanged && lastRegistrySyncAt && (Date.now() - lastRegistrySyncAt < SYNC_MIN_GAP_MS)) {
      return listRepos();
    }
    syncRegPromise = (async function () {
      await loadOverridesFromFirebase();
      var tok = getGhToken();
      if (!tok) tok = await fetchCloudGhToken();
      var usedAuth = !!tok;
      var all = [];
      try {
        for (var page = 1; page <= 5; page++) {
          var url = tok
            ? ('https://api.github.com/user/repos?per_page=100&affiliation=owner,collaborator,organization_member&sort=updated&page=' + page)
            : ('https://api.github.com/users/' + GH_OWNER + '/repos?per_page=100&sort=updated&page=' + page);
          var hdr = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
          if (tok) hdr.Authorization = 'Bearer ' + tok;
          var res = await fetch(url, { headers: hdr, cache: 'no-store' });
          if (!res.ok && tok && (res.status === 401 || res.status === 403)) {
            tok = '';
            usedAuth = false;
            res = await fetch('https://api.github.com/users/' + GH_OWNER + '/repos?per_page=100&sort=updated&page=' + page, {
              headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
              cache: 'no-store'
            });
          }
          if (!res.ok) break;
          var list = await res.json();
          if (!Array.isArray(list)) break;
          all = all.concat(list);
          if (list.length < 100) break;
        }
        lastRegistrySyncAt = Date.now();
        lastTokenUsed = tok;
        if (all.length) {
          ingestGithubRepos(all, usedAuth);
          ulog('SYNC', 'UniversalRepo discovered ' + Object.keys(registry).length + ' repo(s)');
          if (force) toast('\u21BB Synced ' + Object.keys(registry).length + ' repo(s)', 2200);
        } else if (force) {
          refreshAllTargetSelects();
          toast('\u21BB Repo list up to date (' + Object.keys(registry).length + ')', 2000);
        }
      } catch (e) {
        if (force) toast('\u26A0 Repo discovery offline', 2500);
      }
      return listRepos();
    })();
    try {
      return await syncRegPromise;
    } finally {
      syncRegPromise = null;
    }
  }

  function listRepos() {
    ensureDefaults();
    return Object.keys(registry).map(function (k) { return registry[k]; }).sort(function (a, b) {
      function prio(x) {
        if (x.name.toUpperCase() === 'EXTOS') return 0;
        if (x.name.toUpperCase() === 'DRVBOT') return 1;
        if (x.kind === 'render') return 2;
        if (x.kind === 'gh-pages') return 3;
        if (x.name.toUpperCase() === 'THN') return 9;
        return 4;
      }
      return prio(a) - prio(b) || a.name.localeCompare(b.name);
    });
  }

  function matchUrlToRepo(urlStr) {
    if (!urlStr) return null;
    var u;
    try { u = new URL(urlStr); } catch (e) { return null; }
    var host = u.hostname.toLowerCase();
    var pathLow = u.pathname.replace(/\/+$/, '').toLowerCase();
    var list = listRepos();

    if (host === GH_OWNER.toLowerCase() + '.github.io') {
      var seg = pathLow.replace(/^\/+/, '').split('/')[0] || '';
      for (var i = 0; i < list.length; i++) {
        if (seg && list[i].name.toLowerCase() === seg) return list[i];
      }
      for (var j = 0; j < list.length; j++) {
        if (list[j].name.toLowerCase() === host) return list[j];
      }
    }

    for (var k = 0; k < list.length; k++) {
      if (!list[k].url) continue;
      try {
        var ru = new URL(list[k].url);
        if (ru.hostname.toLowerCase() === host) {
          var rPath = ru.pathname.replace(/\/+$/, '').toLowerCase();
          if (!rPath || pathLow === rPath || pathLow.indexOf(rPath + '/') === 0) return list[k];
        }
      } catch (e2) {}
    }
    return null;
  }

  function detectRepoFromPanes() {
    var aiRe = /^https:\/\/(?:gemini\.google\.com|chatgpt\.com|claude\.ai|aistudio\.google\.com|chat\.deepseek\.com|grok\.com)\b/i;
    var srcs = [];
    try {
      var fk = getFocusPaneKey();
      var ps = getPanesMap();
      var vis = getVisiblePaneKeys();
      if (fk && ps[fk] && ps[fk].view) {
        var fs = ps[fk].view.getAttribute('src') || ps[fk].view.src || '';
        if (fs && !aiRe.test(fs)) srcs.push(fs);
      }
      vis.forEach(function (k) {
        if (k === fk || !ps[k] || !ps[k].view) return;
        var s = ps[k].view.getAttribute('src') || ps[k].view.src || '';
        if (s && !aiRe.test(s)) srcs.push(s);
      });
    } catch (e) {}

    for (var i = 0; i < srcs.length; i++) {
      var hit = matchUrlToRepo(srcs[i]);
      if (hit) return hit;
    }
    return registry['888znq/EXTOS'];
  }

  function resolveTarget(explicitKey) {
    ensureDefaults();
    var k = String(explicitKey || '').trim();
    if (k === '__drvbot__') return registry['888znq/DRVBOT'];
    if (k === '888znq/EXTOS' || k === 'EXTOS') return registry['888znq/EXTOS'];
    if (k && registry[k]) return registry[k];
    if (k) {
      var byName = listRepos().find(function (r) { return r.name.toLowerCase() === k.toLowerCase(); });
      if (byName) return byName;
    }
    if (selectedId && selectedId !== '__auto__' && registry[selectedId]) return registry[selectedId];
    return detectRepoFromPanes() || registry['888znq/EXTOS'];
  }

  function openRepoInPane(rec) {
    if (!rec || !rec.url || rec.kind === 'extos') return false;
    var aiRe = /^https:\/\/(?:gemini\.google\.com|chatgpt\.com|claude\.ai|aistudio\.google\.com|chat\.deepseek\.com|grok\.com)\b/i;
    var ps = getPanesMap();
    var vis = getVisiblePaneKeys();
    var fk = getFocusPaneKey();

    function isAiPane(k) {
      if (window.__aiPaneKey && k === window.__aiPaneKey) return true;
      var p = ps[k];
      var src = (p && p.view) ? (p.view.getAttribute('src') || p.view.src || '') : '';
      return aiRe.test(src);
    }

    // If a visible pane is already showing this repo, just focus it
    for (var i = 0; i < vis.length; i++) {
      var k0 = vis[i];
      var p0 = ps[k0];
      if (!p0 || !p0.view) continue;
      var s0 = p0.view.getAttribute('src') || p0.view.src || '';
      var hit0 = matchUrlToRepo(s0);
      if (hit0 && hit0.id === rec.id) {
        try { if (typeof setFocus === 'function') setFocus(k0); } catch (e) {}
        return true;
      }
    }

    // Pick focused non-AI pane, else first visible non-AI pane
    var targetKey = (fk && vis.indexOf(fk) >= 0 && !isAiPane(fk)) ? fk : '';
    if (!targetKey) {
      for (var j = 0; j < vis.length; j++) {
        if (ps[vis[j]] && ps[vis[j]].view && !isAiPane(vis[j])) {
          targetKey = vis[j];
          break;
        }
      }
    }
    if (!targetKey || !ps[targetKey] || !ps[targetKey].view) return false;

    var targetPane = ps[targetKey];
    var targetUrl = rec.kind === 'gh-pages' ? (rec.url.replace(/\/+$/, '') + '/') : rec.url;

    // Prefer native loadSite() if this repo exists in state.sites so chrome + navUrl stay synced
    var matchedSite = null;
    try {
      if (typeof state !== 'undefined' && state && Array.isArray(state.sites)) {
        matchedSite = state.sites.find(function (s) {
          var h = matchUrlToRepo(s && s.url);
          return h && h.id === rec.id;
        }) || null;
      }
    } catch (e) {}

    try {
      if (matchedSite && typeof loadSite === 'function') {
        loadSite(targetPane, matchedSite);
      } else {
        targetPane.view.src = targetUrl;
        var navIn = document.getElementById('navUrl');
        if (navIn) navIn.value = targetUrl;
      }
      if (typeof setFocus === 'function') setFocus(targetKey);
      return true;
    } catch (e) {
      return false;
    }
  }

  function setSelectedId(id) {
    var next = String(id || '__auto__').trim() || '__auto__';
    if (next !== '__auto__' && !registry[next]) {
      var byName = listRepos().find(function (r) { return r.name.toLowerCase() === next.toLowerCase(); });
      next = byName ? byName.id : '__auto__';
    }
    selectedId = next;
    try { localStorage.setItem(LS_ACTIVE, selectedId); } catch (e) {}
    refreshAllTargetSelects();
    var resolved = resolveTarget(selectedId);
    if (next !== '__auto__' && resolved && resolved.kind !== 'extos' && resolved.url) {
      openRepoInPane(resolved);
    }
    if (resolved && resolved.kind !== 'extos') {
      syncRepo(resolved.id, false).catch(function () {});
    }
    return selectedId;
  }

  function getTargetOptions() {
    var autoHit = detectRepoFromPanes();
    var opts = [{
      id: '__auto__',
      label: 'AUTO (' + (autoHit ? autoHit.name : 'EXTOS') + ')',
      short: autoHit ? autoHit.name.slice(0, 6).toUpperCase() : 'AUTO',
      kind: autoHit ? autoHit.kind : 'extos'
    }];
    listRepos().forEach(function (r) {
      var tag = r.kind === 'gh-pages' ? ' [Pages]'
        : (r.kind === 'render' ? ' [Render]'
        : (r.kind === 'extos' ? ' [OS]'
        : (r.kind === 'web' ? ' [Web]' : '')));
      opts.push({
        id: r.id,
        label: r.name + tag,
        short: r.name.slice(0, 6).toUpperCase(),
        kind: r.kind
      });
    });
    opts.push({
      id: '__sync_repos__',
      label: '\u21BB Sync GitHub Repos',
      short: 'SYNC',
      kind: 'action'
    });
    return opts;
  }

  function openDb() {
    return new Promise(function (resolve) {
      try {
        var req = indexedDB.open(DB_NAME, DB_VER);
        req.onupgradeneeded = function (e) {
          var db = e.target.result;
          if (!db.objectStoreNames.contains(STORE_FILES)) {
            var st = db.createObjectStore(STORE_FILES, { keyPath: 'id' });
            st.createIndex('by_repo', 'repo', { unique: false });
          }
          if (!db.objectStoreNames.contains(STORE_UNDO)) {
            db.createObjectStore(STORE_UNDO, { keyPath: 'repo' });
          }
        };
        req.onsuccess = function (e) { resolve(e.target.result); };
        req.onerror = function () { resolve(null); };
      } catch (e) { resolve(null); }
    });
  }

  async function dbLoadRepo(repoId) {
    var db = await openDb();
    if (!db) return [];
    return new Promise(function (resolve) {
      try {
        var tx = db.transaction(STORE_FILES, 'readonly');
        var req = tx.objectStore(STORE_FILES).index('by_repo').getAll(repoId);
        req.onsuccess = function () { db.close(); resolve(req.result || []); };
        req.onerror = function () { db.close(); resolve([]); };
      } catch (e) { db.close(); resolve([]); }
    });
  }

  async function dbPutFile(repoId, path, sha, content) {
    var db = await openDb();
    if (!db) return;
    return new Promise(function (resolve) {
      var tx = db.transaction(STORE_FILES, 'readwrite');
      tx.objectStore(STORE_FILES).put({ id: repoId + '::' + path, repo: repoId, path: path, sha: sha, content: content });
      tx.oncomplete = tx.onerror = function () { db.close(); resolve(); };
    });
  }

  async function dbDelFile(repoId, path) {
    var db = await openDb();
    if (!db) return;
    return new Promise(function (resolve) {
      var tx = db.transaction(STORE_FILES, 'readwrite');
      tx.objectStore(STORE_FILES).delete(repoId + '::' + path);
      tx.oncomplete = tx.onerror = function () { db.close(); resolve(); };
    });
  }

  async function pushUndoSnapshot(repoId, label, beforeMap, afterMap) {
    var db = await openDb();
    if (!db) return;
    var cur = await new Promise(function (resolve) {
      var tx = db.transaction(STORE_UNDO, 'readonly');
      var q = tx.objectStore(STORE_UNDO).get(repoId);
      q.onsuccess = function () { resolve((q.result && q.result.stack) || []); };
      q.onerror = function () { resolve([]); };
    });
    cur.push({ t: Date.now(), label: label, before: beforeMap, after: afterMap });
    if (cur.length > 10) cur.shift();
    await new Promise(function (resolve) {
      var tx = db.transaction(STORE_UNDO, 'readwrite');
      tx.objectStore(STORE_UNDO).put({ repo: repoId, stack: cur });
      tx.oncomplete = tx.onerror = function () { db.close(); resolve(); };
    });
  }

  function b64ToUtf8(b64) {
    var bin = atob(String(b64 || '').replace(/\s+/g, ''));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8').decode(bytes);
  }

  async function ghFetch(apiPath, opts) {
    var tok = getGhToken();
    if (!tok) throw new Error('Missing GitHub token - click key button to save it.');
    var o = opts || {};
    var headers = Object.assign({
      Accept: 'application/vnd.github+json',
      Authorization: 'Bearer ' + tok,
      'X-GitHub-Api-Version': '2022-11-28'
    }, o.headers || {});
    var res = await fetch('https://api.github.com' + apiPath, Object.assign({}, o, { headers: headers, cache: 'no-store' }));
    var data = null;
    try { data = await res.json(); } catch (e) {}
    if (!res.ok) throw new Error((data && data.message) ? ('GitHub ' + res.status + ': ' + data.message) : ('GitHub HTTP ' + res.status));
    return data;
  }

  async function ensureRepoLoaded(repoId) {
    if (!repoFiles[repoId]) {
      repoFiles[repoId] = {};
      repoShas[repoId] = {};
      var rows = await dbLoadRepo(repoId);
      rows.forEach(function (r) {
        repoFiles[repoId][r.path] = r.content;
        repoShas[repoId][r.path] = r.sha;
      });
    }
    return repoFiles[repoId];
  }

  async function syncRepo(repoId, showFlash) {
    var rec = resolveTarget(repoId);
    if (!rec) throw new Error('Unknown repo: ' + repoId);
    if (syncingRepo[rec.id]) return repoFiles[rec.id] || {};
    syncingRepo[rec.id] = true;
    try {
      await ensureRepoLoaded(rec.id);
      if (showFlash) flash(rec.name, 'Syncing latest files from GitHub...', 'info', 1800);
      var treeData = await ghFetch('/repos/' + rec.id + '/git/trees/' + encodeURIComponent(rec.branch) + '?recursive=1');
      var tree = (treeData && Array.isArray(treeData.tree)) ? treeData.tree : [];
      var wanted = {};
      var toFetch = [];
      for (var i = 0; i < tree.length; i++) {
        var it = tree[i];
        if (!it || it.type !== 'blob' || !it.path || !it.sha) continue;
        if (SKIP_PATH.test(it.path) || !TEXT_EXT.test(it.path)) continue;
        if (typeof it.size === 'number' && it.size > 600000) continue;
        wanted[it.path] = it.sha;
        if (repoShas[rec.id][it.path] !== it.sha || typeof repoFiles[rec.id][it.path] !== 'string') {
          toFetch.push(it);
        }
      }
      var curPaths = Object.keys(repoFiles[rec.id]);
      for (var j = 0; j < curPaths.length; j++) {
        if (!wanted[curPaths[j]]) {
          delete repoFiles[rec.id][curPaths[j]];
          delete repoShas[rec.id][curPaths[j]];
          await dbDelFile(rec.id, curPaths[j]);
        }
      }
      for (var k = 0; k < toFetch.length; k += 6) {
        var chunk = toFetch.slice(k, k + 6);
        await Promise.all(chunk.map(async function (b) {
          var blob = await ghFetch('/repos/' + rec.id + '/git/blobs/' + b.sha);
          var text = b64ToUtf8(blob.content || '').replace(/\r\n/g, '\n');
          repoFiles[rec.id][b.path] = text;
          repoShas[rec.id][b.path] = b.sha;
          await dbPutFile(rec.id, b.path, b.sha, text);
        }));
      }
      if (showFlash) {
        flash(rec.name, Object.keys(repoFiles[rec.id]).length + ' files ready (' + toFetch.length + ' updated)', 'ok', 1800);
      }
      return repoFiles[rec.id];
    } finally {
      syncingRepo[rec.id] = false;
    }
  }

  function extractSymbols(path, text) {
    var out = [];
    var lines = String(text || '').split('\n');
    var isHtml = /\.html?$/i.test(path);
    var isCss = /\.css$/i.test(path);
    for (var i = 0; i < lines.length && out.length < 18; i++) {
      var ln = lines[i];
      var m = null;
      if (isHtml) {
        m = /\bid=["']([A-Za-z][\w-]{1,40})["']/i.exec(ln) || /^\s*(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/.exec(ln);
        if (m) { var h = (/\bid=/.test(m[0]) ? '#' : '') + m[1]; if (out.indexOf(h) < 0) out.push(h); }
      } else if (isCss) {
        m = /^([#.][A-Za-z][\w-]{1,40})\b/.exec(ln.trim());
        if (m && out.indexOf(m[1]) < 0) out.push(m[1]);
      } else {
        m = /^\s{0,6}(?:export\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/.exec(ln)
          || /^\s{0,6}class\s+([A-Za-z_$][\w$]*)/.exec(ln)
          || /^(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?(?:\([^)]*\)\s*=>|function)/.exec(ln);
        if (m && out.indexOf(m[1]) < 0) out.push(m[1]);
      }
    }
    return out;
  }

  async function getRepoAtlas(repoId, forceRefresh) {
    var rec = resolveTarget(repoId);
    if (!rec) return null;

    if (rec.kind === 'render' && rec.url && rec.hasContextApi !== false) {
      try {
        var ctl = new AbortController();
        var t = setTimeout(function () { ctl.abort(); }, 6000);
        var r = await fetch(rec.url + '/api/context-atlas' + (forceRefresh ? '?refresh=1' : ''), { cache: 'no-store', signal: ctl.signal });
        clearTimeout(t);
        if (r.ok) {
          var d = await r.json();
          if (d && d.ok && d.atlas) {
            rec.hasContextApi = true;
            return d;
          }
        } else if (r.status === 404) {
          rec.hasContextApi = false;
        }
      } catch (e) {}
    }

    var ws = await syncRepo(rec.id, false);
    var paths = Object.keys(ws).filter(function (p) { return !PROTECTED_RE.test(p); }).sort();
    var regSummary = listRepos().map(function (x) { return x.name + '(' + x.kind + ')'; }).join(', ');
    var lines = [
      '=== UNIVERSAL REPO STATIC ATLAS ===',
      'ACTIVE_REPO: ' + rec.name + ' (' + rec.id + ', kind=' + rec.kind + (rec.url ? ', url=' + rec.url : '') + ')',
      'ALL_REGISTERED_REPOS: ' + regSummary,
      '',
      '## REPO: ' + rec.name
    ];
    var fileCards = [];
    paths.forEach(function (p) {
      var txt = String(ws[p] || '');
      var bytes = txt.length;
      var lc = txt.split('\n').length;
      var syms = extractSymbols(p, txt);
      var hint = bytes > 10240 ? 'SLICE' : 'FULL';
      lines.push('[' + rec.name + '] ' + p + ' | ' + (bytes / 1024).toFixed(1) + 'KB (' + lc + 'L, ' + hint + ') | ' + rec.kind.toUpperCase() + (syms.length ? ' | syms: ' + syms.join(', ') : ''));
      fileCards.push({ repo: rec.name, path: p, bytes: bytes, lines: lc, mirrorStatus: 'UNIQUE', role: rec.kind, symbols: syms });
    });
    var atlasStr = lines.join('\n');
    return {
      ok: true,
      universal: true,
      selfRepo: rec.name,
      repoId: rec.id,
      fileCount: fileCards.length,
      atlasHash: 'uni-' + rec.id + '-' + paths.length + '-' + atlasStr.length,
      estimatedTokens: Math.ceil(atlasStr.length / 3.8),
      atlas: atlasStr,
      files: fileCards,
      contracts: { http: {}, msg: {}, dom: {}, state: {} }
    };
  }

  function resolveTag(tag, allPaths) {
    var raw = String(tag || '').replace(/^@/, '').replace(/[.,;:!?)\]`'"]+$/, '').replace(/\\/g, '/').replace(/^\.?\//, '');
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

  function selectFiles(repoId, instruction) {
    var ws = repoFiles[repoId] || {};
    var allPaths = Object.keys(ws).filter(function (p) { return !PROTECTED_RE.test(p); }).sort();
    if (!allPaths.length) return [];

    var totalAll = allPaths.reduce(function (s, p) { return s + String(ws[p] || '').length; }, 0);
    if (totalAll <= 55000 && allPaths.length <= 6) return allPaths;

    var text = String(instruction || '').trim();
    var tags = (text.match(/@[\w./$-]+/g) || []).map(function (t) { return t.slice(1).replace(/[.,;:!?)]+$/, ''); });
    if (tags.some(function (t) { var lo = t.toLowerCase(); return lo === 'all' || lo === 'auto'; })) return allPaths;

    var explicit = [];
    function addEx(f) { if (f && ws[f] != null && explicit.indexOf(f) < 0) explicit.push(f); }
    tags.forEach(function (t) { resolveTag(t, allPaths).forEach(addEx); });
    var loText = text.toLowerCase();
    allPaths.forEach(function (f) {
      var base = f.split('/').pop().toLowerCase();
      if (loText.indexOf(f.toLowerCase()) >= 0 || loText.indexOf(base) >= 0) addEx(f);
    });
    if (explicit.length && !text.replace(/@[\w./$-]+/g, ' ').trim()) return explicit.sort();

    var scores = {};
    allPaths.forEach(function (f) { scores[f] = 0; });
    explicit.forEach(function (f) { scores[f] += 100; });

    var toks = (text.match(/(?:\/[a-z][\w-]*|[#.][A-Za-z_][\w-]*|\b[A-Za-z_][\w$]{3,}\b)/g) || []).slice(0, 24);
    allPaths.forEach(function (f) {
      var body = String(ws[f] || ''), bodyLo = body.toLowerCase(), fLo = f.toLowerCase();
      toks.forEach(function (tk) {
        var tLo = tk.toLowerCase();
        if (fLo.indexOf(tLo) >= 0) scores[f] += 15;
        if (body.indexOf(tk) >= 0) scores[f] += 10;
        else if (bodyLo.indexOf(tLo) >= 0) scores[f] += 4;
      });
    });

    var MAX_CHARS = 85000;
    var MAX_FILES = 4;
    var picked = explicit.slice();
    var totalChars = picked.reduce(function (s, f) { return s + String(ws[f] || '').length; }, 0);
    var ranked = allPaths.filter(function (f) { return picked.indexOf(f) < 0 && scores[f] > 0; })
      .sort(function (a, b) { return scores[b] - scores[a] || (ws[a].length - ws[b].length); });
    for (var i = 0; i < ranked.length && picked.length < MAX_FILES; i++) {
      var fp = ranked[i], len = String(ws[fp] || '').length;
      if (picked.length > 0 && totalChars + len > MAX_CHARS) continue;
      picked.push(fp); totalChars += len;
    }
    if (!picked.length) {
      var defaults = ['index.html', 'server.js', 'app.js', 'public/index.html', 'src/http-routes.js'];
      defaults.forEach(function (d) {
        if (d in ws && picked.length < MAX_FILES && picked.indexOf(d) < 0 && totalChars + ws[d].length <= MAX_CHARS) {
          picked.push(d); totalChars += ws[d].length;
        }
      });
    }
    return (picked.length ? picked : allPaths.slice(0, MAX_FILES)).sort();
  }

  function buildPrompt(repoId, instruction, explicitPaths) {
    var rec = resolveTarget(repoId);
    var ws = repoFiles[rec.id] || {};
    var allPaths = Object.keys(ws).filter(function (p) { return !PROTECTED_RE.test(p); }).sort();
    var sel = (Array.isArray(explicitPaths) && explicitPaths.length) ? explicitPaths.slice().sort() : selectFiles(rec.id, instruction);
    var blocks = sel.map(function (fp) {
      return TOK_FILE_OPEN + fp + TOK_FILE_CLOSE + '\n' + String(ws[fp] || '');
    });
    var rest = allPaths.filter(function (fp) { return sel.indexOf(fp) < 0; });
    var restNote = rest.length
      ? '\n\nOTHER FILES IN ' + rec.id + ' (not attached - if needed, reply with ONLY @filepath and NO patch):\n' + rest.map(function (f) { return '@' + f; }).join(' ')
      : '';
    return (
      'DIRECT MODULAR FILE MODE (Target Repo: ' + rec.id + ' | Type: ' + rec.kind + ' - NO INDEXING, NO @parts)\n' +
      'The relevant files are attached in full below. Output ONLY ONE fenced code block containing exact Find-and-Replace blocks:\n' +
      TOK_FILE_OPEN + '<path>' + TOK_FILE_CLOSE + '\n<OLD exact context>\n' + TOK_SPLIT + '\n<NEW replacement>\n' +
      'Separate multiple blocks with ' + TOK_BLOCK + ' on its own line. For a new file, leave OLD empty. To delete a file, leave OLD empty and put ' + TOK_DELETE + ' after ' + TOK_SPLIT + '.\n\n' +
      'REQUEST: ' + instruction + '\n\n' +
      blocks.join('\n\n') + restNote +
      '\n\nIMPORTANT: Immediately after the closing triple-backtick fence of your patch, output only the single line ===END_PATCH=== so the patch applies immediately.'
    );
  }

  function stripFences(text) {
    var lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
    var fenced = [], cur = null;
    for (var i = 0; i < lines.length; i++) {
      var t = lines[i].trim();
      if (cur === null) { if (/^```/.test(t)) cur = []; continue; }
      if (t === '```') { fenced.push(cur.join('\n')); cur = null; continue; }
      cur.push(lines[i]);
    }
    if (cur && cur.length) fenced.push(cur.join('\n'));
    var hits = fenced.filter(function (f) { return f.indexOf(TOK_SPLIT) >= 0; });
    if (hits.length) return hits.join('\n' + TOK_BLOCK + '\n');
    return String(text || '').replace(/\r\n/g, '\n').replace(/^```[\w-]*\n?/gm, '').replace(/^```$/gm, '');
  }

  function parsePatch(text) {
    var clean = stripFences(text);
    var units = clean.split(/={3,}\s*BLOCK[^=\n]*={3,}/i);
    var fileRe = /^[ \t]*={2,}\s*FILE:\s*(.+?)\s*={2,}[ \t]*\n?/im;
    var splitRe = /^[ \t]*={3,}\s*SPLIT\s*={3,}[ \t]*\n?/im;
    var out = [];
    for (var i = 0; i < units.length; i++) {
      var b = units[i].trim();
      if (!b) continue;
      var fm = fileRe.exec(b);
      if (!fm) continue;
      var fp = fm[1].trim().replace(/\\/g, '/').replace(/^\.?\//, '');
      var rest = b.slice(fm.index + fm[0].length);
      var sm = splitRe.exec(rest);
      if (!sm) continue;
      out.push({
        path: fp,
        oldStr: rest.slice(0, sm.index).replace(/^\n+|\n+$/g, ''),
        newStr: rest.slice(sm.index + sm[0].length).replace(/^\n+|\n+$/g, '')
      });
    }
    return out;
  }

  function checkJsSyntax(fp, code) {
    try {
      new Function(code);
      return;
    } catch (e) {
      if (e instanceof SyntaxError) throw new Error(fp + ': ' + e.message);
      if (typeof window.devBracketScan === 'function') {
        var sb = window.devBracketScan(code);
        if (sb) throw new Error(fp + ': ' + sb);
      }
    }
  }

  function validateFile(fp, code, prevCode) {
    if (code == null) return;
    if (/\.json$/i.test(fp)) {
      JSON.parse(code);
      return;
    }
    if (/\.(js|mjs|cjs)$/i.test(fp)) {
      checkJsSyntax(fp, code);
      return;
    }
    if (/\.html?$/i.test(fp)) {
      var noComments = String(code).replace(/<!--[\s\S]*?-->/g, '');
      var noScripts = noComments.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
      if (/<script\b/i.test(noScripts)) throw new Error(fp + ' has an unclosed <script> tag');
      if (/<\/script>/i.test(noScripts)) throw new Error(fp + ' has an unexpected </script> tag');
      var noStyles = noScripts.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '');
      if (/<style\b/i.test(noStyles)) throw new Error(fp + ' has an unclosed <style> tag');
      if (/<\/style>/i.test(noStyles)) throw new Error(fp + ' has an unexpected </style> tag');
      if (prevCode && /<\/html>/i.test(prevCode) && !/<\/html>/i.test(code)) {
        throw new Error(fp + ' lost its closing </html> tag');
      }
      var re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi, m;
      while ((m = re.exec(code))) {
        var attrs = m[1] || '';
        if (/\bsrc\s*=/i.test(attrs)) continue;
        var ty = (/\btype\s*=\s*["']?([^"'\s>]*)/i.exec(attrs) || [0, ''])[1].toLowerCase();
        if (ty && ty !== 'text/javascript' && ty !== 'application/javascript' && ty !== 'module') continue;
        checkJsSyntax(fp + ' <script>', m[2]);
      }
    }
  }

  function replaceUnique(cur, oldStr, newStr, fp) {
    var pos = cur.indexOf(oldStr);
    if (pos >= 0) {
      if (cur.indexOf(oldStr, pos + 1) >= 0) throw new Error('Ambiguous match in ' + fp);
      return cur.slice(0, pos) + newStr + cur.slice(pos + oldStr.length);
    }
    if (oldStr.length <= 4500) {
      var esc = oldStr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
      var matches = Array.from(cur.matchAll(new RegExp(esc, 'g')));
      if (matches.length === 1) {
        return cur.slice(0, matches[0].index) + newStr + cur.slice(matches[0].index + matches[0][0].length);
      }
      if (matches.length > 1) throw new Error('Ambiguous match in ' + fp);
    }
    throw new Error('Chunk not found in ' + fp);
  }

  function reloadPanesForRepo(rec) {
    if (!rec || !rec.url) return;
    try {
      var ps = getPanesMap();
      var keys = getVisiblePaneKeys();
      var count = 0;
      keys.forEach(function (k) {
        var p = ps[k];
        if (!p || !p.view) return;
        var src = p.view.getAttribute('src') || p.view.src || '';
        var hit = matchUrlToRepo(src);
        if (hit && hit.id === rec.id) {
          var clean = src.replace(/([?&])_cb=\d+(&|$)/, function (_, pre, post) { return post ? pre : ''; }).replace(/[?&]$/, '');
          p.view.src = clean + (clean.indexOf('?') >= 0 ? '&' : '?') + '_cb=' + Date.now();
          count++;
        }
      });
      if (count) flash(rec.name, 'Reloaded ' + count + ' live pane(s)', 'ok', 2200);
    } catch (e) {}
  }

  async function watchPagesBuildAndReload(rec, pushedSha) {
    var start = Date.now();
    var timer = setInterval(async function () {
      if (Date.now() - start > 100000) { clearInterval(timer); reloadPanesForRepo(rec); return; }
      try {
        var b = await ghFetch('/repos/' + rec.id + '/pages/builds/latest');
        if (b && b.commit === pushedSha && b.status === 'built') {
          clearInterval(timer);
          flash(rec.name, 'GitHub Pages LIVE (' + pushedSha.slice(0, 7) + ') - reloading pane', 'ok', 3200);
          reloadPanesForRepo(rec);
        } else if (b && b.commit === pushedSha && b.status === 'errored') {
          clearInterval(timer);
          flash(rec.name, 'GitHub Pages build errored - check Actions/Pages', 'err', 4500);
        }
      } catch (e) {
        if (/403|404/.test(String(e && e.message))) {
          clearInterval(timer);
          setTimeout(function () { reloadPanesForRepo(rec); }, 20000);
        }
      }
    }, 4500);
  }

  async function applyAndPush(repoId, replyText) {
    var rec = resolveTarget(repoId);
    if (!rec) return false;
    var ws = await ensureRepoLoaded(rec.id);
    var staged = {};
    var beforeMap = {};
    loopState.busy = true;
    try {
      var blocks = parsePatch(replyText);
      if (!blocks.length) throw new Error('No valid ===SPLIT=== patch blocks found.');
      flash(rec.name, 'Validating ' + blocks.length + ' patch block(s)...', 'warn', 6000);

      for (var i = 0; i < blocks.length; i++) {
        var b = blocks[i];
        if (!b.path || b.path.indexOf('..') >= 0 || PROTECTED_RE.test(b.path)) {
          throw new Error('Protected or invalid path: ' + b.path);
        }
        var cur = (b.path in staged) ? staged[b.path] : (ws[b.path] || '');
        if (!(b.path in beforeMap)) beforeMap[b.path] = (b.path in ws) ? ws[b.path] : null;
        if (!b.oldStr.trim()) {
          if (b.newStr.trim() === TOK_DELETE) staged[b.path] = null;
          else staged[b.path] = b.newStr.replace(/\s+$/, '') + '\n';
        } else {
          staged[b.path] = replaceUnique(cur, b.oldStr, b.newStr, b.path);
        }
      }

      var changedPaths = Object.keys(staged).filter(function (fp) {
        return staged[fp] !== ((fp in ws) ? ws[fp] : null);
      });
      if (!changedPaths.length) {
        flash(rec.name, 'Patch changed nothing (NEW equals OLD)', 'warn', 2600);
        return false;
      }

      for (var v = 0; v < changedPaths.length; v++) {
        var fpv = changedPaths[v];
        validateFile(fpv, staged[fpv], beforeMap[fpv]);
      }

      flash(rec.name, 'Pushing ' + changedPaths.length + ' file(s) to GitHub...', 'warn', 8000);
      var ref = await ghFetch('/repos/' + rec.id + '/git/ref/heads/' + encodeURIComponent(rec.branch));
      var headSha = ref.object.sha;
      var headCommit = await ghFetch('/repos/' + rec.id + '/git/commits/' + headSha);
      var entries = changedPaths.map(function (fp) {
        if (staged[fp] === null) return { path: fp, mode: '100644', type: 'blob', sha: null };
        return { path: fp, mode: '100644', type: 'blob', content: staged[fp].replace(/\r\n/g, '\n') };
      });
      var newTree = await ghFetch('/repos/' + rec.id + '/git/trees', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ base_tree: headCommit.tree.sha, tree: entries })
      });
      var msg = 'EXTOS Universal Patch (' + rec.name + '): ' + changedPaths.slice(0, 5).join(', ') +
        (changedPaths.length > 5 ? ' +' + (changedPaths.length - 5) + ' more' : '');
      var commit = await ghFetch('/repos/' + rec.id + '/git/commits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: msg, tree: newTree.sha, parents: [headSha] })
      });
      await ghFetch('/repos/' + rec.id + '/git/refs/heads/' + encodeURIComponent(rec.branch), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sha: commit.sha })
      });

      var treeShas = {};
      if (newTree && Array.isArray(newTree.tree)) {
        newTree.tree.forEach(function (it) { if (it && it.path && it.sha) treeShas[it.path] = it.sha; });
      }
      var afterMap = {};
      for (var p = 0; p < changedPaths.length; p++) {
        var fp = changedPaths[p];
        afterMap[fp] = staged[fp];
        if (staged[fp] === null) {
          delete ws[fp];
          delete repoShas[rec.id][fp];
          await dbDelFile(rec.id, fp);
        } else {
          ws[fp] = staged[fp];
          if (treeShas[fp]) repoShas[rec.id][fp] = treeShas[fp];
          await dbPutFile(rec.id, fp, repoShas[rec.id][fp] || '', staged[fp]);
        }
      }
      await pushUndoSnapshot(rec.id, msg, beforeMap, afterMap);
      ulog('PUSH', msg + ' | ' + commit.sha);

      var note = rec.kind === 'gh-pages' ? 'Waiting for Pages build...' : (rec.kind === 'render' ? 'Render deploying...' : 'Pushed');
      flash(rec.name, 'Pushed ' + changedPaths.join(', ') + ' (' + commit.sha.slice(0, 7) + ') - ' + note, 'ok', 4200);

      if (rec.kind === 'gh-pages') watchPagesBuildAndReload(rec, commit.sha);
      else if (rec.kind === 'render' && rec.url) setTimeout(function () { reloadPanesForRepo(rec); }, 18000);

      loopState.repoId = '';
      window.__uniLoopRepo = '';
      loopState.tries = 0;
      return true;
    } catch (e) {
      var errMsg = String((e && e.message) || e);
      ulog('ERROR', 'Universal patch failed (' + rec.id + '): ' + errMsg);
      if (loopState.tries < 3 && window.__uniLoopRepo === rec.id) {
        loopState.tries++;
        flash(rec.name, 'Patch failed - auto-fix retry ' + loopState.tries + '/3', 'err', 3500);
        var errPrompt = 'PATCH ERROR on ' + rec.id + ' (NOTHING was pushed):\n' + errMsg +
          '\n\nFix the block and resend the complete corrected patch in ONE fenced code block with ==== FILE: <path> ====, ===SPLIT===, and ===END_PATCH=== after the fence.';
        sendToAiPane(errPrompt);
      } else {
        loopState.repoId = '';
        window.__uniLoopRepo = '';
        flash(rec.name, 'Patch rejected: ' + errMsg.slice(0, 90), 'err', 4800);
        if (typeof window.devErrPopup === 'function') window.devErrPopup('PATCH REJECTED (' + rec.name + ')', errMsg);
      }
      return false;
    } finally {
      loopState.busy = false;
    }
  }

  function findAiWin() {
    if (typeof window.devAiWin === 'function') {
      var w0 = window.devAiWin();
      if (w0) return w0;
    }
    var aiRe = /^https:\/\/(?:gemini\.google\.com|chatgpt\.com|claude\.ai|aistudio\.google\.com)\b/i;
    var ps = document.querySelectorAll('#panesWrapper .pane');
    for (var i = 0; i < ps.length; i++) {
      if (ps[i].hidden) continue;
      var fr = ps[i].querySelector('iframe');
      var src = fr ? (fr.getAttribute('src') || fr.src || '') : '';
      if (aiRe.test(src) && fr.contentWindow) return fr.contentWindow;
    }
    return null;
  }

  function sendToAiPane(payload) {
    var txt = String(payload || '');
    try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).catch(function () {}); } catch (e) {}
    if (txt.length > 120000) {
      toast('\u26A0 Payload too large (' + Math.round(txt.length / 1000) + 'k) - copied, use @file tags', 5000);
      return false;
    }
    var w = findAiWin();
    if (!w) {
      toast('\u26A0 Open Gemini / AI pane first (payload copied)', 4500);
      return false;
    }
    try {
      w.postMessage({ nutsMode: true }, '*');
      w.postMessage({ sendToAI: txt, nuts: true }, '*');
      return true;
    } catch (e) {
      toast('\u26A0 Could not post to AI pane (copied)', 4000);
      return false;
    }
  }

  async function runLoop(repoId, promptText) {
    var rec = resolveTarget(repoId);
    if (!rec) return false;
    if (rec.kind === 'extos' && typeof window.devPayloadClick === 'function') {
      var ins = document.getElementById('dev-instruction');
      if (ins && promptText) ins.value = promptText;
      return window.devPayloadClick();
    }
    if (loopState.busy) { toast('\u23F3 Patch already running...', 2000); return false; }
    var q = String(promptText || promptsByRepo[rec.id] || '').trim();
    if (!q) {
      var box = document.getElementById('dev-instruction');
      q = box ? box.value.trim() : '';
    }
    if (!q) { toast('Enter or speak a prompt first', 2500); return false; }

    try {
      await syncRepo(rec.id, true);
    } catch (e) {
      flash(rec.name, 'Sync failed: ' + String((e && e.message) || e).slice(0, 70), 'err', 4000);
      return false;
    }
    var picked = selectFiles(rec.id, q);
    if (!picked.length) {
      flash(rec.name, 'No editable text files in repo', 'err', 3500);
      return false;
    }

    promptsByRepo[rec.id] = q;
    loopState.repoId = rec.id;
    loopState.instruction = q;
    loopState.tries = 0;
    loopState.tagRounds = 0;
    loopState.lastReplySig = '';
    window.__uniLoopRepo = rec.id;

    flash(rec.name, 'Sending ' + picked.length + ' file(s) -> Gemini...', 'warn', 2400);
    if (!sendToAiPane(buildPrompt(rec.id, q, picked))) {
      loopState.repoId = '';
      window.__uniLoopRepo = '';
      return false;
    }
    return true;
  }

  window.addEventListener('message', function (e) {
    var d = e.data;
    if (!d || typeof d !== 'object' || !window.__uniLoopRepo) return;
    if (typeof d.aiError === 'string' && d.aiError) {
      var rn = (registry[window.__uniLoopRepo] && registry[window.__uniLoopRepo].name) || 'REPO';
      flash(rn, 'AI error: ' + d.aiError.slice(0, 80), 'err', 4500);
      loopState.repoId = '';
      window.__uniLoopRepo = '';
      return;
    }
    if (typeof d.aiReply !== 'string' || d.aiFinal !== true || loopState.busy) return;
    var repoId = window.__uniLoopRepo;
    var rec = registry[repoId];
    if (!rec) return;

    var codes = Array.isArray(d.aiCode) ? d.aiCode.filter(function (c) { return String(c).indexOf(TOK_SPLIT) >= 0; }) : [];
    var reply = String(d.aiReply || '');
    var patchSrc = codes.length ? codes.join('\n' + TOK_BLOCK + '\n') : reply;
    var sig = patchSrc.length + ':' + patchSrc.slice(0, 60) + ':' + patchSrc.slice(-60);
    if (sig === loopState.lastReplySig) return;
    loopState.lastReplySig = sig;

    if (patchSrc.indexOf(TOK_SPLIT) >= 0 && parsePatch(patchSrc).length) {
      applyAndPush(repoId, patchSrc);
      return;
    }

    var ws = repoFiles[repoId] || {};
    var allPaths = Object.keys(ws).filter(function (p) { return !PROTECTED_RE.test(p); });
    var extra = [];
    (reply.match(/@[\w./$-]+/g) || []).forEach(function (t) {
      resolveTag(t, allPaths).forEach(function (f) { if (extra.indexOf(f) < 0) extra.push(f); });
    });
    allPaths.forEach(function (fp) {
      if (fp && reply.indexOf(fp) >= 0 && extra.indexOf(fp) < 0) extra.push(fp);
    });
    if (extra.length && loopState.tagRounds < 3) {
      loopState.tagRounds++;
      flash(rec.name, 'Sending ' + extra.length + ' requested file(s) -> Gemini', 'info', 2200);
      sendToAiPane(buildPrompt(repoId, loopState.instruction, extra));
    } else {
      loopState.repoId = '';
      window.__uniLoopRepo = '';
      flash(rec.name, 'No patch block found in AI reply', 'err', 3500);
    }
  });

  var devSelEl = null;
  function populateSelect(sel) {
    if (!sel) return;
    var opts = getTargetOptions();
    var sig = opts.map(function (o) { return o.id + '|' + o.label; }).join('\n');
    if (sel._optSig !== sig) {
      sel.textContent = '';
      opts.forEach(function (o) {
        var opt = document.createElement('option');
        opt.value = o.id;
        opt.textContent = o.label;
        sel.appendChild(opt);
      });
      sel._optSig = sig;
    }
    var want = opts.some(function (o) { return o.id === selectedId && o.id !== '__sync_repos__'; }) ? selectedId : '__auto__';
    if (sel.value !== want) sel.value = want;
  }

  function refreshAllTargetSelects() {
    populateSelect(devSelEl);
    var vSel = document.querySelector('#ext-voice-bar select.lh-target');
    if (vSel) populateSelect(vSel);
    try { window.dispatchEvent(new CustomEvent('extos-repo-registry-updated')); } catch (e) {}
  }

  function mountDevRepoSelector() {
    var bar = document.getElementById('dev-control-bar');
    var ins = document.getElementById('dev-instruction');
    if (!bar || !ins || document.getElementById('dev-repo-select')) return;

    var st = document.createElement('style');
    st.textContent =
      '#dev-repo-select{height:24px;max-width:128px;padding:0 6px;border-radius:6px;border:1px solid #ffffff;' +
      'background:#000432;color:#00ff85;font:700 11px ui-monospace,Menlo,Consolas,monospace;cursor:pointer;outline:none;}' +
      '#dev-repo-select option{background:#000432;color:#ffffff;}';
    document.head.appendChild(st);

    devSelEl = document.createElement('select');
    devSelEl.id = 'dev-repo-select';
    devSelEl.title = 'Active Target Repo (Right-click to link a Render URL)';
    devSelEl.setAttribute('aria-label', 'Target Repository');
    devSelEl.addEventListener('pointerdown', function () { syncRegistry(false); });
    devSelEl.addEventListener('focus', function () { syncRegistry(false); });
    devSelEl.addEventListener('change', function () {
      if (devSelEl.value === '__sync_repos__') {
        populateSelect(devSelEl);
        syncRegistry(true);
        return;
      }
      setSelectedId(devSelEl.value);
      var r = resolveTarget(selectedId);
      toast('\uD83C\uDFAF Target: ' + (selectedId === '__auto__' ? ('AUTO -> ' + r.name) : r.name) + ' (' + r.kind + ')', 2200);
    });
    devSelEl.addEventListener('contextmenu', function (ev) {
      ev.preventDefault();
      var r = resolveTarget(selectedId);
      if (!r || r.kind === 'extos') return;
      var nextUrl = window.prompt('Link Render / Live URL for ' + r.id + ' (blank = keep auto):', r.url || '');
      if (nextUrl === null) return;
      saveOverrideToFirebase(r.id, { renderUrl: nextUrl.trim() });
      toast('\uD83D\uDD17 Saved live URL for ' + r.name, 2500);
    });
    ins.parentNode.insertBefore(devSelEl, ins);
    populateSelect(devSelEl);
  }

  loadSaved();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountDevRepoSelector);
  else mountDevRepoSelector();
  setTimeout(function () { syncRegistry(false); }, 1200);
  setInterval(function () { if (!document.hidden) syncRegistry(false); }, SYNC_POLL_MS);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) syncRegistry(false);
  });
  window.addEventListener('focus', function () { syncRegistry(false); });
  window.addEventListener('storage', function (ev) {
    if (!ev || !ev.key) return;
    if (ev.key === 'split-view:bot-gh-token' || ev.key === 'split-view:gh-token') syncRegistry(true);
    else if (ev.key === LS_REG || ev.key === LS_OVERRIDES) { loadSaved(); refreshAllTargetSelects(); }
  });

  window.UniversalRepo = {
    list: listRepos,
    get: function (id) { return registry[id] || null; },
    getSelectedId: function () { return selectedId; },
    setSelectedId: setSelectedId,
    resolveTarget: resolveTarget,
    detectRepoFromPanes: detectRepoFromPanes,
    getTargetOptions: getTargetOptions,
    ingestGithubRepos: ingestGithubRepos,
    syncRegistry: syncRegistry,
    syncRepo: syncRepo,
    getRepoAtlas: getRepoAtlas,
    setRenderUrl: function (repoId, url) { return saveOverrideToFirebase(repoId, { renderUrl: url }); },
    setPrompt: function (repoId, text) {
      var rec = resolveTarget(repoId);
      if (rec) promptsByRepo[rec.id] = String(text || '');
      var ins = document.getElementById('dev-instruction');
      if (ins) { ins.value = String(text || ''); ins.dispatchEvent(new Event('input', { bubbles: true })); }
    },
    shouldInterceptPayload: function () {
      var rec = resolveTarget(selectedId);
      return !!(rec && rec.kind !== 'extos');
    },
    runActiveLoop: function (promptText) {
      var rec = resolveTarget(selectedId);
      return runLoop(rec ? rec.id : '888znq/EXTOS', promptText);
    },
    runLoop: runLoop,
    applyAndPush: applyAndPush,
    refreshUi: refreshAllTargetSelects
  };
})();