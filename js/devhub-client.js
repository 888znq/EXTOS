/* EXTOS_CMD_CENTER_V1 - Synchronous DEV_HUB Apps Script Client + Firebase Sync + GH Fallback */
(function () {
  'use strict';

  var LS_URL  = 'split-view:devhub-url';
  var LS_KEY  = 'split-view:devhub-key';
  var LS_MODE = 'split-view:devhub-mode';
  var DEFAULT_URL = 'https://script.google.com/macros/s/AKfycbxpEqW4KIBEm1uuKSIF5ueVLnxhCqHIdq2f9irp81p_s6iVsZf2i3daZ30_cA5HMfzp/exec';
  var DEFAULT_KEY = '';

  var FALLBACK_REPOS = [
    'EXTOS', 'DRVBOT', 'FFTBOT', 'GeminiLiteVoice', 'selfpatch-apk', 'ptt-apk',
    'CMP', 'THN', 'BCK', 'FFM', 'MIP', 'MTG', 'OFF', 'PTT', 'SYN', 'SYS', 'TNL'
  ];

  function fbKeysUrl() {
    var cfg = window.SPLIT_FIREBASE_CONFIG || {};
    if (!cfg.databaseURL) return '';
    return String(cfg.databaseURL).replace(/\/+$/, '') + '/splitView/keys.json';
  }

  function getConfig() {
    var url = '', apiKey = '', mode = 'hub';
    try {
      url    = (localStorage.getItem(LS_URL) || DEFAULT_URL || '').trim();
      apiKey = (localStorage.getItem(LS_KEY) || DEFAULT_KEY || '').trim();
      mode   = (localStorage.getItem(LS_MODE) || (url ? 'hub' : 'gh')).trim();
    } catch (e) {}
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
        var cur = getConfig();
        var updated = false;
        if (!cur.url && typeof obj.devHubUrl === 'string' && obj.devHubUrl.trim()) {
          localStorage.setItem(LS_URL, obj.devHubUrl.trim());
          updated = true;
        }
        if (!cur.apiKey && typeof obj.devHubKey === 'string' && obj.devHubKey.trim()) {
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

  function shortRepoName(repo) {
    var s = String(repo || '').trim();
    return s.indexOf('/') >= 0 ? s.split('/')[1] : s;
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
        data.execution = {
          status: data.ok ? 'APPLIED' : 'FAILED',
          verified_diff: data.verified_diff || null,
          error: data.error || '',
          error_code: data.error_code || (data.ok ? '' : 'SERVER_ERROR')
        };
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
            return {
              ok: true,
              source: 'devhub',
              repos: j.repos.map(function (r) {
                var nm = String(r.repo_id || r.repo || r.name || '').trim();
                var ow = String(r.owner || '888znq').trim();
                return { id: ow + '/' + nm, name: nm, owner: ow, branch: r.branch || 'main', url: r.render_url || '' };
              }).filter(function (x) { return !!x.name; })
            };
          }
        }
      } catch (e) {}
    }

    if (window.UniversalRepo && typeof window.UniversalRepo.list === 'function') {
      var uList = window.UniversalRepo.list();
      if (Array.isArray(uList) && uList.length) {
        return {
          ok: true,
          source: 'universal',
          repos: uList.map(function (r) {
            return { id: r.id, name: r.name, owner: r.owner || '888znq', branch: r.branch || 'main', url: r.url || '' };
          })
        };
      }
    }

    return {
      ok: true,
      source: 'fallback',
      repos: FALLBACK_REPOS.map(function (nm) {
        return { id: '888znq/' + nm, name: nm, owner: '888znq', branch: 'main', url: '' };
      })
    };
  }

  async function syncRepo(repo) {
    var shortName = shortRepoName(repo);
    if (isHubReady()) {
      return await postHub({ action: 'sync_all', target: shortName }, 25000);
    }
    if (window.UniversalRepo && typeof window.UniversalRepo.syncRepo === 'function') {
      try {
        await window.UniversalRepo.syncRepo(repo, false);
        return { ok: true, target: shortName };
      } catch (e) {
        return { ok: false, error: String((e && e.message) || e) };
      }
    }
    return { ok: false, error: 'No sync transport available' };
  }

  async function dispatchPatch(repo, filePath, patchBody) {
    var shortName = shortRepoName(repo);
    if (isHubReady()) {
      return await postHub({
        action: 'enqueue',
        type: 'CODE_PATCH',
        target: shortName,
        payload: { path: filePath, patch: patchBody },
        run_now: true
      }, 45000);
    }
    return await dispatchPatchDirectGitHub(repo, filePath, patchBody);
  }

  async function rollbackPatch(repo, filePath, prevBlobSha) {
    var shortName = shortRepoName(repo);
    if (isHubReady()) {
      return await postHub({
        action: 'enqueue',
        type: 'ROLLBACK',
        target: shortName,
        payload: { path: filePath, prev_blob_sha: prevBlobSha },
        run_now: true
      }, 35000);
    }
    return await rollbackPatchDirectGitHub(repo, filePath, prevBlobSha);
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
      try { d = await r.json(); } catch (e0) {}
      if (r.ok) return { ok: true, status: r.status, data: d };
      var ec = (r.status === 401 || r.status === 403) ? 'AUTH_OR_NETWORK_ERROR' : (r.status === 409 ? 'GITHUB_409_CONFLICT' : 'GITHUB_API_ERROR');
      return { ok: false, status: r.status, error_code: ec, error: 'GitHub ' + r.status + ': ' + ((d && d.message) || r.statusText) };
    } catch (e) {
      return { ok: false, status: 0, error_code: 'AUTH_OR_NETWORK_ERROR', error: 'Network error: ' + String((e && e.message) || e) };
    }
  }

  async function dispatchPatchDirectGitHub(repo, filePath, patchBody) {
    var full = repo.indexOf('/') >= 0 ? repo : ('888znq/' + repo);
    var encPath = filePath.split('/').map(encodeURIComponent).join('/');
    var cur = await ghApi('/repos/' + full + '/contents/' + encPath + '?ref=main', 'GET');
    var exists = cur.ok;
    if (!exists && cur.status !== 404) {
      return { ok: false, httpStatus: cur.status, execution: { status: 'FAILED', verified_diff: null, error: cur.error, error_code: cur.error_code } };
    }
    var prevSha = exists ? String(cur.data.sha || '') : '';
    var curText = exists ? b64ToUtf8(cur.data.content || '').replace(/\r\n/g, '\n') : '';
    var blocks = String(patchBody || '').replace(/\r\n/g, '\n').split(/^[ \t]*===BLOCK===[ \t]*$/m).filter(function (x) { return x.trim(); });
    var nextText = curText;
    var isDelete = false;

    for (var i = 0; i < blocks.length; i++) {
      var sm = /^[ \t]*===SPLIT===[ \t]*\n?/m.exec(blocks[i]);
      if (!sm) {
        if (blocks[i].trim() === '===DELETE===') { isDelete = true; break; }
        return { ok: false, httpStatus: 200, execution: { status: 'FAILED', verified_diff: null, error: 'Block ' + (i + 1) + ' missing ===SPLIT===', error_code: 'MALFORMED_PATCH_BLOCK' } };
      }
      var oldStr = blocks[i].slice(0, sm.index).replace(/^\n+|\n+$/g, '');
      var newStr = blocks[i].slice(sm.index + sm[0].length).replace(/^\n+|\n+$/g, '');
      if (!oldStr.trim() && newStr.trim() === '===DELETE===') { isDelete = true; break; }
      if (!oldStr.trim()) { nextText = newStr + '\n'; continue; }
      var pos = nextText.indexOf(oldStr);
      if (pos >= 0) {
        if (nextText.indexOf(oldStr, pos + 1) >= 0) {
          return { ok: false, httpStatus: 200, execution: { status: 'FAILED', verified_diff: null, error: 'Block ' + (i + 1) + ': Ambiguous OLD anchor in ' + filePath, error_code: 'OLD_SNIPPET_NOT_FOUND' } };
        }
        nextText = nextText.slice(0, pos) + newStr + nextText.slice(pos + oldStr.length);
      } else {
        var hL = nextText.split('\n');
        var nT = oldStr.split('\n').map(function (l) { return l.trim(); });
        var hits = [];
        for (var r = 0; r <= hL.length - nT.length; r++) {
          var m = true;
          for (var c = 0; c < nT.length; c++) { if (hL[r + c].trim() !== nT[c]) { m = false; break; } }
          if (m) hits.push(r);
        }
        if (hits.length !== 1) {
          return { ok: false, httpStatus: 200, execution: { status: 'FAILED', verified_diff: null, error: 'Block ' + (i + 1) + ': ' + (hits.length > 1 ? 'Ambiguous' : 'OLD snippet not found') + ' in ' + filePath, error_code: 'OLD_SNIPPET_NOT_FOUND' } };
        }
        nextText = hL.slice(0, hits[0]).concat(newStr.split('\n'), hL.slice(hits[0] + nT.length)).join('\n');
      }
    }

    var wRes;
    if (isDelete) {
      wRes = await ghApi('/repos/' + full + '/contents/' + encPath, 'DELETE', { message: 'EXTOS Command Patch: DELETE ' + filePath, sha: prevSha, branch: 'main' });
    } else {
      var putBody = { message: 'EXTOS Command Patch: ' + filePath, content: utf8ToB64(nextText), branch: 'main' };
      if (exists) putBody.sha = prevSha;
      wRes = await ghApi('/repos/' + full + '/contents/' + encPath, 'PUT', putBody);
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
          repo: full,
          path: filePath,
          blocks: blocks.length,
          prev_blob_sha: prevSha,
          new_blob_sha: (wRes.data && wRes.data.content) ? wRes.data.content.sha : '',
          commit_sha: (wRes.data && wRes.data.commit) ? wRes.data.commit.sha : '',
          delta_chars: isDelete ? -curText.length : (nextText.length - curText.length)
        },
        error: '',
        error_code: ''
      }
    };
  }

  async function rollbackPatchDirectGitHub(repo, filePath, prevBlobSha) {
    var full = repo.indexOf('/') >= 0 ? repo : ('888znq/' + repo);
    var blob = await ghApi('/repos/' + full + '/git/blobs/' + encodeURIComponent(prevBlobSha), 'GET');
    if (!blob.ok) return { ok: false, httpStatus: blob.status, execution: { status: 'FAILED', error: blob.error, error_code: blob.error_code } };
    var encPath = filePath.split('/').map(encodeURIComponent).join('/');
    var cur = await ghApi('/repos/' + full + '/contents/' + encPath + '?ref=main', 'GET');
    var body = { message: 'EXTOS Rollback: ' + filePath, content: String(blob.data.content || '').replace(/\s+/g, ''), branch: 'main' };
    if (cur.ok && cur.data && cur.data.sha) body.sha = cur.data.sha;
    var w = await ghApi('/repos/' + full + '/contents/' + encPath, 'PUT', body);
    if (!w.ok) return { ok: false, httpStatus: w.status, execution: { status: 'FAILED', error: w.error, error_code: w.error_code } };
    return {
      ok: true,
      httpStatus: w.status,
      cmd_id: 'GH_RB_' + Date.now(),
      execution: {
        status: 'APPLIED',
        verified_diff: {
          repo: full,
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

  syncConfigFromFirebase();

  window.DevHubClient = {
    getConfig: getConfig,
    setConfig: setConfig,
    syncConfigFromFirebase: syncConfigFromFirebase,
    isHubReady: isHubReady,
    fetchRepos: fetchRepos,
    syncRepo: syncRepo,
    dispatchPatch: dispatchPatch,
    rollbackPatch: rollbackPatch
  };
})();