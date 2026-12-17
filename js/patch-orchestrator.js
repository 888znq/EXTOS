/* EXTOS_CMD_CENTER_V4 - Strict PatchParser + Write/Voice Orchestrator + Manual Payload Reverse Patching */
(function () {
  'use strict';

  var TOK_SPLIT  = '===SPLIT===';
  var TOK_BLOCK  = '===BLOCK===';
  var TOK_DELETE = '===DELETE===';
  var LS_ROLLBACK = 'split-view:cmd-rollback-stack:v1';
  var LS_ACTIVE_REPO = 'split-view:cmd-active-repo';
  var MAX_RETRIES = 3;
  var LS_LOG = 'split-view:cmd-log';

  function istNow() {
    try {
      return new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour12: false,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      }).format(new Date()) + ' IST';
    } catch (e) {
      return new Date().toTimeString().slice(0, 8);
    }
  }

  function cleanPath(raw) {
    return String(raw || '').trim()
      .replace(/^[`'"@\s]+/, '')
      .replace(/[`'"\s]+$/, '')
      .replace(/\\/g, '/')
      .replace(/^\.?\//, '');
  }

  function extractCandidatePatchText(rawText) {
    var raw = String(rawText || '').replace(/\r\n/g, '\n').replace(/^[ \t]*===END_PATCH===[ \t]*$/gm, '');
    var lines = raw.split('\n');
    var fenced = [], cur = null;
    for (var i = 0; i < lines.length; i++) {
      var t = lines[i].trim();
      if (cur === null) { if (/^```/.test(t)) cur = []; continue; }
      if (t === '```') { fenced.push(cur.join('\n')); cur = null; continue; }
      cur.push(lines[i]);
    }
    if (cur && cur.length) fenced.push(cur.join('\n'));
    var patchFences = fenced.filter(function (f) {
      return /^[ \t]*={2,}\s*FILE:/im.test(f) || f.indexOf(TOK_SPLIT) >= 0 || f.indexOf(TOK_DELETE) >= 0;
    });
    if (patchFences.length) return patchFences.join('\n' + TOK_BLOCK + '\n');
    return raw;
  }

  function parseStrictPatch(rawText) {
    var body = extractCandidatePatchText(rawText);
    var hasFileHdr = /^[ \t]*={2,}\s*FILE:/im.test(body);
    var hasSplit   = body.indexOf(TOK_SPLIT) >= 0;
    var hasDel     = body.indexOf(TOK_DELETE) >= 0;

    if (!hasFileHdr && !hasSplit && !hasDel) {
      return { ok: false, errorCode: 'PARSE_NO_PATCH_FOUND', error: 'No ==== FILE: ==== or ===SPLIT=== patch markers found.', failingBlockIndex: 0, failingPath: '' };
    }
    if (!hasFileHdr) {
      return { ok: false, errorCode: 'MALFORMED_PATCH_BLOCK', error: 'Missing ==== FILE: <path> ==== header.', failingBlockIndex: 1, failingPath: '' };
    }

    var fileRe  = /^[ \t]*={2,}\s*FILE:\s*(.*?)\s*={2,}[ \t]*\n?/im;
    var splitRe = /^[ \t]*={3,}\s*SPLIT\s*={3,}[ \t]*\n?/im;
    var rawUnits = body.split(/^[ \t]*={3,}\s*BLOCK[^=\n]*={3,}[ \t]*$/im);
    var units = [];
    for (var u = 0; u < rawUnits.length; u++) {
      var pieces = rawUnits[u].split(/(?=(?:^|\n)[ \t]*={2,}\s*FILE:)/im);
      for (var p = 0; p < pieces.length; p++) {
        if (pieces[p] && pieces[p].trim()) units.push(pieces[p].trim());
      }
    }
    if (!units.length) {
      return { ok: false, errorCode: 'MALFORMED_PATCH_BLOCK', error: 'Empty patch structure.', failingBlockIndex: 1, failingPath: '' };
    }

    var grouped = {}, order = [], lastPath = '', blockIdx = 0;
    for (var i = 0; i < units.length; i++) {
      blockIdx++;
      var unit = units[i];
      var fm = fileRe.exec(unit);
      var fp = '', rest = '';
      if (fm) { fp = cleanPath(fm[1]); rest = unit.slice(fm.index + fm[0].length); lastPath = fp; }
      else if (lastPath) { fp = lastPath; rest = unit; }
      else { return { ok: false, errorCode: 'MALFORMED_PATCH_BLOCK', error: 'Block ' + blockIdx + ' missing ==== FILE: ====', failingBlockIndex: blockIdx, failingPath: '' }; }

      if (!fp || fp.indexOf('..') >= 0 || /^\/|^\s*$/.test(fp)) {
        return { ok: false, errorCode: 'MALFORMED_PATCH_BLOCK', error: 'Block ' + blockIdx + ' invalid file path.', failingBlockIndex: blockIdx, failingPath: fp };
      }

      var sm = splitRe.exec(rest);
      if (!sm) {
        if (rest.trim() === TOK_DELETE) {
          if (!grouped[fp]) { grouped[fp] = []; order.push(fp); }
          grouped[fp].push({ index: blockIdx, oldStr: '', newStr: TOK_DELETE, isDelete: true, raw: TOK_DELETE });
          continue;
        }
        return { ok: false, errorCode: 'MALFORMED_PATCH_BLOCK', error: 'Block ' + blockIdx + ' (' + fp + ') missing ===SPLIT===.', failingBlockIndex: blockIdx, failingPath: fp };
      }

      var oldStr = rest.slice(0, sm.index).replace(/^\n+|\n+$/g, '');
      var newStr = rest.slice(sm.index + sm[0].length).replace(/^\n+|\n+$/g, '');
      var isDel = newStr.trim() === TOK_DELETE;
      if (!isDel && !oldStr.trim()) {
        return { ok: false, errorCode: 'MALFORMED_PATCH_BLOCK', error: 'Block ' + blockIdx + ' (' + fp + ') empty OLD anchor.', failingBlockIndex: blockIdx, failingPath: fp };
      }

      if (!grouped[fp]) { grouped[fp] = []; order.push(fp); }
      grouped[fp].push({
        index: blockIdx,
        oldStr: oldStr,
        newStr: newStr,
        isDelete: isDel,
        raw: isDel ? ('\n' + TOK_SPLIT + '\n' + TOK_DELETE) : (oldStr + '\n' + TOK_SPLIT + '\n' + newStr)
      });
    }

    var files = order.map(function (path) {
      return { path: path, blocks: grouped[path], patchBody: grouped[path].map(function (b) { return b.raw; }).join('\n' + TOK_BLOCK + '\n') };
    });
    return { ok: true, files: files, totalBlocks: blockIdx };
  }

  /* BARE_METAL_STREAM_PARSER_V1: Line-buffered streaming parser + mid-stream L1 RAM preflight + Base64 stager */
  var FENCE_MARK = String.fromCharCode(96, 96, 96);

  function utf8ToBase64(str) {
    try {
      var bytes = new TextEncoder().encode(String(str || ''));
      var bin = '';
      for (var i = 0; i < bytes.length; i += 0x8000) {
        bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      }
      return btoa(bin);
    } catch (e) {
      return '';
    }
  }

  function preflightApplyUnique(cur, oldStr, newStr, fp) {
    var hay = String(cur || '').replace(/\r\n/g, '\n');
    var needle = String(oldStr || '').replace(/\r\n/g, '\n');
    var repl = String(newStr || '').replace(/\r\n/g, '\n');
    var pos = hay.indexOf(needle);
    if (pos >= 0) {
      if (hay.indexOf(needle, pos + 1) >= 0) {
        return { ok: false, errorCode: 'AMBIGUOUS_ANCHOR', error: 'Ambiguous match in ' + fp };
      }
      return { ok: true, text: hay.slice(0, pos) + repl + hay.slice(pos + needle.length) };
    }
    var hLines = hay.split('\n');
    var nTrim = needle.split('\n').map(function (l) { return l.trim(); });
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
        return { ok: true, text: hLines.slice(0, idx).concat(repl.split('\n'), hLines.slice(idx + nTrim.length)).join('\n') };
      }
      if (hits.length > 1) {
        return { ok: false, errorCode: 'AMBIGUOUS_ANCHOR', error: 'Ambiguous match in ' + fp };
      }
    }
    return { ok: false, errorCode: 'ANCHOR_NOT_FOUND', error: 'Chunk not found in ' + fp };
  }

  function createStreamingPatchParser(onFileReady) {
    var pState = 'IDLE';
    var inFence = false;
    var buf = '';
    var lastSnap = '';
    var curPath = '';
    var oldLines = [];
    var newLines = [];
    var blockCount = 0;
    var emittedBlocks = [];

    var fileLineRe = /^[ \t]*={2,}\s*FILE:\s*(.*?)\s*={2,}[ \t]*$/i;
    var splitLineRe = /^[ \t]*={3,}\s*SPLIT\s*={3,}[ \t]*$/i;
    var blockLineRe = /^[ \t]*={3,}\s*BLOCK[^=\n]*={3,}[ \t]*$/i;
    var endLineRe = /^[ \t]*===END_PATCH===[ \t]*$/;

    function emitBlock(isDelete, mode) {
      if (!curPath) return;
      var oldStr = oldLines.join('\n').replace(/^\n+|\n+$/g, '');
      var newStr = newLines.join('\n').replace(/^\n+|\n+$/g, '');
      var del = !!isDelete || newStr.trim() === TOK_DELETE;
      if (!del && mode === 'SPLIT_REPLACE' && !oldStr.trim() && !newStr.trim()) return;
      blockCount++;
      var blk = {
        index: blockCount,
        path: curPath,
        oldStr: del ? '' : oldStr,
        newStr: del ? TOK_DELETE : newStr,
        isDelete: del,
        mode: mode || pState
      };
      emittedBlocks.push(blk);
      if (typeof onFileReady === 'function') {
        try { onFileReady(blk); } catch (e) {}
      }
    }

    function processLine(line) {
      var trimmed = line.trim();
      if (endLineRe.test(trimmed)) {
        if (pState === 'SPLIT_REPLACE' || pState === 'FULL_BLOCK') emitBlock(false, pState);
        pState = 'IDLE';
        oldLines = [];
        newLines = [];
        return;
      }
      if (trimmed.indexOf(FENCE_MARK) === 0) {
        if (!inFence) {
          inFence = true;
          return;
        }
        if (trimmed === FENCE_MARK) {
          if (pState === 'SPLIT_REPLACE' || pState === 'FULL_BLOCK') emitBlock(false, pState);
          inFence = false;
          pState = 'IDLE';
          oldLines = [];
          newLines = [];
          return;
        }
      }

      var fm = fileLineRe.exec(line);
      if (pState === 'IDLE') {
        if (fm) {
          curPath = cleanPath(fm[1]);
          oldLines = [];
          newLines = [];
          pState = 'SPLIT_FIND';
        }
        return;
      }

      if (pState === 'FILE_HEADER') {
        if (!trimmed) return;
        if (fm) {
          curPath = cleanPath(fm[1]);
          oldLines = [];
          newLines = [];
          pState = 'SPLIT_FIND';
          return;
        }
        if (splitLineRe.test(line)) {
          oldLines = [];
          newLines = [];
          pState = 'FULL_BLOCK';
          return;
        }
        if (trimmed === TOK_DELETE) {
          emitBlock(true, 'FULL_BLOCK');
          oldLines = [];
          newLines = [];
          pState = 'IDLE';
          return;
        }
        oldLines = [line];
        newLines = [];
        pState = 'SPLIT_FIND';
        return;
      }

      if (pState === 'SPLIT_FIND') {
        if (splitLineRe.test(line)) {
          var hasOld = oldLines.some(function (l) { return l.trim().length > 0; });
          newLines = [];
          pState = hasOld ? 'SPLIT_REPLACE' : 'FULL_BLOCK';
          return;
        }
        if (trimmed === TOK_DELETE && !oldLines.some(function (l) { return l.trim().length > 0; })) {
          emitBlock(true, 'FULL_BLOCK');
          oldLines = [];
          newLines = [];
          pState = 'IDLE';
          return;
        }
        oldLines.push(line);
        return;
      }

      if (pState === 'SPLIT_REPLACE' || pState === 'FULL_BLOCK') {
        if (blockLineRe.test(line)) {
          emitBlock(false, pState);
          oldLines = [];
          newLines = [];
          pState = 'FILE_HEADER';
          return;
        }
        if (fm) {
          emitBlock(false, pState);
          curPath = cleanPath(fm[1]);
          oldLines = [];
          newLines = [];
          pState = 'SPLIT_FIND';
          return;
        }
        newLines.push(line);
      }
    }

    function feedChunk(chunk) {
      if (!chunk) return;
      buf += String(chunk).replace(/\r\n/g, '\n');
      if (buf.charAt(buf.length - 1) === '\r') return;
      var nlIdx;
      while ((nlIdx = buf.indexOf('\n')) >= 0) {
        var line = buf.slice(0, nlIdx).replace(/\r$/, '');
        buf = buf.slice(nlIdx + 1);
        processLine(line);
      }
    }

    function feedSnapshot(fullText) {
      var txt = String(fullText || '').replace(/\r\n/g, '\n');
      if (!txt || txt === lastSnap) return;
      if (lastSnap && txt.indexOf(lastSnap) === 0) {
        var delta = txt.slice(lastSnap.length);
        lastSnap = txt;
        feedChunk(delta);
        return;
      }
      reset();
      lastSnap = txt;
      feedChunk(txt);
    }

    function finish() {
      if (buf.length) {
        var rem = buf.replace(/\r$/, '');
        buf = '';
        processLine(rem);
      }
      if (pState === 'SPLIT_REPLACE' || pState === 'FULL_BLOCK') {
        emitBlock(false, pState);
        pState = 'IDLE';
        oldLines = [];
        newLines = [];
      }
      return emittedBlocks.slice();
    }

    function reset() {
      pState = 'IDLE';
      inFence = false;
      buf = '';
      lastSnap = '';
      curPath = '';
      oldLines = [];
      newLines = [];
      blockCount = 0;
      emittedBlocks = [];
    }

    return {
      feedChunk: feedChunk,
      feedSnapshot: feedSnapshot,
      finish: finish,
      reset: reset,
      getState: function () { return pState; },
      getBlocks: function () { return emittedBlocks.slice(); }
    };
  }

  /* BARE_METAL_DUAL_TIER_ROUTER_V1 */
  function classifyPatchTier(promptText, namedPaths) {
    var raw = String(promptText || '').trim();
    var forcedFlash = /(?:^|\s)@flash\b/i.test(raw);
    var forcedPro = /(?:^|\s)@(?:pro|think|thinking)\b/i.test(raw);
    var cleanPrompt = raw.replace(/(?:^|\s)@(?:flash|pro|think|thinking)\b/gi, ' ').replace(/\s{2,}/g, ' ').trim();
    if (forcedFlash && !forcedPro) {
      return { tier: 'flash', model: 'gemini-3-flash', reason: 'override:@flash', cleanPrompt: cleanPrompt };
    }
    if (forcedPro) {
      return { tier: 'pro', model: 'gemini-3-pro', reason: 'override:@pro', cleanPrompt: cleanPrompt };
    }
    var fileCount = Array.isArray(namedPaths) ? namedPaths.length : 0;
    var archRe = /\b(architect|architecture|refactor|redesign|rewrite|migrate|migration|multi[- ]?file|cross[- ]?file|protocol|state\s*machine|pipeline|orchestrat|concurrency|race\s*condition|security|schema|end[- ]to[- ]end|all\s+files)\b|@all\b/i;
    var surgicalRe = /\b(fix|tweak|css|style|color|font|padding|margin|label|text|typo|rename|button|icon|hide|show|toggle|log|mute|guard|null|undefined|1[- ]line|single|hotfix|bugfix)\b/i;
    if (fileCount >= 2) {
      return { tier: 'pro', model: 'gemini-3-pro', reason: 'multi_file(' + fileCount + ')', cleanPrompt: cleanPrompt };
    }
    if (archRe.test(cleanPrompt)) {
      return { tier: 'pro', model: 'gemini-3-pro', reason: 'arch_keyword', cleanPrompt: cleanPrompt };
    }
    if (cleanPrompt.length > 360) {
      return { tier: 'pro', model: 'gemini-3-pro', reason: 'long_spec(' + cleanPrompt.length + 'c)', cleanPrompt: cleanPrompt };
    }
    if (fileCount === 1 || surgicalRe.test(cleanPrompt) || cleanPrompt.length <= 160) {
      return { tier: 'flash', model: 'gemini-3-flash', reason: fileCount === 1 ? 'single_file_surgical' : 'surgical_short', cleanPrompt: cleanPrompt };
    }
    return { tier: 'pro', model: 'gemini-3-pro', reason: 'default_complex', cleanPrompt: cleanPrompt };
  }

  window.StrictPatchParser = {
    parse: parseStrictPatch,
    createStreamParser: createStreamingPatchParser
  };

  var state = 'IDLE';
  var activeRepo = 'DRVBOT';
  var inputMode = 'write';
  var retryCount = 0;
  var progressPct = 0;
  var statusText = '';
  var showReask = false;
  var lastPrompt = '';
  var lastProcessedSig = '';
  var busy = false;
  var lastErrSig = '';
  var waitTimer = 0;
  var endTimer = 0;
  var runId = 0;
  var logs = [];
  var appliedCommits = [];
  var listeners = [];
  var lastAiWin = null;
  var pendingPrimeRepo = '';
  var stage = '', outcome = '', pulledRepo = '';
  var primeSeq = 0, primeSent = false;
  var lastRoute = { tier: 'flash', model: 'gemini-3-flash', reason: 'default' };
  var streamSession = null;

  function perfNow() {
    return (typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now();
  }

  function getStoredGhToken() {
    try {
      return (localStorage.getItem('split-view:bot-gh-token') || localStorage.getItem('split-view:gh-token') || '').trim();
    } catch (e) { return ''; }
  }

  function beginStreamSession(repoName, activeRunId) {
    var sess = {
      repo: repoName,
      runId: activeRunId,
      staged: {},
      errors: [],
      skipped: false,
      totalPreflightMs: 0,
      blockCount: 0,
      parser: null
    };
    sess.parser = createStreamingPatchParser(function (blk) {
      var t0 = perfNow();
      sess.blockCount++;
      var U = window.UniversalRepo;
      var rec = (U && typeof U.resolveTarget === 'function') ? U.resolveTarget(repoName) : null;
      var ws = (rec && typeof U.getCachedFiles === 'function') ? U.getCachedFiles(rec.id) : null;
      if (!rec || !ws) {
        sess.skipped = true;
        return;
      }
      var fp = blk.path;
      if (!fp || fp.indexOf('..') >= 0) {
        sess.errors.push({ path: fp, blockIndex: blk.index, errorCode: 'MALFORMED_PATCH_BLOCK', error: 'Invalid path: ' + fp });
        return;
      }
      var prevEntry = sess.staged[fp];
      var beforeText = prevEntry ? prevEntry.beforeText : ((fp in ws) ? ws[fp] : null);
      var curText = prevEntry ? (prevEntry.isDelete ? '' : prevEntry.afterText) : ((fp in ws) ? ws[fp] : '');
      var afterText = null;

      if (blk.isDelete) {
        afterText = null;
      } else if (!blk.oldStr.trim()) {
        afterText = blk.newStr.replace(/\s+$/, '') + '\n';
      } else {
        if (!(fp in ws) && !prevEntry) {
          sess.skipped = true;
          return;
        }
        var applied = preflightApplyUnique(curText, blk.oldStr, blk.newStr, fp);
        if (!applied.ok) {
          sess.errors.push({ path: fp, blockIndex: blk.index, errorCode: applied.errorCode, error: applied.error });
          sess.totalPreflightMs += (perfNow() - t0);
          return;
        }
        afterText = applied.text;
      }

      if (afterText !== null && U && typeof U.validateFile === 'function') {
        try {
          U.validateFile(fp, afterText, beforeText);
        } catch (vErr) {
          sess.errors.push({ path: fp, blockIndex: blk.index, errorCode: 'SYNTAX_GUARD_FAILED', error: String((vErr && vErr.message) || vErr) });
          sess.totalPreflightMs += (perfNow() - t0);
          return;
        }
      }

      var b64 = afterText !== null ? utf8ToBase64(afterText) : '';
      var dt = perfNow() - t0;
      sess.totalPreflightMs += dt;
      sess.staged[fp] = {
        path: fp,
        beforeText: beforeText,
        afterText: afterText,
        base64: b64,
        isDelete: afterText === null,
        blocks: (prevEntry ? prevEntry.blocks : 0) + 1,
        valid: true,
        t_ms: dt
      };
      if (typeof window.devLog === 'function') {
        window.devLog('STREAM-PF', fp + ' preflight OK in ' + dt.toFixed(1) + 'ms (b64=' + b64.length + 'c)');
      }
    });
    streamSession = sess;
    return sess;
  }

  function feedStreamChunk(chunk) {
    if (!chunk) return false;
    if (!streamSession || streamSession.repo !== activeRepo) beginStreamSession(activeRepo, runId);
    streamSession.parser.feedChunk(chunk);
    return true;
  }

  try {
    var savedRepo = localStorage.getItem(LS_ACTIVE_REPO);
    if (savedRepo) activeRepo = savedRepo;
    var savedRb = JSON.parse(sessionStorage.getItem(LS_ROLLBACK) || '[]');
    if (Array.isArray(savedRb)) appliedCommits = savedRb;
    var savedLog = JSON.parse(localStorage.getItem(LS_LOG) || '[]');
    if (Array.isArray(savedLog)) logs = savedLog;
  } catch (e) {}

  function saveRollbackStack() {
    try { sessionStorage.setItem(LS_ROLLBACK, JSON.stringify(appliedCommits.slice(-30))); } catch (e) {}
  }

  function snapshot() {
    return {
      state: state,
      activeRepo: activeRepo,
      inputMode: inputMode,
      retryCount: retryCount,
      maxRetries: MAX_RETRIES,
      progressPct: progressPct,
      statusText: statusText,
      showReask: showReask,
      stage: stage,
      outcome: outcome,
      pulledRepo: pulledRepo,
      lastRoute: lastRoute,
      streamPreflight: streamSession ? {
        stagedCount: Object.keys(streamSession.staged).length,
        errorCount: streamSession.errors.length,
        preflightMs: Number(streamSession.totalPreflightMs.toFixed(1))
      } : null,
      rollbackCount: appliedCommits.length,
      lastCommit: appliedCommits.length ? appliedCommits[appliedCommits.length - 1] : null,
      logs: logs
    };
  }

  function emit() {
    var s = snapshot();
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](s); } catch (e) {}
    }
    try { window.dispatchEvent(new CustomEvent('extos-cmd-state', { detail: s })); } catch (e2) {}
  }

  function setState(next, msg, pct) {
    state = next;
    clearTimeout(waitTimer);
    if (next === 'PRIMING' || next === 'WEB_THINKING' || next === 'RETRYING') {
      waitTimer = setTimeout(function () { halt('AI_TIMEOUT: no reply in 3 min'); }, 180000);
    }
    if (msg !== undefined) statusText = String(msg);
    if (typeof pct === 'number') progressPct = pct;
    window.__hubLoopActive = (next === 'PRIMING' || next === 'WEB_THINKING' || next === 'PATCHING' || next === 'RETRYING');
    /* keeps the other patch engines off this run's replies */
    window.__hubHoldUntil = Date.now() + (next === 'BUILDING' ? 1500000 : 15000);
    if (next === 'PRIMING') { stage = 'PULL'; outcome = ''; }
    else if (next === 'WEB_THINKING' || next === 'RETRYING') { stage = 'AI'; outcome = ''; }
    else if (next === 'PATCHING') stage = /^COMMIT/.test(statusText) ? 'COMMIT' : 'CHECK';
    else if (next === 'BUILDING') stage = 'BUILD';
    else if (next === 'VERIFIED') { stage = 'LIVE'; outcome = 'FIXED'; }
    else if (next === 'HALTED_NEEDS_USER') outcome = 'HALTED';
    emit();
  }

  function addLog(level, msg, meta) {
    var line = '[' + istNow() + '] [' + level + '] ' + String(msg || '');
    if (meta && typeof meta === 'object') {
      try { line += ' | ' + JSON.stringify(meta); } catch (e) {}
    }
    logs.push({ level: level, text: line, ts: Date.now() });
    if (logs.length > 400) logs.shift();
    try { localStorage.setItem(LS_LOG, JSON.stringify(logs)); } catch (eLs) {}
    if (typeof window.devLog === 'function') window.devLog('CMD-' + level, line);
    emit();
  }

  function isWinAlive(w) {
    try { return !!(w && !w.closed && typeof w.postMessage === 'function'); } catch (e) { return false; }
  }

  function findGeminiWin() {
    if (isWinAlive(lastAiWin)) return lastAiWin;
    try {
      if (typeof panes !== 'undefined' && panes) {
        if (window.__aiPaneKey && panes[window.__aiPaneKey] && panes[window.__aiPaneKey].view && isWinAlive(panes[window.__aiPaneKey].view.contentWindow)) {
          return panes[window.__aiPaneKey].view.contentWindow;
        }
        if (window.__aiReadyPanes) {
          var rKeys = Object.keys(window.__aiReadyPanes);
          for (var r = 0; r < rKeys.length; r++) {
            var rp = panes[rKeys[r]];
            if (rp && rp.view && isWinAlive(rp.view.contentWindow)) return rp.view.contentWindow;
          }
        }
      }
    } catch (e0) {}
    var aiRe = /^https:\/\/(?:gemini\.google\.com|aistudio\.google\.com|claude\.ai|chatgpt\.com)\b/i;
    var frames = document.querySelectorAll('#panesWrapper .pane:not([hidden]) iframe');
    for (var i = 0; i < frames.length; i++) {
      var src = frames[i].getAttribute('src') || frames[i].src || '';
      if (aiRe.test(src) && isWinAlive(frames[i].contentWindow)) return frames[i].contentWindow;
    }
    var rightFrame = document.getElementById('viewBottom');
    if (rightFrame && isWinAlive(rightFrame.contentWindow) && (rightFrame.getAttribute('src') || '').indexOf('about:blank') !== 0) {
      return rightFrame.contentWindow;
    }
    return null;
  }

  function pingGeminiPanes() {
    var frames = document.querySelectorAll('#panesWrapper iframe');
    for (var i = 0; i < frames.length; i++) {
      try { if (frames[i].contentWindow) frames[i].contentWindow.postMessage({ aiPing: true }, '*'); } catch (e) {}
    }
  }

  function postToGemini(msgObj) {
    var w = findGeminiWin();
    if (!w) { pingGeminiPanes(); return false; }
    try { w.postMessage(msgObj, '*'); return true; } catch (e) {
      addLog('ERR', 'postMessage to Gemini failed: ' + String((e && e.message) || e));
      return false;
    }
  }

  function setInputMode(nextMode) {
    inputMode = nextMode === 'voice' ? 'voice' : 'write';
    if (inputMode === 'write') {
      if (window.ExtGeminiLive && typeof window.ExtGeminiLive.pauseMic === 'function') {
        window.ExtGeminiLive.pauseMic();
      }
      if (state === 'VOICE_LIVE') setState('IDLE', '', 0);
      addLog('INFO', 'Switched to WRITE mode');
    } else {
      addLog('INFO', 'Switched to VOICE mode');
      if (window.ExtGeminiLive && typeof window.ExtGeminiLive.ensureStarted === 'function') {
        window.ExtGeminiLive.ensureStarted('888znq/' + activeRepo);
      }
      setState('VOICE_LIVE', '', 0);
    }
    emit();
  }

  function toggleInputMode() {
    setInputMode(inputMode === 'write' ? 'voice' : 'write');
    return inputMode;
  }

  function buildFirstContextPrompt(repoName, paths) {
    var hubUrl = '';
    try {
      hubUrl = (window.DevHubClient && typeof window.DevHubClient.getConfig === 'function' && window.DevHubClient.getConfig().url) || '';
    } catch (e) {}
    var encRepo = encodeURIComponent(repoName);
    var lines = [
      'PATCHING SESSION INIT — Active Repository: ' + repoName + ' (' + paths.length + ' files indexed).'
    ];
    if (hubUrl) {
      lines.push(
        'DEV_HUB Public Bridge (Claude / ChatGPT / Gemini):',
        '- Full skill contract: ' + hubUrl + '?action=skill',
        '- Repo manifest: ' + hubUrl + '?action=manifest&repo=' + encRepo,
        '- Pull live file (raw): ' + hubUrl + '?action=read&repo=' + encRepo + '&path=FILE_PATH&live=1&format=raw',
        '- Bundle files (raw): ' + hubUrl + '?action=bundle&repo=' + encRepo + '&paths=a.js,b.js&format=raw',
        '- 1-click patch (outside EXTOS): ' + hubUrl + '?action=patch&repo=' + encRepo + '&path=FILE_PATH&message=MSG&patch_b64=BASE64URL',
        '- 1-click rollback: ' + hubUrl + '?action=rollback&repo=' + encRepo + '&path=FILE_PATH'
      );
    }
    lines.push(
      '',
      'Indexed files (' + Math.min(paths.length, 200) + '/' + paths.length + '):',
      paths.slice(0, 200).join('\n'),
      '',
      'PATCHING LOOP RULES (for all requests after this init turn):',
      '1. READ BEFORE PATCHING: If a needed file is not attached in a request, pull it live via the DEV_HUB read URL above. Never guess OLD lines from memory.',
      '2. STRICT PATCH FORMAT: Output the ENTIRE patch inside ONE fenced code block:',
      '   ==== ' + 'FILE: <relative/path> ====',
      '   <exact unique OLD lines with 3-6 surrounding context lines>',
      '   ' + TOK_SPLIT,
      '   <NEW lines>',
      '   (Separate multiple blocks with ' + TOK_BLOCK + ' on its own line; every block needs its own FILE header; delete a file with ' + TOK_DELETE + '.)',
      '3. AUTO-APPLY TRIGGER: Immediately after the closing triple-backtick fence, output ONLY the single line ===END_' + 'PATCH=== so EXTOS auto-applies, commits, and verifies the patch.',
      '4. Do NOT edit any files on this init turn. Reply only: ' + repoName + ' ready.'
    );
    return lines.join('\n');
  }

  async function pullRepo(repoName) {
    var U = window.UniversalRepo;
    if (!U) throw new Error('repo registry not loaded');
    var find = function () {
      return U.list().find(function (r) { return r.name.toLowerCase() === repoName.toLowerCase(); });
    };
    var rec = find();
    if (!rec) { await U.syncRegistry(true); rec = find(); }
    if (!rec) throw new Error(repoName + ' is not in the repo registry');
    /* BARE_METAL_L1_PULL_V1: Read from L1 RAM / IndexedDB in 0-5ms; hit network only on cold miss */
    var cached = (typeof U.getCachedFiles === 'function') ? U.getCachedFiles(rec.id) : null;
    if ((!cached || !Object.keys(cached).length) && typeof U.ensureRepoLoaded === 'function') {
      cached = await U.ensureRepoLoaded(rec.id);
    }
    var paths = cached ? Object.keys(cached).sort() : [];
    if (paths.length) return { rec: rec, paths: paths };
    /* syncRepo returns early (maybe empty) while another sync of this repo is running */
    for (var t = 0; t < 10 && !paths.length; t++) {
      if (t) await new Promise(function (r) { setTimeout(r, 2000); });
      paths = Object.keys((await U.syncRepo(rec.id, false)) || {}).sort();
    }
    if (!paths.length) throw new Error('no files pulled for ' + repoName);
    return { rec: rec, paths: paths };
  }

  function selectRepo(repoName, opts) {
    var clean = String(repoName || '').trim();
    if (!clean) return false;
    var shortName = clean.indexOf('/') >= 0 ? clean.split('/')[1] : clean;
    if (state === 'BUILDING') addLog('WARN', 'Build watch for ' + activeRepo + ' cancelled: repo switched');
    runId++;
    activeRepo = shortName;
    pulledRepo = '';
    showReask = false;
    retryCount = 0;
    inputMode = 'write';

    if (window.ExtGeminiLive && typeof window.ExtGeminiLive.pauseMic === 'function') {
      window.ExtGeminiLive.pauseMic();
    }

    try { localStorage.setItem(LS_ACTIVE_REPO, activeRepo); } catch (e) {}
    try { localStorage.setItem('split-view:active-repo-target', '888znq/' + activeRepo); } catch (e2) {}

    if (window.ExtGeminiLive && typeof window.ExtGeminiLive.notifyRepoChanged === 'function') {
      window.ExtGeminiLive.notifyRepoChanged(activeRepo);
    }

    try {
      window.dispatchEvent(new CustomEvent('extos-cmd-repo-selected', {
        detail: { repo: activeRepo, switchPane: !(opts && opts.switchPane === false) }
      }));
    } catch (e3) {}

    addLog('INFO', 'Repo -> ' + activeRepo + ' (1st context prompt)');
    if (opts && opts.prime === false) {
      pendingPrimeRepo = '';
      setState('IDLE', '', 0);
      return true;
    }

    setState('PRIMING', 'Pulling ' + activeRepo, 25);
    var seq = ++primeSeq, repo = activeRepo;
    primeSent = false;
    pullRepo(repo).then(function (p) {
      if (seq !== primeSeq || state !== 'PRIMING') return;
      addLog('OK', 'PULL ' + repo + ': ' + p.paths.length + ' files');
      primeSent = true;
      lastProcessedSig = '';
      if (postToGemini({ sendToAI: buildFirstContextPrompt(repo, p.paths), nuts: false, hubWatch: true })) {
        pendingPrimeRepo = '';
      } else {
        primeSent = false;
        pendingPrimeRepo = repo;
        setState('PRIMING', 'Waiting for AI pane', 15);
      }
    }).catch(function (e) {
      if (seq === primeSeq) halt('PULL: ' + String((e && e.message) || e));
    });
    return true;
  }

  function onDraftPrompt(draftText) {
    var txt = String(draftText || '').trim();
    if (!txt) return;
    var promptEl = document.getElementById('cmd-prompt-input');
    if (promptEl) {
      promptEl.value = txt;
      promptEl.dispatchEvent(new Event('input', { bubbles: true }));
    }
    var devBox = document.getElementById('dev-instruction');
    if (devBox) devBox.value = txt;
    postToGemini({ draftToAI: txt });
    addLog('INFO', 'Draft synced (' + txt.length + ' chars)');
  }

  function executePayload(finalPrompt) {
    var promptEl = document.getElementById('cmd-prompt-input');
    var txt = String(finalPrompt || '').trim();
    if (!txt && promptEl) txt = promptEl.value.trim();
    if (!txt) {
      var devBox = document.getElementById('dev-instruction');
      txt = devBox ? devBox.value.trim() : '';
    }
    var hadEmptyPrompt = !txt;
    if (!txt) {
      txt = 'Apply the requested code change for ' + activeRepo + ' now using strict ==== FILE: <path> ====, non-empty OLD anchor, ===SPLIT===, NEW, ===BLOCK===, and ===END_PATCH=== after the closing fence.';
    }

    if (window.ExtGeminiLive && typeof window.ExtGeminiLive.pauseMic === 'function') {
      window.ExtGeminiLive.pauseMic();
    }

    lastPrompt = txt;
    lastProcessedSig = '';
    retryCount = 0;
    lastErrSig = '';
    var id = ++runId, repo = activeRepo;
    showReask = false;
    setState('WEB_THINKING', 'Payload -> ' + repo, 35);

    pullRepo(repo).then(function (p) {
      if (id !== runId || state !== 'WEB_THINKING') return;
      var lo = txt.toLowerCase();
      var named = p.paths.filter(function (f) { return lo.indexOf(f.toLowerCase()) >= 0; });
      var route = classifyPatchTier(txt, named);
      lastRoute = { tier: route.tier, model: route.model, reason: route.reason };
      var cleanTxt = route.cleanPrompt || txt;
      beginStreamSession(repo, id);
      var msg = window.UniversalRepo.buildPrompt(p.rec.id, cleanTxt, named.length ? named : undefined);
      addLog('INFO', 'PAYLOAD [' + route.tier.toUpperCase() + '] -> ' + repo, { model: route.model, reason: route.reason, chars: msg.length });
      if (!postToGemini({ sendToAI: msg, nuts: false, hubWatch: true, modelTier: route.tier, preferredModel: route.model, preserveEditorPrompt: hadEmptyPrompt })) return halt('AI pane unreachable');
      if (promptEl) promptEl.value = '';
    }).catch(function (e) {
      if (id === runId) halt('PAYLOAD: ' + String((e && e.message) || e));
    });
    return true;
  }

  function halt(reason) {
    inputMode = 'write';
    clearTimeout(endTimer);
    addLog('ERR', 'HALTED ' + activeRepo + ': ' + reason);
    setState('HALTED_NEEDS_USER', 'HALTED: ' + String(reason).slice(0, 60), 100);
  }

  async function watchDeploy(repo, sha, paths) {
    var id = ++runId;
    setState('BUILDING', 'BUILD ' + String(sha).slice(0, 7), 85);
    var r = await window.DevHubClient.confirmDeploy(repo, sha, paths);
    if (id !== runId) return;
    if (r.status === 'LIVE') {
      addLog('OK', 'LIVE ' + repo + ' @ ' + String(sha).slice(0, 7) + ' (FIXED)');
      setState('VERIFIED', 'LIVE', 100);
      schedulePreviewRefresh(repo);
    } else if (r.status === 'FAILED') {
      addLog('ERR', 'BUILD FAILED: ' + r.detail);
      sendRepairPrompt('BUILD_FAILED', '', 0, r.detail, '', true);
    } else {
      halt('DEPLOY_UNCONFIRMED: ' + r.detail);
    }
  }

  function sendRepairPrompt(errorCode, filePath, blockIndex, rawError, actual, committed) {
    var errSig = errorCode + '|' + filePath + '|' + blockIndex;
    if (errSig === lastErrSig) return halt('SAME_ERROR_TWICE ' + errorCode + ' ' + (filePath || '') + (committed ? ' - press ROLLBACK' : ' - nothing committed'));
    lastErrSig = errSig;
    retryCount++;
    if (retryCount > MAX_RETRIES) {
      return halt('MAX_RETRIES ' + errorCode + ' - ' + rawError);
    }
    setState('RETRYING', 'Retry ' + retryCount + '/' + MAX_RETRIES, 55);
    var prompt =
      '[REVERSE PATCH ERROR - Attempt ' + retryCount + '/' + MAX_RETRIES + ']\n' +
      'Repository: ' + activeRepo + '\n' +
      'Error Code: ' + errorCode + '\n' +
      (filePath ? ('File Path: ' + filePath + '\n') : '') +
      (blockIndex ? ('Block Index: ' + blockIndex + '\n') : '') +
      'Detail: ' + rawError + '\n' +
      (actual ? ('Actual current lines:\n' + actual + '\n') : '') +
      (committed ? 'The last patch IS committed: patch the current code only.\n\n' : 'Nothing was committed.\n\n') +
      'Fix and resend the COMPLETE delta patch in ONE fenced code block using ==== FILE: <path> ====, non-empty OLD anchor, ===SPLIT===, NEW, ===BLOCK===, and ===END_PATCH=== after the closing fence.';
    addLog('WARN', 'Auto-repair ' + retryCount + '/' + MAX_RETRIES + ' (' + errorCode + ')');
    lastProcessedSig = '';
    beginStreamSession(activeRepo, runId);
    if (!postToGemini({ sendToAI: prompt, nuts: false, hubWatch: true, modelTier: lastRoute.tier, preferredModel: lastRoute.model })) halt('AI pane unreachable');
  }

  function schedulePreviewRefresh(repoName) {
    try {
      window.dispatchEvent(new CustomEvent('extos-cmd-patch-verified', { detail: { repo: repoName } }));
    } catch (e) {}
  }

  async function processWebResponse(responseText) {
    if (busy) return;
    var text = String(responseText || '');
    var sig = text.length + ':' + text.slice(0, 80) + ':' + text.slice(-80);
    if (sig === lastProcessedSig) return;
    lastProcessedSig = sig;

    if (state === 'PRIMING') {
      if (!primeSent) return;
      inputMode = 'write';
      pulledRepo = activeRepo;
      addLog('OK', activeRepo + ' confirmed by AI');
      setState('IDLE', 'Pulled', 100);
      return;
    }

    busy = true;
    try {
      setState('PATCHING', 'Validating patch', 65);
      var parsed = parseStrictPatch(text);
      if (!parsed.ok) {
        sendRepairPrompt(parsed.errorCode === 'PARSE_NO_PATCH_FOUND' ? 'NO_PATCH' : parsed.errorCode, parsed.failingPath, parsed.failingBlockIndex, parsed.error);
        return;
      }
      addLog('INFO', 'CHECK ' + parsed.files.length + ' file(s), ' + parsed.totalBlocks + ' block(s)');
      var hub = window.DevHubClient, repo = activeRepo;
      /* show what the AI sent as OLD; invisible and non-ASCII characters appear as \uXXXX */
      var logOld = function (bad) {
        var file = parsed.files.filter(function (x) { return x.path === bad.path; })[0];
        var block = file && file.blocks[(bad.blockIndex || 1) - 1];
        if (!block) return;
        var shown = block.oldStr.slice(0, 600).replace(/[^\x20-\x7e\n]/g, function (c) {
          return '\\u' + ('000' + c.charCodeAt(0).toString(16)).slice(-4);
        });
        addLog('WARN', 'AI sent these OLD lines for ' + bad.path + ':\n' + shown);
      };
      var onCommit = function () { setState('PATCHING', 'COMMIT', 75); };
      /* BARE_METAL_STREAM_FASTPATH_V1: 0ms post-stream dispatch when mid-stream L1 preflight validated 100% of files */
      if (streamSession && streamSession.repo === repo) {
        try {
          streamSession.parser.feedSnapshot(text);
          streamSession.parser.finish();
        } catch (spErr) {}
      }
      var fastCommitted = null;
      var fastRec = (window.UniversalRepo && typeof window.UniversalRepo.resolveTarget === 'function') ? window.UniversalRepo.resolveTarget(repo) : null;
      var fastTok = getStoredGhToken();
      if (
        fastRec && fastTok &&
        window.HotCache && typeof window.HotCache.commitStagedGraphQL === 'function' &&
        streamSession && streamSession.repo === repo && !streamSession.skipped && !streamSession.errors.length
      ) {
        var allReady = parsed.files.length > 0 && parsed.files.every(function (f) {
          var st = streamSession.staged[f.path];
          return !!(st && st.valid && st.blocks === f.blocks.length);
        });
        if (allReady) {
          var changedPaths = [];
          var stagedMap = {};
          var b64Map = {};
          var upserts = {};
          var deletes = [];
          for (var fi = 0; fi < parsed.files.length; fi++) {
            var pth = parsed.files[fi].path;
            var entry = streamSession.staged[pth];
            if (entry.afterText === entry.beforeText) continue;
            changedPaths.push(pth);
            stagedMap[pth] = entry.isDelete ? null : entry.afterText;
            if (!entry.isDelete) {
              b64Map[pth] = entry.base64;
              upserts[pth] = entry.afterText;
            } else {
              deletes.push(pth);
            }
          }
          if (changedPaths.length) {
            try {
              Object.defineProperty(stagedMap, '__preEncodedBase64', { value: b64Map, enumerable: false });
              onCommit();
              var fastMsg = 'EXTOS Stream Patch (' + fastRec.name + '): ' + changedPaths.slice(0, 5).join(', ') +
                (changedPaths.length > 5 ? ' +' + (changedPaths.length - 5) + ' more' : '');
              var tFast0 = perfNow();
              fastCommitted = await window.HotCache.commitStagedGraphQL(fastRec, changedPaths, stagedMap, fastMsg, fastTok);
              if (fastCommitted && fastCommitted.sha) {
                var fastMs = perfNow() - tFast0;
                if (typeof window.UniversalRepo.applyHotDelta === 'function') {
                  window.UniversalRepo.applyHotDelta(fastRec.id, upserts, deletes);
                }
                addLog('OK', 'STREAM-FASTPATH ' + changedPaths.length + ' file(s) @ ' + String(fastCommitted.sha).slice(0, 7) +
                  ' | preflight=' + streamSession.totalPreflightMs.toFixed(1) + 'ms gql=' + fastMs.toFixed(0) + 'ms');
                changedPaths.forEach(function (cp) {
                  appliedCommits.push({
                    cmd_id: 'stream-' + Date.now(),
                    repo: fastRec.id,
                    shortRepo: repo,
                    path: cp,
                    prev_blob_sha: (fastCommitted.prevShas && fastCommitted.prevShas[cp]) || '',
                    commit_sha: fastCommitted.sha,
                    ts: istNow()
                  });
                });
                saveRollbackStack();
                showReask = false;
                streamSession = null;
                watchDeploy(repo, fastCommitted.sha, changedPaths).catch(function (err) { halt('BUILD_WATCH: ' + String((err && err.message) || err)); });
                return;
              }
            } catch (fastErr) {
              addLog('WARN', 'Stream fast-path fallback -> dispatchBatch: ' + String((fastErr && fastErr.message) || fastErr).slice(0, 80));
            }
          }
        }
      }
      var batch = await hub.dispatchBatch(repo, parsed.files, onCommit);
      if (batch && !batch.ok && batch.error_code === 'GITHUB_409_CONFLICT') {
        addLog('WARN', '409 -> re-read and retry');
        batch = await hub.dispatchBatch(repo, parsed.files, onCommit);
      }
      var results = [];
      if (batch) {
        if (!batch.ok) {
          var first = batch.errors && batch.errors[0];
          if (first) logOld(first);
          if (first) return sendRepairPrompt(first.error_code, first.path, first.blockIndex, batch.error, first.actual);
          return halt((batch.error_code || 'GITHUB_ERROR') + ': ' + batch.error);
        }
        results = batch.results;
      } else {
        var pre = await hub.preflightValidate(repo, parsed.files);
        if (!pre.ok) {
          var bad = pre.errors[0];
          logOld(bad);
          return sendRepairPrompt(bad.error_code, bad.path, bad.blockIndex, bad.error, bad.actual);
        }
        if (pre.validatedCount < parsed.files.length) return halt('PREFLIGHT_UNREADABLE: cannot read live files, nothing committed');
        for (var i = 0; i < parsed.files.length; i++) {
          var f = parsed.files[i];
          setState('PATCHING', 'COMMIT ' + f.path, 75);
          var res = await hub.dispatchPatch(repo, f.path, f.patchBody);
          var ex = (res && res.execution) || { status: 'FAILED', error: 'Empty DEV_HUB response', error_code: 'AUTH_OR_NETWORK_ERROR' };
          if (ex.status !== 'APPLIED') {
            var undone = 0;
            for (var u = results.length - 1; u >= 0; u--) {
              var d0 = results[u].execution.verified_diff || {};
              var rb = d0.prev_blob_sha ? await hub.rollbackPatch(repo, d0.path, d0.prev_blob_sha) : null;
              if (rb && rb.execution && rb.execution.status === 'APPLIED') undone++;
            }
            return halt((ex.error_code || 'PATCH_FAILED') + ' on ' + f.path + ': ' + ex.error + ' | ROLLED BACK ' + undone + '/' + results.length);
          }
          results.push(res);
        }
      }

      var sha = '';
      results.forEach(function (r) {
        var vd = r.execution.verified_diff || {};
        sha = vd.commit_sha || sha;
        if (vd.prev_blob_sha) appliedCommits.push({ cmd_id: r.cmd_id || '', repo: vd.repo || ('888znq/' + repo), shortRepo: repo, path: vd.path, prev_blob_sha: vd.prev_blob_sha, commit_sha: vd.commit_sha || '', ts: istNow() });
        addLog('OK', 'COMMIT ' + vd.path + ' @ ' + String(vd.commit_sha || '').slice(0, 7));
      });
      saveRollbackStack();
      showReask = false;
      if (!sha) return halt('NO_COMMIT_SHA: deploy cannot be confirmed');
      watchDeploy(repo, sha, parsed.files.map(function (f) { return f.path; })).catch(function (err) { halt('BUILD_WATCH: ' + String((err && err.message) || err)); });
    } catch (err) {
      halt('EXCEPTION: ' + String((err && err.message) || err));
    } finally {
      busy = false;
    }
  }

  function handleWindowMessage(ev) {
    var d = ev && ev.data;
    if (!d || typeof d !== 'object') return;

    if ((d.aiPaneReady === true || d.aiPromptFocused === true || d.aiStreaming === true || typeof d.aiReply === 'string') && isWinAlive(ev.source)) {
      lastAiWin = ev.source;
      if (pendingPrimeRepo) {
        var queued = pendingPrimeRepo;
        pendingPrimeRepo = '';
        setTimeout(function () { selectRepo(queued, { prime: true, switchPane: false }); }, 350);
      }
    }

    var isManualPassive = !window.__hubLoopActive;
    if (isManualPassive) {
      if (d.aiStreaming === true) {
        clearTimeout(endTimer);
        return;
      }
      if (busy || typeof d.aiReply !== 'string' || d.aiFinal !== true) return;
      if (state === 'BUILDING' || state === 'PATCHING' || state === 'PRIMING') return;
      var mCodes = Array.isArray(d.aiCode) ? d.aiCode.filter(function (c) {
        return c && (c.indexOf(TOK_SPLIT) >= 0 || /^[ \t]*={2,}\s*FILE:/im.test(c) || c.indexOf(TOK_DELETE) >= 0);
      }) : [];
      var mFull = mCodes.length ? mCodes.join('\n' + TOK_BLOCK + '\n') : d.aiReply;
      if (!mFull || mFull.indexOf('DIRECT MODULAR FILE MODE') >= 0 || mFull.indexOf('REVERSE PATCH ERROR') >= 0) return;
      var mSig = mFull.length + ':' + mFull.slice(0, 80) + ':' + mFull.slice(-80);
      if (mSig === lastProcessedSig) return;
      if (!parseStrictPatch(mFull).ok) return;
      clearTimeout(endTimer);
      var runManualPatch = function () {
        if (busy || window.__hubLoopActive) return;
        if (mSig === lastProcessedSig) return;
        retryCount = 0;
        lastErrSig = '';
        showReask = false;
        runId++;
        streamSession = null;
        addLog('INFO', 'Manual chat patch detected -> ' + activeRepo);
        setState('PATCHING', 'Manual patch -> ' + activeRepo, 55);
        processWebResponse(mFull);
      };
      if (d.aiEnd === true) runManualPatch();
      else endTimer = setTimeout(runManualPatch, 1500);
      return;
    }

    if (typeof d.aiError === 'string' && d.aiError) {
      halt('AI: ' + d.aiError);
      return;
    }

    if (d.usageMetadata && typeof d.usageMetadata === 'object' && window.UniversalRepo && typeof window.UniversalRepo.recordCacheUsage === 'function') {
      window.UniversalRepo.recordCacheUsage(activeRepo, d.usageMetadata);
    }

    if (d.aiStreaming === true) {
      clearTimeout(endTimer);
      if (state === 'WEB_THINKING' || state === 'RETRYING') {
        if (!streamSession || streamSession.repo !== activeRepo) beginStreamSession(activeRepo, runId);
        if (typeof d.aiChunk === 'string' && d.aiChunk) {
          streamSession.parser.feedChunk(d.aiChunk);
        } else {
          var sCodes = Array.isArray(d.aiCode) ? d.aiCode.filter(function (c) {
            return c && (c.indexOf(TOK_SPLIT) >= 0 || /^[ \t]*={2,}\s*FILE:/im.test(c) || c.indexOf(TOK_DELETE) >= 0);
          }) : [];
          var sText = sCodes.length ? sCodes.join('\n' + TOK_BLOCK + '\n') : (typeof d.aiReply === 'string' ? d.aiReply : '');
          if (sText) streamSession.parser.feedSnapshot(sText);
        }
      }
      if (state === 'PRIMING' || state === 'WEB_THINKING' || state === 'RETRYING') setState(state);
      return;
    }

    if (typeof d.aiReply === 'string' && d.aiFinal === true) {
      var codes = Array.isArray(d.aiCode) ? d.aiCode.filter(function (c) {
        return c && (c.indexOf(TOK_SPLIT) >= 0 || /^[ \t]*={2,}\s*FILE:/im.test(c) || c.indexOf(TOK_DELETE) >= 0);
      }) : [];
      var full = codes.length ? codes.join('\n' + TOK_BLOCK + '\n') : d.aiReply;
      clearTimeout(endTimer);
      if (d.aiEnd === false && state !== 'PRIMING') {
        endTimer = setTimeout(function () {
          if (parseStrictPatch(full).ok) sendRepairPrompt('CUT_OFF_REPLY', '', 0, 'Missing ===END_PATCH===');
          else processWebResponse(full);
        }, 8000);
        return;
      }
      processWebResponse(full);
    }
  }

  function reaskAsPatch() {
    showReask = false;
    retryCount = 0;
    lastProcessedSig = '';
    setState('WEB_THINKING', 'Re-asking', 35);
    postToGemini({
      sendToAI: 'Convert your previous answer for ' + activeRepo + ' into strictly formatted delta patch blocks inside ONE fenced code block using ==== FILE: <path> ====, non-empty OLD anchor, ===SPLIT===, NEW, ===BLOCK===, followed by ===END_PATCH===.',
      nuts: false,
      hubWatch: true
    });
  }

  function retryNow() {
    if (!lastPrompt) { addLog('WARN', 'No previous prompt stored.'); return; }
    retryCount = 0;
    executePayload(lastPrompt);
  }

  async function rollbackLast() {
    if (!appliedCommits.length) { addLog('WARN', 'Nothing to roll back.'); return false; }
    var item = appliedCommits[appliedCommits.length - 1];
    setState('PATCHING', 'Rolling back', 60);
    var res = await window.DevHubClient.rollbackPatch(item.shortRepo || item.repo, item.path, item.prev_blob_sha);
    var ex = (res && res.execution) ? res.execution : { status: 'FAILED', error: 'Rollback failed' };
    if (ex.status === 'APPLIED') {
      appliedCommits.pop();
      saveRollbackStack();
      addLog('OK', 'ROLLED BACK ' + item.path);
      setState('VERIFIED', '', 100);
      outcome = 'ROLLED BACK';
      stage = '';
      emit();
      schedulePreviewRefresh(item.shortRepo || activeRepo);
      return true;
    }
    inputMode = 'write';
    addLog('ERR', 'Rollback failed: ' + (ex.error || 'Unknown'));
    setState('HALTED_NEEDS_USER', 'Rollback failed', 100);
    return false;
  }

  function clearLogs() { logs = []; try { localStorage.removeItem(LS_LOG); } catch (e) {} emit(); }

  window.addEventListener('message', handleWindowMessage);
  setTimeout(pingGeminiPanes, 1200);

  window.PatchOrchestrator = {
    getState: snapshot,
    subscribe: function (fn) { if (typeof fn === 'function') { listeners.push(fn); fn(snapshot()); } },
    selectRepo: selectRepo,
    setInputMode: setInputMode,
    toggleInputMode: toggleInputMode,
    onDraftPrompt: onDraftPrompt,
    executePayload: executePayload,
    reaskAsPatch: reaskAsPatch,
    retryNow: retryNow,
    rollbackLast: rollbackLast,
    clearLogs: clearLogs,
    addLog: addLog,
    pingGeminiPanes: pingGeminiPanes,
    getActiveRepo: function () { return activeRepo; },
    getInputMode: function () { return inputMode; },
    getLastRoute: function () { return lastRoute; },
    classifyTier: classifyPatchTier,
    createStreamingPatchParser: createStreamingPatchParser,
    feedStreamChunk: feedStreamChunk
  };
})();
