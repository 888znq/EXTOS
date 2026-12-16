/* BARE_METAL_HOTCACHE_V1 — L1 RAM Map + IndexedDB + Firebase SSE + Single-Shot GraphQL createCommitOnBranch */
(function () {
  'use strict';

  var DB_NAME = 'HotCacheL1DB';
  var DB_VER = 1;
  var STORE = 'repos';
  var GQL_URL = 'https://api.github.com/graphql';

  /* BARE_METAL_HOTCACHE_TELEMETRY_V1 */
  var repos = new Map();
  var metrics = [];
  var subscribers = [];
  var sseState = 'idle';

  function getStatusSnapshot() {
    return {
      sseState: sseState,
      repoCount: repos.size,
      lastMetric: metrics.length ? metrics[metrics.length - 1] : null,
      metrics: metrics.slice(-10)
    };
  }

  function notifySubscribers(reason, detail) {
    var snap = getStatusSnapshot();
    snap.reason = reason || 'update';
    if (detail) snap.detail = detail;
    for (var i = 0; i < subscribers.length; i++) {
      try { subscribers[i](snap); } catch (e) {}
    }
    try {
      window.dispatchEvent(new CustomEvent('extos-hotcache-update', { detail: snap }));
    } catch (e2) {}
  }
  var es = null;

  function nowMs() {
    return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  }

  function utf8ToB64(str) {
    var bytes = new TextEncoder().encode(String(str || ''));
    var bin = '';
    for (var i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(bin);
  }

  function escapeGql(s) {
    return String(s || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
  }

  function openDb() {
    return new Promise(function (resolve) {
      try {
        var req = indexedDB.open(DB_NAME, DB_VER);
        req.onupgradeneeded = function (e) {
          var db = e.target.result;
          if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'repoId' });
        };
        req.onsuccess = function (e) { resolve(e.target.result); };
        req.onerror = function () { resolve(null); };
      } catch (e) { resolve(null); }
    });
  }

  function persistRepoAsync(repoId) {
    var entry = repos.get(repoId);
    if (!entry) return;
    openDb().then(function (db) {
      if (!db) return;
      try {
        var tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put({
          repoId: repoId,
          headOid: entry.headOid || '',
          branch: entry.branch || 'main',
          files: Object.assign({}, entry.files),
          ts: entry.ts || Date.now()
        });
        tx.oncomplete = tx.onerror = function () { db.close(); };
      } catch (e) { try { db.close(); } catch (e2) {} }
    });
  }

  async function rehydrateAll() {
    var t0 = nowMs();
    var db = await openDb();
    if (!db) return 0;
    return new Promise(function (resolve) {
      try {
        var tx = db.transaction(STORE, 'readonly');
        var req = tx.objectStore(STORE).getAll();
        req.onsuccess = function () {
          db.close();
          var rows = req.result || [];
          for (var i = 0; i < rows.length; i++) {
            var r = rows[i];
            if (!r || !r.repoId) continue;
            var cur = repos.get(r.repoId);
            if (!cur || (r.ts || 0) > (cur.ts || 0)) {
              repos.set(r.repoId, {
                headOid: r.headOid || '',
                branch: r.branch || 'main',
                files: Object.assign(Object.create(null), r.files || {}),
                ts: r.ts || Date.now()
              });
            }
          }
          if (typeof window.devLog === 'function') {
            window.devLog('HOTCACHE', 'Rehydrated ' + rows.length + ' repo(s) in ' + (nowMs() - t0).toFixed(1) + 'ms');
          }
          resolve(rows.length);
        };
        req.onerror = function () { db.close(); resolve(0); };
      } catch (e) { db.close(); resolve(0); }
    });
  }

  function ensureEntry(repoId, branch) {
    var e = repos.get(repoId);
    if (!e) {
      e = { headOid: '', branch: branch || 'main', files: Object.create(null), ts: 0 };
      repos.set(repoId, e);
    }
    if (branch) e.branch = branch;
    return e;
  }

  function applyDelta(delta) {
    if (!delta || !delta.repo) return false;
    var repoId = String(delta.repo);
    var e = ensureEntry(repoId, delta.branch || 'main');
    if (delta.headOid && e.headOid && e.headOid === delta.headOid) return false;

    if (delta.headOid) e.headOid = String(delta.headOid);
    var normalizedUpserts = {};
    if (Array.isArray(delta.upserts)) {
      delta.upserts.forEach(function (item) {
        if (!item || !item.path) return;
        var txt = (typeof item.content === 'string') ? item.content.replace(/\r\n/g, '\n') : '';
        e.files[item.path] = txt;
        normalizedUpserts[item.path] = { content: txt, sha: item.sha || '' };
      });
    } else if (delta.upserts && typeof delta.upserts === 'object') {
      Object.keys(delta.upserts).forEach(function (fp) {
        var v = delta.upserts[fp];
        var txt = ((typeof v === 'string') ? v : (v && typeof v.content === 'string' ? v.content : '')).replace(/\r\n/g, '\n');
        var sha = (v && typeof v.sha === 'string') ? v.sha : '';
        e.files[fp] = txt;
        normalizedUpserts[fp] = { content: txt, sha: sha };
      });
    }
    if (Array.isArray(delta.deletes)) {
      delta.deletes.forEach(function (fp) { delete e.files[fp]; });
    }
    e.ts = delta.ts || Date.now();
    persistRepoAsync(repoId);

    if (window.UniversalRepo && typeof window.UniversalRepo.applyHotDelta === 'function') {
      try { window.UniversalRepo.applyHotDelta(repoId, normalizedUpserts, delta.deletes || []); } catch (err) {}
    }
    if (typeof window.devLog === 'function') {
      window.devLog('HOTCACHE', 'L2 SSE sync ' + repoId + ' @ ' + String(e.headOid || '').slice(0, 7));
    }
    return true;
  }

  function connectFirebaseSse() {
    var cfg = window.SPLIT_FIREBASE_CONFIG || {};
    var base = String(cfg.databaseURL || '').replace(/\/+$/, '');
    if (!base || typeof EventSource !== 'function') return;
    if (es) { try { es.close(); } catch (e) {} }
    try {
      sseState = 'connecting';
      notifySubscribers('sse');
      es = new EventSource(base + '/hotcache/deltas.json');
      es.onopen = function () {
        sseState = 'online';
        notifySubscribers('sse');
      };
      es.onerror = function () {
        sseState = 'error';
        notifySubscribers('sse');
      };
      var onFrame = function (ev) {
        try {
          var msg = JSON.parse(ev.data || '{}');
          if (!msg || !msg.data) return;
          if (sseState !== 'online') sseState = 'online';
          if (msg.path === '/' && typeof msg.data === 'object') {
            Object.keys(msg.data).forEach(function (k) { applyDelta(msg.data[k]); });
          } else if (typeof msg.data === 'object') {
            applyDelta(msg.data);
          }
          notifySubscribers('delta');
        } catch (e) {}
      };
      es.addEventListener('put', onFrame);
      es.addEventListener('patch', onFrame);
    } catch (e) {
      sseState = 'error';
      notifySubscribers('sse');
    }
  }

  async function gqlPost(token, query, variables) {
    var resp = await fetch(GQL_URL, {
      method: 'POST',
      headers: {
        'Authorization': 'bearer ' + token,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ query: query, variables: variables || {} }),
      cache: 'no-store'
    });
    var json = null;
    try { json = await resp.json(); } catch (e) {}
    if (!resp.ok) {
      var errText = (json && json.message) ? json.message : ('GraphQL HTTP ' + resp.status);
      return { ok: false, status: resp.status, error: errText, data: null };
    }
    if (json && Array.isArray(json.errors) && json.errors.length) {
      var msg = json.errors.map(function (x) { return x.message || 'GraphQL error'; }).join('; ');
      return { ok: false, status: 200, error: msg, errors: json.errors, data: json.data || null };
    }
    return { ok: true, status: 200, data: json ? json.data : null };
  }

  async function fetchHeadAndFilesGql(owner, name, branch, paths, token) {
    var blobFields = (paths || []).map(function (fp, i) {
      return 'f' + i + ': object(expression: "' + escapeGql(branch + ':' + fp) + '") { ... on Blob { oid text isBinary } }';
    }).join('\n');
    var q =
      'query { repository(owner: "' + escapeGql(owner) + '", name: "' + escapeGql(name) + '") {\n' +
      '  ref(qualifiedName: "refs/heads/' + escapeGql(branch) + '") { target { oid } }\n' +
      blobFields + '\n} }';
    var res = await gqlPost(token, q);
    if (!res.ok || !res.data || !res.data.repository) {
      return { ok: false, status: res.status, error: res.error || 'GraphQL head/file fetch failed' };
    }
    var repoObj = res.data.repository;
    var oid = (repoObj.ref && repoObj.ref.target && repoObj.ref.target.oid) ? String(repoObj.ref.target.oid) : '';
    var filesMap = {};
    var shasMap = {};
    (paths || []).forEach(function (fp, i) {
      var b = repoObj['f' + i];
      if (b && !b.isBinary && typeof b.text === 'string') {
        filesMap[fp] = b.text.replace(/\r\n/g, '\n');
        shasMap[fp] = b.oid || '';
      } else {
        filesMap[fp] = null;
        shasMap[fp] = '';
      }
    });
    return { ok: true, headOid: oid, files: filesMap, shas: shasMap };
  }

  async function mutateCommitOnBranch(repoId, branch, expectedHeadOid, headline, additions, deletions, token) {
    var mutation =
      'mutation($input: CreateCommitOnBranchInput!) {\n' +
      '  createCommitOnBranch(input: $input) {\n' +
      '    commit { oid url }\n' +
      '  }\n' +
      '}';
    var fileChanges = {};
    if (additions.length) fileChanges.additions = additions;
    if (deletions.length) fileChanges.deletions = deletions;
    var input = {
      branch: { repositoryNameWithOwner: repoId, branchName: branch },
      message: { headline: headline },
      fileChanges: fileChanges,
      expectedHeadOid: expectedHeadOid
    };
    return await gqlPost(token, mutation, { input: input });
  }

  function isStaleHeadError(errStr) {
    return /expectedhead|head oid|fast-forward|was at|is at .* but expected/i.test(String(errStr || ''));
  }

  function recordMetric(m) {
    metrics.push(m);
    if (metrics.length > 50) metrics.shift();
    if (typeof window.devLog === 'function') {
      window.devLog(
        'TELEMETRY',
        'HotCache ' + m.repo + ' | L1=' + m.t_l1_read + 'ms guard=' + m.t_guard +
        'ms gql=' + m.t_gql_commit + 'ms total=' + m.t_total + 'ms (' + m.mode + ')'
      );
    }
    notifySubscribers('metric', m);
  }

  async function getFilesFromL1(repoId, branch, paths) {
    var e = ensureEntry(repoId, branch);
    var uFiles = null;
    if (window.UniversalRepo && typeof window.UniversalRepo.getCachedFiles === 'function') {
      uFiles = window.UniversalRepo.getCachedFiles(repoId);
      if (!uFiles && typeof window.UniversalRepo.ensureRepoLoaded === 'function') {
        try { uFiles = await window.UniversalRepo.ensureRepoLoaded(repoId); } catch (err) {}
      }
    }
    var found = {};
    var missing = [];
    for (var i = 0; i < paths.length; i++) {
      var fp = paths[i];
      if (Object.prototype.hasOwnProperty.call(e.files, fp)) {
        found[fp] = e.files[fp];
      } else if (uFiles && Object.prototype.hasOwnProperty.call(uFiles, fp)) {
        e.files[fp] = String(uFiles[fp]).replace(/\r\n/g, '\n');
        found[fp] = e.files[fp];
      } else {
        missing.push(fp);
      }
    }
    return { entry: e, found: found, missing: missing };
  }

  async function commitBatchGraphQL(opts) {
    var tStart = nowMs();
    var meta = opts.meta;
    var branch = opts.branch || meta.branch || 'main';
    var files = opts.files || [];
    var token = opts.token;
    var applyPatchBodyToText = opts.applyPatchBodyToText;
    var nearLines = opts.nearLines;
    var onCommit = opts.onCommit;

    if (!meta || !meta.id || !files.length || !token) return { fallbackToRest: true };

    var reqPaths = files.map(function (f) { return f.path; });
    var l1 = await getFilesFromL1(meta.id, branch, reqPaths);
    var entry = l1.entry;
    var curMap = Object.assign({}, l1.found);
    var shaMap = {};
    var mode = 'l1-hot';

    if (!entry.headOid || l1.missing.length) {
      mode = 'gql-warm';
      var hf = await fetchHeadAndFilesGql(meta.owner, meta.name, branch, l1.missing, token);
      if (!hf.ok || !hf.headOid) return { fallbackToRest: true };
      entry.headOid = hf.headOid;
      l1.missing.forEach(function (fp) {
        if (hf.files[fp] !== null) {
          entry.files[fp] = hf.files[fp];
          curMap[fp] = hf.files[fp];
        } else {
          curMap[fp] = null;
        }
        shaMap[fp] = hf.shas[fp] || '';
      });
    }
    var tL1Read = Math.round(nowMs() - tStart);

    function simulateAll() {
      var prepared = [];
      var errors = [];
      for (var i = 0; i < files.length; i++) {
        var f = files[i];
        var exists = (curMap[f.path] !== null && curMap[f.path] !== undefined);
        var curText = exists ? String(curMap[f.path]) : '';
        var sim = applyPatchBodyToText(curText, exists, f.path, f.patchBody);
        if (!sim.ok) {
          errors.push({
            path: f.path,
            blockIndex: sim.blockIndex || 1,
            error_code: sim.error_code,
            error: sim.error,
            actual: nearLines(curText, f.patchBody, sim.blockIndex)
          });
        } else {
          prepared.push({
            path: f.path,
            prevSha: shaMap[f.path] || '',
            prevText: exists ? curText : null,
            isDelete: sim.isDelete,
            nextText: sim.nextText,
            blocksCount: sim.blocksCount,
            deltaChars: sim.deltaChars
          });
        }
      }
      return { prepared: prepared, errors: errors };
    }

    var tGuard0 = nowMs();
    var simRes = simulateAll();

    if (simRes.errors.length && mode === 'l1-hot' && simRes.errors.some(function (e) {
      return e.error_code === 'OLD_SNIPPET_NOT_FOUND' || e.error_code === 'AMBIGUOUS_OLD_ANCHOR';
    })) {
      mode = 'gql-refresh';
      var rf = await fetchHeadAndFilesGql(meta.owner, meta.name, branch, reqPaths, token);
      if (rf.ok && rf.headOid) {
        entry.headOid = rf.headOid;
        reqPaths.forEach(function (fp) {
          curMap[fp] = rf.files[fp];
          if (rf.files[fp] !== null) entry.files[fp] = rf.files[fp];
          else delete entry.files[fp];
          shaMap[fp] = rf.shas[fp] || '';
        });
        simRes = simulateAll();
      }
    }
    var tGuard = Math.round(nowMs() - tGuard0);

    if (simRes.errors.length) {
      return {
        ok: false,
        httpStatus: 200,
        error_code: simRes.errors[0].error_code,
        error: simRes.errors.map(function (e) { return e.path + ': ' + e.error; }).join('\n'),
        errors: simRes.errors,
        results: []
      };
    }

    var prepared = simRes.prepared;
    if (onCommit) onCommit();

    var headline = 'EXTOS HotCache Patch (' + meta.name + '): ' + prepared.map(function (p) { return p.path; }).slice(0, 5).join(', ') +
      (prepared.length > 5 ? ' +' + (prepared.length - 5) + ' more' : '');

    function buildChanges(list) {
      var additions = [];
      var deletions = [];
      list.forEach(function (p) {
        if (p.isDelete) deletions.push({ path: p.path });
        else additions.push({ path: p.path, contents: utf8ToB64(p.nextText) });
      });
      return { additions: additions, deletions: deletions };
    }

    var rollbackSnap = {};
    prepared.forEach(function (p) {
      rollbackSnap[p.path] = Object.prototype.hasOwnProperty.call(entry.files, p.path) ? entry.files[p.path] : undefined;
      if (p.isDelete) delete entry.files[p.path];
      else entry.files[p.path] = p.nextText;
    });

    var tGql0 = nowMs();
    var ch = buildChanges(prepared);
    var mut = await mutateCommitOnBranch(meta.id, branch, entry.headOid, headline, ch.additions, ch.deletions, token);

    if (!mut.ok && isStaleHeadError(mut.error)) {
      mode = 'gql-conflict-retry';
      var latest = await fetchHeadAndFilesGql(meta.owner, meta.name, branch, reqPaths, token);
      if (latest.ok && latest.headOid) {
        entry.headOid = latest.headOid;
        reqPaths.forEach(function (fp) {
          curMap[fp] = latest.files[fp];
          if (latest.files[fp] !== null) entry.files[fp] = latest.files[fp];
          else delete entry.files[fp];
          shaMap[fp] = latest.shas[fp] || '';
        });
        var retrySim = simulateAll();
        if (!retrySim.errors.length) {
          prepared = retrySim.prepared;
          prepared.forEach(function (p) {
            if (p.isDelete) delete entry.files[p.path];
            else entry.files[p.path] = p.nextText;
          });
          ch = buildChanges(prepared);
          mut = await mutateCommitOnBranch(meta.id, branch, entry.headOid, headline, ch.additions, ch.deletions, token);
        }
      }
    }
    var tGql = Math.round(nowMs() - tGql0);

    var newOid = mut.ok && mut.data && mut.data.createCommitOnBranch && mut.data.createCommitOnBranch.commit
      ? String(mut.data.createCommitOnBranch.commit.oid || '')
      : '';

    if (!mut.ok || !newOid) {
      Object.keys(rollbackSnap).forEach(function (fp) {
        if (rollbackSnap[fp] === undefined) delete entry.files[fp];
        else entry.files[fp] = rollbackSnap[fp];
      });
      return {
        ok: false,
        httpStatus: mut.status || 200,
        error_code: isStaleHeadError(mut.error) ? 'GITHUB_409_CONFLICT' : 'GITHUB_API_ERROR',
        error: mut.error || 'GraphQL commit failed',
        results: []
      };
    }

    entry.headOid = newOid;
    entry.ts = Date.now();
    persistRepoAsync(meta.id);

    var upserts = {};
    var deletes = [];
    prepared.forEach(function (p) {
      if (p.isDelete) deletes.push(p.path);
      else upserts[p.path] = { content: p.nextText, sha: '' };
    });
    if (window.UniversalRepo && typeof window.UniversalRepo.applyHotDelta === 'function') {
      try { window.UniversalRepo.applyHotDelta(meta.id, upserts, deletes); } catch (e) {}
    }

    var tTotal = Math.round(nowMs() - tStart);
    recordMetric({
      repo: meta.name,
      commit: newOid.slice(0, 7),
      files: prepared.length,
      t_l1_read: tL1Read,
      t_guard: tGuard,
      t_gql_commit: tGql,
      t_total: tTotal,
      mode: mode,
      ts: Date.now()
    });

    var cmdId = 'GQL_HOT_' + Date.now();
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
            new_blob_sha: '',
            commit_sha: newOid,
            delta_chars: p.deltaChars
          },
          error: '',
          error_code: ''
        }
      };
    });

    return { ok: true, httpStatus: 200, commit_sha: newOid, cmd_id: cmdId, results: results, telemetry: { t_l1_read: tL1Read, t_guard: tGuard, t_gql_commit: tGql, t_total: tTotal, mode: mode } };
  }

  async function commitStagedGraphQL(rec, changedPaths, staged, headline, token) {
    var tStart = nowMs();
    if (!rec || !rec.id || !token || !changedPaths || !changedPaths.length) return null;
    var branch = rec.branch || 'main';
    var entry = ensureEntry(rec.id, branch);
    var mode = 'l1-hot';

    if (!entry.headOid) {
      mode = 'gql-warm';
      var hf = await fetchHeadAndFilesGql(rec.owner, rec.name, branch, [], token);
      if (!hf.ok || !hf.headOid) return null;
      entry.headOid = hf.headOid;
    }

    var additions = [];
    var deletions = [];
    changedPaths.forEach(function (fp) {
      if (staged[fp] === null) deletions.push({ path: fp });
      else additions.push({ path: fp, contents: utf8ToB64(String(staged[fp]).replace(/\r\n/g, '\n')) });
    });

    var tGql0 = nowMs();
    var mut = await mutateCommitOnBranch(rec.id, branch, entry.headOid, headline, additions, deletions, token);
    if (!mut.ok && isStaleHeadError(mut.error)) {
      mode = 'gql-conflict-retry';
      var latest = await fetchHeadAndFilesGql(rec.owner, rec.name, branch, [], token);
      if (latest.ok && latest.headOid) {
        entry.headOid = latest.headOid;
        mut = await mutateCommitOnBranch(rec.id, branch, entry.headOid, headline, additions, deletions, token);
      }
    }
    var tGql = Math.round(nowMs() - tGql0);
    var newOid = mut.ok && mut.data && mut.data.createCommitOnBranch && mut.data.createCommitOnBranch.commit
      ? String(mut.data.createCommitOnBranch.commit.oid || '')
      : '';
    if (!mut.ok || !newOid) return null;

    entry.headOid = newOid;
    changedPaths.forEach(function (fp) {
      if (staged[fp] === null) delete entry.files[fp];
      else entry.files[fp] = String(staged[fp]).replace(/\r\n/g, '\n');
    });
    entry.ts = Date.now();
    persistRepoAsync(rec.id);

    recordMetric({
      repo: rec.name,
      commit: newOid.slice(0, 7),
      files: changedPaths.length,
      t_l1_read: 0,
      t_guard: 0,
      t_gql_commit: tGql,
      t_total: Math.round(nowMs() - tStart),
      mode: mode,
      ts: Date.now()
    });

    return { sha: newOid };
  }

  rehydrateAll();
  connectFirebaseSse();

  window.HotCache = {
    version: 'BARE_METAL_HOTCACHE_V1',
    rehydrateAll: rehydrateAll,
    applyDelta: applyDelta,
    getRepoPaths: function (repoId) { var e = repos.get(repoId); return e ? Object.keys(e.files).sort() : []; },
    getHeadOid: function (repoId) { var e = repos.get(repoId); return e ? (e.headOid || '') : ''; },
    commitBatchGraphQL: commitBatchGraphQL,
    commitStagedGraphQL: commitStagedGraphQL,
    getMetrics: function () { return metrics.slice(); },
    getStatus: getStatusSnapshot,
    subscribe: function (fn) {
      if (typeof fn !== 'function') return function () {};
      if (subscribers.indexOf(fn) < 0) subscribers.push(fn);
      try { fn(getStatusSnapshot()); } catch (e) {}
      return function () {
        var idx = subscribers.indexOf(fn);
        if (idx >= 0) subscribers.splice(idx, 1);
      };
    }
  };
})();