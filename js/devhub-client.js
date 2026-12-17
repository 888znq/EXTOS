/* EXTOS_CMD_CENTER_V2 - Atomic-Preflight DEV_HUB Client + Firebase Sync + Atomic GH Fallback + 3-Type Post-Push */
(function () {
  'use strict';

  var LS_URL  = 'split-view:devhub-url';
  var LS_KEY  = 'split-view:devhub-key';
  var LS_MODE = 'split-view:devhub-mode';
  var DEFAULT_URL = 'https://script.google.com/macros/s/AKfycbwH5meWzpdJIK_EAXW_T-7Mc-tXnqekRzIFcukeD6qAn5D3A1miYZj1hiV64Jx6LNpJ/exec';
  var DEFAULT_KEY = '';
  var GH_OWNER = '888znq';

  var FALLBACK_REPOS = [
    'EXTOS', 'DRVBOT', 'FFTBOT', 'GeminiLiteVoice', 'selfpatch-apk', 'ptt-apk',
    'CMP', 'THN', 'BCK', 'FFM', 'MIP', 'mtg', 'OFF', 'PTT', 'SYN', 'SYS', 'TNL'
  ];

  var APK_REPOS = { 'selfpatch-apk': true, 'ptt-apk': true };
  var EXCLUDED_REPOS = { 'pttapk': true };

  // Case-insensitive cache of canonical repo metadata from DEV_HUB / UniversalRepo
  var repoMetaByLower = {};

  function fbKeysUrl() {
    var cfg = window.SPLIT_FIREBASE_CONFIG || {};
    if (!cfg.databaseURL) return '';
    return String(cfg.databaseURL).replace(/\/+$/, '') + '/splitView/keys.json';
  }

  function getConfig() {
    var storedUrl = '', storedKey = '', storedMode = '';
    try {
      storedUrl  = (localStorage.getItem(LS_URL) || '').trim();
      storedKey  = (localStorage.getItem(LS_KEY) || '').trim();
      storedMode = (localStorage.getItem(LS_MODE) || '').trim();
    } catch (e) {}
    var url    = storedUrl || DEFAULT_URL || '';
    var apiKey = storedKey || DEFAULT_KEY || '';
    var mode   = storedMode || (url ? 'hub' : 'gh');
    if (mode !== 'hub' && mode !== 'gh') mode = url ? 'hub' : 'gh';
    return { url: url, apiKey: apiKey, mode: mode };
  }

  function setConfig(cfg) {
    var cur = getConfig();
    var nextUrl  = cfg && cfg.url !== undefined ? String(cfg.url).trim() : cur.url;
    var nextKey  = cfg && cfg.apiKey !== undefined ? String(cfg.apiKey).trim() : cur.apiKey;
    var nextMode = cfg && cfg.mode !== undefined ? String(cfg.mode).trim() : cur.mode;
    if (nextMode !== 'hub' && nextMode !== 'gh') nextMode = nextUrl ? 'hub' : 'gh';
    try {
      localStorage.setItem(LS_URL, nextUrl);
      localStorage.setItem(LS_KEY, nextKey);
      localStorage.setItem(LS_MODE, nextMode);
    } catch (e) {}
    saveConfigToFirebase({ devHubUrl: nextUrl, devHubKey: nextKey });
    return { url: nextUrl, apiKey: nextKey, mode: nextMode };
  }

  async function saveConfigToFirebase(patch) {
    var u = fbKeysUrl();
    if (!u) return false;
    try {
      var r = await fetch(u, {
        method: 'PATCH',
        body: JSON.stringify(Object.assign({ updatedAt: Date.now() }, patch)),
        cache: 'no-store'
      });
      return r.ok;
    } catch (e) { return false; }
  }

  async function syncConfigFromFirebase() {
    var u = fbKeysUrl();
    if (!u) return getConfig();
    try {
      var r = await fetch(u, { cache: 'no-store' });
      if (!r.ok) return getConfig();
      var obj = await r.json();
      if (obj && typeof obj === 'object') {
        var rawStoredUrl = '';
        var rawStoredKey = '';
        try {
          rawStoredUrl = (localStorage.getItem(LS_URL) || '').trim();
          rawStoredKey = (localStorage.getItem(LS_KEY) || '').trim();
        } catch (e0) {}
        var updated = false;
        if (!rawStoredUrl && typeof obj.devHubUrl === 'string' && obj.devHubUrl.trim()) {
          localStorage.setItem(LS_URL, obj.devHubUrl.trim());
          updated = true;
        }
        if (!rawStoredKey && typeof obj.devHubKey === 'string' && obj.devHubKey.trim()) {
          localStorage.setItem(LS_KEY, obj.devHubKey.trim());
          updated = true;
        }
        if (updated && !localStorage.getItem(LS_MODE)) localStorage.setItem(LS_MODE, 'hub');
      }
    } catch (e) {}
    return getConfig();
  }

  function isHubReady() {
    var c = getConfig();
    return c.mode === 'hub' && /^https:\/\/script\.google\.com\/macros\/s\//i.test(c.url);
  }

  function inferKind(name, explicitKind, url, hasPages) {
    var lo = String(name || '').toLowerCase();
    var up = lo.toUpperCase();
    if (explicitKind && explicitKind !== 'repo') return explicitKind;
    if (up === 'EXTOS') return 'extos';
    if (APK_REPOS[lo] || (!EXCLUDED_REPOS[lo] && /(?:^|[-_])apk$/i.test(lo))) return 'apk';
    if (up === 'DRVBOT' || up === 'FFTBOT' || (url && /onrender\.com/i.test(url))) return 'render';
    if (hasPages || (url && /\.github\.io\b/i.test(url))) return 'gh-pages';
    if (url) return 'web';
    return 'repo';
  }

  function rememberRepoMeta(rec) {
    if (!rec || !rec.name) return;
    var nm = String(rec.name).trim();
    var lo = nm.toLowerCase();
    if (!lo || EXCLUDED_REPOS[lo]) return;
    var ow = String(rec.owner || GH_OWNER).trim() || GH_OWNER;
    var url = String(rec.url || rec.render_url || '').trim();
    var kind = inferKind(nm, rec.kind, url, rec.hasPages || rec.has_pages);
    repoMetaByLower[lo] = {
      id: ow + '/' + nm,
      owner: ow,
      name: nm,
      branch: String(rec.branch || 'main').trim() || 'main',
      kind: kind,
      url: url
    };
  }

  function seedFromUniversalRepo() {
    try {
      if (window.UniversalRepo && typeof window.UniversalRepo.list === 'function') {
        var list = window.UniversalRepo.list();
        if (Array.isArray(list)) {
          for (var i = 0; i < list.length; i++) rememberRepoMeta(list[i]);
        }
      }
    } catch (e) {}
  }

  function shortRepoName(repo) {
    var s = String(repo || '').trim();
    var raw = s.indexOf('/') >= 0 ? s.split('/')[1] : s;
    seedFromUniversalRepo();
    var hit = repoMetaByLower[raw.toLowerCase()];
    return hit ? hit.name : raw;
  }

  function resolveRepoMeta(repo) {
    var s = String(repo || '').trim();
    var owner = GH_OWNER;
    var rawName = s;
    if (s.indexOf('/') >= 0) {
      var parts = s.split('/');
      owner = parts[0] || GH_OWNER;
      rawName = parts[1] || '';
    }
    seedFromUniversalRepo();
    var hit = repoMetaByLower[rawName.toLowerCase()];
    if (hit) return Object.assign({}, hit);

    try {
      if (window.UniversalRepo && typeof window.UniversalRepo.resolveTarget === 'function') {
        var uRec = window.UniversalRepo.resolveTarget(rawName || s);
        if (uRec && uRec.name && uRec.name.toLowerCase() === rawName.toLowerCase()) {
          rememberRepoMeta(uRec);
          return Object.assign({}, repoMetaByLower[uRec.name.toLowerCase()]);
        }
      }
    } catch (e) {}

    var kind = inferKind(rawName, '', '', false);
    var url = kind === 'gh-pages'
      ? ('https://' + owner.toLowerCase() + '.github.io/' + encodeURIComponent(rawName))
      : '';
    return {
      id: owner + '/' + rawName,
      owner: owner,
      name: rawName,
      branch: 'main',
      kind: kind,
      url: url
    };
  }

  function classifyHubErrorCode(rawCode, rawErr, httpStatus) {
    var code = String(rawCode || '').trim().toUpperCase();
    var err = String(rawErr || '');
    if (httpStatus === 401 || httpStatus === 403) return 'AUTH_OR_NETWORK_ERROR';
    if (httpStatus === 429 || /rate\s*limit/i.test(err)) return 'RATE_LIMIT';
    if (code) return code;
    if (/409|conflict|fast[- ]?forward|sha.*does not match/i.test(err)) return 'GITHUB_409_CONFLICT';
    if (/ambiguous/i.test(err)) return 'AMBIGUOUS_OLD_ANCHOR';
    if (/not found.*repo|unknown repo|repo.*not.*registered/i.test(err)) return 'REPO_NOT_FOUND';
    if (/old.*not found|snippet.*not found|chunk not found|anchor.*not found/i.test(err)) return 'OLD_SNIPPET_NOT_FOUND';
    if (/missing ===split===|malformed|invalid file path/i.test(err)) return 'MALFORMED_PATCH_BLOCK';
    if (/syntax|unexpected token|unclosed|lost its closing/i.test(err)) return 'SYNTAX_ERROR';
    if (/timeout|network|aborted|failed to fetch/i.test(err)) return 'AUTH_OR_NETWORK_ERROR';
    return 'SERVER_ERROR';
  }

  async function postHub(payload, timeoutMs) {
    var c = getConfig();
    if (!c.url) {
      return {
        ok: false,
        httpStatus: 0,
        execution: { status: 'FAILED', verified_diff: null, error: 'DEV_HUB_EXEC_URL not configured', error_code: 'AUTH_OR_NETWORK_ERROR' }
      };
    }
    var body = Object.assign({}, payload || {});
    if (c.apiKey) body.key = c.apiKey;

    var ctl = new AbortController();
    var timer = setTimeout(function () { ctl.abort(); }, timeoutMs || 45000);
    try {
      var res = await fetch(c.url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(body),
        redirect: 'follow',
        cache: 'no-store',
        signal: ctl.signal
      });
      clearTimeout(timer);
      var txt = await res.text();
      var data = null;
      try { data = JSON.parse(txt); } catch (e0) {}

      if (res.status === 401 || res.status === 403) {
        return {
          ok: false,
          httpStatus: res.status,
          execution: { status: 'FAILED', verified_diff: null, error: 'HTTP ' + res.status + ' auth rejected', error_code: 'AUTH_OR_NETWORK_ERROR' }
        };
      }
      if (!data || typeof data !== 'object') {
        return {
          ok: false,
          httpStatus: res.status,
          execution: { status: 'FAILED', verified_diff: null, error: 'Non-JSON DEV_HUB reply (HTTP ' + res.status + '): ' + txt.slice(0, 180), error_code: 'AUTH_OR_NETWORK_ERROR' }
        };
      }
      if (!data.execution) {
        var normErr = String(data.error || '');
        data.execution = {
          status: data.ok ? 'APPLIED' : 'FAILED',
          verified_diff: data.verified_diff || null,
          error: normErr,
          error_code: data.ok ? '' : classifyHubErrorCode(data.error_code, normErr, res.status)
        };
      } else if (data.execution.status !== 'APPLIED') {
        data.execution.error_code = classifyHubErrorCode(data.execution.error_code, data.execution.error, res.status);
      }
      data.httpStatus = res.status;
      return data;
    } catch (err) {
      clearTimeout(timer);
      return {
        ok: false,
        httpStatus: 0,
        execution: {
          status: 'FAILED',
          verified_diff: null,
          error: 'Network/Timeout: ' + String((err && err.message) || err),
          error_code: 'AUTH_OR_NETWORK_ERROR'
        }
      };
    }
  }

  async function fetchRepos() {
    var c = getConfig();
    if (c.url) {
      try {
        var qs = '?action=repos' + (c.apiKey ? '&key=' + encodeURIComponent(c.apiKey) : '');
        var sep = c.url.indexOf('?') >= 0 ? '&' : '?';
        var url = c.url + (sep === '?' ? qs : qs.replace(/^\?/, '&'));
        var ctl = new AbortController();
        var t = setTimeout(function () { ctl.abort(); }, 10000);
        var res = await fetch(url, { redirect: 'follow', cache: 'no-store', signal: ctl.signal });
        clearTimeout(t);
        if (res.ok) {
          var j = await res.json();
          if (j && j.ok && Array.isArray(j.repos) && j.repos.length) {
            var mapped = j.repos.map(function (r) {
              var nm = String(r.repo_id || r.repo || r.name || '').trim();
              var ow = String(r.owner || GH_OWNER).trim() || GH_OWNER;
              var link = String(r.render_url || r.url || '');
              if (!/^https?:\/\//i.test(link)) link = ''; /* DEV_HUB can send a Drive folder ID here */
              var rec = {
                id: ow + '/' + nm,
                name: nm,
                owner: ow,
                branch: r.branch || 'main',
                url: link,
                kind: inferKind(nm, r.kind, link, r.has_pages || r.hasPages)
              };
              rememberRepoMeta(rec);
              return rec;
            }).filter(function (x) { return !!x.name && !EXCLUDED_REPOS[x.name.toLowerCase()]; });
            return { ok: true, source: 'devhub', repos: mapped };
          }
        }
      } catch (e) {}
    }

    if (window.UniversalRepo && typeof window.UniversalRepo.list === 'function') {
      var uList = window.UniversalRepo.list();
      if (Array.isArray(uList) && uList.length) {
        var uMapped = uList.map(function (r) {
          var rec = {
            id: r.id,
            name: r.name,
            owner: r.owner || GH_OWNER,
            branch: r.branch || 'main',
            url: r.url || '',
            kind: inferKind(r.name, r.kind, r.url || '', r.hasPages)
          };
          rememberRepoMeta(rec);
          return rec;
        });
        return { ok: true, source: 'universal', repos: uMapped };
      }
    }

    var fb = FALLBACK_REPOS.map(function (nm) {
      var rec = {
        id: GH_OWNER + '/' + nm,
        name: nm,
        owner: GH_OWNER,
        branch: 'main',
        url: '',
        kind: inferKind(nm, '', '', false)
      };
      rememberRepoMeta(rec);
      return rec;
    });
    return { ok: true, source: 'fallback', repos: fb };
  }

  async function syncRepo(repo) {
    var meta = resolveRepoMeta(repo);
    if (isHubReady()) {
      return await postHub({ action: 'sync_all', target: meta.name }, 25000);
    }
    if (window.UniversalRepo && typeof window.UniversalRepo.syncRepo === 'function') {
      try {
        await window.UniversalRepo.syncRepo(meta.id, false);
        return { ok: true, target: meta.name };
      } catch (e) {
        return { ok: false, error: String((e && e.message) || e) };
      }
    }
    return { ok: false, error: 'No sync transport available' };
  }

  function getGhToken() {
    try {
      return (localStorage.getItem('split-view:bot-gh-token') || localStorage.getItem('split-view:gh-token') || '').trim();
    } catch (e) { return ''; }
  }

  function utf8ToB64(str) {
    var bytes = new TextEncoder().encode(str);
    var bin = '';
    for (var i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(bin);
  }

  function b64ToUtf8(b64) {
    var bin = atob(String(b64 || '').replace(/\s+/g, ''));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8').decode(bytes);
  }

  async function ghApi(path, method, body) {
    var tok = getGhToken();
    if (!tok) return { ok: false, status: 401, error_code: 'AUTH_OR_NETWORK_ERROR', error: 'Missing GitHub token' };
    var hdr = {
      'Authorization': 'Bearer ' + tok,
      'Accept': 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    };
    if (body !== undefined) hdr['Content-Type'] = 'application/json';
    try {
      var r = await fetch('https://api.github.com' + path, {
        method: method || 'GET',
        headers: hdr,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        cache: 'no-store'
      });
      var d = null;
      if (r.status !== 204) {
        try { d = await r.json(); } catch (e0) {}
      }
      if (r.ok) return { ok: true, status: r.status, data: d };
      var ec = (r.status === 401 || r.status === 403)
        ? 'AUTH_OR_NETWORK_ERROR'
        : ((r.status === 409 || r.status === 422) ? 'GITHUB_409_CONFLICT' : (r.status === 429 ? 'RATE_LIMIT' : 'GITHUB_API_ERROR'));
      return { ok: false, status: r.status, error_code: ec, error: 'GitHub ' + r.status + ': ' + ((d && d.message) || r.statusText) };
    } catch (e) {
      return { ok: false, status: 0, error_code: 'AUTH_OR_NETWORK_ERROR', error: 'Network error: ' + String((e && e.message) || e) };
    }
  }

  // Read live file text via DEV_HUB (?action=read&live=1) or GitHub Contents API for atomic preflight checks
  async function readFileLive(repo, filePath) {
    var meta = resolveRepoMeta(repo);
    var c = getConfig();

    if (isHubReady() && c.url) {
      try {
        var qs = 'action=read&repo=' + encodeURIComponent(meta.name) +
          '&path=' + encodeURIComponent(filePath) +
          '&format=raw&live=1' +
          (c.apiKey ? '&key=' + encodeURIComponent(c.apiKey) : '');
        var sep = c.url.indexOf('?') >= 0 ? '&' : '?';
        var ctl = new AbortController();
        var tm = setTimeout(function () { ctl.abort(); }, 15000);
        var res = await fetch(c.url + sep + qs, { redirect: 'follow', cache: 'no-store', signal: ctl.signal });
        clearTimeout(tm);
        if (res.ok) {
          var txt = await res.text();
          // Detect JSON error envelope returned by Apps Script (raw files don't return {"ok":false,"error":...})
          if (txt.trim().charAt(0) === '{' && /"ok"\s*:\s*false/.test(txt)) {
            try {
              var errObj = JSON.parse(txt);
              if (errObj && errObj.ok === false) {
                var eMsg = String(errObj.error || '');
                if (/404|not found/i.test(eMsg) && !/repo/i.test(eMsg)) {
                  return { ok: true, exists: false, content: '', sha: '', source: 'devhub' };
                }
                if (/repo/i.test(eMsg) && /not found|unknown/i.test(eMsg)) {
                  return { ok: false, fatal: true, error_code: 'REPO_NOT_FOUND', error: eMsg };
                }
              }
            } catch (eJson) {}
          }
          if (!/^<!doctype html|^<html/i.test(txt.trim())) {
            return { ok: true, exists: true, content: txt.replace(/\r\n/g, '\n'), sha: '', source: 'devhub' };
          }
        }
      } catch (eHub) {}
    }

    if (getGhToken()) {
      var encPath = filePath.split('/').map(encodeURIComponent).join('/');
      var cur = await ghApi('/repos/' + meta.id + '/contents/' + encPath + '?ref=' + encodeURIComponent(meta.branch), 'GET');
      if (cur.ok && cur.data) {
        return {
          ok: true,
          exists: true,
          content: b64ToUtf8(cur.data.content || '').replace(/\r\n/g, '\n'),
          sha: String(cur.data.sha || ''),
          source: 'github'
        };
      }
      if (cur.status === 404) {
        return { ok: true, exists: false, content: '', sha: '', source: 'github' };
      }
    }

    return { ok: false, skipped: true };
  }

  function looksLikeEsModule(code) {
    return /(?:^|\n)[ \t]*(?:import\s+(?:[\w*{}\s,]+\s+from\s+)?['"]|export\s+(?:default|const|let|var|function|async|class|\{|\*))/m.test(String(code || ''));
  }

  function validatePatchedText(filePath, nextText, prevText) {
    if (nextText == null) return null;
    try {
      if (window.UniversalRepo && typeof window.UniversalRepo.validateFile === 'function') {
        window.UniversalRepo.validateFile(filePath, nextText, prevText);
        return null;
      }
      if (/\.json$/i.test(filePath)) {
        JSON.parse(nextText);
        return null;
      }
      if (/\.(js|mjs|cjs)$/i.test(filePath)) {
        var isMod = /\.mjs$/i.test(filePath) || looksLikeEsModule(nextText);
        if (isMod) {
          if (typeof window.devBracketScan === 'function') {
            var mb = window.devBracketScan(nextText);
            if (mb) return filePath + ': ' + mb;
          }
          return null;
        }
        try {
          new Function(nextText);
        } catch (eJs) {
          if (eJs instanceof SyntaxError) return filePath + ': ' + eJs.message;
        }
        return null;
      }
      if (/\.html?$/i.test(filePath)) {
        if (prevText && /<\/html>/i.test(prevText) && !/<\/html>/i.test(nextText)) {
          return filePath + ' lost its closing </html> tag';
        }
        if (typeof DOMParser === 'function') {
          var doc = new DOMParser().parseFromString(nextText, 'text/html');
          var scripts = doc.querySelectorAll('script');
          for (var si = 0; si < scripts.length; si++) {
            var sc = scripts[si];
            if (sc.hasAttribute('src')) continue;
            var ty = String(sc.getAttribute('type') || '').trim().toLowerCase();
            if (ty && ty !== 'text/javascript' && ty !== 'application/javascript' && ty !== 'module') continue;
            var body = sc.textContent || '';
            if (!body.trim()) continue;
            if (ty === 'module' || looksLikeEsModule(body)) {
              if (typeof window.devBracketScan === 'function') {
                var sb = window.devBracketScan(body);
                if (sb) return filePath + ' <script#' + (si + 1) + '>: ' + sb;
              }
            } else {
              try { new Function(body); } catch (eSc) {
                if (eSc instanceof SyntaxError) return filePath + ' <script#' + (si + 1) + '>: ' + eSc.message;
              }
            }
          }
        }
      }
    } catch (eVal) {
      return String((eVal && eVal.message) || eVal);
    }
    return null;
  }

  function applyPatchBodyToText(curText, exists, filePath, patchBody) {
    var blocks = String(patchBody || '').replace(/\r\n/g, '\n').split(/^[ \t]*===BLOCK===[ \t]*$/m).filter(function (x) { return x.trim(); });
    if (!blocks.length) {
      return { ok: false, error_code: 'MALFORMED_PATCH_BLOCK', blockIndex: 1, error: 'No patch blocks found for ' + filePath };
    }
    var nextText = String(curText || '').replace(/\r\n/g, '\n');
    var isDelete = false;

    for (var i = 0; i < blocks.length; i++) {
      var sm = /^[ \t]*===SPLIT===[ \t]*\n?/m.exec(blocks[i]);
      if (!sm) {
        if (blocks[i].trim() === '===DELETE===') { isDelete = true; break; }
        return { ok: false, error_code: 'MALFORMED_PATCH_BLOCK', blockIndex: i + 1, error: 'Block ' + (i + 1) + ' missing ===SPLIT=== in ' + filePath };
      }
      var oldStr = blocks[i].slice(0, sm.index).replace(/^\n+|\n+$/g, '');
      var newStr = blocks[i].slice(sm.index + sm[0].length).replace(/^\n+|\n+$/g, '');
      if (!oldStr.trim() && newStr.trim() === '===DELETE===') { isDelete = true; break; }
      if (!oldStr.trim()) {
        if (exists && nextText.trim().length > 0) {
          return {
            ok: false,
            error_code: 'MALFORMED_PATCH_BLOCK',
            blockIndex: i + 1,
            error: 'Block ' + (i + 1) + ': Empty OLD anchor on existing file ' + filePath + ' (provide exact OLD lines to prevent accidental overwrite)'
          };
        }
        nextText = newStr.replace(/\s+$/, '') + '\n';
        exists = true;
        continue;
      }
      if (!exists) {
        return {
          ok: false,
          error_code: 'OLD_SNIPPET_NOT_FOUND',
          blockIndex: i + 1,
          error: 'Block ' + (i + 1) + ': File ' + filePath + ' does not exist (leave OLD empty to create a new file)'
        };
      }
      var pos = nextText.indexOf(oldStr);
      if (pos >= 0) {
        if (nextText.indexOf(oldStr, pos + 1) >= 0) {
          return { ok: false, error_code: 'AMBIGUOUS_OLD_ANCHOR', blockIndex: i + 1, error: 'Block ' + (i + 1) + ': Ambiguous OLD anchor in ' + filePath + ' (include more surrounding lines)' };
        }
        nextText = nextText.slice(0, pos) + newStr + nextText.slice(pos + oldStr.length);
      } else {
        var hL = nextText.split('\n');
        var nT = oldStr.split('\n').map(function (l) { return l.trim(); });
        var hits = [];
        for (var r = 0; r <= hL.length - nT.length; r++) {
          var m = true;
          for (var c = 0; c < nT.length; c++) { if (hL[r + c].trim() !== nT[c]) { m = false; break; } }
          if (m) {
            hits.push(r);
            if (hits.length > 1) break;
          }
        }
        if (hits.length !== 1) {
          return {
            ok: false,
            error_code: hits.length > 1 ? 'AMBIGUOUS_OLD_ANCHOR' : 'OLD_SNIPPET_NOT_FOUND',
            blockIndex: i + 1,
            error: 'Block ' + (i + 1) + ': ' + (hits.length > 1 ? 'Ambiguous OLD anchor' : 'OLD snippet not found') + ' in ' + filePath
          };
        }
        nextText = hL.slice(0, hits[0]).concat(newStr.split('\n'), hL.slice(hits[0] + nT.length)).join('\n');
      }
    }

    if (!isDelete) {
      var synErr = validatePatchedText(filePath, nextText, exists ? curText : '');
      if (synErr) {
        return { ok: false, error_code: 'SYNTAX_ERROR', blockIndex: 1, error: 'Syntax check failed: ' + synErr };
      }
    }

    if (!isDelete && String(curText || '').length > 500 && nextText.length < String(curText).length * 0.5) {
      return { ok: false, error_code: 'SUSPICIOUS_SHRINK', blockIndex: 1, error: filePath + ' would lose over half its content' };
    }

    return {
      ok: true,
      isDelete: isDelete,
      nextText: isDelete ? null : nextText,
      blocksCount: blocks.length,
      deltaChars: isDelete ? -String(curText || '').length : (nextText.length - String(curText || '').length)
    };
  }

  function nearLines(cur, patchBody, idx) {
    var block = String(patchBody || '').split(/^[ \t]*===BLOCK===[ \t]*$/m)[(idx || 1) - 1] || '';
    var want = block.split('===SPLIT===')[0].split('\n').map(function (l) { return l.trim(); })
      .filter(function (l) { return l.length > 5; }).sort(function (a, b) { return b.length - a.length; });
    var lines = String(cur || '').split('\n'), at = 0;
    for (var w = 0; w < want.length; w++) {
      var hit = lines.findIndex(function (l) { return l.trim() === want[w]; });
      if (hit >= 0) { at = hit; break; }
    }
    return lines.slice(Math.max(0, at - 8), at + 25).join('\n');
  }

  async function buildLog(id, run) {
    var notes = await ghApi('/repos/' + id + '/check-runs/' + run.id + '/annotations', 'GET');
    var out = (notes.ok && notes.data || []).map(function (n) { return n.path + ':' + n.start_line + ' ' + n.message; }).join('\n');
    try {
      var r = await fetch('https://api.github.com/repos/' + id + '/actions/jobs/' + run.id + '/logs', { headers: { Authorization: 'Bearer ' + getGhToken() } });
      if (r.ok) out += '\n' + (await r.text()).slice(-2000);
    } catch (e) { out += '\n(full log blocked: ' + e.message + ')'; }
    return run.name + ' ' + (run.html_url || '') + '\n' + out;
  }

  // Resolves LIVE only when GitHub reports a finished deploy for this exact commit
  async function confirmDeploy(repo, sha, paths) {
    var meta = resolveRepoMeta(repo), base = '/repos/' + meta.id, start = Date.now(), lastErr = '';
    if (meta.kind === 'render') return confirmServed(meta, sha, paths);
    var limit = meta.kind === 'apk' ? 1500000 : 480000;
    var needsDeploy = meta.kind === 'render' || meta.kind === 'extos';
    if (!getGhToken()) return { status: 'UNCONFIRMED', detail: 'no GitHub token in this app' };
    while (Date.now() - start < limit) {
      await new Promise(function (r) { setTimeout(r, 10000); });
      var cr = await ghApi(base + '/commits/' + sha + '/check-runs', 'GET');
      var st = await ghApi(base + '/commits/' + sha + '/status', 'GET');
      var dp = await ghApi(base + '/deployments?sha=' + sha, 'GET');
      if (!cr.ok || !st.ok || !dp.ok) { lastErr = cr.error || st.error || dp.error; continue; }
      /* 'sync' is the Drive backup job, not the build */
      var runs = (cr.data.check_runs || []).filter(function (x) { return x.name !== 'sync'; }), states = (st.data.statuses || []).map(function (s) { return s.state; });
      for (var i = 0; i < dp.data.length; i++) {
        var ds = await ghApi(base + '/deployments/' + dp.data[i].id + '/statuses?per_page=1', 'GET');
        states.push(ds.ok && ds.data[0] ? ds.data[0].state : 'pending');
      }
      var failed = runs.find(function (x) { return /failure|timed_out|cancelled|action_required/.test(x.conclusion || ''); });
      if (failed) return { status: 'FAILED', detail: await buildLog(meta.id, failed) };
      if (states.some(function (s) { return s === 'failure' || s === 'error'; })) return { status: 'FAILED', detail: 'Deploy reported failure for ' + sha };
      var done = runs.every(function (x) { return x.status === 'completed'; }) &&
        states.every(function (s) { return s === 'success' || s === 'inactive'; });
      var seen = needsDeploy ? states.length > 0 : runs.length + states.length > 0;
      if (done && seen && Date.now() - start > 30000) return { status: 'LIVE', detail: '' };
      if (!seen && !runs.length && Date.now() - start > 180000) break;
    }
    return { status: 'UNCONFIRMED', detail: lastErr || 'GitHub shows no finished deploy; check the host dashboard' };
  }

  // Render reports no GitHub deployment: LIVE = the site serves exactly what was committed under public/
  async function confirmServed(meta, sha, paths) {
    var served = (paths || []).filter(function (p) { return /^public\//.test(p) && p !== 'public/dev.html'; });
    var srvSide = (paths || []).some(function (p) { return !/^public\//.test(p) || p === 'public/dev.html'; }), commitOk = !srvSide;
    if (!meta.url || (!served.length && !srvSide)) return { status: 'UNCONFIRMED', detail: 'no served file to compare for ' + meta.name };
    if (served.length && !getGhToken()) return { status: 'UNCONFIRMED', detail: 'no GitHub token in this app' };
    var site = meta.url.replace(/\/+$/, ''), want = {}, start = Date.now(), lastErr = '';
    var norm = function (t) { return String(t).replace(/\r\n/g, '\n'); };
    while (Date.now() - start < 480000) {
      await new Promise(function (r) { setTimeout(r, 10000); });
      if (!commitOk) {
        try {
          var sr = await fetch(site + '/dev/api/state', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', cache: 'no-store' });
          var sj = await sr.json(), lc = String((sj && sj.commit) || '');
          if (lc && (lc === sha || lc.indexOf(sha) === 0 || String(sha).indexOf(lc) === 0)) commitOk = true;
          else lastErr = lc ? ('site is on ' + lc.slice(0, 7) + ', waiting for ' + String(sha).slice(0, 7)) : 'site did not report its commit';
        } catch (e) { lastErr = 'site unreachable: ' + String((e && e.message) || e); }
        if (!commitOk) continue;
      }
      var same = 0;
      for (var i = 0; i < served.length; i++) {
        var p = served[i];
        if (want[p] === undefined) {
          var c = await ghApi('/repos/' + meta.id + '/contents/' + p.split('/').map(encodeURIComponent).join('/') + '?ref=' + sha, 'GET');
          if (!c.ok) { lastErr = c.error; break; }
          want[p] = norm(b64ToUtf8(c.data.content || ''));
        }
        try {
          var r = await fetch(site + '/' + p.slice(7) + '?_cb=' + Date.now(), { cache: 'no-store' });
          if (!r.ok) { lastErr = 'HTTP ' + r.status + ' for ' + p; break; }
          if (norm(await r.text()) !== want[p]) { lastErr = p + ' on the site is still the old version'; break; }
          same++;
        } catch (e) { lastErr = 'site unreachable: ' + String((e && e.message) || e); break; }
      }
      if (same === served.length) return { status: 'LIVE', detail: '' };
    }
    return { status: 'UNCONFIRMED', detail: lastErr };
  }

  // Atomic preflight: validates ALL files in a multi-file patch before committing file 1
  async function preflightValidate(repo, files) {
    if (!Array.isArray(files) || !files.length) return { ok: true, validatedCount: 0, errors: [] };
    var reads = await Promise.all(files.map(function (f) { return readFileLive(repo, f.path); }));
    var errors = [];
    var validatedCount = 0;
    var snapshots = {};

    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      var rd = reads[i];
      if (!rd) continue;
      if (rd.fatal) {
        return {
          ok: false,
          fatal: true,
          validatedCount: validatedCount,
          errors: [{ path: f.path, blockIndex: 1, error_code: rd.error_code || 'REPO_NOT_FOUND', error: rd.error || 'Repository error' }]
        };
      }
      if (!rd.ok) continue; // Could not fetch live copy; let server handle
      validatedCount++;
      var sim = applyPatchBodyToText(rd.content, rd.exists, f.path, f.patchBody);
      if (!sim.ok) {
        errors.push({
          path: f.path,
          blockIndex: sim.blockIndex || 1,
          error_code: sim.error_code,
          error: sim.error,
          actual: nearLines(rd.content, f.patchBody, sim.blockIndex)
        });
      } else {
        snapshots[f.path] = {
          exists: rd.exists,
          prevSha: rd.sha || '',
          curText: rd.content,
          nextText: sim.nextText,
          isDelete: sim.isDelete,
          blocksCount: sim.blocksCount,
          deltaChars: sim.deltaChars
        };
      }
    }

    return {
      ok: errors.length === 0,
      fatal: false,
      validatedCount: validatedCount,
      errors: errors,
      snapshots: snapshots
    };
  }

  async function dispatchPatch(repo, filePath, patchBody) {
    var meta = resolveRepoMeta(repo);
    if (isHubReady()) {
      return await postHub({
        action: 'enqueue',
        type: 'CODE_PATCH',
        target: meta.name,
        payload: { path: filePath, patch: patchBody },
        run_now: true
      }, 45000);
    }
    return await dispatchPatchDirectGitHub(meta.id, filePath, patchBody);
  }

  // Atomic single-commit multi-file push in direct GitHub mode
  async function dispatchBatchDirectGitHub(repo, files, onCommit) {
    var meta = resolveRepoMeta(repo);
    var branch = meta.branch || 'main';
    /* BARE_METAL_HOTCACHE_V1 */
    if (window.HotCache && typeof window.HotCache.commitBatchGraphQL === 'function' && getGhToken()) {
      var fastRes = await window.HotCache.commitBatchGraphQL({
        meta: meta,
        branch: branch,
        files: files,
        token: getGhToken(),
        applyPatchBodyToText: applyPatchBodyToText,
        nearLines: nearLines,
        onCommit: onCommit
      });
      if (fastRes && !fastRes.fallbackToRest) return fastRes;
    }
    var ref = await ghApi('/repos/' + meta.id + '/git/ref/heads/' + encodeURIComponent(branch), 'GET');
    if (!ref.ok || !ref.data || !ref.data.object) {
      return { ok: false, httpStatus: ref.status, error_code: ref.error_code, error: ref.error || 'Failed to read branch HEAD', results: [] };
    }
    var headSha = ref.data.object.sha;
    var headCommit = await ghApi('/repos/' + meta.id + '/git/commits/' + headSha, 'GET');
    if (!headCommit.ok || !headCommit.data || !headCommit.data.tree) {
      return { ok: false, httpStatus: headCommit.status, error_code: headCommit.error_code, error: headCommit.error || 'Failed to read HEAD commit', results: [] };
    }

    var prepared = [];
    var errors = [];
    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      var encPath = f.path.split('/').map(encodeURIComponent).join('/');
      var cur = await ghApi('/repos/' + meta.id + '/contents/' + encPath + '?ref=' + encodeURIComponent(branch), 'GET');
      var exists = cur.ok;
      if (!exists && cur.status !== 404) {
        return { ok: false, httpStatus: cur.status, error_code: cur.error_code, error: cur.error, results: [] };
      }
      var prevSha = exists ? String(cur.data.sha || '') : '';
      var curText = exists ? b64ToUtf8(cur.data.content || '').replace(/\r\n/g, '\n') : '';
      var sim = applyPatchBodyToText(curText, exists, f.path, f.patchBody);
      if (!sim.ok) {
        errors.push({ path: f.path, blockIndex: sim.blockIndex || 1, error_code: sim.error_code, error: sim.error, actual: nearLines(curText, f.patchBody, sim.blockIndex) });
      } else {
        prepared.push({
          path: f.path,
          prevSha: prevSha,
          isDelete: sim.isDelete,
          nextText: sim.nextText,
          blocksCount: sim.blocksCount,
          deltaChars: sim.deltaChars
        });
      }
    }

    if (errors.length) {
      return {
        ok: false,
        httpStatus: 200,
        error_code: errors[0].error_code,
        error: errors.map(function (e) { return e.path + ': ' + e.error; }).join('\n'),
        errors: errors,
        results: []
      };
    }

    if (onCommit) onCommit();
    var treeEntries = prepared.map(function (p) {
      if (p.isDelete) return { path: p.path, mode: '100644', type: 'blob', sha: null };
      return { path: p.path, mode: '100644', type: 'blob', content: p.nextText };
    });

    var newTree = await ghApi('/repos/' + meta.id + '/git/trees', 'POST', {
      base_tree: headCommit.data.tree.sha,
      tree: treeEntries
    });
    if (!newTree.ok || !newTree.data) {
      return { ok: false, httpStatus: newTree.status, error_code: newTree.error_code, error: newTree.error, results: [] };
    }

    var msg = 'EXTOS Command Patch (' + meta.name + '): ' + prepared.map(function (p) { return p.path; }).slice(0, 5).join(', ') +
      (prepared.length > 5 ? ' +' + (prepared.length - 5) + ' more' : '');
    var newCommit = await ghApi('/repos/' + meta.id + '/git/commits', 'POST', {
      message: msg,
      tree: newTree.data.sha,
      parents: [headSha]
    });
    if (!newCommit.ok || !newCommit.data) {
      return { ok: false, httpStatus: newCommit.status, error_code: newCommit.error_code, error: newCommit.error, results: [] };
    }

    var patchRef = await ghApi('/repos/' + meta.id + '/git/refs/heads/' + encodeURIComponent(branch), 'PATCH', {
      sha: newCommit.data.sha
    });
    if (!patchRef.ok) {
      return { ok: false, httpStatus: patchRef.status, error_code: patchRef.error_code, error: patchRef.error, results: [] };
    }

    var blobMap = {};
    if (Array.isArray(newTree.data.tree)) {
      newTree.data.tree.forEach(function (it) { if (it && it.path && it.sha) blobMap[it.path] = it.sha; });
    }
    var cmdId = 'GH_BATCH_' + Date.now();
    var results = prepared.map(function (p) {
      return {
        ok: true,
        httpStatus: 200,
        cmd_id: cmdId,
        execution: {
          status: 'APPLIED',
          verified_diff: {
            repo: meta.id,
            path: p.path,
            blocks: p.blocksCount,
            prev_blob_sha: p.prevSha,
            new_blob_sha: blobMap[p.path] || '',
            commit_sha: newCommit.data.sha,
            delta_chars: p.deltaChars
          },
          error: '',
          error_code: ''
        }
      };
    });

    if (window.UniversalRepo && typeof window.UniversalRepo.syncRepo === 'function') {
      window.UniversalRepo.syncRepo(meta.id, false).catch(function () {});
    }

    return { ok: true, httpStatus: 200, commit_sha: newCommit.data.sha, cmd_id: cmdId, results: results };
  }

  async function dispatchBatch(repo, files, onCommit) {
    if (!isHubReady() || getGhToken()) {
      return await dispatchBatchDirectGitHub(repo, files, onCommit);
    }
    // Hub mode uses per-file enqueue after atomic preflight (handled by PatchOrchestrator)
    return null;
  }

  async function rollbackPatch(repo, filePath, prevBlobSha) {
    var meta = resolveRepoMeta(repo);
    if (isHubReady()) {
      return await postHub({
        action: 'enqueue',
        type: 'ROLLBACK',
        target: meta.name,
        payload: { path: filePath, prev_blob_sha: prevBlobSha },
        run_now: true
      }, 35000);
    }
    return await rollbackPatchDirectGitHub(meta.id, filePath, prevBlobSha);
  }

  async function dispatchPatchDirectGitHub(repo, filePath, patchBody) {
    var meta = resolveRepoMeta(repo);
    var branch = meta.branch || 'main';
    var encPath = filePath.split('/').map(encodeURIComponent).join('/');
    var cur = await ghApi('/repos/' + meta.id + '/contents/' + encPath + '?ref=' + encodeURIComponent(branch), 'GET');
    var exists = cur.ok;
    if (!exists && cur.status !== 404) {
      return { ok: false, httpStatus: cur.status, execution: { status: 'FAILED', verified_diff: null, error: cur.error, error_code: cur.error_code } };
    }
    var prevSha = exists ? String(cur.data.sha || '') : '';
    var curText = exists ? b64ToUtf8(cur.data.content || '').replace(/\r\n/g, '\n') : '';
    var sim = applyPatchBodyToText(curText, exists, filePath, patchBody);
    if (!sim.ok) {
      return { ok: false, httpStatus: 200, execution: { status: 'FAILED', verified_diff: null, error: sim.error, error_code: sim.error_code } };
    }

    var wRes;
    if (sim.isDelete) {
      wRes = await ghApi('/repos/' + meta.id + '/contents/' + encPath, 'DELETE', { message: 'EXTOS Command Patch: DELETE ' + filePath, sha: prevSha, branch: branch });
    } else {
      var putBody = { message: 'EXTOS Command Patch: ' + filePath, content: utf8ToB64(sim.nextText), branch: branch };
      if (exists) putBody.sha = prevSha;
      wRes = await ghApi('/repos/' + meta.id + '/contents/' + encPath, 'PUT', putBody);
    }
    if (!wRes.ok) {
      return { ok: false, httpStatus: wRes.status, execution: { status: 'FAILED', verified_diff: null, error: wRes.error, error_code: wRes.error_code } };
    }
    return {
      ok: true,
      httpStatus: wRes.status,
      cmd_id: 'GH_' + Date.now(),
      execution: {
        status: 'APPLIED',
        verified_diff: {
          repo: meta.id,
          path: filePath,
          blocks: sim.blocksCount,
          prev_blob_sha: prevSha,
          new_blob_sha: (wRes.data && wRes.data.content) ? wRes.data.content.sha : '',
          commit_sha: (wRes.data && wRes.data.commit) ? wRes.data.commit.sha : '',
          delta_chars: sim.deltaChars
        },
        error: '',
        error_code: ''
      }
    };
  }

  async function rollbackPatchDirectGitHub(repo, filePath, prevBlobSha) {
    var meta = resolveRepoMeta(repo);
    var branch = meta.branch || 'main';
    var blob = await ghApi('/repos/' + meta.id + '/git/blobs/' + encodeURIComponent(prevBlobSha), 'GET');
    if (!blob.ok) return { ok: false, httpStatus: blob.status, execution: { status: 'FAILED', error: blob.error, error_code: blob.error_code } };
    var encPath = filePath.split('/').map(encodeURIComponent).join('/');
    var cur = await ghApi('/repos/' + meta.id + '/contents/' + encPath + '?ref=' + encodeURIComponent(branch), 'GET');
    var body = { message: 'EXTOS Rollback: ' + filePath, content: String(blob.data.content || '').replace(/\s+/g, ''), branch: branch };
    if (cur.ok && cur.data && cur.data.sha) body.sha = cur.data.sha;
    var w = await ghApi('/repos/' + meta.id + '/contents/' + encPath, 'PUT', body);
    if (!w.ok) return { ok: false, httpStatus: w.status, execution: { status: 'FAILED', error: w.error, error_code: w.error_code } };
    return {
      ok: true,
      httpStatus: w.status,
      cmd_id: 'GH_RB_' + Date.now(),
      execution: {
        status: 'APPLIED',
        verified_diff: {
          repo: meta.id,
          path: filePath,
          blocks: 1,
          prev_blob_sha: cur.ok ? cur.data.sha : '',
          new_blob_sha: (w.data && w.data.content) ? w.data.content.sha : prevBlobSha,
          commit_sha: (w.data && w.data.commit) ? w.data.commit.sha : '',
          delta_chars: 0
        },
        error: '',
        error_code: ''
      }
    };
  }

  // Trigger or track GitHub Actions build-apk.yml when ADB/local agent is unavailable
  async function triggerApkCloudBuild(repo, commitSha, onLog) {
    var meta = resolveRepoMeta(repo);
    var log = typeof onLog === 'function' ? onLog : function () {};
    var actionsUrl = 'https://github.com/' + meta.id + '/actions/workflows/build-apk.yml';

    if (!getGhToken()) {
      log('WARN', 'No GitHub token saved locally — check Actions build at ' + actionsUrl);
      return { ok: false, actionsUrl: actionsUrl, reason: 'no_token' };
    }

    // Wait briefly so push-triggered workflows register before dispatching a manual run
    if (commitSha) {
      await new Promise(function (r) { setTimeout(r, 3500); });
      var existing = await ghApi('/repos/' + meta.id + '/actions/runs?per_page=5', 'GET');
      if (existing.ok && existing.data && Array.isArray(existing.data.workflow_runs)) {
        var matched = existing.data.workflow_runs.find(function (run) {
          return run && run.head_sha === commitSha && run.status !== 'completed';
        });
        if (matched) {
          log('INFO', 'GitHub APK build already running (#' + matched.run_number + ') -> ' + matched.html_url);
          pollApkRun(meta.id, matched.id, matched.html_url || actionsUrl, log);
          return { ok: true, runId: matched.id, actionsUrl: matched.html_url || actionsUrl };
        }
      }
    }

    var disp = await ghApi('/repos/' + meta.id + '/actions/workflows/build-apk.yml/dispatches', 'POST', {
      ref: meta.branch || 'main'
    });
    if (disp.ok) {
      log('OK', 'Triggered GitHub APK builder (build-apk.yml) on ' + meta.id);
      setTimeout(async function () {
        var runs = await ghApi('/repos/' + meta.id + '/actions/runs?per_page=3', 'GET');
        if (runs.ok && runs.data && Array.isArray(runs.data.workflow_runs) && runs.data.workflow_runs[0]) {
          var latest = runs.data.workflow_runs[0];
          pollApkRun(meta.id, latest.id, latest.html_url || actionsUrl, log);
        }
      }, 4000);
      return { ok: true, actionsUrl: actionsUrl };
    }

    log('WARN', 'APK builder dispatch HTTP ' + disp.status + ' (' + (disp.error || 'check workflow') + ') -> ' + actionsUrl);
    return { ok: false, actionsUrl: actionsUrl, error: disp.error };
  }

  function pollApkRun(fullRepo, runId, htmlUrl, log) {
    var start = Date.now();
    var iv = setInterval(async function () {
      if (Date.now() - start > 300000) {
        clearInterval(iv);
        log('WARN', 'GitHub APK build still running — inspect ' + htmlUrl);
        return;
      }
      var r = await ghApi('/repos/' + fullRepo + '/actions/runs/' + encodeURIComponent(runId), 'GET');
      if (!r.ok || !r.data) return;
      if (r.data.status === 'completed') {
        clearInterval(iv);
        if (r.data.conclusion === 'success') {
          log('OK', 'GitHub APK build SUCCEEDED -> ' + (r.data.html_url || htmlUrl));
        } else {
          log('ERR', 'GitHub APK build ' + String(r.data.conclusion || 'failed').toUpperCase() + ' -> ' + (r.data.html_url || htmlUrl));
        }
      }
    }, 8000);
  }

  /* HUB_READ_V1: read-only DEV_HUB sheet data (?action=trades|daily|state|dashboard) for the hub: pull verb and the DRVBOT first-prompt snapshot */
  var HUB_READ_ACTIONS = { trades: 1, daily: 1, state: 1, dashboard: 1 };

  async function readHubData(action, query, timeoutMs) {
    var act = String(action || '').toLowerCase();
    if (!HUB_READ_ACTIONS[act]) return { ok: false, error: 'unknown hub action: ' + act };
    var c = getConfig();
    if (!c.url) return { ok: false, error: 'DEV_HUB_EXEC_URL not configured' };
    var parts = ['action=' + encodeURIComponent(act)];
    String(query || '').replace(/^\?/, '').split('&').forEach(function (kv) {
      var clean = kv.replace(/[^A-Za-z0-9_=.,:%\/+\-]/g, '');
      var name = clean.split('=')[0].toLowerCase();
      if (!clean || !name || name === 'action' || name === 'key') return;
      parts.push(clean);
    });
    if (c.apiKey) parts.push('key=' + encodeURIComponent(c.apiKey));
    var sep = c.url.indexOf('?') >= 0 ? '&' : '?';
    var ctl = new AbortController();
    var tm = setTimeout(function () { ctl.abort(); }, timeoutMs || 15000);
    try {
      var res = await fetch(c.url + sep + parts.join('&'), { redirect: 'follow', cache: 'no-store', signal: ctl.signal });
      clearTimeout(tm);
      var txt = await res.text();
      if (/^\s*<(!doctype|html)/i.test(txt)) {
        return { ok: false, error: 'returned HTML (HTTP ' + res.status + ') - web app not deployed as "Anyone" or an old version is live' };
      }
      var data = null;
      try { data = JSON.parse(txt); } catch (e0) {}
      if (data && data.ok === false) return { ok: false, error: String(data.error || 'ok:false'), json: data };
      if (!res.ok) return { ok: false, error: 'HTTP ' + res.status };
      return { ok: true, text: txt, json: data };
    } catch (err) {
      clearTimeout(tm);
      return { ok: false, error: 'Network/Timeout: ' + String((err && err.message) || err) };
    }
  }

  syncConfigFromFirebase();

  window.DevHubClient = {
    getConfig: getConfig,
    setConfig: setConfig,
    syncConfigFromFirebase: syncConfigFromFirebase,
    isHubReady: isHubReady,
    shortRepoName: shortRepoName,
    resolveRepoMeta: resolveRepoMeta,
    fetchRepos: fetchRepos,
    syncRepo: syncRepo,
    readFileLive: readFileLive,
    readHubData: readHubData,
    preflightValidate: preflightValidate,
    dispatchPatch: dispatchPatch,
    dispatchBatch: dispatchBatch,
    confirmDeploy: confirmDeploy,
    rollbackPatch: rollbackPatch,
    triggerApkCloudBuild: triggerApkCloudBuild
  };
})();
