/* EXTOS_CMD_CENTER_V1 - Strict Pre-Flight PatchParser + Closed-Loop RetryOrchestrator */
(function () {
  'use strict';

  var TOK_SPLIT  = '===SPLIT===';
  var TOK_BLOCK  = '===BLOCK===';
  var TOK_DELETE = '===DELETE===';
  var LS_ROLLBACK = 'split-view:cmd-rollback-stack:v1';
  var LS_ACTIVE_REPO = 'split-view:cmd-active-repo';
  var MAX_RETRIES = 3;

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
      return {
        ok: false,
        errorCode: 'PARSE_NO_PATCH_FOUND',
        error: 'Response contains no ==== FILE: ==== or ===SPLIT=== patch markers.',
        failingBlockIndex: 0,
        failingPath: ''
      };
    }
    if (!hasFileHdr) {
      return {
        ok: false,
        errorCode: 'MALFORMED_PATCH_BLOCK',
        error: 'Found ===SPLIT=== without a ==== FILE: <path> ==== header.',
        failingBlockIndex: 1,
        failingPath: ''
      };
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
      return {
        ok: false,
        errorCode: 'MALFORMED_PATCH_BLOCK',
        error: 'Empty patch structure after splitting blocks.',
        failingBlockIndex: 1,
        failingPath: ''
      };
    }

    var grouped = {};
    var order = [];
    var lastPath = '';
    var blockIdx = 0;

    for (var i = 0; i < units.length; i++) {
      blockIdx++;
      var unit = units[i];
      var fm = fileRe.exec(unit);
      var fp = '';
      var rest = '';
      if (fm) {
        fp = cleanPath(fm[1]);
        rest = unit.slice(fm.index + fm[0].length);
        lastPath = fp;
      } else if (lastPath) {
        fp = lastPath;
        rest = unit;
      } else {
        return {
          ok: false,
          errorCode: 'MALFORMED_PATCH_BLOCK',
          error: 'Block ' + blockIdx + ' is missing a ==== FILE: <path> ==== header.',
          failingBlockIndex: blockIdx,
          failingPath: ''
        };
      }

      if (!fp || fp.indexOf('..') >= 0 || /^\/|^\s*$/.test(fp)) {
        return {
          ok: false,
          errorCode: 'MALFORMED_PATCH_BLOCK',
          error: 'Block ' + blockIdx + ' has an invalid or empty file path.',
          failingBlockIndex: blockIdx,
          failingPath: fp
        };
      }

      var sm = splitRe.exec(rest);
      if (!sm) {
        if (rest.trim() === TOK_DELETE) {
          if (!grouped[fp]) { grouped[fp] = []; order.push(fp); }
          grouped[fp].push({ index: blockIdx, oldStr: '', newStr: TOK_DELETE, isDelete: true, raw: TOK_DELETE });
          continue;
        }
        return {
          ok: false,
          errorCode: 'MALFORMED_PATCH_BLOCK',
          error: 'Block ' + blockIdx + ' (' + fp + ') is missing ===SPLIT=== delimiter.',
          failingBlockIndex: blockIdx,
          failingPath: fp
        };
      }

      var oldStr = rest.slice(0, sm.index).replace(/^\n+|\n+$/g, '');
      var newStr = rest.slice(sm.index + sm[0].length).replace(/^\n+|\n+$/g, '');
      var isDel = newStr.trim() === TOK_DELETE;

      if (!isDel && !oldStr.trim()) {
        return {
          ok: false,
          errorCode: 'MALFORMED_PATCH_BLOCK',
          error: 'Block ' + blockIdx + ' (' + fp + ') has an empty OLD anchor before ===SPLIT===.',
          failingBlockIndex: blockIdx,
          failingPath: fp
        };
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
      return {
        path: path,
        blocks: grouped[path],
        patchBody: grouped[path].map(function (b) { return b.raw; }).join('\n' + TOK_BLOCK + '\n')
      };
    });

    return { ok: true, files: files, totalBlocks: blockIdx };
  }

  window.StrictPatchParser = { parse: parseStrictPatch };

  var state = 'IDLE';
  var activeRepo = 'EXTOS';
  var retryCount = 0;
  var progressPct = 0;
  var statusText = 'Ready - select a repository pill';
  var showReask = false;
  var lastPrompt = '';
  var lastProcessedSig = '';
  var busy = false;
  var logs = [];
  var appliedCommits = [];
  var listeners = [];

  try {
    var savedRepo = localStorage.getItem(LS_ACTIVE_REPO);
    if (savedRepo) activeRepo = savedRepo;
    var savedRb = JSON.parse(sessionStorage.getItem(LS_ROLLBACK) || '[]');
    if (Array.isArray(savedRb)) appliedCommits = savedRb;
  } catch (e) {}

  function saveRollbackStack() {
    try { sessionStorage.setItem(LS_ROLLBACK, JSON.stringify(appliedCommits.slice(-30))); } catch (e) {}
  }

  function snapshot() {
    return {
      state: state,
      activeRepo: activeRepo,
      retryCount: retryCount,
      maxRetries: MAX_RETRIES,
      progressPct: progressPct,
      statusText: statusText,
      showReask: showReask,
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
    if (msg !== undefined) statusText = String(msg);
    if (typeof pct === 'number') progressPct = pct;
    window.__hubLoopActive = (next === 'PRIMING' || next === 'WEB_THINKING' || next === 'PATCHING' || next === 'RETRYING');
    emit();
  }

  function addLog(level, msg, meta) {
    var line = '[' + istNow() + '] [' + level + '] ' + String(msg || '');
    if (meta && typeof meta === 'object') {
      try { line += ' | ' + JSON.stringify(meta); } catch (e) {}
    }
    logs.push({ level: level, text: line, ts: Date.now() });
    if (logs.length > 400) logs.shift();
    if (typeof window.devLog === 'function') window.devLog('CMD-' + level, line);
    emit();
  }

  function findGeminiWin() {
    if (typeof window.devAiWin === 'function') {
      var w0 = window.devAiWin();
      if (w0) return w0;
    }
    var frames = document.querySelectorAll('#panesWrapper .pane:not([hidden]) iframe');
    for (var i = 0; i < frames.length; i++) {
      var src = frames[i].getAttribute('src') || frames[i].src || '';
      if (/^https:\/\/(?:gemini\.google\.com|aistudio\.google\.com|claude\.ai|chatgpt\.com)\b/i.test(src) && frames[i].contentWindow) {
        return frames[i].contentWindow;
      }
    }
    return null;
  }

  function postToGemini(msgObj) {
    var w = findGeminiWin();
    if (!w) {
      addLog('ERR', 'No active Gemini pane found. Open https://gemini.google.com in a pane.');
      return false;
    }
    try {
      w.postMessage(msgObj, '*');
      return true;
    } catch (e) {
      addLog('ERR', 'postMessage to Gemini failed: ' + String((e && e.message) || e));
      return false;
    }
  }

  function buildPrimingPrompt(repoName) {
    return (
      'Active target repository set to ' + repoName + '. ' +
      'All subsequent code change requests apply to this repository. ' +
      'Output strictly formatted delta patch blocks inside ONE fenced code block using ' +
      '==== FILE: <path> ====, ===SPLIT===, ===BLOCK===, or ===DELETE=== markers, ' +
      'with exact non-empty OLD anchor lines copied verbatim before ===SPLIT===, ' +
      'followed immediately after the closing fence by the single line ===END_PATCH===. ' +
      'Reply briefly with "READY: ' + repoName + '" to confirm.'
    );
  }

  function selectRepo(repoName, opts) {
    var clean = String(repoName || '').trim();
    if (!clean) return false;
    var shortName = clean.indexOf('/') >= 0 ? clean.split('/')[1] : clean;
    activeRepo = shortName;
    showReask = false;
    retryCount = 0;
    try { localStorage.setItem(LS_ACTIVE_REPO, activeRepo); } catch (e) {}
    try { localStorage.setItem('split-view:active-repo-target', '888znq/' + activeRepo); } catch (e2) {}

    if (window.ExtGeminiLive && typeof window.ExtGeminiLive.notifyRepoChanged === 'function') {
      window.ExtGeminiLive.notifyRepoChanged(activeRepo);
    }

    addLog('INFO', 'Target repo locked -> ' + activeRepo);
    if (opts && opts.prime === false) {
      setState('IDLE', 'Active repo: ' + activeRepo, 0);
      return true;
    }

    setState('PRIMING', 'Priming Gemini Web for ' + activeRepo + '...', 25);
    var sent = postToGemini({
      sendToAI: buildPrimingPrompt(activeRepo),
      nuts: true,
      hubWatch: true
    });
    if (!sent) {
      setState('IDLE', 'Locked ' + activeRepo + ' (open Gemini pane to prime)', 0);
    }
    return sent;
  }

  function onPromptBoxFocused() {
    if (state === 'PRIMING' || state === 'WEB_THINKING' || state === 'PATCHING' || state === 'RETRYING') return;
    if (window.ExtGeminiLive && typeof window.ExtGeminiLive.ensureStarted === 'function') {
      addLog('INFO', 'Gemini prompt focused -> auto-starting/resuming Voice Live (' + activeRepo + ')');
      window.ExtGeminiLive.ensureStarted('888znq/' + activeRepo);
      setState('VOICE_LIVE', 'Voice Live active (' + activeRepo + ')', 0);
    }
  }

  function onDraftPrompt(draftText) {
    var txt = String(draftText || '').trim();
    if (!txt) return;
    var box = document.getElementById('dev-instruction');
    if (box) {
      box.value = txt;
      box.dispatchEvent(new Event('input', { bubbles: true }));
    }
    postToGemini({ draftToAI: txt });
    addLog('INFO', 'Draft synced to Gemini input (' + txt.length + ' chars)');
  }

  function executePayload(finalPrompt) {
    var txt = String(finalPrompt || '').trim();
    if (!txt) {
      var box = document.getElementById('dev-instruction');
      txt = box ? box.value.trim() : '';
    }
    if (!txt) {
      addLog('WARN', 'No draft prompt to send. Speak with Voice Live or type in the prompt box.');
      return false;
    }

    if (window.ExtGeminiLive && typeof window.ExtGeminiLive.pauseMic === 'function') {
      window.ExtGeminiLive.pauseMic();
    }

    lastPrompt = txt;
    lastProcessedSig = '';
    retryCount = 0;
    showReask = false;
    setState('WEB_THINKING', 'Sending payload -> Gemini (' + activeRepo + ')...', 30);
    addLog('INFO', 'Dispatching payload to Gemini Web', { repo: activeRepo, chars: txt.length });

    var ok = postToGemini({
      sendToAI: txt + '\n\n[Target Repo: ' + activeRepo + '. Output ONLY ONE fenced code block with ==== FILE: <path> ====, non-empty OLD anchor, ===SPLIT===, NEW, ===BLOCK===, and ===END_PATCH=== after the fence.]',
      nuts: true,
      hubWatch: true
    });
    if (!ok) {
      setState('HALTED_NEEDS_USER', 'Gemini pane unreachable', 100);
      return false;
    }
    return true;
  }

  function sendRepairPrompt(errorCode, filePath, blockIndex, rawError) {
    retryCount++;
    if (retryCount > MAX_RETRIES) {
      addLog('ERR', 'MAX_RETRIES_EXCEEDED (' + MAX_RETRIES + ')', { repo: activeRepo, lastError: rawError });
      setState('HALTED_NEEDS_USER', 'HALTED: Max retries (3/3) exceeded', 100);
      return;
    }
    setState('RETRYING', 'RETRY ' + retryCount + '/' + MAX_RETRIES + ' (' + errorCode + ')', 50);
    var prompt =
      '[DEV_HUB PATCH FAILED - Attempt ' + retryCount + '/' + MAX_RETRIES + ']\n' +
      'Repository: ' + activeRepo + '\n' +
      'Error Code: ' + errorCode + '\n' +
      (filePath ? ('File Path: ' + filePath + '\n') : '') +
      (blockIndex ? ('Failing Block Index: ' + blockIndex + '\n') : '') +
      'Error Detail: ' + rawError + '\n\n' +
      'Fix the issue and re-emit the COMPLETE corrected delta patch inside ONE fenced code block using:\n' +
      '==== FILE: <path> ====\n<exact verbatim OLD anchor>\n===SPLIT===\n<NEW code>\n' +
      'Separate multiple blocks with ===BLOCK=== and place ===END_PATCH=== on the line immediately after the closing fence.';
    addLog('WARN', 'Auto-repair ' + retryCount + '/' + MAX_RETRIES + ' triggered (' + errorCode + ')');
    lastProcessedSig = '';
    postToGemini({ sendToAI: prompt, nuts: true, hubWatch: true });
  }

  async function processWebResponse(responseText) {
    if (busy) return;
    var text = String(responseText || '');
    var sig = text.length + ':' + text.slice(0, 80) + ':' + text.slice(-80);
    if (sig === lastProcessedSig) return;
    lastProcessedSig = sig;

    if (state === 'PRIMING') {
      addLog('OK', 'Gemini primed for ' + activeRepo);
      setState('IDLE', 'Primed: ' + activeRepo + ' (focus box or tap MIC)', 100);
      setTimeout(function () { if (state === 'IDLE') { progressPct = 0; emit(); } }, 1200);
      return;
    }

    busy = true;
    try {
      setState('PATCHING', 'Pre-flight validating delta blocks...', 55);
      var parsed = parseStrictPatch(text);

      if (!parsed.ok) {
        if (parsed.errorCode === 'PARSE_NO_PATCH_FOUND') {
          showReask = true;
          addLog('WARN', 'PARSE_NO_PATCH_FOUND: Gemini replied conversationally without patch markers.');
          setState('IDLE', 'No patch markers found - tap [Re-ask as Patch]', 0);
          return;
        }
        if (parsed.errorCode === 'MALFORMED_PATCH_BLOCK') {
          addLog('WARN', 'Local guard caught MALFORMED_PATCH_BLOCK (block ' + parsed.failingBlockIndex + '): ' + parsed.error);
          sendRepairPrompt('MALFORMED_PATCH_BLOCK', parsed.failingPath, parsed.failingBlockIndex, parsed.error);
          return;
        }
      }

      addLog('INFO', 'Pre-flight OK: ' + parsed.files.length + ' file(s), ' + parsed.totalBlocks + ' block(s)');

      for (var i = 0; i < parsed.files.length; i++) {
        var f = parsed.files[i];
        var pct = 60 + Math.round(((i + 1) / parsed.files.length) * 35);
        setState('PATCHING', 'Dispatching ' + f.path + ' (' + (i + 1) + '/' + parsed.files.length + ')...', pct);

        var res = await window.DevHubClient.dispatchPatch(activeRepo, f.path, f.patchBody);
        var ex = (res && res.execution) ? res.execution : { status: 'FAILED', error: 'Empty DEV_HUB response', error_code: 'AUTH_OR_NETWORK_ERROR' };

        if (ex.status === 'APPLIED') {
          var vd = ex.verified_diff || {};
          var commitRec = {
            cmd_id: res.cmd_id || '',
            repo: vd.repo || ('888znq/' + activeRepo),
            shortRepo: activeRepo,
            path: vd.path || f.path,
            prev_blob_sha: vd.prev_blob_sha || '',
            new_blob_sha: vd.new_blob_sha || '',
            commit_sha: vd.commit_sha || '',
            delta_chars: typeof vd.delta_chars === 'number' ? vd.delta_chars : 0,
            ts: istNow()
          };
          if (commitRec.prev_blob_sha) {
            appliedCommits.push(commitRec);
            saveRollbackStack();
          }
          addLog('OK', 'APPLIED ' + commitRec.path + ' @ ' + (commitRec.commit_sha || '').slice(0, 7) + ' (delta ' + commitRec.delta_chars + ' chars)', { cmd_id: commitRec.cmd_id });
          continue;
        }

        var errCode = String(ex.error_code || 'OLD_SNIPPET_NOT_FOUND').toUpperCase();
        var errText = String(ex.error || 'Unknown patch error');
        addLog('ERR', errCode + ' on ' + f.path + ': ' + errText, { cmd_id: res.cmd_id || '', httpStatus: res.httpStatus || 0 });

        if (errCode === 'AUTH_OR_NETWORK_ERROR' || res.httpStatus === 401 || res.httpStatus === 403) {
          setState('HALTED_NEEDS_USER', 'HALTED: Auth/Network error (HTTP ' + (res.httpStatus || 0) + ')', 100);
          return;
        }

        if (errCode === 'GITHUB_409_CONFLICT') {
          addLog('WARN', '409 SHA conflict -> syncing ' + activeRepo + ' before retry...');
          await window.DevHubClient.syncRepo(activeRepo);
          sendRepairPrompt('GITHUB_409_CONFLICT', f.path, 1, errText + ' (Repo synced to latest HEAD)');
          return;
        }

        var blkMatch = /Block\s+(\d+)/i.exec(errText);
        var failIdx = blkMatch ? parseInt(blkMatch[1], 10) : 1;
        sendRepairPrompt(errCode, f.path, failIdx, errText);
        return;
      }

      retryCount = 0;
      showReask = false;
      setState('VERIFIED', 'VERIFIED: Applied ' + parsed.files.length + ' file(s) to ' + activeRepo, 100);
      setTimeout(function () {
        if (state === 'VERIFIED') setState('IDLE', 'Ready (' + activeRepo + ')', 0);
      }, 4500);
    } finally {
      busy = false;
    }
  }

  function handleWindowMessage(ev) {
    var d = ev && ev.data;
    if (!d || typeof d !== 'object') return;

    if (d.aiPromptFocused === true) {
      onPromptBoxFocused();
      return;
    }

    if (!window.__hubLoopActive) return;

    if (typeof d.aiError === 'string' && d.aiError) {
      addLog('ERR', 'Gemini Web DOM error: ' + d.aiError);
      setState('HALTED_NEEDS_USER', 'HALTED: ' + d.aiError.slice(0, 70), 100);
      return;
    }

    if (d.aiStreaming === true) {
      if (state === 'WEB_THINKING' || state === 'RETRYING' || state === 'PRIMING') {
        statusText = (state === 'PRIMING' ? 'Priming ' : 'Gemini generating for ') + activeRepo + '...';
        emit();
      }
      return;
    }

    if (typeof d.aiReply === 'string' && d.aiFinal === true) {
      var codes = Array.isArray(d.aiCode) ? d.aiCode.filter(function (c) {
        return c && (c.indexOf(TOK_SPLIT) >= 0 || /^[ \t]*={2,}\s*FILE:/im.test(c) || c.indexOf(TOK_DELETE) >= 0);
      }) : [];
      var full = codes.length ? codes.join('\n' + TOK_BLOCK + '\n') : d.aiReply;
      processWebResponse(full);
    }
  }

  function reaskAsPatch() {
    showReask = false;
    retryCount = 0;
    lastProcessedSig = '';
    setState('WEB_THINKING', 'Re-asking Gemini for strict patch blocks...', 35);
    addLog('INFO', 'Sending [Re-ask as Patch] prompt to Gemini');
    postToGemini({
      sendToAI: 'Convert your previous answer for ' + activeRepo + ' into strictly formatted delta patch blocks inside ONE fenced code block using ==== FILE: <path> ====, non-empty OLD anchor, ===SPLIT===, NEW, ===BLOCK===, followed by ===END_PATCH===.',
      nuts: true,
      hubWatch: true
    });
  }

  function retryNow() {
    if (!lastPrompt) {
      addLog('WARN', 'No previous payload stored to retry.');
      return;
    }
    retryCount = 0;
    executePayload(lastPrompt);
  }

  async function rollbackLast() {
    if (!appliedCommits.length) {
      addLog('WARN', 'Rollback stack is empty.');
      return false;
    }
    var item = appliedCommits[appliedCommits.length - 1];
    setState('PATCHING', 'Rolling back ' + item.path + '...', 60);
    addLog('WARN', 'Rolling back ' + item.path + ' -> blob ' + item.prev_blob_sha.slice(0, 7));
    var res = await window.DevHubClient.rollbackPatch(item.shortRepo || item.repo, item.path, item.prev_blob_sha);
    var ex = (res && res.execution) ? res.execution : { status: 'FAILED', error: 'Rollback failed' };
    if (ex.status === 'APPLIED') {
      appliedCommits.pop();
      saveRollbackStack();
      addLog('OK', 'ROLLBACK APPLIED: ' + item.path + ' @ ' + ((ex.verified_diff && ex.verified_diff.commit_sha) || '').slice(0, 7));
      setState('VERIFIED', 'Rolled back ' + item.path, 100);
      return true;
    }
    addLog('ERR', 'ROLLBACK FAILED: ' + (ex.error || 'Unknown error'));
    setState('HALTED_NEEDS_USER', 'HALTED: Rollback failed', 100);
    return false;
  }

  function clearLogs() {
    logs = [];
    emit();
  }

  window.addEventListener('message', handleWindowMessage);

  window.PatchOrchestrator = {
    getState: snapshot,
    subscribe: function (fn) { if (typeof fn === 'function') { listeners.push(fn); fn(snapshot()); } },
    selectRepo: selectRepo,
    onPromptBoxFocused: onPromptBoxFocused,
    onDraftPrompt: onDraftPrompt,
    executePayload: executePayload,
    reaskAsPatch: reaskAsPatch,
    retryNow: retryNow,
    rollbackLast: rollbackLast,
    clearLogs: clearLogs,
    addLog: addLog,
    getActiveRepo: function () { return activeRepo; }
  };
})();