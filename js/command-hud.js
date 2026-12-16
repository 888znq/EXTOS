/* EXTOS_CMD_CENTER_V2 - Noise-Free 2-Pane Split + Single Bottom Bar */
(function () {
  'use strict';

  var GEMINI_URL = 'https://gemini.google.com/app';
  var DEFAULT_PREVIEW_URL = 'https://drvbot-bridge-888znq.onrender.com/';
  var LS_LEGACY_UI = 'split-view:cmd-legacy-ui';

  var KNOWN_URLS = {
    DRVBOT: 'https://drvbot-bridge-888znq.onrender.com/',
    FFTBOT: 'https://fftbot-ofa6.onrender.com/',
    BCK:    'https://888znq.github.io/BCK/',
    CMP:    'https://888znq.github.io/CMP/',
    FFM:    'https://888znq.github.io/FFM/',
    MIP:    'https://888znq.github.io/MIP/',
    MTG:    'https://888znq.github.io/MTG/',
    OFF:    'https://888znq.github.io/OFF/',
    PTT:    'https://888znq.github.io/PTT/',
    SYN:    'https://888znq.github.io/SYN/',
    SYS:    'https://888znq.github.io/SYS/',
    TNL:    'https://888znq.github.io/TNL/'
  };

  var drawerOpen = false;
  var repos = [];
  var ui = {};

  function el(tag, id, cls, txt) {
    var n = document.createElement(tag);
    if (id) n.id = id;
    if (cls) n.className = cls;
    if (txt !== undefined) n.textContent = txt;
    return n;
  }

  function previewUrlForRepo(repoName) {
    var nm = String(repoName || '').trim();
    if (!nm) return '';
    var up = nm.toUpperCase();
    for (var i = 0; i < repos.length; i++) {
      if (repos[i].name.toUpperCase() === up && repos[i].url) return repos[i].url;
    }
    if (window.UniversalRepo && typeof window.UniversalRepo.resolveTarget === 'function') {
      var rec = window.UniversalRepo.resolveTarget('888znq/' + nm);
      if (rec && rec.url && rec.kind !== 'extos') return rec.url;
    }
    return KNOWN_URLS[up] || '';
  }

  function loadUrlIntoFrame(frameEl, url) {
    if (!frameEl || !url) return;
    var go = function () {
      try { frameEl.src = url; } catch (e) {}
    };
    if (typeof installFrameRule === 'function') {
      installFrameRule().then(go, go);
    } else {
      go();
    }
  }

  function reloadLeftPreview() {
    var left = document.getElementById('viewTop');
    if (!left) return;
    var cur = left.getAttribute('src') || left.src || '';
    if (!cur || cur === 'about:blank') {
      var u = previewUrlForRepo(window.PatchOrchestrator ? window.PatchOrchestrator.getActiveRepo() : 'DRVBOT') || DEFAULT_PREVIEW_URL;
      loadUrlIntoFrame(left, u);
      return;
    }
    var clean = cur.replace(/([?&])_cb=\d+(&|$)/, function (_, pre, post) { return post ? pre : ''; }).replace(/[?&]$/, '');
    loadUrlIntoFrame(left, clean + (clean.indexOf('?') >= 0 ? '&' : '?') + '_cb=' + Date.now());
  }

  function ensureDualPanesBoot() {
    try {
      var isPort = window.innerHeight > window.innerWidth * 1.05;
      if (typeof state !== 'undefined' && state && typeof makeSplit === 'function' && typeof leafNode === 'function' && typeof renderLayout === 'function') {
        var dir = isPort ? 'c' : 'r';
        var curVis = (typeof visibleKeys === 'function') ? visibleKeys() : [];
        if (curVis.length !== 2 || curVis[0] !== 'top' || curVis[1] !== 'bottom' || !state.layout || state.layout.d !== dir) {
          var split = makeSplit(dir, [leafNode('top'), leafNode('bottom')]);
          split.s = [0.5, 0.5];
          state.layout = split;
          renderLayout();
        }
      }
    } catch (e) {}

    var left = document.getElementById('viewTop');
    var right = document.getElementById('viewBottom');
    var activeRepo = window.PatchOrchestrator ? window.PatchOrchestrator.getActiveRepo() : 'DRVBOT';
    var leftWant = previewUrlForRepo(activeRepo) || DEFAULT_PREVIEW_URL;

    if (left) {
      var lSrc = left.getAttribute('src') || '';
      if (!lSrc || lSrc === 'about:blank') loadUrlIntoFrame(left, leftWant);
    }
    if (right) {
      var rSrc = right.getAttribute('src') || '';
      if (!/^https:\/\/gemini\.google\.com/i.test(rSrc)) loadUrlIntoFrame(right, GEMINI_URL);
    }
  }

  function setDrawer(open) {
    drawerOpen = !!open;
    if (ui.drawer) ui.drawer.classList.toggle('open', drawerOpen);
    if (drawerOpen && ui.logBody) ui.logBody.scrollTop = ui.logBody.scrollHeight;
  }

  function populateRepoDropdown() {
    if (!ui.repoSel) return;
    var active = window.PatchOrchestrator ? window.PatchOrchestrator.getActiveRepo() : 'DRVBOT';
    var list = repos.length ? repos : Object.keys(KNOWN_URLS).map(function (k) { return { id: '888znq/' + k, name: k, url: KNOWN_URLS[k] }; });
    var sig = list.map(function (r) { return r.name; }).join('|');
    if (ui.repoSel.dataset.sig !== sig) {
      ui.repoSel.textContent = '';
      list.forEach(function (r) {
        var o = document.createElement('option');
        o.value = r.name;
        o.textContent = r.name;
        ui.repoSel.appendChild(o);
      });
      ui.repoSel.dataset.sig = sig;
    }
    if (list.some(function (r) { return r.name.toLowerCase() === active.toLowerCase(); })) {
      var match = list.find(function (r) { return r.name.toLowerCase() === active.toLowerCase(); });
      if (match && ui.repoSel.value !== match.name) ui.repoSel.value = match.name;
    }
  }

  function paintModeBtn() {
    if (!ui.modeBtn || !window.DevHubClient) return;
    var isHub = window.DevHubClient.isHubReady();
    ui.modeBtn.textContent = isHub ? 'MODE: HUB' : 'MODE: GH';
    ui.modeBtn.classList.toggle('mode-hub', isHub);
  }

  function paintVoiceButtons(vState, isMuted) {
    if (!ui.micBtn) return;
    var st = vState || (window.ExtGeminiLive && window.ExtGeminiLive.getState ? window.ExtGeminiLive.getState() : 'idle');
    var muted = (typeof isMuted === 'boolean') ? isMuted : (window.ExtGeminiLive && window.ExtGeminiLive.isMuted ? window.ExtGeminiLive.isMuted() : false);
    var active = st !== 'idle';

    ui.micBtn.classList.remove('is-live', 'is-muted', 'is-connecting');
    if (st === 'connecting') {
      ui.micBtn.classList.add('is-connecting');
      ui.micBtn.textContent = 'MIC...';
    } else if (active) {
      if (muted) {
        ui.micBtn.classList.add('is-muted');
        ui.micBtn.textContent = 'PAUSED';
      } else {
        ui.micBtn.classList.add('is-live');
        ui.micBtn.textContent = st === 'speaking' ? 'SPEAK' : 'LIVE';
      }
    } else {
      ui.micBtn.textContent = 'MIC';
    }
    if (ui.endBtn) ui.endBtn.classList.toggle('show', active);
  }

  function renderState(s) {
    if (!ui.statusPill || !s) return;
    ui.statusPill.setAttribute('data-state', s.state);
    var badgeTxt = s.state === 'RETRYING'
      ? ('RETRY ' + s.retryCount + '/' + s.maxRetries)
      : (s.state === 'HALTED_NEEDS_USER' ? 'HALTED' : (s.state === 'WEB_THINKING' ? 'THINKING' : (s.state === 'VOICE_LIVE' ? 'VOICE' : s.state)));
    ui.badge.textContent = badgeTxt;
    ui.statusText.textContent = s.statusText;
    ui.progressFill.style.width = Math.max(0, Math.min(100, s.progressPct || 0)) + '%';

    ui.reaskBarBtn.classList.toggle('show', !!s.showReask);
    ui.reaskDrawerBtn.style.display = s.showReask ? '' : 'none';
    ui.rollbackBtn.disabled = !s.rollbackCount;
    ui.rollbackBtn.textContent = s.rollbackCount ? ('ROLLBACK (' + s.rollbackCount + ')') : 'ROLLBACK';
    ui.payloadBtn.classList.toggle('is-busy', s.state === 'WEB_THINKING' || s.state === 'PATCHING' || s.state === 'RETRYING');
    if (ui.logsBtn) ui.logsBtn.classList.toggle('has-err', s.state === 'HALTED_NEEDS_USER');

    populateRepoDropdown();

    if (ui.logBody) {
      ui.logBody.textContent = '';
      var frag = document.createDocumentFragment();
      for (var i = 0; i < s.logs.length; i++) {
        frag.appendChild(el('div', '', 'cmd-log-line lvl-' + s.logs[i].level, s.logs[i].text));
      }
      ui.logBody.appendChild(frag);
      if (drawerOpen) ui.logBody.scrollTop = ui.logBody.scrollHeight;
    }

    if (s.state === 'HALTED_NEEDS_USER' && !drawerOpen) setDrawer(true);
  }

  function buildConfigModal() {
    var modal = el('div', 'cmd-cfg-modal');
    var card = el('div', 'cmd-cfg-card');
    card.appendChild(el('div', '', '', 'DEV_HUB CONFIG'));

    var lUrl = el('label', '', '', 'DEV_HUB Web App /exec URL');
    var iUrl = el('input', 'cmd-cfg-url'); iUrl.type = 'url'; iUrl.placeholder = 'https://script.google.com/macros/s/.../exec';
    lUrl.appendChild(iUrl);

    var lKey = el('label', '', '', 'HUB_API_KEY (optional)');
    var iKey = el('input', 'cmd-cfg-key'); iKey.type = 'password';
    lKey.appendChild(iKey);

    var lMode = el('label', '', '', 'Patch Transport');
    var sMode = el('select', 'cmd-cfg-mode');
    sMode.innerHTML = '<option value="hub">DEV_HUB Synchronous Webhook</option><option value="gh">Direct GitHub API (Fallback)</option>';
    lMode.appendChild(sMode);

    var row = el('div', '', 'cfg-row');
    var bSave = el('button', '', 'save', 'SAVE & SYNC'); bSave.type = 'button';
    var bClose = el('button', '', '', 'CLOSE'); bClose.type = 'button';
    row.appendChild(bSave);
    row.appendChild(bClose);

    card.appendChild(lUrl);
    card.appendChild(lKey);
    card.appendChild(lMode);
    card.appendChild(row);
    modal.appendChild(card);
    document.body.appendChild(modal);

    bSave.addEventListener('click', function () {
      window.DevHubClient.setConfig({ url: iUrl.value, apiKey: iKey.value, mode: sMode.value });
      paintModeBtn();
      refreshRepoList();
      modal.classList.remove('open');
      if (window.PatchOrchestrator) window.PatchOrchestrator.addLog('OK', 'Saved DEV_HUB config (mode=' + sMode.value + ')');
    });
    bClose.addEventListener('click', function () { modal.classList.remove('open'); });
    modal.addEventListener('click', function (ev) { if (ev.target === modal) modal.classList.remove('open'); });

    return function openCfg() {
      var c = window.DevHubClient.getConfig();
      iUrl.value = c.url;
      iKey.value = c.apiKey;
      sMode.value = c.mode;
      modal.classList.add('open');
    };
  }

  async function refreshRepoList() {
    if (!window.DevHubClient) return;
    var res = await window.DevHubClient.fetchRepos();
    if (res && Array.isArray(res.repos) && res.repos.length) {
      repos = res.repos;
      populateRepoDropdown();
      if (window.PatchOrchestrator) {
        window.PatchOrchestrator.addLog('INFO', 'Loaded ' + repos.length + ' repos (' + res.source + ')');
      }
    }
  }

  function mountHud() {
    var frame = document.getElementById('frame');
    if (!frame || document.getElementById('cmd-dock')) return;

    var openCfg = buildConfigModal();

    /* Collapsible Bottom Drawer (hidden by default; holds all secondary controls) */
    ui.drawer = el('div', 'cmd-log-drawer');
    var act = el('div', 'cmd-log-actions');
    ui.rollbackBtn    = el('button', 'cmd-btn-rollback', 'btn-rollback', 'ROLLBACK'); ui.rollbackBtn.type = 'button';
    var retryBtn      = el('button', 'cmd-btn-retry', 'btn-retry', 'RETRY'); retryBtn.type = 'button';
    ui.reaskDrawerBtn = el('button', 'cmd-btn-reask-drawer', 'btn-reask', 'RE-ASK'); ui.reaskDrawerBtn.type = 'button';
    var reloadBtn     = el('button', 'cmd-btn-reload', '', 'RELOAD LEFT'); reloadBtn.type = 'button';
    var syncBtn       = el('button', 'cmd-btn-sync', '', 'SYNC'); syncBtn.type = 'button';
    ui.modeBtn        = el('button', 'cmd-btn-mode', '', 'MODE: HUB'); ui.modeBtn.type = 'button';
    var cfgBtn        = el('button', 'cmd-btn-cfg', '', 'CFG'); cfgBtn.type = 'button';
    var legacyBtn     = el('button', 'cmd-btn-legacy', '', 'LEGACY UI'); legacyBtn.type = 'button';
    var copyBtn       = el('button', 'cmd-btn-copy', '', 'COPY'); copyBtn.type = 'button';
    var clearBtn      = el('button', 'cmd-btn-clear', '', 'CLEAR'); clearBtn.type = 'button';
    var closeBtn      = el('button', 'cmd-btn-close-drawer', '', '\u2715'); closeBtn.type = 'button';

    [ui.rollbackBtn, retryBtn, ui.reaskDrawerBtn, reloadBtn, syncBtn, ui.modeBtn, cfgBtn, legacyBtn, el('div', '', 'cmd-log-spacer'), copyBtn, clearBtn, closeBtn]
      .forEach(function (n) { act.appendChild(n); });

    ui.logBody = el('div', 'cmd-log-body');
    ui.drawer.appendChild(act);
    ui.drawer.appendChild(ui.logBody);
    document.body.appendChild(ui.drawer);

    /* Single Clean Bottom Bar (38px) â€” ZERO top bars */
    var dock = el('div', 'cmd-dock');
    ui.repoSel = el('select', 'cmd-repo-select');
    ui.repoSel.title = 'Select target repository (switches left preview + sends 1st prompt to Gemini)';
    ui.repoSel.setAttribute('aria-label', 'Target Repository');

    ui.statusPill = el('div', 'cmd-status-pill');
    ui.statusPill.setAttribute('data-state', 'IDLE');
    ui.statusPill.title = 'Tap to toggle Live Logs, Rollback & Settings';
    ui.progressFill = el('div', 'cmd-progress-fill');
    ui.badge = el('span', 'cmd-state-badge', '', 'IDLE');
    ui.statusText = el('span', 'cmd-status-text', '', 'Ready - click Gemini box to speak');
    ui.statusPill.appendChild(ui.progressFill);
    ui.statusPill.appendChild(ui.badge);
    ui.statusPill.appendChild(ui.statusText);

    ui.reaskBarBtn = el('button', 'cmd-btn-reask-bar', '', 'RE-ASK'); ui.reaskBarBtn.type = 'button';
    ui.micBtn      = el('button', 'cmd-btn-mic', '', 'MIC'); ui.micBtn.type = 'button';
    ui.modeToggleBtn = el('button', 'cmd-btn-mode-toggle', '', '\u270E'); ui.modeToggleBtn.type = 'button';
    ui.payloadBtn  = el('button', 'cmd-btn-payload', '', 'PAYLOAD'); ui.payloadBtn.type = 'button';
    ui.logsBtn     = el('button', 'cmd-btn-logs', '', 'LOGS'); ui.logsBtn.type = 'button'; ui.logsBtn.title = 'Toggle Live Logs, Rollback & Settings';
    ui.endBtn      = el('button', 'cmd-btn-end', '', '\u2715'); ui.endBtn.type = 'button';
    ui.endBtn.title = 'End Voice Live session';

    [ui.repoSel, ui.modeToggleBtn, ui.payloadBtn, ui.statusPill, ui.logsBtn].forEach(function (n) { dock.appendChild(n); });
    frame.appendChild(dock);

    document.body.classList.add('cmd-hud-ready');

    /* Clean noise-free mode ON by default; Legacy UI toggle inside drawer */
    function applyLegacyUi(showLegacy) {
      document.body.classList.toggle('cmd-clean-ui', !showLegacy);
      legacyBtn.classList.toggle('legacy-on', !!showLegacy);
      try { localStorage.setItem(LS_LEGACY_UI, showLegacy ? '1' : '0'); } catch (e) {}
      setTimeout(function () { try { window.dispatchEvent(new Event('resize')); } catch (e2) {} }, 25);
    }
    var wantLegacy = false;
    try { wantLegacy = localStorage.getItem(LS_LEGACY_UI) === '1'; } catch (e0) {}
    applyLegacyUi(wantLegacy);

    /* Wire Events */
    ui.repoSel.addEventListener('change', function () {
      var repoName = ui.repoSel.value;
      if (!repoName) return;
      if (window.PatchOrchestrator) window.PatchOrchestrator.selectRepo(repoName, { prime: true, switchPane: true });
    });

    window.addEventListener('extos-cmd-repo-selected', function (ev) {
      var d = ev && ev.detail;
      if (!d || d.switchPane === false) return;
      var url = previewUrlForRepo(d.repo);
      var left = document.getElementById('viewTop');
      if (url && left) {
        loadUrlIntoFrame(left, url);
        if (window.PatchOrchestrator) window.PatchOrchestrator.addLog('INFO', 'Left pane -> ' + url);
      }
    });

    window.addEventListener('extos-cmd-patch-verified', function (ev) {
      var repo = ev && ev.detail ? ev.detail.repo : '';
      var url = previewUrlForRepo(repo);
      if (!url) return;
      var delayMs = /github\.io/i.test(url) ? 22000 : 35000;
      if (window.PatchOrchestrator) {
        window.PatchOrchestrator.addLog('INFO', 'Auto-reloading left preview in ' + Math.round(delayMs / 1000) + 's for ' + repo);
      }
      setTimeout(reloadLeftPreview, delayMs);
    });

    ui.statusPill.addEventListener('click', function () { setDrawer(!drawerOpen); });
    ui.logsBtn.addEventListener('click', function () { setDrawer(!drawerOpen); });
    closeBtn.addEventListener('click', function () { setDrawer(false); });
    legacyBtn.addEventListener('click', function () { applyLegacyUi(document.body.classList.contains('cmd-clean-ui')); });
    cfgBtn.addEventListener('click', openCfg);
    reloadBtn.addEventListener('click', reloadLeftPreview);

    ui.modeBtn.addEventListener('click', function () {
      var c = window.DevHubClient.getConfig();
      if (c.mode === 'gh' && !c.url) { openCfg(); return; }
      window.DevHubClient.setConfig({ mode: c.mode === 'hub' ? 'gh' : 'hub' });
      paintModeBtn();
    });

    ui.reaskBarBtn.addEventListener('click', function () { window.PatchOrchestrator.reaskAsPatch(); });
    ui.reaskDrawerBtn.addEventListener('click', function () { window.PatchOrchestrator.reaskAsPatch(); });
    ui.rollbackBtn.addEventListener('click', function () { window.PatchOrchestrator.rollbackLast(); });
    retryBtn.addEventListener('click', function () { window.PatchOrchestrator.retryNow(); });
    clearBtn.addEventListener('click', function () { window.PatchOrchestrator.clearLogs(); });

    syncBtn.addEventListener('click', async function () {
      var r = window.PatchOrchestrator.getActiveRepo();
      window.PatchOrchestrator.addLog('INFO', 'Syncing ' + r + '...');
      var out = await window.DevHubClient.syncRepo(r);
      window.PatchOrchestrator.addLog(out.ok ? 'OK' : 'ERR', 'Sync ' + r + ': ' + (out.ok ? ('HEAD ' + (out.sha || 'OK')) : out.error));
    });

    copyBtn.addEventListener('click', function () {
      var text = (window.PatchOrchestrator.getState().logs || []).map(function (x) { return x.text; }).join('\n');
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).catch(function () {});
      copyBtn.textContent = 'COPIED';
      setTimeout(function () { copyBtn.textContent = 'COPY'; }, 1200);
    });

    ui.micBtn.addEventListener('click', function (ev) {
      if (!window.ExtGeminiLive) return;
      if (ev.shiftKey) { window.ExtGeminiLive.updateKey(); return; }
      var st = window.ExtGeminiLive.getState();
      if (st === 'idle') {
        window.ExtGeminiLive.ensureStarted('888znq/' + window.PatchOrchestrator.getActiveRepo());
      } else if (window.ExtGeminiLive.isMuted && window.ExtGeminiLive.isMuted()) {
        window.ExtGeminiLive.resumeMic();
      } else if (window.ExtGeminiLive.pauseMic) {
        window.ExtGeminiLive.pauseMic();
      }
      paintVoiceButtons();
    });

    ui.modeToggleBtn.addEventListener('click', function () { if (window.PatchOrchestrator && window.PatchOrchestrator.toggleInputMode) window.PatchOrchestrator.toggleInputMode(); });
    ui.repoSel.addEventListener('pointerdown', function () { ui.repoSel.dataset.prev = ui.repoSel.value; });
    ui.repoSel.addEventListener('click', function () { if (ui.repoSel.dataset.prev && ui.repoSel.value === ui.repoSel.dataset.prev && window.PatchOrchestrator) window.PatchOrchestrator.selectRepo(ui.repoSel.value, { prime: true, switchPane: true }); });
    ui.payloadBtn.addEventListener('click', function () {
      if (window.PatchOrchestrator) window.PatchOrchestrator.executePayload('');
    });

    ui.endBtn.addEventListener('click', function () {
      if (window.ExtGeminiLive) window.ExtGeminiLive.stop('Voice Live ended');
      paintVoiceButtons('idle', false);
    });

    window.addEventListener('extos-voice-state', function (ev) {
      var st = ev && ev.detail ? ev.detail.state : 'idle';
      paintVoiceButtons(st);
    });

    if (window.PatchOrchestrator) window.PatchOrchestrator.subscribe(renderState);

    paintModeBtn();
    paintVoiceButtons();
    populateRepoDropdown();
    refreshRepoList();

    /* Always boot into clean 2-pane split: Left = DRVBOT (or active repo), Right = Gemini */
    setTimeout(ensureDualPanesBoot, 250);
    setTimeout(function () {
      if (window.PatchOrchestrator) window.PatchOrchestrator.pingGeminiPanes();
      try { window.dispatchEvent(new Event('resize')); } catch (e) {}
    }, 900);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountHud);
  else mountHud();
})();