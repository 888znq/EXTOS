// js/apk-bridge.js — Phase 5 Cloud EXTOS UI for Portable Local APK Pipeline + ADB-Unavailable Cloud CI Fallback (888znq only).
(function () {
  'use strict';

  if (window.ApkBridge) return;

  var APK_REPOS = { 'selfpatch-apk': true, 'ptt-apk': true };
  var EXCLUDED_REPOS = { 'pttapk': true };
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
    lastErrSig: '',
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

  function isApkRepoName(name) {
    var raw = String(name || '').trim();
    if (!raw) return false;
    var shortName = raw.indexOf('/') >= 0 ? raw.split('/')[1] : raw;
    var lo = shortName.toLowerCase();
    if (EXCLUDED_REPOS[lo]) return false;
    if (APK_REPOS[lo] || /(?:^|[-_])apk$/i.test(lo)) return true;
    try {
      if (window.UniversalRepo && typeof window.UniversalRepo.resolveTarget === 'function') {
        var rec = window.UniversalRepo.resolveTarget(raw);
        if (rec && rec.name && rec.name.toLowerCase() === lo && rec.kind === 'apk') return true;
      }
    } catch (e) {}
    return false;
  }

  function isApkTarget(rec) {
    return !!(rec && (rec.kind === 'apk' || isApkRepoName(rec.name)));
  }

  function isAdbReady() {
    return !!(state.adb && state.adb.ok && state.adb.serial === BOUND_SERIAL);
  }

  function isAgentReady() {
    return !!(state.healthOk && state.wsState === 'connected');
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
    if (!isApkRepoName(r)) return false;
    var gitSt = getRepoGitState(r);
    return !!(isAgentReady() && isAdbReady() && gitSt.synced);
  }

  // Cloud fallback activates whenever EITHER the local agent (4888) OR the bound ADB phone is unavailable
  function isCloudFallback() {
    var hasCloudRunner = !!(window.UniversalRepo && typeof window.UniversalRepo.runLoop === 'function');
    if (!hasCloudRunner) return false;
    return !isAgentReady() || !isAdbReady();
  }

  function isBlockedByOtherEngine() {
    if (window.__hubLoopActive === true) return true;
    if (window.__hubHoldUntil && Date.now() < window.__hubHoldUntil) return true;
    if (window.__botNutsActive === true) return true;
    if (window.__uniLoopRepo) return true;
    return false;
  }

  function markHandledGlobally(sig) {
    window.__extosLastHandledPatchSig = sig;
    window.__extosLastHandledPatchAt = Date.now();
  }

  function wasHandledRecently(sig) {
    return !!(sig && window.__extosLastHandledPatchSig === sig && (Date.now() - (window.__extosLastHandledPatchAt || 0) < 15000));
  }

  function getGhToken() {
    try {
      return (localStorage.getItem('split-view:gh-token') || localStorage.getItem('split-view:bot-gh-token') || '').trim();
    } catch (e) { return ''; }
  }

  function getRepoBranch(repoName) {
    try {
      if (window.UniversalRepo && typeof window.UniversalRepo.resolveTarget === 'function') {
        var rec = window.UniversalRepo.resolveTarget(repoName);
        if (rec && rec.branch) return rec.branch;
      }
    } catch (e) {}
    return 'main';
  }

  function pollCloudRun(target, runId, fallbackUrl) {
    var tok = getGhToken();
    if (!tok || !runId) return;
    var start = Date.now();
    var iv = setInterval(async function () {
      if (Date.now() - start > 300000) {
        clearInterval(iv);
        logLocal('CLOUD', target + ': GitHub APK build still running -> ' + fallbackUrl, 'warn');
        return;
      }
      try {
        var r = await fetch('https://api.github.com/repos/888znq/' + encodeURIComponent(target) + '/actions/runs/' + encodeURIComponent(runId), {
          headers: {
            'Authorization': 'Bearer ' + tok,
            'Accept': 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28'
          },
          cache: 'no-store'
        });
        if (!r.ok) return;
        var d = await r.json();
        if (d && d.status === 'completed') {
          clearInterval(iv);
          var url = d.html_url || fallbackUrl;
          if (d.conclusion === 'success') {
            logLocal('CLOUD', target + ': GitHub APK build SUCCEEDED -> ' + url, 'ok');
            flash('CLOUD APK', target + ' APK built on GitHub Actions', 'ok', 4200);
          } else {
            logLocal('CLOUD', target + ': GitHub APK build ' + String(d.conclusion || 'failed').toUpperCase() + ' -> ' + url, 'err');
            flash('CLOUD APK', target + ' build ' + String(d.conclusion || 'failed'), 'err', 4500);
          }
        }
      } catch (e) {}
    }, 8000);
  }

  async function triggerCloudWorkflowBuild(repoName, commitSha, openTab) {
    var raw = String(repoName || state.activeRepo || '').trim();
    var target = raw.indexOf('/') >= 0 ? raw.split('/')[1] : raw;
    if (!isApkRepoName(target)) return false;

    var actionsUrl = 'https://github.com/888znq/' + encodeURIComponent(target) + '/actions/workflows/build-apk.yml';
    var tok = getGhToken();
    if (!tok) {
      logLocal('CLOUD', target + ': No GitHub token saved — check Actions manually at ' + actionsUrl, 'warn');
      flash('CLOUD BUILD', 'Opening GitHub Actions for ' + target, 'info', 2800);
      if (openTab !== false) window.open(actionsUrl, '_blank', 'noopener');
      return false;
    }

    var hdrs = {
      'Authorization': 'Bearer ' + tok,
      'Accept': 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    };

    setActiveJob('cloud-build', target);
    try {
      // Avoid duplicate builds if a push-triggered workflow already started for this commit
      if (commitSha) {
        await new Promise(function (r) { setTimeout(r, 3200); });
        try {
          var runsResp = await fetch('https://api.github.com/repos/888znq/' + encodeURIComponent(target) + '/actions/runs?per_page=5', {
            headers: hdrs,
            cache: 'no-store'
          });
          if (runsResp.ok) {
            var runsJson = await runsResp.json();
            var runs = (runsJson && Array.isArray(runsJson.workflow_runs)) ? runsJson.workflow_runs : [];
            var activeRun = runs.find(function (run) {
              return run && run.head_sha === commitSha && run.status !== 'completed';
            });
            if (activeRun) {
              var runUrl = activeRun.html_url || actionsUrl;
              logLocal('CLOUD', target + ': Push already triggered GitHub APK build #' + activeRun.run_number + ' -> ' + runUrl, 'ok');
              flash('CLOUD APK', 'GitHub APK build #' + activeRun.run_number + ' running for ' + target, 'ok', 3600);
              pollCloudRun(target, activeRun.id, runUrl);
              return true;
            }
          }
        } catch (eRuns) {}
      }

      var branch = getRepoBranch(target);
      var resp = await fetch('https://api.github.com/repos/888znq/' + encodeURIComponent(target) + '/actions/workflows/build-apk.yml/dispatches', {
        method: 'POST',
        headers: Object.assign({ 'Content-Type': 'application/json' }, hdrs),
        body: JSON.stringify({ ref: branch, return_run_details: true })
      });

      if (resp.status === 204 || resp.ok) {
        var runId = null;
        var htmlUrl = actionsUrl;
        if (resp.status !== 204) {
          try {
            var dj = await resp.json();
            if (dj && dj.workflow_run_id) runId = dj.workflow_run_id;
            if (dj && dj.html_url) htmlUrl = dj.html_url;
          } catch (eJson) {}
        }
        logLocal('CLOUD', 'Dispatched build-apk.yml on 888znq/' + target + ' (' + branch + ')', 'ok');
        flash('CLOUD BUILD', 'Triggered build-apk.yml on GitHub Actions for ' + target, 'ok', 3600);
        if (runId) {
          pollCloudRun(target, runId, htmlUrl);
        } else {
          setTimeout(async function () {
            try {
              var latestResp = await fetch('https://api.github.com/repos/888znq/' + encodeURIComponent(target) + '/actions/runs?per_page=3', {
                headers: hdrs,
                cache: 'no-store'
              });
              if (latestResp.ok) {
                var lj = await latestResp.json();
                var latest = lj && Array.isArray(lj.workflow_runs) && lj.workflow_runs[0];
                if (latest && latest.id) pollCloudRun(target, latest.id, latest.html_url || actionsUrl);
              }
            } catch (ePoll) {}
          }, 4000);
        }
        if (openTab === true) window.open(htmlUrl, '_blank', 'noopener');
        return true;
      }

      var errTxt = await resp.text().catch(function () { return ''; });
      logLocal('CLOUD', 'Dispatch HTTP ' + resp.status + (errTxt ? ': ' + errTxt.slice(0, 120) : ''), 'warn');
      flash('CLOUD BUILD', 'Dispatch HTTP ' + resp.status + (errTxt ? ': ' + errTxt.slice(0, 70) : ''), 'warn', 4200);
      if (openTab === true) window.open(actionsUrl, '_blank', 'noopener');
      return false;
    } catch (e) {
      logLocal('CLOUD', e.message, 'err');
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

    var agentUp = isAgentReady();
    var adbOk = isAdbReady();
    var cloudMode = isCloudFallback();

    // Gate 1: ADB ZA222WD3BP
    if (ui.gateAdb) {
      ui.gateAdb.classList.toggle('green', adbOk);
      ui.gateAdb.classList.toggle('busy', state.checkingGates);
      ui.gateAdbLbl.textContent = '1. ADB ' + BOUND_SERIAL;
      ui.gateAdbVal.textContent = adbOk
        ? 'READY'
        : (!agentUp ? 'AGENT OFF' : (String((state.adb && state.adb.state) || 'NO ADB').toUpperCase() + ' (CLOUD)'));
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

    // Gate 3: Strict AND Engine Armed (or Cloud CI Fallback when agent or ADB unavailable)
    var armed = isEngineArmed(repo);
    if (ui.gateArmed) {
      ui.gateArmed.classList.toggle('green', armed || cloudMode);
      ui.gateArmedLbl.textContent = '3. ENGINE';
      if (armed) ui.gateArmedVal.textContent = 'ADB ARMED';
      else if (cloudMode) ui.gateArmedVal.textContent = !agentUp ? 'CLOUD CI' : 'NO ADB -> CI';
      else ui.gateArmedVal.textContent = 'SYNC REQ';
    }

    if (ui.baselineBtn) {
      ui.baselineBtn.textContent = cloudMode ? 'CLOUD BUILD' : 'BASELINE BUILD';
      ui.baselineBtn.title = cloudMode
        ? 'Dispatch GitHub Actions build-apk.yml in the cloud (ADB/local agent unavailable)'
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
    
