/* EXTOS_CMD_CENTER_V4 - Strict PatchParser + Write/Voice Orchestrator + Manual Payload Reverse Patching */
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

  window.StrictPatchParser = { parse: parseStrictPatch };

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
      inputMode: inputMode,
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
    clearTimeout(waitTimer);
    if (next === 'PRIMING' || next === 'WEB_THINKING' || next === 'RETRYING') {
      waitTimer = setTimeout(function () { halt('AI_TIMEOUT: no reply in 3 min'); }, 180000);
    }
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

  function buildFirstContextPrompt(repoName) {
    return (
      'Pull ' + repoName + ' from DEV_HUB and lock it as the active target repository for this chat. ' +
      'Keep ' + repoName + ' context loaded for upcoming requests. ' +
      'When I click Payload later, output strictly formatted delta patch blocks inside ONE fenced code block using ' +
      '==== FILE: <path> ====, verbatim non-empty OLD anchor lines, ===SPLIT===, NEW lines, ===BLOCK=== (or ===DELETE===), ' +
      'followed immediately after the closing fence by ===END_PATCH===. ' +
      'Reply briefly to confirm ' + repoName + ' is pulled.'
    );
  }

  function selectRepo(repoName, opts) {
    var clean = String(repoName || '').trim();
    if (!clean) return false;
    var shortName = clean.indexOf('/') >= 0 ? clean.split('/')[1] : clean;
    activeRepo = shortName;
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
    var sent = postToGemini({
      sendToAI: buildFirstContextPrompt(activeRepo),
      nuts: false,
      hubWatch: true
    });
    if (!sent) {
      pendingPrimeRepo = activeRepo;
      setState('PRIMING', 'Waiting for Gemini', 15);
    } else {
      pendingPrimeRepo = '';
    }
    return sent;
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
    runId++;
    showReask = false;
    setState('WEB_THINKING', 'Payload -> ' + activeRepo, 35);
    addLog('INFO', 'Manual PAYLOAD -> ' + activeRepo, { chars: txt.length });

    var ok = postToGemini({
      sendToAI: txt + '\n\n[Target Repo: ' + activeRepo + '. Output ONLY ONE fenced code block with ==== FILE: <path> ====, non-empty OLD anchor, ===SPLIT===, NEW, ===BLOCK===, and ===END_PATCH=== after the fence.]',
      nuts: false,
      hubWatch: true
    });
    if (!ok) {
      setState('HALTED_NEEDS_USER', 'Gemini pane unreachable', 100);
      return false;
    }
    if (promptEl) promptEl.value = '';
    return true;
  }

  function halt(reason) {
    inputMode = 'write';
    clearTimeout(endTimer);
    addLog('ERR', 'HALTED ' + activeRepo + ': ' + reason);
    setState('HALTED_NEEDS_USER', 'HALTED: ' + String(reason).slice(0, 60), 100);
  }

  async function watchDeploy(repo, sha) {
    var id = ++runId;
    setState('BUILDING', 'BUILD ' + String(sha).slice(0, 7), 85);
    var r = await window.DevHubClient.confirmDeploy(repo, sha);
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
    if (!postToGemini({ sendToAI: prompt, nuts: false, hubWatch: true })) halt('AI pane unreachable');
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
      inputMode = 'write';
      addLog('OK', activeRepo + ' pulled into Gemini (WRITE mode ready)');
      setState('VERIFIED', '', 100);
      setTimeout(function () { if (state === 'VERIFIED') setState('IDLE', '', 0); }, 1500);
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
      var batch = await hub.dispatchBatch(repo, parsed.files);
      if (batch && !batch.ok && batch.error_code === 'GITHUB_409_CONFLICT') {
        addLog('WARN', '409 -> re-read and retry');
        batch = await hub.dispatchBatch(repo, parsed.files);
      }
      var results = [];
      if (batch) {
        if (!batch.ok) {
          var first = batch.errors && batch.errors[0];
          if (first) return sendRepairPrompt(first.error_code, first.path, first.blockIndex, batch.error, first.actual);
          return halt((batch.error_code || 'GITHUB_ERROR') + ': ' + batch.error);
        }
        results = batch.results;
      } else {
        var pre = await hub.preflightValidate(repo, parsed.files);
        if (!pre.ok) {
          var bad = pre.errors[0];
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
      watchDeploy(repo, sha).catch(function (err) { halt('BUILD_WATCH: ' + String((err && err.message) || err)); });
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

    if (!window.__hubLoopActive) return;

    if (typeof d.aiError === 'string' && d.aiError) {
      inputMode = 'write';
      addLog('ERR', 'Gemini error: ' + d.aiError);
      setState('HALTED_NEEDS_USER', d.aiError.slice(0, 70), 100);
      return;
    }

    if (d.aiStreaming === true) {
      clearTimeout(endTimer);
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
      schedulePreviewRefresh(item.shortRepo || activeRepo);
      return true;
    }
    inputMode = 'write';
    addLog('ERR', 'Rollback failed: ' + (ex.error || 'Unknown'));
    setState('HALTED_NEEDS_USER', 'Rollback failed', 100);
    return false;
  }

  function clearLogs() { logs = []; emit(); }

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
    getInputMode: function () { return inputMode; }
  };
})();