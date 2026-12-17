// js/repo-registry.js - Universal Multi-Repo Registry, IndexedDB Cache, HTML/JS Guard,
// Unified AI Patch Loop (Loop-Safe), and GitHub Pages / Render / APK Post-Push Verifier for EXT OS.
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

  var TEXT_EXT = /\.(js|mjs|cjs|ts|tsx|jsx|html|htm|css|json|md|txt|yml|yaml|svg|xml|gradle|kts|properties|pro|kt|java|py|sh|ps1)$/i;
  var SKIP_PATH = /(^|\/)(node_modules|\.git|dist|build|backups|pull_backups|_to_delete|\.devpatch)\/|package-lock\.json$/i;
  var PROTECTED_RE = /^(devpatch\.js|supervisor\.js|public\/dev\.html|package-lock\.json|config\.js)$/i;
  var APK_REPOS = { 'selfpatch-apk': true, 'ptt-apk': true };
  var EXCLUDED_REPOS = { 'pttapk': true };

  var registry = {};
  var overrides = {};
  var repoFiles = {};
  var repoShas = {};
  var promptsByRepo = {};
  var syncingRepo = {};
  var dbHydrated = {};
  var fullSynced = {};
  var sessionPrefixCache = {};
  var PREFIX_OVERLAY_MAX_FILES = 10;
  var PREFIX_OVERLAY_MAX_RATIO = 0.15;
  var PREFIX_CACHE_TOKEN_FLOOR = 4096;
  var devResetCtxBtn = null;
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
    lastErrSig: '',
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

  function isBlockedByOtherEngine() {
    if (window.__hubLoopActive === true) return true;
    if (window.__hubHoldUntil && Date.now() < window.__hubHoldUntil) return true;
    if (window.__apkLoopRepo) return true;
    if (window.__botNutsActive === true) return true;
    if (!window.__uniLoopRepo && window.PatchOrchestrator && document.body && document.body.classList.contains('cmd-hud-ready')) return true;
    return false;
  }

  function markHandledGlobally(sig) {
    window.__extosLastHandledPatchSig = sig;
    window.__extosLastHandledPatchAt = Date.now();
  }

  function wasHandledRecently(sig) {
    return !!(sig && window.__extosLastHandledPatchSig === sig && (Date.now() - (window.__extosLastHandledPatchAt || 0) < 15000));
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
    /* FFTBOT_DEFAULT_URL_V1 */
    var fftUrl = 'https://fftbot-ofa6.onrender.com';
    if (!registry['888znq/FFTBOT']) {
      registry['888znq/FFTBOT'] = {
        id: '888znq/FFTBOT', owner: GH_OWNER, name: 'FFTBOT', branch: 'main',
        kind: 'render', url: fftUrl, private: false
      };
    } else if (!registry['888znq/FFTBOT'].url) {
      registry['888znq/FFTBOT'].url = fftUrl;
      registry['888znq/FFTBOT'].kind = 'render';
    }
    Object.keys(registry).forEach(function (k) {
      var nm = (registry[k] && registry[k].name) ? String(registry[k].name).toLowerCase() : '';
      if (EXCLUDED_REPOS[nm]) delete registry[k];
    });
    ['selfpatch-apk', 'ptt-apk'].forEach(function (apkName) {
      var fullId = GH_OWNER + '/' + apkName;
      if (!registry[fullId]) {
        registry[fullId] = {
          id: fullId, owner: GH_OWNER, name: apkName, branch: 'main',
          kind: 'apk', url: '', private: true, hasContextApi: false
        };
      } else {
        registry[fullId].kind = 'apk';
        registry[fullId].url = '';
      }
    });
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
    var lo = name.toLowerCase();
    if (EXCLUDED_REPOS[lo]) return null;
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
    } else if (up === 'FFTBOT') {
      kind = 'render';
      url = home || 'https://fftbot-ofa6.onrender.com';
    } else if (APK_REPOS[lo] || /(?:^|[-_])apk$/i.test(lo)) {
      kind = 'apk';
      url = '';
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
      url: kind === 'apk' ? '' : (url || prev.url || ''),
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
        if (id === '888znq/EXTOS' || id === '888znq/DRVBOT' || id === '888znq/FFTBOT' || id === '888znq/selfpatch-apk' || id === '888znq/ptt-apk') return;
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
        if (x.name.toUpperCase() === 'FFTBOT') return 1;
        if (x.kind === 'apk') return 2;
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
      var kShort = k.indexOf('/') >= 0 ? k.split('/')[1] : k;
      var byName = listRepos().find(function (r) {
        return r.id.toLowerCase() === k.toLowerCase() || r.name.toLowerCase() === kShort.toLowerCase();
      });
      if (byName) return byName;
    }
    if (selectedId && selectedId !== '__auto__' && registry[selectedId]) return registry[selectedId];
    return detectRepoFromPanes() || registry['888znq/EXTOS'];
  }

  function openRepoInPane(rec) {
    if (!rec || !rec.url || rec.kind === 'extos' || rec.kind === 'apk') return false;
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

    var targetKey = (fk && vis.indexOf(fk) >= 0 && !isAiPane(fk)) ? fk : '';
    if (!targetKey) {
      for (var j = 0; j < vis.length; j++) {
        if (ps[vis[j]] && ps[vis[j]].view && !isAiPane(vis[j])) {
          targetKey = vis[j];
          break;
        }
      }
    }
    if (!targetKey && typeof addPane === 'function') {
      try {
        var aiRefKey = (window.__aiPaneKey && vis.indexOf(window.__aiPaneKey) >= 0) ? window.__aiPaneKey : (vis[0] || fk || 'top');
        var addedPane = addPane(aiRefKey, true);
        if (addedPane && addedPane.key) {
          targetKey = addedPane.key;
          vis = getVisiblePaneKeys();
        }
      } catch (eAdd) {}
    }
    if (!targetKey || !ps[targetKey] || !ps[targetKey].view) return false;

    var targetPane = ps[targetKey];
    var targetUrl = rec.kind === 'gh-pages' ? (rec.url.replace(/\/+$/, '') + '/') : rec.url;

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

  function collapseToAiPaneOnly() {
    var aiRe = /^https:\/\/(?:gemini\.google\.com|chatgpt\.com|claude\.ai|aistudio\.google\.com|chat\.deepseek\.com|grok\.com)\b/i;
    var ps = getPanesMap();
    var vis = getVisiblePaneKeys();
    var allKeys = Object.keys(ps);
    function isAi(k) {
      if (window.__aiPaneKey && k === window.__aiPaneKey) return true;
      if (window.__aiReadyPanes && window.__aiReadyPanes[k]) return true;
      var p = ps[k];
      var src = (p && p.view) ? (p.view.getAttribute('src') || p.view.src || '') : '';
      return aiRe.test(src) || (typeof window.__isAiUrl === 'function' && window.__isAiUrl(src));
    }
    var aiKey = '';
    for (var i = 0; i < vis.length; i++) { if (isAi(vis[i])) { aiKey = vis[i]; break; } }
    if (!aiKey) {
      for (var j = 0; j < allKeys.length; j++) { if (isAi(allKeys[j])) { aiKey = allKeys[j]; break; } }
    }
    if (!aiKey) return false;
    if (vis.length === 1 && vis[0] === aiKey) {
      try { if (typeof setFocus === 'function') setFocus(aiKey); } catch (e0) {}
      return true;
    }
    try {
      if (typeof state !== 'undefined' && state && typeof leafNode === 'function' && typeof renderLayout === 'function') {
        vis.forEach(function (k) {
          if (k !== aiKey && typeof retirePane === 'function') retirePane(k, false);
        });
        state.layout = leafNode(aiKey);
        renderLayout();
        if (typeof setFocus === 'function') setFocus(aiKey);
        if (typeof persist === 'function') persist();
        return true;
      }
      if (typeof closePane === 'function' && vis.indexOf(aiKey) >= 0) {
        vis.forEach(function (k) { if (k !== aiKey) closePane(k); });
        if (typeof setFocus === 'function') setFocus(aiKey);
        return true;
      }
    } catch (e) {}
    return false;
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
    if (next !== '__auto__' && resolved) {
      if (resolved.kind === 'extos' || resolved.kind === 'apk') {
        collapseToAiPaneOnly();
      } else if (resolved.url) {
        openRepoInPane(resolved);
      } else {
        toast('\u26A0 No live URL for ' + resolved.name + ' - right-click the bottom-left repo toggle to link one', 4500);
      }
    }
    if (resolved && resolved.kind !== 'extos' && resolved.kind !== 'apk') {
      syncRepo(resolved.id, false).catch(function () {});
    }
    try { window.dispatchEvent(new CustomEvent('extos-target-changed', { detail: { selectedId: selectedId, repo: resolved } })); } catch (e) {}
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
      var tag = r.kind === 'apk' ? ' [APK]'
        : (r.kind === 'gh-pages' ? ' [Pages]'
        : (r.kind === 'render' ? ' [Render]'
        : (r.kind === 'extos' ? ' [OS]'
        : (r.kind === 'web' ? ' [Web]' : ''))));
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
    if (res.status !== 204) {
      try { data = await res.json(); } catch (e) {}
    }
    if (!res.ok) throw new Error((data && data.message) ? ('GitHub ' + res.status + ': ' + data.message) : ('GitHub HTTP ' + res.status));
    return data;
  }

  async function ensureRepoLoaded(repoId) {
    if (!repoFiles[repoId]) repoFiles[repoId] = {};
    if (!repoShas[repoId]) repoShas[repoId] = {};
    if (!dbHydrated[repoId]) {
      var rows = await dbLoadRepo(repoId);
      rows.forEach(function (r) {
        if (!(r.path in repoFiles[repoId])) repoFiles[repoId][r.path] = r.content;
        if (!(r.path in repoShas[repoId]) && r.sha) repoShas[repoId][r.path] = r.sha;
      });
      dbHydrated[repoId] = true;
    }
    return repoFiles[repoId];
  }

  async function syncRepo(repoId, showFlash) {
    var rec = resolveTarget(repoId);
    if (!rec) throw new Error('Unknown repo: ' + repoId);
    if (syncingRepo[rec.id]) return syncingRepo[rec.id];
    syncingRepo[rec.id] = (async function () {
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
          if (typeof it.size === 'number' && it.size > 2500000) continue;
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
            recordOverlayMutation(rec.id, curPaths[j], null);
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
            recordOverlayMutation(rec.id, b.path, text);
            await dbPutFile(rec.id, b.path, b.sha, text);
          }));
        }
        fullSynced[rec.id] = true;
        if (showFlash) {
          flash(rec.name, Object.keys(repoFiles[rec.id]).length + ' files ready (' + toFetch.length + ' updated)', 'ok', 1800);
        }
        return repoFiles[rec.id];
      } finally {
        delete syncingRepo[rec.id];
      }
    })();
    return syncingRepo[rec.id];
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
    if (window.NeuralContext && typeof window.NeuralContext.buildAtlas === 'function') {
      return window.NeuralContext.buildAtlas(rec, ws, listRepos());
    }
    var paths = Object.keys(ws).filter(function (p) { return !PROTECTED_RE.test(p); }).sort();
    var fileCards = paths.map(function (p) {
      var txt = String(ws[p] || '');
      return { repo: rec.name, path: p, bytes: txt.length, lines: txt.split('\n').length, mirrorStatus: 'UNIQUE', role: rec.kind, symbols: extractSymbols(p, txt) };
    });
    return {
      ok: true, universal: true, selfRepo: rec.name, repoId: rec.id,
      fileCount: fileCards.length, atlasHash: 'uni-' + rec.id + '-' + paths.length,
      estimatedTokens: 200, atlas: 'REPO: ' + rec.name, files: fileCards,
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

  /* BARE_METAL_PREFIX_CACHE_V2: Session Frozen Prefix + Insertion-Order Active Overlay */
  function computeOverlayStats(snap) {
    if (!snap) return { count: 0, bytes: 0, ratio: 0 };
    var bytes = 0;
    for (var i = 0; i < snap.overlayOrder.length; i++) {
      var fp = snap.overlayOrder[i];
      var v = snap.overlayFiles[fp];
      bytes += (v === null) ? 32 : String(v || '').length;
    }
    return {
      count: snap.overlayOrder.length,
      bytes: bytes,
      ratio: snap.baseBytes > 0 ? (bytes / snap.baseBytes) : 0
    };
  }

  function updatePrefixResetBtn() {
    if (!devResetCtxBtn) return;
    var rec = resolveTarget(selectedId);
    var snap = rec ? sessionPrefixCache[rec.id] : null;
    if (!snap) {
      devResetCtxBtn.textContent = '\u2744';
      devResetCtxBtn.style.color = '#7c8bb5';
      devResetCtxBtn.title = 'Frozen Prefix Cache: idle (builds on next prompt)';
      return;
    }
    var st = computeOverlayStats(snap);
    var pct = Math.round(st.ratio * 100);
    devResetCtxBtn.textContent = st.count ? ('\u2744+' + st.count) : '\u2744';
    devResetCtxBtn.style.color = st.count ? '#38bdf8' : '#00ff85';
    devResetCtxBtn.title = 'Reset Frozen Prefix (' + rec.name + ' | base ~' + snap.estBaseTokens +
      ' tok | overlay ' + st.count + ' file(s), ' + pct + '% | hits ' + snap.hits + ')';
  }

  function resetSessionPrefix(repoId, silent) {
    if (repoId) {
      var rec = resolveTarget(repoId);
      var id = rec ? rec.id : repoId;
      delete sessionPrefixCache[id];
      if (window.NeuralContext && typeof window.NeuralContext.resetBaseline === 'function') {
        window.NeuralContext.resetBaseline(id);
      }
      ulog('PREFIX', 'Reset frozen prefix for ' + id);
      if (!silent) toast('\u2744 Context prefix reset (' + (rec ? rec.name : id) + ')', 2000);
    } else {
      sessionPrefixCache = {};
      if (window.NeuralContext && typeof window.NeuralContext.resetBaseline === 'function') {
        window.NeuralContext.resetBaseline();
      }
      ulog('PREFIX', 'Reset frozen prefix for all repos');
      if (!silent) toast('\u2744 All frozen prefixes cleared', 2000);
    }
    updatePrefixResetBtn();
  }

  function recordOverlayMutation(repoId, fp, contentOrNull) {
    var snap = sessionPrefixCache[repoId];
    if (!snap || !fp || PROTECTED_RE.test(fp)) return;
    var idx = snap.overlayOrder.indexOf(fp);
    if (contentOrNull === null) {
      if (fp in snap.baseFiles) {
        if (idx < 0) snap.overlayOrder.push(fp);
        snap.overlayFiles[fp] = null;
      } else {
        delete snap.overlayFiles[fp];
        if (idx >= 0) snap.overlayOrder.splice(idx, 1);
      }
    } else {
      var norm = String(contentOrNull).replace(/\r\n/g, '\n');
      if ((fp in snap.baseFiles) && snap.baseFiles[fp] === norm) {
        delete snap.overlayFiles[fp];
        if (idx >= 0) snap.overlayOrder.splice(idx, 1);
      } else {
        if (idx < 0) snap.overlayOrder.push(fp);
        snap.overlayFiles[fp] = norm;
      }
    }
    updatePrefixResetBtn();
  }

  function reconcileOverlay(snap, ws, sel) {
    for (var i = 0; i < snap.basePaths.length; i++) {
      var bp = snap.basePaths[i];
      if (!(bp in ws)) {
        recordOverlayMutation(snap.repoId, bp, null);
      } else if (ws[bp] !== snap.baseFiles[bp]) {
        recordOverlayMutation(snap.repoId, bp, ws[bp]);
      } else if (bp in snap.overlayFiles) {
        recordOverlayMutation(snap.repoId, bp, ws[bp]);
      }
    }
    for (var j = 0; j < sel.length; j++) {
      var sp = sel[j];
      if (!(sp in snap.baseFiles) && (sp in ws)) {
        recordOverlayMutation(snap.repoId, sp, ws[sp]);
      }
    }
    for (var k = snap.overlayOrder.length - 1; k >= 0; k--) {
      var op = snap.overlayOrder[k];
      if (!(op in snap.baseFiles) && !(op in ws)) {
        delete snap.overlayFiles[op];
        snap.overlayOrder.splice(k, 1);
      }
    }
  }

  function shouldRebasePrefix(snap, rec, forceReset) {
    if (!snap || !snap.frozenText) return 'init';
    if (forceReset) return 'manual';
    if (snap.branch !== rec.branch) return 'branch';
    var st = computeOverlayStats(snap);
    if (st.count >= PREFIX_OVERLAY_MAX_FILES) return 'files>=' + PREFIX_OVERLAY_MAX_FILES;
    if (st.count >= 2 && snap.baseBytes > 0 && st.ratio > PREFIX_OVERLAY_MAX_RATIO) {
      return 'ratio=' + Math.round(st.ratio * 100) + '%';
    }
    if (st.count === 1 && snap.baseBytes > 0 && st.ratio > 0.65) {
      return 'single_ratio=' + Math.round(st.ratio * 100) + '%';
    }
    return '';
  }

  function recordCacheUsage(repoId, usageMetadata) {
    if (!usageMetadata || typeof usageMetadata !== 'object') return null;
    var cached = Number(usageMetadata.cachedContentTokenCount || 0);
    var promptTok = Number(usageMetadata.promptTokenCount || 0);
    if (!cached && !promptTok) return null;
    var rec = resolveTarget(repoId);
    var hitPct = promptTok > 0 ? Math.round((cached / promptTok) * 100) : 0;
    var entry = { cached: cached, promptTok: promptTok, hitPct: hitPct, ts: Date.now() };
    if (rec && sessionPrefixCache[rec.id]) {
      sessionPrefixCache[rec.id].lastUsage = entry;
    }
    ulog('PREFIX', (rec ? rec.name : 'REPO') + ' usageMetadata cached=' + cached + '/' + promptTok + ' (' + hitPct + '%)');
    return entry;
  }

  function getPrefixStats(repoId) {
    var rec = resolveTarget(repoId || selectedId);
    if (!rec) return null;
    var snap = sessionPrefixCache[rec.id];
    if (!snap) return { repoId: rec.id, frozen: false, overlayCount: 0, overlayBytes: 0, overlayRatio: 0, hits: 0, rebases: 0 };
    var st = computeOverlayStats(snap);
    return {
      repoId: rec.id,
      frozen: true,
      baseOid: snap.baseOid,
      baseBytes: snap.baseBytes,
      estBaseTokens: snap.estBaseTokens,
      meetsTokenFloor: snap.estBaseTokens >= PREFIX_CACHE_TOKEN_FLOOR,
      overlayCount: st.count,
      overlayBytes: st.bytes,
      overlayRatio: st.ratio,
      hits: snap.hits,
      rebases: snap.rebases,
      lastUsage: snap.lastUsage,
      createdAt: snap.createdAt
    };
  }

  function buildPrompt(repoId, instruction, explicitPaths) {
    var rec = resolveTarget(repoId);
    var ws = repoFiles[rec.id] || {};
    var allPaths = Object.keys(ws).filter(function (p) { return !PROTECTED_RE.test(p); }).sort();
    var filteredWs = {};
    allPaths.forEach(function (fp) { filteredWs[fp] = ws[fp]; });
    var rawInstr = String(instruction || '');
    var forceReset = /@(?:fullir|resetir|resetctx)\b/i.test(rawInstr);
    var cleanInstr = rawInstr.replace(/\s*@(?:fullir|resetir|resetctx)\b/gi, '').trim();
    var sel = (Array.isArray(explicitPaths) && explicitPaths.length) ? explicitPaths.slice().sort() : selectFiles(rec.id, cleanInstr);

    var snap = sessionPrefixCache[rec.id] || null;
    if (snap) reconcileOverlay(snap, ws, sel);
    var rebaseReason = shouldRebasePrefix(snap, rec, forceReset);

    if (rebaseReason) {
      var prevRebases = snap ? snap.rebases : 0;
      var hadSnap = !!snap;
      var irText = '';
      if (window.NeuralContext && typeof window.NeuralContext.compile === 'function') {
        try {
          var irRes = window.NeuralContext.compile(rec.id, filteredWs, {
            kind: rec.kind,
            selectedFiles: sel,
            forceFull: true,
            maxChars: 14000
          });
          if (irRes && irRes.text) irText = irRes.text + '\n\n';
        } catch (irErr) {}
      }
      var baseFiles = {};
      var blocks = sel.map(function (fp) {
        var txt = String(ws[fp] || '');
        baseFiles[fp] = txt;
        return TOK_FILE_OPEN + fp + TOK_FILE_CLOSE + '\n' + txt;
      });
      var rest = allPaths.filter(function (fp) { return sel.indexOf(fp) < 0; });
      var restNote = rest.length
        ? (irText
          ? '\n\nOTHER FILES IN ' + rec.id + ' (indexed in @SYMTAB above - if needed, reply ONLY @filepath, e.g. @' + rest[0] + ').'
          : '\n\nOTHER FILES IN ' + rec.id + ' (not attached - if needed, reply with ONLY @filepath and NO patch):\n' + rest.map(function (f) { return '@' + f; }).join(' '))
        : '';
      var frozenText =
        'DIRECT MODULAR FILE MODE (Target Repo: ' + rec.id + ' | Type: ' + rec.kind + ' - NO INDEXING, NO @parts)\n' +
        'The relevant files are attached in full below. Output ONLY ONE fenced code block containing exact Find-and-Replace blocks:\n' +
        TOK_FILE_OPEN + '<path>' + TOK_FILE_CLOSE + '\n<OLD exact context>\n' + TOK_SPLIT + '\n<NEW replacement>\n' +
        'Separate multiple blocks with ' + TOK_BLOCK + ' on its own line. For a new file, leave OLD empty. To delete a file, leave OLD empty and put ' + TOK_DELETE + ' after ' + TOK_SPLIT + '.\n' +
        /* BARE_METAL_TIGHT_ANCHORS_V1: Static prefix rule to cut output decode tokens 50-70% without busting KV cache */
        'TIGHT ANCHOR RULE: Keep every OLD block to the minimal 1-2 unique lines needed to match uniquely. Never repeat large unchanged blocks or 20+ unchanged lines in OLD or NEW.\n' +
        'If an === ACTIVE OVERLAY (LATEST EDITS) === section appears below, any file listed there supersedes the earlier frozen snapshot (or marks it deleted); always match ===SPLIT=== OLD anchors against the overlay copy.\n\n' +
        irText +
        blocks.join('\n\n') + restNote;

      var baseOid = (window.HotCache && typeof window.HotCache.getHeadOid === 'function')
        ? (window.HotCache.getHeadOid(rec.id) || '')
        : '';
      var estBaseTokens = Math.ceil(frozenText.length / 4);
      snap = {
        repoId: rec.id,
        branch: rec.branch,
        baseOid: baseOid,
        frozenText: frozenText,
        baseBytes: frozenText.length,
        estBaseTokens: estBaseTokens,
        basePaths: sel.slice(),
        baseFiles: baseFiles,
        overlayOrder: [],
        overlayFiles: {},
        hits: 0,
        rebases: prevRebases + (hadSnap ? 1 : 0),
        lastUsage: null,
        createdAt: Date.now()
      };
      sessionPrefixCache[rec.id] = snap;
      ulog('PREFIX', rec.name + ' ' + (hadSnap ? ('REBASED (' + rebaseReason + ')') : 'FROZEN') +
        ' | base=' + frozenText.length + 'B (~' + estBaseTokens + ' tok)' +
        (estBaseTokens < PREFIX_CACHE_TOKEN_FLOOR ? ' [below 4096 floor]' : ' [>=4096 cacheable]'));
    } else {
      snap.hits++;
      var stHit = computeOverlayStats(snap);
      ulog('PREFIX', rec.name + ' FROZEN HIT #' + snap.hits + ' | overlay=' + stHit.count +
        ' file(s) ' + stHit.bytes + 'B (' + Math.round(stHit.ratio * 100) + '%)');
    }

    var overlayBlock = '';
    if (snap.overlayOrder.length) {
      var overlayParts = snap.overlayOrder.map(function (fp) {
        var val = snap.overlayFiles[fp];
        if (val === null) return TOK_FILE_OPEN + fp + TOK_FILE_CLOSE + '\n' + TOK_DELETE;
        return TOK_FILE_OPEN + fp + TOK_FILE_CLOSE + '\n' + val;
      });
      overlayBlock =
        '\n\n=== ACTIVE OVERLAY (LATEST EDITS) ===\n' +
        'The files below were updated or attached after the frozen snapshot above and SUPERSEDE earlier copies:\n\n' +
        overlayParts.join('\n\n') +
        '\n=== END ACTIVE OVERLAY ===';
    }

    updatePrefixResetBtn();
    return (
      snap.frozenText +
      overlayBlock +
      '\n\nREQUEST: ' + cleanInstr +
      '\n\nIMPORTANT: Immediately after the closing triple-backtick fence of your patch, output only the single line ===END_PATCH=== so the patch applies immediately.'
    );
  }

  /* HTML_RENDER_INJECT_FIX_V2 */
  function stripFences(text) {
    var raw = String(text || '').replace(/\r\n/g, '\n').replace(/^[ \t]*===END_PATCH===[ \t]*$/gm, '');
    var lines = raw.split('\n');
    var fenced = [], cur = null;
    for (var i = 0; i < lines.length; i++) {
      var t = lines[i].trim();
      if (cur === null) { if (/^```/.test(t)) cur = []; continue; }
      if (t === '```') { fenced.push(cur.join('\n')); cur = null; continue; }
      cur.push(lines[i]);
    }
    if (cur && cur.length) fenced.push(cur.join('\n'));
    var hits = fenced.filter(function (f) {
      return f.indexOf(TOK_SPLIT) >= 0 || /<<<<<<<\s*SEARCH/i.test(f) || /^[ \t]*={2,}\s*FILE:/im.test(f);
    });
    if (hits.length) return hits.join('\n' + TOK_BLOCK + '\n');
    return raw.replace(/^```[\w+-]*\n?/gm, '').replace(/^```$/gm, '');
  }

  function cleanPatchPath(raw) {
    return String(raw || '').trim()
      .replace(/^[`'"@\s]+/, '')
      .replace(/[`'"\s]+$/, '')
      .replace(/\\/g, '/')
      .replace(/^\.?\//, '');
  }

  function parsePatch(text) {
    var clean = stripFences(text).replace(/^[ \t]*===END_PATCH===[ \t]*$/gm, '');
    var rawUnits = clean.split(/^[ \t]*={3,}\s*BLOCK[^=\n]*={3,}[ \t]*$/im);
    var units = [];
    for (var u = 0; u < rawUnits.length; u++) {
      var parts = rawUnits[u].split(/(?=(?:^|\n)[ \t]*={2,}\s*FILE:\s*.+?\s*={2,}[ \t]*(?:\n|$))/im);
      for (var p = 0; p < parts.length; p++) {
        if (parts[p] && parts[p].trim()) units.push(parts[p].trim());
      }
    }
    var fileRe = /^[ \t]*={2,}\s*FILE:\s*(.+?)\s*={2,}[ \t]*\n?/im;
    var splitRe = /^[ \t]*={3,}\s*SPLIT\s*={3,}[ \t]*\n?/im;
    var srRe = /^[ \t]*<{5,}\s*SEARCH[^\n]*\n([\s\S]*?)\n[ \t]*={5,}[ \t]*\n([\s\S]*?)\n[ \t]*>{5,}\s*REPLACE[^\n]*(?:\n|$)/gm;
    var out = [];
    var lastPath = '';
    for (var i = 0; i < units.length; i++) {
      var b = units[i];
      var fm = fileRe.exec(b);
      var fp = '', rest = '';
      if (fm) {
        fp = cleanPatchPath(fm[1]);
        rest = b.slice(fm.index + fm[0].length);
        lastPath = fp;
      } else if (lastPath) {
        fp = lastPath;
        rest = b;
      } else {
        continue;
      }
      if (!fp) continue;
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
      var m, foundSr = false;
      while ((m = srRe.exec(rest)) !== null) {
        foundSr = true;
        out.push({
          path: fp,
          oldStr: m[1].replace(/^\n+|\n+$/g, ''),
          newStr: m[2].replace(/^\n+|\n+$/g, '')
        });
      }
      if (!foundSr && rest.trim() === TOK_DELETE) {
        out.push({ path: fp, oldStr: '', newStr: TOK_DELETE });
      }
    }
    return out;
  }

  function looksLikeEsModule(code) {
    return /(?:^|\n)[ \t]*(?:import\s+(?:[\w*{}\s,]+\s+from\s+)?['"]|export\s+(?:default|const|let|var|function|async|class|\{|\*))/m.test(String(code || ''));
  }

  function checkJsSyntax(fp, code, isModule) {
    var src = String(code || '');
    if (isModule || looksLikeEsModule(src)) {
      if (typeof window.devBracketScan === 'function') {
        var mb = window.devBracketScan(src);
        if (mb) throw new Error(fp + ': ' + mb);
      }
      return;
    }
    try {
      new Function(src);
      return;
    } catch (e) {
      if (e instanceof SyntaxError) throw new Error(fp + ': ' + e.message);
      if (typeof window.devBracketScan === 'function') {
        var sb = window.devBracketScan(src);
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
      checkJsSyntax(fp, code, /\.mjs$/i.test(fp));
      return;
    }
    if (/\.html?$/i.test(fp)) {
      var html = String(code);
      if (prevCode && /<\/html>/i.test(prevCode) && !/<\/html>/i.test(html)) {
        throw new Error(fp + ' lost its closing </html> tag');
      }
      if (typeof DOMParser === 'function') {
        var doc = new DOMParser().parseFromString(html, 'text/html');
        var scripts = doc.querySelectorAll('script');
        for (var si = 0; si < scripts.length; si++) {
          var sc = scripts[si];
          if (sc.hasAttribute('src')) continue;
          var ty = String(sc.getAttribute('type') || '').trim().toLowerCase();
          if (ty && ty !== 'text/javascript' && ty !== 'application/javascript' && ty !== 'module') continue;
          var body = sc.textContent || '';
          if (body.trim()) checkJsSyntax(fp + ' <script#' + (si + 1) + '>', body, ty === 'module');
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
    // Line-trimmed unique fallback (handles any block size & indentation drift)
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
        var outLines = hLines.slice(0, idx).concat(repl.split('\n'), hLines.slice(idx + nTrim.length));
        return outLines.join('\n');
      }
      if (hits.length > 1) throw new Error('Ambiguous match in ' + fp);
    }
    if (needle.length <= 4500) {
      var esc = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
      var matches = Array.from(hay.matchAll(new RegExp(esc, 'g')));
      if (matches.length === 1) {
        return hay.slice(0, matches[0].index) + repl + hay.slice(matches[0].index + matches[0][0].length);
      }
      if (matches.length > 1) throw new Error('Ambiguous match in ' + fp);
    }
    throw new Error('Chunk not found in ' + fp);
  }

  function reloadPanesForRepo(rec) {
    if (!rec || !rec.url || rec.kind === 'apk') return;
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
    if (!rec || rec.kind === 'apk') return;
    var start = Date.now();
    var timer = setInterval(async function () {
      if (Date.now() - start > 100000) { clearInterval(timer); reloadPanesForRepo(rec); return; }
      try {
        var b = await ghFetch('/repos/' + rec.id + '/pages/builds/latest');
        if (b && (!pushedSha || b.commit === pushedSha) && b.status === 'built') {
          clearInterval(timer);
          flash(rec.name, 'GitHub Pages LIVE' + (pushedSha ? ' (' + pushedSha.slice(0, 7) + ')' : '') + ' - reloading pane', 'ok', 3200);
          reloadPanesForRepo(rec);
        } else if (b && (!pushedSha || b.commit === pushedSha) && b.status === 'errored') {
          clearInterval(timer);
          flash(rec.name, 'GitHub Pages build errored - check Actions/Pages', 'err', 4500);
        }
      } catch (e) {
        if (/403|404|Missing GitHub token/.test(String(e && e.message))) {
          clearInterval(timer);
          setTimeout(function () { reloadPanesForRepo(rec); }, 20000);
        }
      }
    }, 4500);
  }

  async function readRenderBootSig(baseUrl) {
    if (!baseUrl) return null;
    try {
      var ctl = new AbortController();
      var tm = setTimeout(function () { ctl.abort(); }, 6000);
      var r = await fetch(baseUrl.replace(/\/+$/, '') + '/telemetry/snapshot', { cache: 'no-store', signal: ctl.signal });
      clearTimeout(tm);
      if (!r.ok) return null;
      var j = await r.json();
      if (!j || typeof j !== 'object') return null;
      return String((j.state && j.state.boot_id) || j.boot || '');
    } catch (e) {
      return null;
    }
  }

  async function watchRenderDeployAndReload(rec, pushedSha) {
    if (!rec || !rec.url || rec.kind === 'apk') return;
    var baselineBoot = await readRenderBootSig(rec.url);
    if (baselineBoot === null) {
      // Snapshot endpoint unreachable/CORS-blocked — fall back to a 25s reload
      setTimeout(function () { reloadPanesForRepo(rec); }, 25000);
      return;
    }
    var start = Date.now();
    var iv = setInterval(async function () {
      if (Date.now() - start > 150000) {
        clearInterval(iv);
        flash(rec.name, 'Render deploy window elapsed - reloading pane', 'info', 2600);
        reloadPanesForRepo(rec);
        return;
      }
      var curBoot = await readRenderBootSig(rec.url);
      if (curBoot && baselineBoot && curBoot !== baselineBoot) {
        clearInterval(iv);
        flash(rec.name, 'Render LIVE (boot ' + curBoot.slice(0, 10) + ') - reloading pane', 'ok', 3200);
        reloadPanesForRepo(rec);
      }
    }, 10000);
  }

  // Unified post-push verifier for all 3 workspace repo types (Pages, Render bots, APK repos)
  function postPushVerify(repoOrId, pushedSha) {
    var rec = (typeof repoOrId === 'object' && repoOrId && repoOrId.id)
      ? repoOrId
      : resolveTarget(repoOrId);
    if (!rec) return;

    if (rec.kind === 'apk') {
      // APK repos need no preview pane — use ADB when armed, else trigger/track GitHub APK builder
      var adbArmed = !!(window.ApkBridge && typeof window.ApkBridge.isArmed === 'function' && window.ApkBridge.isArmed(rec.name));
      if (adbArmed && typeof window.ApkBridge.runBaseline === 'function') {
        flash(rec.name, 'ADB armed -> syncing & installing APK on device...', 'info', 3000);
        window.ApkBridge.runBaseline(rec.name, { build: true, variant: 'debug', install: true });
      } else if (window.ApkBridge && typeof window.ApkBridge.triggerCloudBuild === 'function') {
        window.ApkBridge.triggerCloudBuild(rec.name, pushedSha || '', false);
      } else if (window.DevHubClient && typeof window.DevHubClient.triggerApkCloudBuild === 'function') {
        window.DevHubClient.triggerApkCloudBuild(rec.name, pushedSha || '', function (lvl, m) {
          flash(rec.name, m, lvl === 'ERR' ? 'err' : (lvl === 'OK' ? 'ok' : 'info'), 3200);
        });
      }
      return;
    }

    if (rec.kind === 'gh-pages') {
      watchPagesBuildAndReload(rec, pushedSha || '');
      return;
    }

    if (rec.kind === 'render' && rec.url) {
      watchRenderDeployAndReload(rec, pushedSha || '');
      return;
    }

    if (rec.kind === 'web' && rec.url) {
      setTimeout(function () { reloadPanesForRepo(rec); }, 10000);
    }
  }

  function stagePatchBlocks(ws, blocks) {
    var staged = {};
    var beforeMap = {};
    for (var i = 0; i < blocks.length; i++) {
      var b = Object.assign({}, blocks[i]);
      if (!b.path || b.path.indexOf('..') >= 0 || PROTECTED_RE.test(b.path)) {
        throw new Error('Protected or invalid path: ' + b.path);
      }
      if (!(b.path in staged) && !(b.path in ws) && b.oldStr.trim()) {
        var _allWs = Object.keys(ws);
        var _low = b.path.toLowerCase();
        var _ci = _allWs.filter(function (k) { return k.toLowerCase() === _low; });
        if (_ci.length === 1) {
          b.path = _ci[0];
        } else {
          var _suf = _allWs.filter(function (k) { return k.toLowerCase().endsWith('/' + _low); });
          if (_suf.length === 1) b.path = _suf[0];
        }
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
    return { staged: staged, beforeMap: beforeMap };
  }

  function isNonPatchFatalError(errMsg) {
    return /Missing GitHub token|GitHub (?:401|403|404|429|5\d\d)|Protected or invalid path|Failed to fetch|NetworkError/i.test(String(errMsg || ''));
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

      var stageRes;
      try {
        stageRes = stagePatchBlocks(ws, blocks);
      } catch (stageErr) {
        var sMsg = String((stageErr && stageErr.message) || stageErr);
        // Stale IndexedDB cache guard: sync live GitHub HEAD once and re-validate before failing
        if (/Chunk not found|Ambiguous match/i.test(sMsg)) {
          flash(rec.name, 'Refreshing latest GitHub files before retry...', 'info', 2600);
          ws = await syncRepo(rec.id, false);
          stageRes = stagePatchBlocks(ws, blocks);
        } else {
          throw stageErr;
        }
      }

      staged = stageRes.staged;
      beforeMap = stageRes.beforeMap;

      var changedPaths = Object.keys(staged).filter(function (fp) {
        return staged[fp] !== ((fp in ws) ? ws[fp] : null);
      });
      if (!changedPaths.length) {
        flash(rec.name, 'Patch changed nothing (NEW equals OLD)', 'warn', 2600);
        loopState.repoId = '';
        window.__uniLoopRepo = '';
        loopState.tries = 0;
        loopState.lastErrSig = '';
        return false;
      }

      for (var v = 0; v < changedPaths.length; v++) {
        var fpv = changedPaths[v];
        validateFile(fpv, staged[fpv], beforeMap[fpv]);
      }

      flash(rec.name, 'Pushing ' + changedPaths.length + ' file(s) to GitHub...', 'warn', 8000);
      var msg = 'EXTOS Universal Patch (' + rec.name + '): ' + changedPaths.slice(0, 5).join(', ') +
        (changedPaths.length > 5 ? ' +' + (changedPaths.length - 5) + ' more' : '');
      var newTree = null;
      var commit = null;
      /* BARE_METAL_GQL_PUSH_V1 */
      if (window.HotCache && typeof window.HotCache.commitStagedGraphQL === 'function' && getGhToken()) {
        commit = await window.HotCache.commitStagedGraphQL(rec, changedPaths, staged, msg, getGhToken());
      }
      if (!commit) {
        var ref = await ghFetch('/repos/' + rec.id + '/git/ref/heads/' + encodeURIComponent(rec.branch));
        var headSha = ref.object.sha;
        var headCommit = await ghFetch('/repos/' + rec.id + '/git/commits/' + headSha);
        var entries = changedPaths.map(function (fp) {
          if (staged[fp] === null) return { path: fp, mode: '100644', type: 'blob', sha: null };
          return { path: fp, mode: '100644', type: 'blob', content: staged[fp].replace(/\r\n/g, '\n') };
        });
        newTree = await ghFetch('/repos/' + rec.id + '/git/trees', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ base_tree: headCommit.tree.sha, tree: entries })
        });
        commit = await ghFetch('/repos/' + rec.id + '/git/commits', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: msg, tree: newTree.sha, parents: [headSha] })
        });
        await ghFetch('/repos/' + rec.id + '/git/refs/heads/' + encodeURIComponent(rec.branch), {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sha: commit.sha })
        });
      }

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
          recordOverlayMutation(rec.id, fp, null);
          await dbDelFile(rec.id, fp);
        } else {
          ws[fp] = staged[fp];
          if (treeShas[fp]) repoShas[rec.id][fp] = treeShas[fp];
          recordOverlayMutation(rec.id, fp, staged[fp]);
          await dbPutFile(rec.id, fp, repoShas[rec.id][fp] || '', staged[fp]);
        }
      }
      await pushUndoSnapshot(rec.id, msg, beforeMap, afterMap);
      ulog('PUSH', msg + ' | ' + commit.sha);

      var note = rec.kind === 'gh-pages'
        ? 'Waiting for Pages build...'
        : (rec.kind === 'render'
          ? 'Watching Render deploy...'
          : (rec.kind === 'apk' ? 'Triggering APK builder...' : 'Pushed'));
      flash(rec.name, 'Pushed ' + changedPaths.join(', ') + ' (' + commit.sha.slice(0, 7) + ') - ' + note, 'ok', 4200);

      postPushVerify(rec, commit.sha);

      loopState.repoId = '';
      window.__uniLoopRepo = '';
      loopState.tries = 0;
      loopState.lastErrSig = '';
      return true;
    } catch (e) {
      var errMsg = String((e && e.message) || e);
      var errSig = rec.id + '|' + errMsg.slice(0, 140);
      var repeated = !!(loopState.lastErrSig && loopState.lastErrSig === errSig);
      loopState.lastErrSig = errSig;
      ulog('ERROR', 'Universal patch failed (' + rec.id + '): ' + errMsg);

      if (!isNonPatchFatalError(errMsg) && !repeated && loopState.tries < 3 && window.__uniLoopRepo === rec.id) {
        loopState.tries++;
        loopState.lastReplySig = '';
        flash(rec.name, 'Patch failed (' + errMsg.slice(0, 60) + ') - retry ' + loopState.tries + '/3', 'err', 3800);
        var errPrompt = 'PATCH ERROR on ' + rec.id + ' (NOTHING was pushed):\n' + errMsg +
          '\n\nFix the block and resend the complete corrected patch in ONE fenced code block with ==== FILE: <path> ====, ===SPLIT===, and ===END_PATCH=== after the fence.';
        sendToAiPane(errPrompt);
      } else {
        loopState.repoId = '';
        window.__uniLoopRepo = '';
        loopState.tries = 0;
        loopState.lastErrSig = '';
        var stopNote = repeated ? ' (halted: repeating error)' : '';
        flash(rec.name, 'Patch rejected: ' + errMsg.slice(0, 90) + stopNote, 'err', 4800);
        if (typeof window.devErrPopup === 'function') window.devErrPopup('PATCH REJECTED (' + rec.name + ')', errMsg + stopNote);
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
    if (txt.length > 400000) {
      var msg = 'Payload too large (' + Math.round(txt.length / 1000) + 'k > 400k) - copied, request fewer @files';
      flash('AI PAYLOAD', msg, 'err', 5000);
      toast('\u26A0 ' + msg, 5000);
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

  async function runLoop(repoId, promptText, forceCloud) {
    var rec = resolveTarget(repoId);
    if (!rec) return false;
    if (rec.kind === 'extos' && typeof window.devPayloadClick === 'function') {
      var ins = document.getElementById('dev-instruction');
      if (ins && promptText) ins.value = promptText;
      return window.devPayloadClick();
    }
    if (rec.kind === 'apk' && !forceCloud) {
      if (window.ApkBridge && typeof window.ApkBridge.runLoop === 'function') {
        return window.ApkBridge.runLoop(rec.name, promptText || '');
      }
      toast('\u26A0 APK Bridge not loaded — continuing via GitHub APK builder', 3000);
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
    loopState.lastErrSig = '';
    window.__uniLoopRepo = rec.id;

    flash(rec.name, 'Sending ' + picked.length + ' file(s) -> Gemini...', 'warn', 2400);
    if (!sendToAiPane(buildPrompt(rec.id, q, picked))) {
      loopState.repoId = '';
      window.__uniLoopRepo = '';
      return false;
    }
    return true;
  }

  var uniAutoTimer = 0;
  function clearUniAutoTimer() {
    if (uniAutoTimer) {
      clearTimeout(uniAutoTimer);
      uniAutoTimer = 0;
    }
  }

  function extractUniPatchSrc(d) {
    var codes = Array.isArray(d.aiCode) ? d.aiCode.filter(function (c) {
      var s = String(c || '');
      return s.indexOf(TOK_SPLIT) >= 0 || /<<<<<<<\s*SEARCH/i.test(s) || /^[ \t]*={2,}\s*FILE:/im.test(s);
    }) : [];
    var reply = String(d.aiReply || '');
    return codes.length ? codes.join('\n' + TOK_BLOCK + '\n') : reply;
  }

  /* EXTOS_CMD_CENTER_V2_GUARD */
  function processUniReply(d, fromDebounce) {
    if (!d || typeof d !== 'object' || loopState.busy) return;
    if (isBlockedByOtherEngine()) return;

    var activeRepoId = window.__uniLoopRepo || '';
    var fallbackRec = null;
    if (!activeRepoId) {
      var cand = resolveTarget(selectedId);
      var apkCloudOk = !!(cand && cand.kind === 'apk' && (!window.ApkBridge || (typeof window.ApkBridge.isCloudMode === 'function' && window.ApkBridge.isCloudMode())));
      if (cand && cand.kind !== 'extos' && (cand.kind !== 'apk' || apkCloudOk)) fallbackRec = cand;
    }
    var repoId = activeRepoId || (fallbackRec ? fallbackRec.id : '');
    var rec = repoId ? registry[repoId] : null;
    if (!rec) return;

    var patchSrc = extractUniPatchSrc(d);
    var parsed = parsePatch(patchSrc);
    if (parsed.length) {
      var sig = patchSrc.length + ':' + patchSrc.slice(0, 80) + ':' + patchSrc.slice(-80);
      if (sig === loopState.lastReplySig || wasHandledRecently(sig)) return;
      loopState.lastReplySig = sig;
      markHandledGlobally(sig);
      loopState.repoId = repoId;
      window.__uniLoopRepo = repoId;
      if (!activeRepoId) {
        loopState.tries = 0;
        loopState.lastErrSig = '';
        flash(rec.name, 'Auto-injecting ' + parsed.length + ' patch block(s)...', 'info', 2400);
      }
      applyAndPush(repoId, patchSrc);
      return;
    }

    if (!activeRepoId || fromDebounce || d.aiFinal !== true) return;

    var reply = String(d.aiReply || '') + (Array.isArray(d.aiCode) && d.aiCode.length ? ('\n' + d.aiCode.join('\n')) : '');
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
      var dSig = 'delta:' + extra.join(',');
      if (dSig === loopState.lastReplySig) return;
      var deltaPayload = buildPrompt(repoId, loopState.instruction, extra);
      if (sendToAiPane(deltaPayload)) {
        loopState.lastReplySig = dSig;
        loopState.tagRounds++;
        flash(rec.name, 'Sending ' + extra.length + ' requested file(s) -> Gemini', 'info', 2200);
      } else {
        flash(rec.name, 'Failed to send ' + extra.length + ' file(s) to Gemini (check payload size / AI pane)', 'err', 4500);
      }
    } else if (/@part\d+\b/i.test(reply) && loopState.tagRounds < 3) {
      loopState.tagRounds++;
      flash(rec.name, 'Redirecting @partN -> exact @filepath tags...', 'warn', 2400);
      sendToAiPane('There are no @partN chunks. Reply ONLY with exact @filepath paths from ' + rec.id + ', or output the complete ==== FILE: / ===SPLIT=== patch now.');
    } else {
      loopState.repoId = '';
      window.__uniLoopRepo = '';
      flash(rec.name, 'No patch block found in AI reply', 'err', 3500);
    }
  }

  /* EXTOS_CMD_CENTER_V2_MSG_GUARD */
  window.addEventListener('message', function (e) {
    var d = e.data;
    if (!d || typeof d !== 'object') return;
    if (d.usageMetadata && typeof d.usageMetadata === 'object') {
      recordCacheUsage(window.__uniLoopRepo || selectedId, d.usageMetadata);
    }
    if (isBlockedByOtherEngine()) {
      clearUniAutoTimer();
      return;
    }

    var activeRepoId = window.__uniLoopRepo || '';
    if (activeRepoId && typeof d.aiError === 'string' && d.aiError) {
      clearUniAutoTimer();
      var rn = (registry[activeRepoId] && registry[activeRepoId].name) || 'REPO';
      flash(rn, 'AI error: ' + d.aiError.slice(0, 80), 'err', 4500);
      loopState.repoId = '';
      window.__uniLoopRepo = '';
      return;
    }

    if (d.aiStreaming === true) {
      clearUniAutoTimer();
      return;
    }

    if (typeof d.aiReply !== 'string' || loopState.busy) return;

    if (d.aiFinal === true) {
      clearUniAutoTimer();
      processUniReply(d, false);
      return;
    }

    var cand = activeRepoId ? registry[activeRepoId] : resolveTarget(selectedId);
    var apkCloudStreamOk = !!(cand && cand.kind === 'apk' && (activeRepoId || !window.ApkBridge || (typeof window.ApkBridge.isCloudMode === 'function' && window.ApkBridge.isCloudMode())));
    if (!cand || cand.kind === 'extos' || (cand.kind === 'apk' && !apkCloudStreamOk)) return;
    var patchSrc = extractUniPatchSrc(d);
    if (parsePatch(patchSrc).length) {
      clearUniAutoTimer();
      var delay = d.aiReply.indexOf('===END_PATCH===') >= 0 ? 250 : 900;
      uniAutoTimer = setTimeout(function () {
        uniAutoTimer = 0;
        processUniReply(d, true);
      }, delay);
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
    updatePrefixResetBtn();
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
      '#dev-repo-select option{background:#000432;color:#ffffff;}' +
      '#dev-reset-ctx{height:24px;padding:0 6px;border-radius:6px;border:1px solid #ffffff;' +
      'background:#000432;color:#7c8bb5;font:700 11px ui-monospace,Menlo,Consolas,monospace;cursor:pointer;outline:none;}';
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
    devResetCtxBtn = document.createElement('button');
    devResetCtxBtn.id = 'dev-reset-ctx';
    devResetCtxBtn.type = 'button';
    devResetCtxBtn.setAttribute('aria-label', 'Reset Frozen Prefix Cache');
    devResetCtxBtn.addEventListener('click', function () {
      var r = resolveTarget(selectedId);
      resetSessionPrefix(r ? r.id : '', false);
    });
    ins.parentNode.insertBefore(devResetCtxBtn, ins);
    populateSelect(devSelEl);
    updatePrefixResetBtn();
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

  /* EXTOS_NEURAL_IR_MIDDLEWARE_V1 */
  window.NeuralContext = (function () {
    var baselines = {};
    var DEFAULT_MAX_CHARS = 14000;
    var STALE_MS = 30 * 60 * 1000;

    var KNOWN_MSGS = [
      'sendToAI', 'aiReply', 'aiFinal', 'aiCode', 'aiError', 'aiStreaming', 'nutsMode',
      'extVoiceResult', 'extTriggerPayload', 'extVoiceState',
      'trinityOS_pair', 'trinityOS_dir', 'trinityOS_trade',
      'splitViewReady', 'splitViewMenu', 'splitViewTap',
      'voice-scan', 'voice-scan-result', 'voice-act', 'voice-click', 'voice-type', 'voice-scroll',
      'extos-url-update', 'patch_applied', 'patch_pushed', 'extos_event',
      'RELOAD_APP', 'GET_ACTIVE_DOWNLOADS', 'DOWNLOAD_UPDATE'
    ];
    var DOM_IGNORE = {
      'utf-8': 1, 'viewport': 1, 'en': 1, 'text': 1, 'button': 1, 'checkbox': 1,
      'password': 1, 'hidden': 1, 'none': 1, 'auto': 1, 'submit': 1, 'true': 1, 'false': 1
    };
    var CALL_IGNORE = {
      'if': 1, 'for': 1, 'while': 1, 'switch': 1, 'catch': 1, 'return': 1, 'function': 1,
      'typeof': 1, 'new': 1, 'delete': 1, 'void': 1, 'throw': 1, 'await': 1, 'super': 1,
      'parseInt': 1, 'parseFloat': 1, 'String': 1, 'Number': 1, 'Boolean': 1, 'Object': 1,
      'Array': 1, 'RegExp': 1, 'Error': 1, 'Date': 1, 'Math': 1, 'JSON': 1, 'Set': 1, 'Map': 1,
      'Promise': 1, 'URL': 1, 'console': 1, 'setTimeout': 1, 'setInterval': 1,
      'clearTimeout': 1, 'clearInterval': 1, 'encodeURIComponent': 1, 'decodeURIComponent': 1
    };

    function fnv1a(str) {
      var h = 2166136261;
      var s = String(str || '');
      for (var i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = (h + (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24)) >>> 0;
      }
      return ('00000000' + h.toString(16)).slice(-8);
    }

    function uniqPush(arr, val) {
      if (val && arr.indexOf(val) < 0) arr.push(val);
    }

    function computeBraceTimeline(text) {
      var s = String(text || '');
      var n = s.length;
      var lineStart = [0];
      var lineEnd = [];
      var depth = 0, i = 0, prev = '';
      var tplStack = [];
      function pushLn() { lineEnd.push(depth); lineStart.push(depth); }
      while (i < n) {
        var c = s[i], d = s[i + 1];
        if (c === '\n') { pushLn(); i++; continue; }
        if (c === '/' && d === '/') { i += 2; while (i < n && s[i] !== '\n') i++; continue; }
        if (c === '/' && d === '*') {
          i += 2;
          while (i < n && !(s[i] === '*' && s[i + 1] === '/')) { if (s[i] === '\n') pushLn(); i++; }
          i += 2; continue;
        }
        if (c === '"' || c === "'") {
          var q = c; i++;
          while (i < n && s[i] !== q) {
            if (s[i] === '\\') { if (s[i + 1] === '\n') pushLn(); i += 2; continue; }
            if (s[i] === '\n') break;
            i++;
          }
          if (i < n && s[i] === q) i++;
          prev = q; continue;
        }
        if (c === '`') {
          i++;
          while (i < n) {
            if (s[i] === '\\') { if (s[i + 1] === '\n') pushLn(); i += 2; continue; }
            if (s[i] === '\n') { pushLn(); i++; continue; }
            if (s[i] === '`') { i++; break; }
            if (s[i] === '$' && s[i + 1] === '{') { tplStack.push(depth); depth++; i += 2; break; }
            i++;
          }
          prev = '`'; continue;
        }
        if (c === '/') {
          var isRx = prev === '' || /[(,=:\[!&|?{};+\-*%<>~^]/.test(prev);
          if (!isRx && /[A-Za-z]/.test(prev)) {
            isRx = /(?:^|[^\w$.])(?:return|typeof|case|in|of|void|delete|throw|new|else|do)\s*$/.test(s.slice(Math.max(0, i - 14), i));
          }
          if (isRx) {
            var j = i + 1, inCls = false, closed = false;
            while (j < n && s[j] !== '\n') {
              if (s[j] === '\\') { j += 2; continue; }
              if (s[j] === '[') inCls = true;
              else if (s[j] === ']') inCls = false;
              else if (s[j] === '/' && !inCls) { closed = true; break; }
              j++;
            }
            if (closed) { i = j + 1; while (i < n && /[a-z]/i.test(s[i])) i++; prev = ')'; continue; }
          }
          prev = '/'; i++; continue;
        }
        if (c === '{') { depth++; prev = '{'; i++; continue; }
        if (c === '}') {
          depth = Math.max(0, depth - 1);
          if (tplStack.length && tplStack[tplStack.length - 1] === depth) {
            tplStack.pop(); i++;
            while (i < n) {
              if (s[i] === '\\') { if (s[i + 1] === '\n') pushLn(); i += 2; continue; }
              if (s[i] === '\n') { pushLn(); i++; continue; }
              if (s[i] === '`') { i++; break; }
              if (s[i] === '$' && s[i + 1] === '{') { tplStack.push(depth); depth++; i += 2; break; }
              i++;
            }
            prev = '`'; continue;
          }
          prev = '}'; i++; continue;
        }
        if (!/\s/.test(c)) prev = c;
        i++;
      }
      lineEnd.push(depth);
      return { start: lineStart, end: lineEnd };
    }

    function findBlockEnd(lines, idx, tl) {
      var stD = tl.start[idx] || 0;
      var opened = false;
      for (var i = idx; i < lines.length; i++) {
        var eD = tl.end[i] != null ? tl.end[i] : stD;
        var sD = tl.start[i] != null ? tl.start[i] : stD;
        if (eD > stD || (i > idx && sD > stD)) opened = true;
        if (opened && eD <= stD) return i + 1;
        if (!opened && i > idx + 3 && /;\s*$/.test(lines[i])) return i + 1;
      }
      return Math.min(lines.length, idx + 1);
    }

    function ownerOf(syms, lineNo) {
      var best = null;
      for (var i = 0; i < syms.length; i++) {
        var s = syms[i];
        if (lineNo >= s.s && lineNo <= s.e) {
          if (!best || (s.e - s.s) <= (best.e - best.s)) best = s;
        }
      }
      return best ? best.n : '';
    }

    function analyzeJsCode(fp, text, lineOffset) {
      var off = lineOffset || 0;
      var lines = String(text || '').split('\n');
      var tl = computeBraceTimeline(text);
      var syms = [];
      var seen = {};
      var transitions = [];
      var contracts = {
        httpDef: [], httpCall: [],
        msgEmit: [], msgListen: [],
        domHtml: [], domCss: [], domJs: [],
        stateW: [], stateR: []
      };

      function addSym(name, args, sLine, eLine, kind) {
        if (!name || seen[name + '@' + sLine]) return;
        seen[name + '@' + sLine] = 1;
        var cleanArgs = String(args || '').replace(/\s+/g, '').slice(0, 28);
        syms.push({ n: name, a: cleanArgs, s: sLine + off, e: Math.max(sLine, eLine) + off, k: kind, rs: sLine, re: Math.max(sLine, eLine) });
      }

      for (var i = 0; i < lines.length; i++) {
        var trimmed = lines[i].trim();
        if (!trimmed || trimmed.indexOf('//') === 0 || trimmed.indexOf('/*') === 0 || trimmed.indexOf('*') === 0) continue;
        var depth = tl.start[i] || 0;
        if (depth > 2) continue;

        var m;
        if ((m = /^(?:export\s+(?:default\s+)?)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(([^)]*)\)/.exec(trimmed))) {
          addSym(m[1], m[2], i + 1, findBlockEnd(lines, i, tl), 'fn');
        } else if ((m = /^(?:export\s+(?:default\s+)?)?class\s+([A-Za-z_$][\w$]*)/.exec(trimmed))) {
          addSym(m[1], '', i + 1, findBlockEnd(lines, i, tl), 'cls');
        } else if ((m = /^(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?(?:\(([^)]*)\)\s*=>|function\s*\*?\s*\(([^)]*)\)|([A-Za-z_$][\w$]*)\s*=>)/.exec(trimmed))) {
          addSym(m[1], m[2] || m[3] || m[4] || '', i + 1, findBlockEnd(lines, i, tl), 'fn');
        } else if (depth <= 1 && (m = /^(?:window|globalThis|self)\.([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?(?:function\s*\(([^)]*)\)|\(|\{)/.exec(trimmed))) {
          addSym('window.' + m[1], m[2] || '', i + 1, findBlockEnd(lines, i, tl), 'exp');
        } else if ((m = /^if\s*\([^)]*pathname\s*===\s*['"`](\/[^'"`]+)['"`]/.exec(trimmed))) {
          addSym('route:' + m[1], '', i + 1, findBlockEnd(lines, i, tl), 'rt');
        } else if (depth === 2 && (m = /^([A-Za-z_$][\w$]*)\s*:\s*(?:async\s+)?function\s*\(([^)]*)\)/.exec(trimmed))) {
          addSym(m[1], m[2], i + 1, findBlockEnd(lines, i, tl), 'mth');
        }
      }

      var routeRe = /['"`](\/(?:api\/[\w\-./]+|dev\/api\/[\w\-]+|bridge\/[\w\-]+|control|state|ticks-batch|ticks|status|trade|ping|monitor|health|dev|extos))['"`]/g;
      var jsIdRe = /(?:getElementById|\$|querySelector(?:All)?)\(\s*['"`]#?([A-Za-z][A-Za-z0-9_-]{1,48})['"`]\s*\)/g;
      var stRe = /\b(state|botsettings|settings|cfg|devWorkspace|registry|repoFiles)\.([A-Za-z_$][\w$]{1,36})\b/g;
      var lsRe = /(?:localStorage|sessionStorage)\.(getItem|setItem)\(\s*['"`]([^'"`]{3,60})['"`]/g;

      for (var li = 0; li < lines.length; li++) {
        var ln = lines[li];
        var absLn = li + 1 + off;
        var m2;

        routeRe.lastIndex = 0;
        while ((m2 = routeRe.exec(ln))) {
          var rt = m2[1];
          var isDef = /(?:pathname\s*===|pathname\.indexOf|app\.(?:get|post|put|delete)|router\.(?:get|post))/.test(ln) ||
            (fp === 'devpatch.js' && /\/dev\/api\/|\/api\/context-/.test(ln));
          uniqPush(isDef ? contracts.httpDef : contracts.httpCall, rt);
        }

        if (/(?:postMessage|sendMessage|broadcast|emitBridge)\s*\(/.test(ln)) {
          var tm = /type\s*:\s*['"`]([A-Za-z0-9_.:-]+)['"`]/.exec(ln);
          if (tm) uniqPush(contracts.msgEmit, tm[1]);
          for (var k = 0; k < KNOWN_MSGS.length; k++) {
            if (ln.indexOf(KNOWN_MSGS[k]) >= 0) uniqPush(contracts.msgEmit, KNOWN_MSGS[k]);
          }
        }
        if (/(?:\.type\s*===|case\s+['"`]|onMessage|addEventListener\s*\(\s*['"`]message['"`])/.test(ln)) {
          var lm = /(?:type\s*===|case)\s*['"`]([A-Za-z0-9_.:-]+)['"`]/.exec(ln);
          if (lm) uniqPush(contracts.msgListen, lm[1]);
        }
        for (var k2 = 0; k2 < KNOWN_MSGS.length; k2++) {
          var mk = KNOWN_MSGS[k2];
          if (ln.indexOf(mk) >= 0) {
            if (/(?:postMessage|sendMessage|broadcast|emitBridge)/.test(ln)) uniqPush(contracts.msgEmit, mk);
            else if (/(?:\bd\.|\bmsg\.|\bdata\.|\be\.data|===)/.test(ln)) uniqPush(contracts.msgListen, mk);
          }
        }

        jsIdRe.lastIndex = 0;
        while ((m2 = jsIdRe.exec(ln))) {
          if (!DOM_IGNORE[m2[1]]) uniqPush(contracts.domJs, '#' + m2[1]);
        }

        stRe.lastIndex = 0;
        while ((m2 = stRe.exec(ln))) {
          var sk = m2[1] + '.' + m2[2];
          var tail = ln.slice(m2.index + m2[0].length, m2.index + m2[0].length + 12);
          var isW = /^\s*(?:=[^=]|\+=|-=|\+\+|--)/.test(tail);
          uniqPush(isW ? contracts.stateW : contracts.stateR, sk);
        }
        lsRe.lastIndex = 0;
        while ((m2 = lsRe.exec(ln))) {
          uniqPush(m2[1] === 'setItem' ? contracts.stateW : contracts.stateR, 'ls:' + m2[2]);
        }

        var trig = '';
        var handler = '';
        var evM = /(?:\$\(\s*['"`]([^'"`]+)['"`]\s*\)|getElementById\(\s*['"`]([^'"`]+)['"`]\s*\)|(\w+))\??\.addEventListener\(\s*['"`](click|change|input|submit|message|keydown)['"`]\s*,\s*(?:([A-Za-z_$][\w$]*)|(?:async\s+)?function|\()/.exec(ln);
        if (evM) {
          var tgt = evM[1] ? ('#' + evM[1]) : (evM[2] ? ('#' + evM[2]) : (evM[3] || 'el'));
          trig = evM[4] + ':' + tgt;
          handler = evM[5] || ownerOf(syms, absLn) || ('anon@L' + absLn);
        } else if (/chrome\.runtime\.onMessage\.addListener/.test(ln)) {
          trig = 'chrome.onMessage';
          handler = ownerOf(syms, absLn) || ('onMsg@L' + absLn);
        } else if ((evM = /pathname\s*===\s*['"`](\/[^'"`]+)['"`]/.exec(ln))) {
          trig = 'http:' + evM[1];
          handler = ownerOf(syms, absLn) || ('route@L' + absLn);
        }

        if (trig && transitions.length < 18) {
          var endIdx = findBlockEnd(lines, li, tl);
          var bodyChunk = lines.slice(li, Math.min(endIdx, li + 45)).join('\n');
          var writes = [];
          var emits = [];
          var calls = [];
          var wm;
          var wrRe = /(?:localStorage|sessionStorage)\.setItem\(\s*['"`]([^'"`]+)['"`]|\b(devWorkspace|devBusy|devReq|devLastPatch|selectedId|registry|state)\b\s*(?:\[[^\]]+\]|\.\w+)?\s*=[^=]/g;
          while ((wm = wrRe.exec(bodyChunk)) && writes.length < 4) {
            uniqPush(writes, wm[1] ? ('ls:' + wm[1]) : wm[2]);
          }
          if (/postMessage\s*\(/.test(bodyChunk)) uniqPush(emits, 'postMessage');
          if (/chrome\.runtime\.sendMessage/.test(bodyChunk)) uniqPush(emits, 'chrome.sendMessage');
          var fm;
          var ftRe = /fetch\(\s*['"`]([^'"`]{2,48})['"`]/g;
          while ((fm = ftRe.exec(bodyChunk)) && emits.length < 3) uniqPush(emits, 'fetch:' + fm[1]);
          var cm;
          var cRe = /\b([A-Za-z_$][\w$]{2,})\s*\(/g;
          while ((cm = cRe.exec(bodyChunk)) && calls.length < 4) {
            if (!CALL_IGNORE[cm[1]] && cm[1] !== handler) uniqPush(calls, cm[1]);
          }
          transitions.push({ trig: trig, fn: handler, w: writes, em: emits, cal: calls });
        }
      }

      var fnCalls = {};
      for (var si = 0; si < syms.length && si < 40; si++) {
        var sym = syms[si];
        if (sym.k !== 'fn' && sym.k !== 'mth' && sym.k !== 'exp') continue;
        var seg = lines.slice(sym.rs - 1, Math.min(sym.re, sym.rs + 120)).join('\n');
        var rawOut = [];
        var cRe2 = /\b([A-Za-z_$][\w$]{2,}(?:\.[A-Za-z_$][\w$]{2,})?)\s*\(/g;
        var cm2;
        while ((cm2 = cRe2.exec(seg)) && rawOut.length < 30) {
          var cname = cm2[1];
          var tailName = cname.indexOf('.') >= 0 ? cname.split('.').pop() : cname;
          if (CALL_IGNORE[cname] || CALL_IGNORE[tailName] || cname === sym.n || tailName === sym.n) continue;
          uniqPush(rawOut, cname);
        }
        if (rawOut.length) fnCalls[sym.n] = rawOut;
      }

      return { syms: syms, transitions: transitions, contracts: contracts, fnCalls: fnCalls };
    }

    function analyzeFile(fp, text) {
      var src = String(text || '');
      var lines = src.split('\n');
      var res = {
        path: fp,
        bytes: src.length,
        lines: lines.length,
        hash: fnv1a(src),
        syms: [],
        transitions: [],
        fnCalls: {},
        contracts: {
          httpDef: [], httpCall: [],
          msgEmit: [], msgListen: [],
          domHtml: [], domCss: [], domJs: [],
          stateW: [], stateR: []
        }
      };

      if (/\.(js|mjs|cjs|ts|jsx|tsx)$/i.test(fp)) {
        var jr = analyzeJsCode(fp, src, 0);
        res.syms = jr.syms;
        res.transitions = jr.transitions;
        res.fnCalls = jr.fnCalls;
        res.contracts = jr.contracts;
        return res;
      }

      if (/\.html?$/i.test(fp)) {
        var idRe = /\bid=["']([A-Za-z][A-Za-z0-9_-]{1,48})["']/g;
        var scriptSrcRe = /<script\b[^>]*\bsrc=["']([^"']+)["']/gi;
        var m;
        for (var i = 0; i < lines.length; i++) {
          idRe.lastIndex = 0;
          while ((m = idRe.exec(lines[i]))) {
            if (!DOM_IGNORE[m[1]]) uniqPush(res.contracts.domHtml, '#' + m[1]);
          }
          scriptSrcRe.lastIndex = 0;
          while ((m = scriptSrcRe.exec(lines[i]))) {
            res.syms.push({ n: 'src:' + m[1], a: '', s: i + 1, e: i + 1, k: 'inc' });
          }
        }
        var inlineRe = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
        while ((m = inlineRe.exec(src))) {
          if (/\bsrc\s*=/i.test(m[1] || '')) continue;
          var beforeLn = src.slice(0, m.index).split('\n').length - 1;
          var sub = analyzeJsCode(fp, m[2] || '', beforeLn);
          res.syms = res.syms.concat(sub.syms);
          res.transitions = res.transitions.concat(sub.transitions);
          Object.keys(sub.fnCalls).forEach(function (k) { res.fnCalls[k] = sub.fnCalls[k]; });
          ['httpDef', 'httpCall', 'msgEmit', 'msgListen', 'domJs', 'stateW', 'stateR'].forEach(function (ck) {
            sub.contracts[ck].forEach(function (v) { uniqPush(res.contracts[ck], v); });
          });
        }
        return res;
      }

      if (/\.css$/i.test(fp)) {
        var cssIdRe = /(?:^|[\s,>+~])#([A-Za-z][A-Za-z0-9_-]{1,48})\b/g;
        var cssVarRe = /(--[a-zA-Z0-9_-]{2,36})\s*:/g;
        var mc;
        for (var ci = 0; ci < lines.length; ci++) {
          cssIdRe.lastIndex = 0;
          while ((mc = cssIdRe.exec(lines[ci]))) {
            if (!/^[0-9a-f]{3,8}$/i.test(mc[1])) uniqPush(res.contracts.domCss, '#' + mc[1]);
          }
          cssVarRe.lastIndex = 0;
          while ((mc = cssVarRe.exec(lines[ci])) && res.syms.length < 16) {
            res.syms.push({ n: mc[1], a: '', s: ci + 1, e: ci + 1, k: 'var' });
          }
        }
        return res;
      }

      if (/\.json$/i.test(fp)) {
        try {
          var obj = JSON.parse(src);
          if (obj && typeof obj === 'object') {
            Object.keys(obj).slice(0, 16).forEach(function (k) {
              res.syms.push({ n: k, a: '', s: 1, e: lines.length, k: 'key' });
            });
            if (fp.endsWith('manifest.json')) {
              if (obj.background && obj.background.service_worker) res.syms.push({ n: 'bg:' + obj.background.service_worker, a: '', s: 1, e: 1, k: 'cfg' });
              if (Array.isArray(obj.permissions)) res.syms.push({ n: 'perms:' + obj.permissions.slice(0, 8).join('+'), a: '', s: 1, e: 1, k: 'cfg' });
            } else if (fp.endsWith('package.json') && obj.scripts) {
              Object.keys(obj.scripts).slice(0, 6).forEach(function (sk) {
                res.syms.push({ n: 'npm:' + sk, a: '', s: 1, e: 1, k: 'cfg' });
              });
            }
          }
        } catch (e) {}
        return res;
      }

      if (/\.(kt|java)$/i.test(fp)) {
        for (var ki = 0; ki < lines.length && res.syms.length < 24; ki++) {
          var km = /^\s*(?:public|private|protected|internal|override|suspend|open|data|\s)*(?:(class|interface|object)\s+([A-Za-z_]\w*)|(?:fun|[\w<>\[\]]+)\s+([A-Za-z_]\w*)\s*\(([^)]*)\))/.exec(lines[ki]);
          if (km) {
            var nm = km[2] || km[3];
            if (nm && !CALL_IGNORE[nm]) res.syms.push({ n: nm, a: (km[4] || '').slice(0, 24), s: ki + 1, e: ki + 1, k: km[1] ? 'cls' : 'fn' });
          }
        }
      } else if (/\.xml$/i.test(fp)) {
        for (var xi = 0; xi < lines.length && res.syms.length < 24; xi++) {
          var xm = /<(activity|service|receiver|uses-permission)\b[^>]*android:name=["']([^"']+)["']|android:id=["']@\+?id\/([^"']+)["']/.exec(lines[xi]);
          if (xm) {
            if (xm[3]) uniqPush(res.contracts.domHtml, '#' + xm[3]);
            else res.syms.push({ n: xm[1] + ':' + xm[2].split('.').pop(), a: '', s: xi + 1, e: xi + 1, k: 'xml' });
          }
        }
      } else if (/\.py$/i.test(fp)) {
        for (var pi = 0; pi < lines.length && res.syms.length < 24; pi++) {
          var pm = /^\s*(?:async\s+)?(def|class)\s+([A-Za-z_]\w*)\s*(?:\(([^)]*)\))?/.exec(lines[pi]);
          if (pm) res.syms.push({ n: pm[2], a: (pm[3] || '').slice(0, 24), s: pi + 1, e: pi + 1, k: pm[1] === 'class' ? 'cls' : 'fn' });
        }
      }
      return res;
    }

    function buildRepoModel(repoId, ws) {
      var paths = Object.keys(ws || {}).sort();
      var files = {};
      var fileHashes = {};
      var globalSymOwner = {};
      var contracts = { http: {}, msg: {}, dom: {}, state: {} };

      function ensure(map, k, factory) {
        if (!map[k]) map[k] = factory();
        return map[k];
      }

      for (var i = 0; i < paths.length; i++) {
        var fp = paths[i];
        var info = analyzeFile(fp, ws[fp]);
        files[fp] = info;
        fileHashes[fp] = info.hash;
        for (var s = 0; s < info.syms.length; s++) {
          var sn = info.syms[s].n;
          if (!globalSymOwner[sn]) globalSymOwner[sn] = fp;
        }
        info.contracts.httpDef.forEach(function (k) { uniqPush(ensure(contracts.http, k, function () { return { def: [], call: [] }; }).def, fp); });
        info.contracts.httpCall.forEach(function (k) { uniqPush(ensure(contracts.http, k, function () { return { def: [], call: [] }; }).call, fp); });
        info.contracts.msgEmit.forEach(function (k) { uniqPush(ensure(contracts.msg, k, function () { return { emit: [], listen: [] }; }).emit, fp); });
        info.contracts.msgListen.forEach(function (k) { uniqPush(ensure(contracts.msg, k, function () { return { emit: [], listen: [] }; }).listen, fp); });
        info.contracts.domHtml.forEach(function (k) { uniqPush(ensure(contracts.dom, k, function () { return { html: [], css: [], js: [] }; }).html, fp); });
        info.contracts.domCss.forEach(function (k) { uniqPush(ensure(contracts.dom, k, function () { return { html: [], css: [], js: [] }; }).css, fp); });
        info.contracts.domJs.forEach(function (k) { uniqPush(ensure(contracts.dom, k, function () { return { html: [], css: [], js: [] }; }).js, fp); });
        info.contracts.stateW.forEach(function (k) { uniqPush(ensure(contracts.state, k, function () { return { w: [], r: [] }; }).w, fp); });
        info.contracts.stateR.forEach(function (k) { uniqPush(ensure(contracts.state, k, function () { return { w: [], r: [] }; }).r, fp); });
      }

      var callEdges = {};
      var BOUNDARY_API = { 'fetch': 1, 'postMessage': 1, 'chrome.runtime.sendMessage': 1, 'localStorage.setItem': 1, 'indexedDB.open': 1 };
      for (var pi = 0; pi < paths.length; pi++) {
        var f = paths[pi];
        var fc = files[f].fnCalls || {};
        var fnNames = Object.keys(fc);
        for (var fi = 0; fi < fnNames.length; fi++) {
          var caller = fnNames[fi];
          var resolved = [];
          var rawList = fc[caller];
          for (var ci = 0; ci < rawList.length && resolved.length < 10; ci++) {
            var target = rawList[ci];
            var tail = target.indexOf('.') >= 0 ? target.split('.').pop() : target;
            if (globalSymOwner[target] || globalSymOwner[tail] || BOUNDARY_API[target] || BOUNDARY_API[tail]) {
              uniqPush(resolved, target);
            }
          }
          if (resolved.length) callEdges[f + ':' + caller] = resolved;
        }
      }

      var repoHash = fnv1a(paths.map(function (p) { return p + ':' + fileHashes[p]; }).join('|'));
      return {
        repoId: repoId,
        paths: paths,
        files: files,
        fileHashes: fileHashes,
        hash: repoHash,
        callEdges: callEdges,
        contracts: contracts,
        ts: Date.now()
      };
    }

    function fmtSymRow(info, maxSyms) {
      var kb = (info.bytes / 1024).toFixed(1) + 'KB';
      var list = info.syms.slice(0, maxSyms || 14).map(function (s) {
        return s.n + (s.a ? '(' + s.a + ')' : '') + '@L' + s.s + (s.e > s.s ? '-' + s.e : '');
      });
      return 'F:' + info.path + '|' + kb + '|' + info.lines + 'L' + (list.length ? '|' + list.join(',') : '');
    }

    function fmtTransition(fp, tr) {
      var segs = ['TRIG:' + fp + ':' + tr.trig, 'FN:' + tr.fn];
      if (tr.w.length) segs.push('W:' + tr.w.join(','));
      if (tr.em.length) segs.push('EMIT:' + tr.em.join(','));
      if (tr.cal.length) segs.push('CALL:' + tr.cal.join(','));
      return segs.join(' -> ');
    }

    function renderFull(model, opts) {
      var maxChars = Number(opts.maxChars) || DEFAULT_MAX_CHARS;
      var selSet = {};
      (opts.selectedFiles || []).forEach(function (f) { selSet[f] = 1; });
      var ordered = model.paths.slice().sort(function (a, b) {
        return (selSet[b] ? 1 : 0) - (selSet[a] ? 1 : 0) || (a < b ? -1 : 1);
      });

      var out = [
        '=== NEURAL_IR v1 | REPO: ' + model.repoId + ' | KIND: ' + (opts.kind || 'repo') + ' | FILES: ' + model.paths.length + ' | HASH: ' + model.hash + ' | MODE: FULL ===',
        '@SYMTAB'
      ];
      var chars = out.join('\n').length;

      for (var i = 0; i < ordered.length; i++) {
        var row = fmtSymRow(model.files[ordered[i]], selSet[ordered[i]] ? 18 : 10);
        if (chars + row.length > maxChars * 0.50 && i > 8) {
          out.push('...+' + (ordered.length - i) + ' files omitted (budget cap)');
          break;
        }
        out.push(row);
        chars += row.length + 1;
      }

      var edgeKeys = Object.keys(model.callEdges).sort(function (a, b) {
        var fa = a.split(':')[0], fb = b.split(':')[0];
        return (selSet[fb] ? 1 : 0) - (selSet[fa] ? 1 : 0) || (a < b ? -1 : 1);
      });
      if (edgeKeys.length && chars < maxChars * 0.72) {
        out.push('@CALLGRAPH');
        for (var ei = 0; ei < edgeKeys.length && ei < 55; ei++) {
          var ek = edgeKeys[ei];
          var eLine = ek + ' -> ' + model.callEdges[ek].join(',');
          if (chars + eLine.length > maxChars * 0.74) break;
          out.push(eLine);
          chars += eLine.length + 1;
        }
      }

      var trLines = [];
      for (var ti = 0; ti < ordered.length; ti++) {
        var fInfo = model.files[ordered[ti]];
        for (var tj = 0; tj < fInfo.transitions.length && trLines.length < 35; tj++) {
          trLines.push(fmtTransition(fInfo.path, fInfo.transitions[tj]));
        }
      }
      if (trLines.length && chars < maxChars * 0.86) {
        out.push('@STATEMATRIX');
        for (var k = 0; k < trLines.length; k++) {
          if (chars + trLines[k].length > maxChars * 0.88) break;
          out.push(trLines[k]);
          chars += trLines[k].length + 1;
        }
      }

      var cLines = [];
      Object.keys(model.contracts.http).sort().forEach(function (r) {
        var c = model.contracts.http[r];
        cLines.push('HTTP:' + r + '|DEF:' + (c.def.join(',') || '-') + '|CALL:' + (c.call.join(',') || '-'));
      });
      Object.keys(model.contracts.msg).sort().forEach(function (m) {
        var c = model.contracts.msg[m];
        if (c.emit.length || c.listen.length) {
          cLines.push('MSG:' + m + '|EMIT:' + (c.emit.join(',') || '-') + '|LISTEN:' + (c.listen.join(',') || '-'));
        }
      });
      Object.keys(model.contracts.dom).sort().forEach(function (d) {
        var c = model.contracts.dom[d];
        var layers = (c.html.length ? 1 : 0) + (c.css.length ? 1 : 0) + (c.js.length ? 1 : 0);
        if (layers >= 2 && cLines.length < 70) {
          cLines.push('DOM:' + d + '|H:' + (c.html.slice(0, 2).join(',') || '-') + '|C:' + (c.css.slice(0, 2).join(',') || '-') + '|J:' + (c.js.slice(0, 3).join(',') || '-'));
        }
      });
      Object.keys(model.contracts.state).sort().forEach(function (s) {
        var c = model.contracts.state[s];
        if (c.w.length && c.r.length && cLines.length < 95) {
          cLines.push('STATE:' + s + '|W:' + c.w.slice(0, 3).join(',') + '|R:' + c.r.slice(0, 3).join(','));
        }
      });

      if (cLines.length && chars < maxChars) {
        out.push('@CONTRACTS');
        for (var ci = 0; ci < cLines.length; ci++) {
          if (chars + cLines[ci].length > maxChars) break;
          out.push(cLines[ci]);
          chars += cLines[ci].length + 1;
        }
      }

      out.push('=== END_NEURAL_IR ===');
      return out.join('\n');
    }

    function renderDelta(prev, next, opts) {
      var added = [], modified = [], removed = [];
      next.paths.forEach(function (p) {
        if (!prev.fileHashes[p]) added.push(p);
        else if (prev.fileHashes[p] !== next.fileHashes[p]) modified.push(p);
      });
      prev.paths.forEach(function (p) {
        if (!next.fileHashes[p]) removed.push(p);
      });

      if (!added.length && !modified.length && !removed.length) {
        return {
          mode: 'UNCHANGED',
          text: '=== NEURAL_IR_DELTA | REPO: ' + next.repoId + ' | KIND: ' + (opts.kind || 'repo') + ' | STATUS: UNCHANGED | BASE_HASH: ' + next.hash + ' | FILES: ' + next.paths.length + ' ==='
        };
      }

      var touched = added.concat(modified);
      var out = [
        '=== NEURAL_IR_DELTA | REPO: ' + next.repoId + ' | KIND: ' + (opts.kind || 'repo') + ' | PREV: ' + prev.hash + ' -> HASH: ' + next.hash + ' | +:' + added.length + ' ~:' + modified.length + ' -:' + removed.length + ' ==='
      ];
      if (removed.length) out.push('@REMOVED: ' + removed.join(', '));
      out.push('@SYMTAB_DELTA');
      touched.forEach(function (fp) {
        var tag = prev.fileHashes[fp] ? '~' : '+';
        var curInfo = next.files[fp];
        var oldSyms = prev.files[fp] ? prev.files[fp].syms.map(function (s) { return s.n; }) : [];
        var newSyms = curInfo.syms.map(function (s) { return s.n; });
        var symPlus = newSyms.filter(function (n) { return oldSyms.indexOf(n) < 0; });
        var symMinus = oldSyms.filter(function (n) { return newSyms.indexOf(n) < 0; });
        out.push(tag + fmtSymRow(curInfo, 16) +
          (symPlus.length ? ' [+' + symPlus.slice(0, 6).join(',') + ']' : '') +
          (symMinus.length ? ' [-' + symMinus.slice(0, 6).join(',') + ']' : ''));
      });

      var edgeOut = [];
      touched.forEach(function (fp) {
        Object.keys(next.callEdges).forEach(function (ek) {
          if (ek.indexOf(fp + ':') === 0 && edgeOut.length < 25) {
            edgeOut.push(ek + ' -> ' + next.callEdges[ek].join(','));
          }
        });
      });
      if (edgeOut.length) {
        out.push('@CALLGRAPH_DELTA');
        edgeOut.forEach(function (l) { out.push(l); });
      }

      var trOut = [];
      touched.forEach(function (fp) {
        (next.files[fp].transitions || []).forEach(function (tr) {
          if (trOut.length < 15) trOut.push(fmtTransition(fp, tr));
        });
      });
      if (trOut.length) {
        out.push('@STATEMATRIX_DELTA');
        trOut.forEach(function (l) { out.push(l); });
      }

      out.push('=== END_NEURAL_IR_DELTA ===');
      return { mode: 'DELTA', text: out.join('\n') };
    }

    function compile(repoId, workspaceMap, opts) {
      opts = opts || {};
      var id = String(repoId || 'UNKNOWN');
      var model = buildRepoModel(id, workspaceMap || {});
      var prev = baselines[id];
      var isStale = !prev || (Date.now() - prev.ts > STALE_MS);

      if (opts.forceFull || isStale) {
        var fullText = renderFull(model, opts);
        baselines[id] = model;
        return { mode: 'FULL', hash: model.hash, chars: fullText.length, text: fullText, model: model };
      }

      var delta = renderDelta(prev, model, opts);
      baselines[id] = model;
      return { mode: delta.mode, hash: model.hash, chars: delta.text.length, text: delta.text, model: model };
    }

    function resetBaseline(repoId) {
      if (repoId) delete baselines[repoId];
      else baselines = {};
    }

    function buildAtlas(rec, ws, allRepos) {
      var filtered = {};
      Object.keys(ws || {}).forEach(function (p) {
        if (!PROTECTED_RE.test(p)) filtered[p] = ws[p];
      });
      var model = buildRepoModel(rec.id, filtered);
      var regSummary = (allRepos || []).map(function (x) { return x.name + '(' + x.kind + ')'; }).join(', ');
      var irText = 'ALL_REGISTERED_REPOS: ' + regSummary + '\n' + renderFull(model, { kind: rec.kind, maxChars: 18000 });
      var fileCards = model.paths.map(function (p) {
        var fi = model.files[p];
        return {
          repo: rec.name, path: p, bytes: fi.bytes, lines: fi.lines,
          mirrorStatus: 'UNIQUE', role: rec.kind,
          symbols: fi.syms.slice(0, 20).map(function (s) { return s.n; })
        };
      });
      function toRefs(map, aKey, bKey, outA, outB) {
        var res = {};
        Object.keys(map).forEach(function (k) {
          res[k] = {};
          res[k][outA] = (map[k][aKey] || []).map(function (f) { return { repo: rec.name, file: f, line: 1 }; });
          res[k][outB] = (map[k][bKey] || []).map(function (f) { return { repo: rec.name, file: f, line: 1 }; });
        });
        return res;
      }
      var domMap = {};
      Object.keys(model.contracts.dom).forEach(function (k) {
        var d = model.contracts.dom[k];
        domMap[k] = {
          html: d.html.map(function (f) { return { repo: rec.name, file: f, line: 1 }; }),
          css: d.css.map(function (f) { return { repo: rec.name, file: f, line: 1 }; }),
          js: d.js.map(function (f) { return { repo: rec.name, file: f, line: 1 }; })
        };
      });
      return {
        ok: true,
        universal: true,
        selfRepo: rec.name,
        repoId: rec.id,
        fileCount: fileCards.length,
        atlasHash: 'nir-' + rec.id + '-' + model.hash,
        estimatedTokens: Math.ceil(irText.length / 3.8),
        atlas: irText,
        files: fileCards,
        contracts: {
          http: toRefs(model.contracts.http, 'def', 'call', 'definedIn', 'calledBy'),
          msg: toRefs(model.contracts.msg, 'emit', 'listen', 'emitters', 'listeners'),
          dom: domMap,
          state: toRefs(model.contracts.state, 'w', 'r', 'writers', 'readers')
        }
      };
    }

    return {
      compile: compile,
      resetBaseline: resetBaseline,
      buildAtlas: buildAtlas,
      getHash: function (repoId) { return baselines[repoId] ? baselines[repoId].hash : ''; }
    };
  })();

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
    validateFile: validateFile,
    reloadPanesForRepo: reloadPanesForRepo,
    watchPagesBuildAndReload: watchPagesBuildAndReload,
    watchRenderDeployAndReload: watchRenderDeployAndReload,
    postPushVerify: postPushVerify,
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
    buildPrompt: buildPrompt,
    resetSessionPrefix: resetSessionPrefix,
    getPrefixStats: getPrefixStats,
    recordCacheUsage: recordCacheUsage,
    applyAndPush: applyAndPush,
    refreshUi: refreshAllTargetSelects,
    getCachedFiles: function (repoId) {
      var rec = resolveTarget(repoId);
      return (rec && repoFiles[rec.id]) ? repoFiles[rec.id] : null;
    },
    ensureRepoLoaded: ensureRepoLoaded,
    isFullySynced: function (repoId) {
      var rec = resolveTarget(repoId);
      return !!(rec && fullSynced[rec.id]);
    },
    applyHotDelta: function (repoId, upserts, deletes) {
      var rec = resolveTarget(repoId);
      if (!rec) return;
      if (!repoFiles[rec.id]) repoFiles[rec.id] = {};
      if (!repoShas[rec.id]) repoShas[rec.id] = {};
      if (upserts && typeof upserts === 'object') {
        Object.keys(upserts).forEach(function (fp) {
          var v = upserts[fp];
          var txt = (typeof v === 'string') ? v : (v && typeof v.content === 'string' ? v.content : '');
          var sha = (v && typeof v.sha === 'string') ? v.sha : '';
          repoFiles[rec.id][fp] = txt.replace(/\r\n/g, '\n');
          if (sha) repoShas[rec.id][fp] = sha;
          recordOverlayMutation(rec.id, fp, repoFiles[rec.id][fp]);
          dbPutFile(rec.id, fp, repoShas[rec.id][fp] || '', repoFiles[rec.id][fp]);
        });
      }
      if (Array.isArray(deletes)) {
        deletes.forEach(function (fp) {
          delete repoFiles[rec.id][fp];
          delete repoShas[rec.id][fp];
          recordOverlayMutation(rec.id, fp, null);
          dbDelFile(rec.id, fp);
        });
      }
    }
  };
})();
