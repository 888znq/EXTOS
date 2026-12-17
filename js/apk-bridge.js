// js/apk-bridge.js — Phase 4 Cloud EXTOS UI Upgrade for Portable Local APK Pipeline (888znq only).
(function () {
  'use strict';

  if (window.ApkBridge) return;

  var APK_REPOS = { 'selfpatch-apk': true, 'ptt-apk': true };
  var BOUND_SERIAL = 'ZA222WD3BP';
  var MAX_REPAIR_ATTEMPTS = 3;
  var MAX_DELTA_ROUNDS = 3;
  var MAX_LOG_LINES = 400;

  var state = {
    activeRepo: '',
    isApkMode: false,
    wsState: 'disconnected',
    healthOk: false,
    adb: { ok: false, serial: BOUND_SERIAL, name: 'motorola moto g85 5G', state: 'unknown' },
    ghByRepo: {},
    localByRepo: {},
    versionsByRepo: {},
    activeJob: null,
    logOpen: false,
    logs: [],
    checkingGates: false
  };

  var loop = {
    repo: '',
    instruction: '',
    attempt: 1,
    deltaRounds: 0,
    lastReplySig: '',
    busy: false
  };

  var ui = {};

  function bridge() {
    return (window.EXTOSBridge && typeof window.EXTOSBridge.localFetch === 'function')
      ? window.EXTOSBridge
      : null;
  }

  function flash(source, msg, tone, ms) {
    if (typeof window.__extFlashEvent === 'function') {
      window.__extFlashEvent(source || 'APK', String(msg || ''), tone || 'info', ms || 3000);
    } else if (typeof window.devToast === 'function') {
      window.devToast((source ? source + ': ' : '') + String(msg || ''), ms || 3000);
    }
  }

  function logLocal(source, line, level) {
    var ts = new Date().toTimeString().slice(0, 8);
    var entry = {
      ts: ts,
      source: String(source || 'APK').toUpperCase(),
      line: String(line || ''),
      level: level || 'stdout'
    };
    state.logs.push(entry);
    if (state.logs.length > MAX_LOG_LINES) state.logs.shift();
    if (!ui.logBody) return;

    var nearBottom = (ui.logBody.scrollHeight - ui.logBody.scrollTop - ui.logBody.clientHeight) < 36;
    var row = document.createElement('div');
    row.className = 'apk-log-line ' + entry.level;
    row.textContent = '[' + entry.ts + '] [' + entry.source + '] ' + entry.line;
    ui.logBody.appendChild(row);
    while (ui.logBody.childNodes.length > MAX_LOG_LINES) {
      ui.logBody.removeChild(ui.logBody.firstChild);
    }
    if (nearBottom) ui.logBody.scrollTop = ui.logBody.scrollHeight;
  }

  function clearLogs() {
    state.logs = [];
    if (ui.logBody) ui.logBody.textContent = '';
  }

  function getActiveTarget() {
    if (window.UniversalRepo && typeof window.UniversalRepo.resolveTarget === 'function') {
      var sel = typeof window.UniversalRepo.getSelectedId === 'function'
        ? window.UniversalRepo.getSelectedId()
        : '__auto__';
      var rec = window.UniversalRepo.resolveTarget(sel);
      if (rec) return rec;
    }
    return { id: '888znq/EXTOS', name: 'EXTOS', kind: 'extos' };
  }

  function isApkTarget(rec) {
    return !!(rec && (rec.kind === 'apk' || APK_REPOS[String(rec.name || '').toLowerCase()]));
  }

  function getRepoGitState(repoName) {
    var gh = state.ghByRepo[repoName] || null;
    var loc = state.localByRepo[repoName] || null;
    var remoteHead = gh && gh.ok ? gh.head : '';
    var localHead = loc && loc.cloned && loc.git ? loc.git.head : '';
    var dirtyCount = loc && Array.isArray(loc.dirtyFiles) ? loc.dirtyFiles.length : 0;
    var synced = !!(gh && gh.ok && loc && loc.cloned && localHead && remoteHead && localHead === remoteHead && dirtyCount === 0);
    return { gh: gh, loc: loc, remoteHead: remoteHead, localHead: localHead, dirtyCount: dirtyCount, synced: synced };
  }

  function isEngineArmed(repoName) {
    var r = repoName || state.activeRepo;
    if (!r || !APK_REPOS[r]) return false;
    var agentUp = state.healthOk && state.wsState === 'connected';
    var adbOk = !!(state.adb && state.adb.ok && state.adb.serial === BOUND_SERIAL);
    var gitSt = getRepoGitState(r);
    return !!(agentUp && adbOk && gitSt.synced);
  }

  function isCloudFallback() {
    return !state.healthOk && !!(window.UniversalRepo && typeof window.UniversalRepo.runLoop === 'function');
  }

  async function triggerCloudWorkflowBuild(repoName) {
    var target = repoName || state.activeRepo;
    if (!target || !APK_REPOS[target]) return false;
    var actionsUrl = 'https://github.com/888znq/' + target + '/actions/workflows/build-apk.yml';
    var tok = '';
    try {
      tok = localStorage.getItem('split-view:gh-token') || localStorage.getItem('split-view:bot-gh-token') || '';
    } catch (e) {}
    if (!tok) {
      flash('CLOUD BUILD', 'Opening GitHub Actions for ' + target, 'info', 2800);
      window.open(actionsUrl, '_blank', 'noopener');
      return false;
    }
    setActiveJob('cloud-build', target);
    try {
      var resp = await fetch('https://api.github.com/repos/888znq/' + target + '/actions/workflows/build-apk.yml/dispatches', {
        method: 'POST',
        headers: {
          'Authorization': 'Bearer ' + tok,
          'Accept': 'application/vnd.github+json',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ ref: 'main' })
      });
      if (resp.status === 204 || resp.ok) {
        logLocal('CLOUD', 'Dispatched build-apk.yml on 888znq/' + target + ' (main)', 'ok');
        flash('CLOUD BUILD', 'Triggered build-apk.yml on GitHub Actions for ' + target, 'ok', 3600);
        window.open(actionsUrl, '_blank', 'noopener');
        return true;
      }
      var errTxt = await resp.text().catch(function () { return ''; });
      flash('CLOUD BUILD', 'Dispatch HTTP ' + resp.status + (errTxt ? ': ' + errTxt.slice(0, 70) : ''), 'warn', 4200);
      window.open(actionsUrl, '_blank', 'noopener');
      return false;
    } catch (e) {
      flash('CLOUD BUILD', e.message, 'err', 3800);
      return false;
    } finally {
      setActiveJob(null);
    }
  }

  function setActiveJob(kind, repoName) {
    state.activeJob = kind ? { kind: kind, repo: repoName || state.activeRepo, startedAt: Date.now() } : null;
    render();
  }

  function setLogOpen(open) {
    state.logOpen = !!open;
    if (ui.logDrawer) ui.logDrawer.classList.toggle('open', state.logOpen);
    if (ui.logBtn) ui.logBtn.textContent = state.logOpen ? 'LOGS [-]' : 'LOGS';
    if (state.logOpen && ui.logBody) ui.logBody.scrollTop = ui.logBody.scrollHeight;
  }

  function syncTargetFromRegistry(autoProbe) {
    var rec = getActiveTarget();
    var apk = isApkTarget(rec);
    var prevRepo = state.activeRepo;
    var prevMode = state.isApkMode;
    state.isApkMode = apk;
    state.activeRepo = apk ? String(rec.name) : '';
    render();

    if (apk && (autoProbe || !prevMode || prevRepo !== state.activeRepo)) {
      refreshAllGates(false);
    }
  }

  function renderVersionsSelect() {
    if (!ui.verSelect) return;
    var repo = state.activeRepo;
    var list = (repo && state.versionsByRepo[repo]) ? state.versionsByRepo[repo] : [];
    var prevVal = ui.verSelect.value;
    ui.verSelect.textContent = '';

    var optAuto = document.createElement('option');
    optAuto.value = '';
    optAuto.textContent = list.length ? ('Prev tag (' + list.length + ')') : 'No v1.0.0.* tags';
    ui.verSelect.appendChild(optAuto);

    for (var i = 0; i < list.length; i++) {
      var v = list[i];
      var o = document.createElement('option');
      o.value = v.tag;
      o.textContent = v.tag + ' (' + v.shortSha + ')';
      o.title = v.subject || v.tag;
      ui.verSelect.appendChild(o);
    }

    if (prevVal && list.some(function (x) { return x.tag === prevVal; })) {
      ui.verSelect.value = prevVal;
    }
  }

  function render() {
    if (!ui.dock) return;
    var rec = getActiveTarget();
    var apk = state.isApkMode;
    var repo = state.activeRepo;

    ui.dock.classList.toggle('apk-mode', apk);

    // Permanent bottom-left repo toggle dropdown
    if (ui.targetBadge) {
      var opts = (window.UniversalRepo && typeof window.UniversalRepo.getTargetOptions === 'function')
        ? window.UniversalRepo.getTargetOptions()
        : [
            { id: '888znq/EXTOS', label: 'EXTOS [OS]', kind: 'extos' },
            { id: '888znq/selfpatch-apk', label: 'selfpatch-apk [APK]', kind: 'apk' },
            { id: '888znq/ptt-apk', label: 'ptt-apk [APK]', kind: 'apk' }
          ];
      var sig = opts.map(function (o) { return o.id + '|' + o.label; }).join('\n');
      if (ui.targetBadge.dataset.optSig !== sig) {
        ui.targetBadge.textContent = '';
        for (var oi = 0; oi < opts.length; oi++) {
          var optEl = document.createElement('option');
          optEl.value = opts[oi].id;
          optEl.textContent = opts[oi].label;
          ui.targetBadge.appendChild(optEl);
        }
        ui.targetBadge.dataset.optSig = sig;
      }
      var selId = (window.UniversalRepo && typeof window.UniversalRepo.getSelectedId === 'function')
        ? window.UniversalRepo.getSelectedId()
        : rec.id;
      var wantVal = opts.some(function (o) { return o.id === selId && o.id !== '__sync_repos__'; }) ? selId : rec.id;
      if (wantVal && ui.targetBadge.value !== wantVal) ui.targetBadge.value = wantVal;
      ui.targetBadge.classList.toggle('non-apk', !apk);
      ui.targetBadge.title = 'Target Repo: ' + rec.id + ' (' + rec.kind + ') — switch repo or right-click to link live URL';
    }

    // Safe standby pill (shown when switched away from APK while local job still runs)
    if (ui.standbyPill) {
      var showStandby = !apk && !!state.activeJob;
      ui.standbyPill.classList.toggle('show', showStandby);
      if (showStandby) {
        ui.standbyPill.textContent = 'STANDBY: ' + state.activeJob.kind.toUpperCase() + ' ' + state.activeJob.repo;
      }
    }

    // WS badge in log header
    if (ui.wsBadge) {
      var wsOk = state.wsState === 'connected';
      ui.wsBadge.textContent = 'WS:' + state.wsState.toUpperCase();
      ui.wsBadge.className = wsOk ? 'ok' : 'err';
    }

    // Job label & Payload button busy state
    var busy = !!(state.activeJob || loop.busy);
    if (ui.jobLabel) {
      ui.jobLabel.textContent = state.activeJob
        ? ('RUNNING: ' + state.activeJob.kind.toUpperCase() + ' (' + state.activeJob.repo + ')')
        : (window.__apkLoopRepo ? ('WAITING AI: ' + window.__apkLoopRepo + ' (try ' + loop.attempt + '/' + MAX_REPAIR_ATTEMPTS + ')') : 'IDLE');
    }
    if (ui.payloadBtn) {
      ui.payloadBtn.classList.toggle('busy', apk && busy);
      ui.payloadBtn.textContent = (apk && busy) ? 'RUNNING' : 'PAYLOAD';
    }

    // Log button visibility (always available in APK mode or if standby job running or logs exist)
    if (ui.logBtn) {
      ui.logBtn.style.display = (apk || state.activeJob || state.logOpen) ? '' : 'none';
    }

    if (!apk) return;

    var cloudMode = isCloudFallback();

    // Gate 1: ADB ZA222WD3BP
    var adbOk = !!(state.adb && state.adb.ok && state.adb.serial === BOUND_SERIAL);
    if (ui.gateAdb) {
      ui.gateAdb.classList.toggle('green', adbOk);
      ui.gateAdb.classList.toggle('busy', state.checkingGates);
      ui.gateAdbLbl.textContent = '1. ADB ' + BOUND_SERIAL;
      ui.gateAdbVal.textContent = adbOk ? 'READY' : (cloudMode ? 'CLOUD MODE' : String((state.adb && state.adb.state) || 'OFF').toUpperCase());
    }

    // Gate 2: GitHub Sync HEAD (or GH API in Cloud CI mode)
    var g = getRepoGitState(repo);
    if (ui.gateGh) {
      ui.gateGh.classList.toggle('green', cloudMode || g.synced);
      ui.gateGh.classList.toggle('busy', state.checkingGates);
      ui.gateGhLbl.textContent = '2. GH SYNC';
      if (cloudMode) {
        ui.gateGhVal.textContent = 'GH API';
      } else if (g.synced) {
        ui.gateGhVal.textContent = g.localHead;
      } else if (g.dirtyCount > 0) {
        ui.gateGhVal.textContent = 'DIRTY(' + g.dirtyCount + ')';
      } else if (g.remoteHead && g.localHead && g.localHead !== g.remoteHead) {
        ui.gateGhVal.textContent = g.localHead + '->' + g.remoteHead;
      } else if (g.remoteHead) {
        ui.gateGhVal.textContent = 'PULL ' + g.remoteHead;
      } else {
        ui.gateGhVal.textContent = 'UNCHECKED';
      }
    }

    // Gate 3: Strict AND Engine Armed (or Cloud CI Fallback when 4888 offline)
    var armed = isEngineArmed(repo);
    if (ui.gateArmed) {
      ui.gateArmed.classList.toggle('green', armed || cloudMode);
      ui.gateArmedLbl.textContent = '3. ENGINE';
      if (armed) ui.gateArmedVal.textContent = 'ARMED';
      else if (cloudMode) ui.gateArmedVal.textContent = 'CLOUD CI';
      else if (!state.healthOk || state.wsState !== 'connected') ui.gateArmedVal.textContent = 'AGENT OFF';
      else if (!adbOk) ui.gateArmedVal.textContent = 'NO ADB';
      else ui.gateArmedVal.textContent = 'SYNC REQ';
    }

    if (ui.baselineBtn) {
      ui.baselineBtn.textContent = cloudMode ? 'CLOUD BUILD' : 'BASELINE BUILD';
      ui.baselineBtn.title = cloudMode
        ? 'Dispatch GitHub Actions build-apk.yml in the cloud (local agent 4888 offline)'
        : 'Sync + Gradle assembleDebug + ADB install + safeGrant + launch';
    }

    renderVersionsSelect();
  }

  async function localCall(path, opts) {
    var br = bridge();
    if (!br) throw new Error('EXTOSBridge.localFetch not available');
    var res = await br.localFetch(path, opts || {});
    if (!res || typeof res !== 'object') throw new Error('Empty response from local agent');
    return res;
  }

  async function refreshHealth() {
    try {
      var r = await localCall('/health');
      state.healthOk = !!(r.ok && r.data && r.data.ok);
      if (r.data && r.data.activeJob) {
        state.activeJob = r.data.activeJob;
      }
    } catch (e) {
      state.healthOk = false;
      logLocal('AGENT', 'Health failed: ' + e.message, 'err');
    }
    render();
    return state.healthOk;
  }

  async function refreshAdb(announce) {
    try {
      var r = await localCall('/adb/refresh');
      if (r.data && typeof r.data === 'object') {
        state.adb = r.data;
      } else {
        state.adb = { ok: false, serial: BOUND_SERIAL, state: 'error' };
      }
      if (announce && !state.adb.ok) {
        flash('ADB', 'Phone ' + BOUND_SERIAL + ' is ' + (state.adb.state || 'absent'), 'err', 3200);
      }
    } catch (e) {
      state.adb = { ok: false, serial: BOUND_SERIAL, state: 'offline' };
      logLocal('ADB', e.message, 'err');
      if (announce) flash('ADB', e.message, 'err', 3200);
    }
    render();
    return state.adb;
  }

  async function refreshGitStatus(repoName) {
    try {
      var results = await Promise.all([
        localCall('/github/status'),
        localCall('/repos')
      ]);
      var ghRes = results[0];
      var locRes = results[1];
      if (ghRes.data && Array.isArray(ghRes.data.repos)) {
        ghRes.data.repos.forEach(function (x) { state.ghByRepo[x.repo] = x; });
      }
      if (locRes.data && Array.isArray(locRes.data.repos)) {
        locRes.data.repos.forEach(function (x) { state.localByRepo[x.repo] = x; });
      }
      if (locRes.data && locRes.data.activeJob) {
        state.activeJob = locRes.data.activeJob;
      }
    } catch (e) {
      logLocal('GIT', 'Status check failed: ' + e.message, 'err');
    }
    render();
    return getRepoGitState(repoName || state.activeRepo);
  }

  async function refreshVersions(repoName, doFetch) {
    var target = repoName || state.activeRepo;
    if (!target || !APK_REPOS[target]) return [];
    try {
      var r = await localCall('/versions?repo=' + encodeURIComponent(target) + (doFetch ? '&fetch=1' : ''));
      if (r.data && r.data.ok && Array.isArray(r.data.versions)) {
        state.versionsByRepo[target] = r.data.versions;
      }
    } catch (e) {
      logLocal('VERSIONS', e.message, 'err');
    }
    render();
    return state.versionsByRepo[target] || [];
  }

  var gatesPromise = null;
  function refreshAllGates(announce) {
    if (gatesPromise) return gatesPromise;
    state.checkingGates = true;
    render();
    gatesPromise = (async function () {
      try {
        await refreshHealth();
        if (state.healthOk) {
          await Promise.all([
            refreshAdb(announce),
            refreshGitStatus(state.activeRepo),
            refreshVersions(state.activeRepo, false)
          ]);
        } else if (announce) {
          if (isCloudFallback()) {
            flash('CLOUD CI', 'Local agent (4888) offline — GitHub Actions Cloud Build active', 'info', 3000);
          } else {
            flash('AGENT', 'Local APK Agent (127.0.0.1:4888) is offline', 'err', 3500);
          }
        }
      } finally {
        state.checkingGates = false;
        gatesPromise = null;
        render();
      }
    })();
    return gatesPromise;
  }

  async function runBaselineSync(repoName, opts) {
    var target = repoName || state.activeRepo;
    if (!target || !APK_REPOS[target]) return null;
    if (state.activeJob) {
      flash('APK', 'Busy running ' + state.activeJob.kind + ' on ' + state.activeJob.repo, 'warn', 2600);
      return null;
    }
    var o = opts || {};
    var body = {
      repo: target,
      forceClean: !!o.forceClean,
      build: !!o.build,
      variant: o.variant === 'release' ? 'release' : 'debug',
      install: !!o.install
    };
    setActiveJob(body.build ? 'baseline-build' : 'baseline-sync', target);
    if (body.build) setLogOpen(true);
    try {
      var r = await localCall('/repo/baseline', {
        method: 'POST',
        body: body,
        timeoutMs: body.build ? 960000 : 120000
      });
      if (!r.ok || !r.data || !r.data.ok) {
        var err = (r.data && r.data.error) || ('Baseline failed (HTTP ' + r.status + ')');
        if (/uncommitted change/i.test(err) && !body.forceClean) {
          if (window.confirm(target + ' has local uncommitted changes.\n\nDiscard local changes and hard-sync to GitHub main?')) {
            setActiveJob(null);
            return await runBaselineSync(target, Object.assign({}, o, { forceClean: true }));
          }
        }
        flash('BASELINE', err, 'err', 4500);
        if (typeof window.devErrPopup === 'function') {
          var tail = r.data && Array.isArray(r.data.gradleTail) ? '\n\n' + r.data.gradleTail.slice(-20).join('\n') : '';
          window.devErrPopup('BASELINE FAILED (' + target + ')', err + tail);
        }
        return r.data;
      }
      await Promise.all([refreshGitStatus(target), refreshVersions(target, false)]);
      return r.data;
    } catch (e) {
      flash('BASELINE', e.message, 'err', 4500);
      return null;
    } finally {
      setActiveJob(null);
    }
  }

  function findAiWin() {
    if (typeof window.devAiWin === 'function') {
      var w = window.devAiWin();
      if (w) return w;
    }
    var aiRe = /^https:\/\/(?:www\.)?(?:gemini\.google\.com|aistudio\.google\.com|chatgpt\.com|chat\.openai\.com|claude\.ai|chat\.deepseek\.com|chat\.qwen\.ai|chat\.qwenlm\.ai|kimi\.com|kimi\.ai|kimi\.moonshot\.cn|grok\.com|chat\.mistral\.ai|perplexity\.ai|openrouter\.ai|chat\.z\.ai|z\.ai|poe\.com)\b/i;
    var panesEls = document.querySelectorAll('#panesWrapper .pane');
    for (var i = 0; i < panesEls.length; i++) {
      if (panesEls[i].hidden) continue;
      var fr = panesEls[i].querySelector('iframe');
      var src = fr ? (fr.getAttribute('src') || fr.src || '') : '';
      var isAi = (typeof window.__isAiUrl === 'function' && window.__isAiUrl(src)) || aiRe.test(src);
      if (isAi && fr.contentWindow) return fr.contentWindow;
    }
    return null;
  }

  function sendToAiPane(text) {
    var payload = String(text || '');
    if (typeof window.devCopyText === 'function') {
      window.devCopyText(payload, function () {});
    } else if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(payload).catch(function () {});
    }
    var w = findAiWin();
    if (!w) {
      flash('APK', 'No AI pane open — prompt copied to clipboard', 'warn', 4200);
      return false;
    }
    try {
      w.postMessage({ nutsMode: true }, '*');
      w.postMessage({ sendToAI: payload, nuts: true }, '*');
      return true;
    } catch (e) {
      flash('APK', 'Could not post to AI pane — prompt copied', 'warn', 4200);
      return false;
    }
  }

  function appendNutsContract(promptText) {
    return String(promptText || '').trim() + '\n\n' + [
      '[NUTS MODE OUTPUT CONTRACT — STRICT]',
      '1. Wrap your ENTIRE patch in ONE fenced code block containing ONLY ===SPLIT===, ===BLOCK===, or ===DELETE=== directives (zero truncation, no prose inside the fence).',
      '2. If you need another file first, reply ONLY with @relative/path lines (up to 4) and NO patch.',
      '3. Immediately after the closing triple-backtick fence of your patch, output ONLY the single line ===END_PATCH=== (nothing else after it).'
    ].join('\n');
  }

  function extractPatchFromReply(d) {
    var dirRe = /^[ \t]*===(SPLIT|BLOCK|DELETE)===/m;
    var stripEnd = function (s) {
      return String(s || '')
        .replace(/\r\n/g, '\n')
        .replace(/^\s*===END_PATCH===\s*$/gm, '')
        .trim();
    };

    if (d && Array.isArray(d.aiCode) && d.aiCode.length) {
      var hits = d.aiCode
        .map(stripEnd)
        .filter(function (c) { return dirRe.test(c); });
      if (hits.length) return hits.join('\n\n');
    }

    var reply = stripEnd(d && d.aiReply ? d.aiReply : (typeof d === 'string' ? d : ''));
    if (!dirRe.test(reply)) return '';

    var fenced = [];
    var re = /```[A-Za-z0-9_+-]*\n([\s\S]*?)```/g;
    var m;
    while ((m = re.exec(reply)) !== null) {
      var inner = stripEnd(m[1]);
      if (dirRe.test(inner)) fenced.push(inner);
    }
    if (fenced.length) return fenced.join('\n\n');

    var firstDir = reply.search(dirRe);
    return firstDir >= 0 ? reply.slice(firstDir).trim() : '';
  }

  function extractDeltaMentions(text) {
    var srcText = String(text || '');
    var out = [];
    var seen = {};
    function add(raw) {
      var p = String(raw || '').trim()
        .replace(/^[@`'"(\[]+/, '')
        .replace(/[`'"),;:\]]+$/, '')
        .replace(/\\/g, '/')
        .replace(/^\.\//, '');
      if (!p || p.length < 3 || /^https?:\/\//i.test(p)) return;
      if (!seen[p] && out.length < 12) {
        seen[p] = true;
        out.push(p);
      }
    }
    var m;
    var atRe = /(?:^|[^A-Za-z0-9_])@([A-Za-z0-9_./\\-]+\.[A-Za-z][A-Za-z0-9]{0,11})/g;
    while ((m = atRe.exec(srcText)) !== null) add(m[1]);
    var pathRe = /(?:^|[\s`'"(\[,:])((?:[A-Za-z0-9_.-]+[\\/])+[A-Za-z0-9_.-]+\.(?:kt|kts|java|xml|gradle|json|properties|pro|js|mjs|cjs|ts|tsx|jsx|css|html|htm|py|yml|yaml|sh|ps1|bat|c|cpp|h|hpp|txt|md))\b/gi;
    while ((m = pathRe.exec(srcText)) !== null) add(m[1]);
    if (!out.length) {
      var baseRe = /(?:^|[\s`'"(\[,:])([A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)?\.(?:kt|kts|java|xml|gradle|json|properties|pro|js|mjs|cjs|ts|tsx|jsx|css|html|htm|py|yml|yaml))\b/gi;
      while ((m = baseRe.exec(srcText)) !== null) add(m[1]);
    }
    return out;
  }

  function clearLoop(reason) {
    if (loop.repo || window.__apkLoopRepo) {
      logLocal('LOOP', (loop.repo || window.__apkLoopRepo) + ' -> IDLE (' + (reason || 'done') + ')', reason && reason !== 'done' ? 'warn' : 'ok');
    }
    loop.repo = '';
    loop.busy = false;
    loop.attempt = 1;
    loop.deltaRounds = 0;
    loop.lastReplySig = '';
    window.__apkLoopRepo = '';
    render();
  }

  async function runLoop(repoName, promptText) {
    var target = repoName || state.activeRepo;
    if (!target || !APK_REPOS[target]) {
      flash('APK', 'Select selfpatch-apk or ptt-apk first', 'warn', 3000);
      return false;
    }
    if (state.activeJob || loop.busy) {
      flash('APK', 'Local APK engine is already busy', 'warn', 2600);
      return false;
    }

    var instr = String(promptText || (ui.input ? ui.input.value : '') || '').trim();
    if (!instr) {
      flash('APK', 'Type or speak an instruction first', 'warn', 2500);
      return false;
    }

    if (!isEngineArmed(target)) {
      await refreshAllGates(false);
    }
    if (!isEngineArmed(target)) {
      if (isCloudFallback()) {
        logLocal('CLOUD', target + ': Local agent offline -> routing via GitHub Actions Cloud CI', 'ok');
        flash('CLOUD CI', target + ': Pushing via GitHub API -> Actions build-apk.yml', 'info', 2800);
        return await window.UniversalRepo.runLoop('888znq/' + target, instr, true);
      }
      var g = getRepoGitState(target);
      var reason = (!state.healthOk || state.wsState !== 'connected')
        ? 'Local APK Agent (127.0.0.1:4888) is offline'
        : (!state.adb.ok ? ('ADB ' + BOUND_SERIAL + ' not ready — click Gate 1')
          : (!g.synced ? ('GitHub sync required for ' + target + ' — click Gate 2') : 'Engine not armed'));
      flash('APK GATE', reason, 'err', 4200);
      return false;
    }

    loop.repo = target;
    loop.instruction = instr;
    loop.attempt = 1;
    loop.deltaRounds = 0;
    loop.lastReplySig = '';
    loop.busy = true;
    window.__apkLoopRepo = target;
    render();

    try {
      var res = await localCall('/payload', {
        method: 'POST',
        body: { repo: target, instruction: instr },
        timeoutMs: 30000
      });
      if (!res.ok || !res.data || !res.data.ok || !res.data.prompt) {
        var err = (res.data && res.data.error) || 'Failed to build local payload';
        flash('PAYLOAD', err, 'err', 4000);
        clearLoop();
        return false;
      }

      var fullPrompt = appendNutsContract(res.data.prompt);
      var sent = sendToAiPane(fullPrompt);
      loop.busy = false;
      render();
      if (!sent) {
        clearLoop();
        return false;
      }
      flash(
        'APK PAYLOAD',
        target + ': ' + (res.data.selectedFiles ? res.data.selectedFiles.length : 0) + ' file(s) -> AI Nuts Mode',
        'ok',
        2800
      );
      return true;
    } catch (e) {
      flash('PAYLOAD', e.message, 'err', 4200);
      clearLoop();
      return false;
    }
  }

  async function applyPatch(repoName, patchText, summaryOverride) {
    var target = repoName || loop.repo || state.activeRepo;
    if (!target || !APK_REPOS[target]) return false;
    if (state.activeJob) {
      flash('APPLY', 'Busy running ' + state.activeJob.kind, 'warn', 2600);
      return false;
    }

    loop.busy = true;
    setActiveJob('apply', target);
    setLogOpen(true);

    try {
      var res = await localCall('/apply', {
        method: 'POST',
        body: {
          repo: target,
          patch: patchText,
          summary: (summaryOverride || loop.instruction || 'Local APK patch').slice(0, 72),
          isRepair: loop.attempt > 1,
          attempt: loop.attempt,
          maxAttempts: MAX_REPAIR_ATTEMPTS,
          pushBackup: true,
          build: true,
          variant: 'debug',
          install: true
        },
        timeoutMs: 960000
      });

      var d = res.data || {};
      if (d.ok) {
        flash(
          'APK READY',
          target + ' built & launched' + (d.git && d.git.tag ? ' (' + d.git.tag + ')' : ''),
          'ok',
          4200
        );
        clearLoop();
        await Promise.all([refreshGitStatus(target), refreshVersions(target, false)]);
        return true;
      }

      // 3x Self-Healing Repair Loop
      if (d.repair && d.repair.canRetry && d.repair.repairPrompt && window.__apkLoopRepo === target) {
        loop.attempt = d.repair.nextAttempt || (loop.attempt + 1);
        loop.lastReplySig = '';
        loop.busy = false;
        flash(
          'SELF-HEAL',
          target + ' failed at ' + (d.stage || 'build') + ' — auto-repair ' + loop.attempt + '/' + MAX_REPAIR_ATTEMPTS,
          'warn',
          3800
        );
        var repairMsg = appendNutsContract(d.repair.repairPrompt);
        if (!sendToAiPane(repairMsg)) {
          clearLoop();
        }
        return false;
      }

      var errSummary = d.error || (Array.isArray(d.errors) && d.errors.map(function (x) { return (x.file ? x.file + ':' + (x.line || 1) + ' ' : '') + x.message; }).join('\n')) || 'Apply failed';
      var tail = Array.isArray(d.gradleTail) && d.gradleTail.length ? '\n\n' + d.gradleTail.slice(-25).join('\n') : '';
      flash('APPLY FAILED', target + ': ' + String(errSummary).split('\n')[0].slice(0, 90), 'err', 5000);
      if (typeof window.devErrPopup === 'function') {
        window.devErrPopup('APK APPLY FAILED (' + target + ')', errSummary + tail);
      }
      clearLoop();
      await Promise.all([refreshGitStatus(target), refreshVersions(target, false)]);
      return false;
    } catch (e) {
      flash('APPLY', e.message, 'err', 4500);
      clearLoop();
      return false;
    } finally {
      loop.busy = false;
      setActiveJob(null);
    }
  }

  async function runRollback() {
    var target = state.activeRepo;
    if (!target || !APK_REPOS[target]) return false;
    if (state.activeJob) {
      flash('ROLLBACK', 'Busy running ' + state.activeJob.kind, 'warn', 2600);
      return false;
    }
    var tag = ui.verSelect ? ui.verSelect.value : '';
    var rebuild = !!(ui.rbBuildChk && ui.rbBuildChk.checked);
    var label = tag || 'previous micro-version';
    if (!window.confirm('Rollback ' + target + ' to ' + label + (rebuild ? ' AND rebuild + install?' : ' (instant Git + disk restore)?'))) {
      return false;
    }

    setActiveJob(rebuild ? 'rollback-build' : 'rollback', target);
    if (rebuild) setLogOpen(true);
    try {
      var res = await localCall('/rollback', {
        method: 'POST',
        body: {
          repo: target,
          tag: tag || undefined,
          push: true,
          build: rebuild,
          variant: 'debug',
          install: rebuild
        },
        timeoutMs: rebuild ? 960000 : 120000
      });
      if (!res.ok || !res.data || !res.data.ok) {
        var err = (res.data && res.data.error) || ('Rollback failed (HTTP ' + res.status + ')');
        flash('ROLLBACK', err, 'err', 4500);
        if (typeof window.devErrPopup === 'function') window.devErrPopup('ROLLBACK FAILED (' + target + ')', err);
        return false;
      }
      await Promise.all([refreshGitStatus(target), refreshVersions(target, false)]);
      return true;
    } catch (e) {
      flash('ROLLBACK', e.message, 'err', 4500);
      return false;
    } finally {
      setActiveJob(null);
    }
  }

  // AI Auto-Patch & Delta Reply Listener (fully automatic patch + push + build; no APPLY CLIP button)
  var autoPatchTimer = 0;
  function clearAutoPatchTimer() {
    if (autoPatchTimer) {
      clearTimeout(autoPatchTimer);
      autoPatchTimer = 0;
    }
  }

  async function processAiPatchOrDelta(d, fromDebounce) {
    if (!d || typeof d !== 'object' || loop.busy || state.activeJob) return;
    if (window.__uniLoopRepo) return;
    var activeLoopRepo = window.__apkLoopRepo || '';
    if (!activeLoopRepo && isCloudFallback()) return;
    var fallbackRepo = (!activeLoopRepo && state.isApkMode && state.activeRepo && APK_REPOS[state.activeRepo])
      ? state.activeRepo
      : '';
    var repoName = activeLoopRepo || fallbackRepo;
    if (!repoName) return;

    var patch = extractPatchFromReply(d);
    if (patch) {
      if (!activeLoopRepo && !isEngineArmed(repoName)) {
        await refreshAllGates(false);
        if (!isEngineArmed(repoName)) {
          flash('APK AUTO', 'Patch detected for ' + repoName + ' — arm local agent/gates to auto-apply', 'warn', 3600);
          return;
        }
      }
      var sig = patch.length + ':' + patch.slice(0, 60) + ':' + patch.slice(-60);
      if (sig === loop.lastReplySig) return;
      loop.lastReplySig = sig;
      loop.repo = repoName;
      window.__apkLoopRepo = repoName;
      loop.deltaRounds = 0;
      if (!activeLoopRepo) {
        loop.attempt = 1;
        render();
        flash('APK AUTO', 'Auto-patching & pushing ' + repoName + '...', 'info', 2400);
      }
      await applyPatch(repoName, patch);
      return;
    }

    // Only run @file delta follow-ups & IDLE reset when an explicit APK loop is waiting
    if (!activeLoopRepo || fromDebounce || d.aiFinal !== true) return;

    var fullReply = String(d.aiReply || '') + (Array.isArray(d.aiCode) && d.aiCode.length ? ('\n' + d.aiCode.join('\n')) : '');
    var mentions = extractDeltaMentions(fullReply);
    if (mentions.length && loop.deltaRounds < MAX_DELTA_ROUNDS) {
      var dSig = 'delta:' + mentions.join(',');
      if (dSig === loop.lastReplySig) return;
      loop.lastReplySig = dSig;
      loop.deltaRounds++;
      loop.busy = true;
      render();
      try {
        flash('APK DELTA', 'Sending ' + mentions.length + ' file(s) -> AI (' + loop.deltaRounds + '/' + MAX_DELTA_ROUNDS + ')', 'info', 2600);
        var res = await localCall('/payload', {
          method: 'POST',
          body: { repo: repoName, deltaOnly: true, files: mentions, instruction: loop.instruction },
          timeoutMs: 30000
        });
        loop.busy = false;
        render();
        if (res.ok && res.data && res.data.ok && res.data.prompt) {
          var deltaSent = sendToAiPane(appendNutsContract(res.data.prompt));
          logLocal('LOOP', 'delta sent (' + mentions.join(', ') + ') -> ok=' + deltaSent, deltaSent ? 'ok' : 'err');
          if (!deltaSent) clearLoop('delta_send_failed');
        } else {
          var dErr = (res.data && res.data.error) || 'Delta payload failed';
          logLocal('LOOP', 'delta payload error: ' + dErr, 'err');
          flash('APK DELTA', dErr, 'err', 3600);
          clearLoop('delta_payload_failed');
        }
      } catch (err) {
        flash('APK DELTA', err.message, 'err', 3600);
        clearLoop();
      }
      return;
    }

    if (/@part\d+\b/i.test(fullReply) && loop.deltaRounds < MAX_DELTA_ROUNDS) {
      var pSig = 'part-nudge:' + loop.deltaRounds;
      if (pSig === loop.lastReplySig) return;
      loop.lastReplySig = pSig;
      loop.deltaRounds++;
      flash('APK DELTA', 'Redirecting @partN -> exact @filepath tags...', 'warn', 2600);
      if (!sendToAiPane('There are no @partN chunks. Reply ONLY with exact @filepath paths from ' + repoName + ' (no questions), or output the complete ===SPLIT===/===BLOCK=== patch now.')) {
        clearLoop();
      }
      return;
    }

    logLocal('LOOP', 'no patch or @file in reply (' + fullReply.length + ' chars)', 'warn');
    flash('APK', 'AI reply had no ===SPLIT===/===BLOCK===/===DELETE=== patch', 'warn', 3800);
    clearLoop('no_patch_or_files');
  }

  window.addEventListener('message', async function (e) {
    var d = e.data;
    if (!d || typeof d !== 'object') return;
    if (window.__hubLoopActive === true || Date.now() < (window.__hubHoldUntil || 0)) return;

    var activeLoopRepo = window.__apkLoopRepo || '';
    var hasApkTarget = !!(activeLoopRepo || (state.isApkMode && state.activeRepo && APK_REPOS[state.activeRepo]));
    if (!hasApkTarget) return;

    if (activeLoopRepo && typeof d.aiError === 'string' && d.aiError) {
      clearAutoPatchTimer();
      logLocal('LOOP', 'aiError: ' + d.aiError, 'err');
      flash('APK AI', 'AI error: ' + d.aiError.slice(0, 90), 'err', 4500);
      clearLoop('ai_error');
      return;
    }

    if (d.aiStreaming === true) {
      clearAutoPatchTimer();
      return;
    }

    if (typeof d.aiReply !== 'string' || loop.busy || state.activeJob) return;

    if (d.aiFinal === true) {
      clearAutoPatchTimer();
      await processAiPatchOrDelta(d, false);
      return;
    }

    // Auto-apply settled patches even from manual Gemini replies (nutsOn=false)
    if (extractPatchFromReply(d)) {
      clearAutoPatchTimer();
      var delay = d.aiReply.indexOf('===END_PATCH===') >= 0 ? 250 : 900;
      autoPatchTimer = setTimeout(function () {
        autoPatchTimer = 0;
        processAiPatchOrDelta(d, true);
      }, delay);
    }
  });

  function wireLocalWs() {
    var br = bridge();
    if (!br || typeof br.onLocalEvent !== 'function') return;
    state.wsState = typeof br.localWsState === 'function' ? br.localWsState() : 'disconnected';
    br.onLocalEvent(function (ev) {
      if (!ev || typeof ev !== 'object') return;
      if (ev.type === 'ws_state') {
        var prev = state.wsState;
        state.wsState = ev.state || 'disconnected';
        logLocal('WS', 'state -> ' + state.wsState, state.wsState === 'connected' ? 'ok' : 'err');
        render();
        if (state.wsState === 'connected' && prev !== 'connected' && state.isApkMode) {
          refreshAllGates(false);
        }
        return;
      }
      if (ev.type === 'flash') {
        flash(ev.source || 'AGENT', ev.msg || '', ev.tone || 'info', ev.ms || 3000);
        logLocal(ev.source || 'AGENT', ev.msg || '', ev.tone || 'info');
        return;
      }
      if (ev.type === 'log') {
        logLocal(ev.source || 'AGENT', ev.line || '', ev.stream === 'stderr' ? 'stderr' : 'stdout');
      }
    });
  }

  function mountUi() {
    if (document.getElementById('apk-dock')) return;
    var frame = document.getElementById('frame') || document.body;
    if (!frame) return;

    var dock = document.createElement('div');
    dock.id = 'apk-dock';
    dock.innerHTML =
      '<div id="apk-log-drawer">' +
        '<div id="apk-log-head">' +
          '<span id="apk-log-title">LOCAL APK LIVE CONSOLE (127.0.0.1:4888)</span>' +
          '<span id="apk-ws-badge" class="err">WS:OFF</span>' +
          '<button type="button" id="apk-log-clear" class="apk-btn sm">CLEAR</button>' +
          '<button type="button" id="apk-log-close" class="apk-btn sm">X</button>' +
        '</div>' +
        '<div id="apk-log-body"></div>' +
      '</div>' +
      '<div id="apk-gate-strip">' +
        '<button type="button" id="apk-gate-adb" class="apk-gate-btn" title="Click to refresh bound ADB device ZA222WD3BP">' +
          '<span class="apk-gate-lbl">1. ADB ' + BOUND_SERIAL + '</span><span class="apk-gate-val">...</span>' +
        '</button>' +
        '<button type="button" id="apk-gate-gh" class="apk-gate-btn" title="Click to pull GitHub main parity and sync local.properties">' +
          '<span class="apk-gate-lbl">2. GH SYNC</span><span class="apk-gate-val">...</span>' +
        '</button>' +
        '<button type="button" id="apk-gate-armed" class="apk-gate-btn" title="Strict AND (Agent + ADB + GH Sync). Click to re-verify all gates">' +
          '<span class="apk-gate-lbl">3. ENGINE</span><span class="apk-gate-val">...</span>' +
        '</button>' +
      '</div>' +
      '<div id="apk-tools-row">' +
        '<select id="apk-ver-select" aria-label="Micro-version rollback tag"></select>' +
        '<button type="button" id="apk-btn-rollback" class="apk-btn sm" title="Restore selected micro-version tag with GitHub parity">ROLLBACK</button>' +
        '<label class="apk-chk" title="Also run Gradle assembleDebug + ADB install + launch after rollback"><input type="checkbox" id="apk-rb-build">REBUILD</label>' +
        '<button type="button" id="apk-btn-baseline" class="apk-btn sm" title="Sync + Gradle assembleDebug + ADB install + safeGrant + launch">BASELINE BUILD</button>' +
        '<button type="button" id="apk-btn-setup-pc" class="apk-btn sm" title="Copy 1-paste Windows PowerShell installer (portable Node/JDK17/SDK/ADB + Desktop shortcut + auto-launch)">SETUP PC</button>' +
        '<span id="apk-job-label">IDLE</span>' +
      '</div>' +
      '<div id="apk-cmd-bar">' +
        '<select id="apk-target-badge" aria-label="Switch target repository" title="Switch target repo (Right-click to link live URL)"></select>' +
        '<button type="button" id="apk-standby-pill" title="Active local APK job running safely in background — click for live logs"></button>' +
        '<button type="button" id="apk-btn-mic" class="apk-btn" title="Voice Live Mic (Shift+click = update Gemini key)">MIC</button>' +
        '<input type="text" id="apk-cmd-input" placeholder="Command or @file instruction..." autocomplete="off" spellcheck="false">' +
        '<button type="button" id="apk-btn-payload" class="apk-btn" title="Send Payload into AI Nuts Mode">PAYLOAD</button>' +
        '<button type="button" id="apk-btn-logs" class="apk-btn" title="Toggle Local APK Live Log Console">LOGS</button>' +
      '</div>';

    frame.appendChild(dock);

    ui.dock = dock;
    ui.logDrawer = document.getElementById('apk-log-drawer');
    ui.logBody = document.getElementById('apk-log-body');
    ui.wsBadge = document.getElementById('apk-ws-badge');
    ui.gateAdb = document.getElementById('apk-gate-adb');
    ui.gateAdbLbl = ui.gateAdb.querySelector('.apk-gate-lbl');
    ui.gateAdbVal = ui.gateAdb.querySelector('.apk-gate-val');
    ui.gateGh = document.getElementById('apk-gate-gh');
    ui.gateGhLbl = ui.gateGh.querySelector('.apk-gate-lbl');
    ui.gateGhVal = ui.gateGh.querySelector('.apk-gate-val');
    ui.gateArmed = document.getElementById('apk-gate-armed');
    ui.gateArmedLbl = ui.gateArmed.querySelector('.apk-gate-lbl');
    ui.gateArmedVal = ui.gateArmed.querySelector('.apk-gate-val');
    ui.verSelect = document.getElementById('apk-ver-select');
    ui.rbBtn = document.getElementById('apk-btn-rollback');
    ui.rbBuildChk = document.getElementById('apk-rb-build');
    ui.baselineBtn = document.getElementById('apk-btn-baseline');
    ui.setupPcBtn = document.getElementById('apk-btn-setup-pc');
    ui.jobLabel = document.getElementById('apk-job-label');
    ui.targetBadge = document.getElementById('apk-target-badge');
    ui.standbyPill = document.getElementById('apk-standby-pill');
    ui.micBtn = document.getElementById('apk-btn-mic');
    ui.input = document.getElementById('apk-cmd-input');
    ui.payloadBtn = document.getElementById('apk-btn-payload');
    ui.logBtn = document.getElementById('apk-btn-logs');

    // Two-way sync with #dev-instruction
    var topInput = document.getElementById('dev-instruction');
    if (topInput) {
      ui.input.value = topInput.value || '';
      ui.input.addEventListener('input', function () {
        if (topInput.value !== ui.input.value) topInput.value = ui.input.value;
      });
      topInput.addEventListener('input', function () {
        if (ui.input.value !== topInput.value) ui.input.value = topInput.value;
      });
    }

    // Enter key submits Payload
    ui.input.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' && !ev.shiftKey) {
        ev.preventDefault();
        triggerUnifiedPayload(ev);
      }
    });

    // Unified single Payload button across all 4 targets
    function triggerUnifiedPayload(ev) {
      var rec = getActiveTarget();
      if (isApkTarget(rec)) {
        runLoop(rec.name, ui.input.value);
      } else if (typeof window.devPayloadClick === 'function') {
        if (topInput && topInput.value !== ui.input.value) topInput.value = ui.input.value;
        window.devPayloadClick(ev);
      } else if (window.UniversalRepo && typeof window.UniversalRepo.runActiveLoop === 'function') {
        window.UniversalRepo.runActiveLoop(ui.input.value);
      }
    }

    ui.payloadBtn.addEventListener('click', triggerUnifiedPayload);

    // Unified Bottom-Bar Gemini Live Mic button (replaces hidden #ext-voice-bar)
    function syncBottomMicState(stOpt) {
      if (!ui.micBtn) return;
      var st = stOpt || (window.ExtGeminiLive && typeof window.ExtGeminiLive.getState === 'function' ? window.ExtGeminiLive.getState() : 'idle');
      ui.micBtn.classList.toggle('active', st !== 'idle');
      ui.micBtn.classList.toggle('dv-wait', st === 'connecting');
      ui.micBtn.classList.toggle('dv-rec', st === 'live');
      ui.micBtn.classList.toggle('dv-speak', st === 'speaking');
      ui.micBtn.textContent = st === 'connecting' ? 'MIC...' : (st === 'speaking' ? 'SPEAK' : (st === 'live' ? 'LIVE' : 'MIC'));
      ui.micBtn.title = st === 'idle'
        ? 'Gemini Live Voice — speak & write prompt (Shift+click = update API key)'
        : ('Gemini Live: ' + st.toUpperCase() + ' — click to end session');
    }

    ui.micBtn.addEventListener('click', function (ev) {
      if (ev.shiftKey && window.ExtGeminiLive && typeof window.ExtGeminiLive.updateKey === 'function') {
        window.ExtGeminiLive.updateKey();
        return;
      }
      if (window.ExtGeminiLive && typeof window.ExtGeminiLive.toggle === 'function') {
        var useBot = !!(window.__botPaneKey && typeof visibleKeys === 'function' && visibleKeys().indexOf(window.__botPaneKey) >= 0 && typeof focusKey !== 'undefined' && focusKey === window.__botPaneKey);
        window.ExtGeminiLive.toggle(useBot ? window.__botPaneKey : '');
        setTimeout(function () { syncBottomMicState(); }, 40);
        return;
      }
      var topMic = document.getElementById('dev-btn-voice');
      if (topMic) {
        topMic.click();
      } else if (typeof window.__devVoiceToggle === 'function') {
        window.__devVoiceToggle('');
      } else {
        flash('VOICE', 'Voice Live is not initialized yet', 'warn', 2600);
      }
    });

    window.addEventListener('extos-voice-state', function (ev) {
      syncBottomMicState(ev && ev.detail ? ev.detail.state : '');
    });
    setInterval(function () {
      syncBottomMicState();
      if (topInput && ui.input && document.activeElement !== ui.input && topInput.value !== ui.input.value) {
        ui.input.value = topInput.value;
      }
    }, 350);

    // Permanent bottom-left repo toggle events
    ui.targetBadge.addEventListener('pointerdown', function () {
      if (window.UniversalRepo && typeof window.UniversalRepo.syncRegistry === 'function') {
        window.UniversalRepo.syncRegistry(false).catch(function () {});
      }
    });
    ui.targetBadge.addEventListener('focus', function () {
      if (window.UniversalRepo && typeof window.UniversalRepo.syncRegistry === 'function') {
        window.UniversalRepo.syncRegistry(false).catch(function () {});
      }
    });
    ui.targetBadge.addEventListener('change', function () {
      var val = ui.targetBadge.value;
      if (!window.UniversalRepo) return;
      if (val === '__sync_repos__') {
        render();
        if (typeof window.UniversalRepo.syncRegistry === 'function') {
          window.UniversalRepo.syncRegistry(true).catch(function () {});
        }
        return;
      }
      if (typeof window.UniversalRepo.setSelectedId === 'function') {
        window.UniversalRepo.setSelectedId(val);
      }
      var r = getActiveTarget();
      flash('TARGET', (val === '__auto__' ? ('AUTO -> ' + r.name) : r.name) + ' (' + r.kind + ')', 'info', 2000);
    });
    ui.targetBadge.addEventListener('contextmenu', function (ev) {
      ev.preventDefault();
      var topSel = document.getElementById('dev-repo-select');
      if (topSel) {
        topSel.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
      }
    });

    ui.standbyPill.addEventListener('click', function () {
      setLogOpen(!state.logOpen);
    });

    ui.logBtn.addEventListener('click', function () {
      setLogOpen(!state.logOpen);
    });

    document.getElementById('apk-log-clear').addEventListener('click', clearLogs);
    document.getElementById('apk-log-close').addEventListener('click', function () { setLogOpen(false); });

    // Gate 1: ADB refresh (re-probes local agent first in Cloud CI mode)
    ui.gateAdb.addEventListener('click', async function () {
      if (isCloudFallback()) {
        await refreshAllGates(true);
        return;
      }
      refreshAdb(true);
    });

    // Gate 2: GitHub parity sync (or direct GitHub API sync in Cloud CI mode)
    ui.gateGh.addEventListener('click', async function () {
      if (isCloudFallback() && state.activeRepo) {
        try {
          await window.UniversalRepo.syncRepo('888znq/' + state.activeRepo, true);
          flash('GH API', state.activeRepo + ' synced from GitHub (Cloud CI)', 'ok', 2400);
        } catch (e) {
          flash('GH API', 'Sync failed: ' + e.message, 'err', 3600);
        }
        return;
      }
      var g = await refreshGitStatus(state.activeRepo);
      if (!g.synced) {
        await runBaselineSync(state.activeRepo, { build: false, install: false });
      } else {
        flash('GH SYNC', state.activeRepo + ' already synced @ ' + g.localHead, 'ok', 2200);
      }
    });

    // Gate 3: Re-verify all gates (and reconnect WS if down)
    ui.gateArmed.addEventListener('click', async function () {
      var br = bridge();
      if (br && state.wsState !== 'connected' && typeof br.localWsReconnect === 'function') {
        try { await br.localWsReconnect(); } catch (e) {}
      }
      await refreshAllGates(true);
      if (isEngineArmed(state.activeRepo)) {
        flash('ENGINE', state.activeRepo + ' ARMED & READY', 'ok', 2400);
      }
    });

    ui.rbBtn.addEventListener('click', function () {
      if (isCloudFallback()) {
        flash('ROLLBACK', 'Micro-version tag rollback requires local APK_AGENT (127.0.0.1:4888)', 'warn', 3400);
        return;
      }
      runRollback();
    });

    ui.baselineBtn.addEventListener('click', function () {
      if (isCloudFallback()) {
        triggerCloudWorkflowBuild(state.activeRepo);
        return;
      }
      runBaselineSync(state.activeRepo, { build: true, variant: 'debug', install: true });
    });

    if (ui.setupPcBtn) {
      ui.setupPcBtn.addEventListener('click', async function () {
        var escPs = function (s) { return String(s || '').replace(/'/g, "''"); };
        var ghTok = '';
        var gemKey = '';
        try {
          ghTok = localStorage.getItem('split-view:gh-token') || localStorage.getItem('split-view:bot-gh-token') || '';
          gemKey = localStorage.getItem('split-view:gemini-live-key') || localStorage.getItem('extos_gemini_key') || localStorage.getItem('gemini_api_key') || '';
        } catch (e) {}
        var parts = ['[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12'];
        if (ghTok) parts.push("$env:APK_AGENT_GH_TOKEN='" + escPs(ghTok) + "'");
        if (gemKey) parts.push("$env:APK_AGENT_GEMINI_KEY='" + escPs(gemKey) + "'");
        parts.push("irm 'https://raw.githubusercontent.com/888znq/EXTOS/main/apk-agent/bootstrap.ps1' | iex");
        var cmd = '& { ' + parts.join('; ') + ' }';

        var copied = false;
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(cmd);
            copied = true;
          }
        } catch (e) {}
        if (!copied) {
          try {
            var ta = document.createElement('textarea');
            ta.value = cmd;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            copied = document.execCommand('copy');
            document.body.removeChild(ta);
          } catch (e) {}
        }
        if (copied) {
          var prev = ui.setupPcBtn.textContent;
          ui.setupPcBtn.textContent = 'COPIED';
          setTimeout(function () { if (ui.setupPcBtn) ui.setupPcBtn.textContent = prev; }, 2200);
          flash('SETUP PC', 'Copied 1-paste PowerShell installer (paste in Windows PowerShell on any PC)', 'ok', 3600);
        } else {
          window.prompt('Copy this PowerShell command for your new PC:', cmd);
        }
      });
    }


    // React to repo dropdown switches & registry updates
    window.addEventListener('extos-target-changed', function () { syncTargetFromRegistry(true); });
    window.addEventListener('extos-repo-registry-updated', function () { syncTargetFromRegistry(false); });
    document.addEventListener('change', function (ev) {
      if (ev.target && ev.target.id === 'dev-repo-select') {
        setTimeout(function () { syncTargetFromRegistry(true); }, 30);
      }
    });

    wireLocalWs();
    syncTargetFromRegistry(true);
  }

  window.ApkBridge = {
    refreshGates: function () { return refreshAllGates(true); },
    refreshAdb: function () { return refreshAdb(true); },
    refreshGit: function () { return refreshGitStatus(state.activeRepo); },
    refreshVersions: function () { return refreshVersions(state.activeRepo, true); },
    runBaseline: runBaselineSync,
    runLoop: runLoop,
    applyPatch: applyPatch,
    runRollback: runRollback,
    isArmed: isEngineArmed,
    isCloudMode: isCloudFallback,
    openLogs: setLogOpen,
    getState: function () { return Object.assign({}, state, { loop: Object.assign({}, loop) }); }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountUi);
  } else {
    mountUi();
  }
})();