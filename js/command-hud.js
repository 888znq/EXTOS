/* EXTOS_CMD_CENTER_V1 - High-Contrast Edge-to-Edge Command HUD */
(function () {
  'use strict';

  var LS_ZEN = 'split-view:cmd-zen-chrome';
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

  function setDrawer(open) {
    drawerOpen = !!open;
    if (ui.drawer) ui.drawer.classList.toggle('open', drawerOpen);
    if (ui.chevron) ui.chevron.textContent = drawerOpen ? '\u25BC' : '\u25B2';
    if (drawerOpen && ui.logBody) ui.logBody.scrollTop = ui.logBody.scrollHeight;
  }

  function renderRepos() {
    if (!ui.repoScroll) return;
    var active = window.PatchOrchestrator ? window.PatchOrchestrator.getActiveRepo() : 'EXTOS';
    ui.repoScroll.textContent = '';
    repos.forEach(function (r) {
      var b = el('button', '', 'cmd-repo-pill' + (r.name.toLowerCase() === active.toLowerCase() ? ' active' : ''), r.name);
      b.type = 'button';
      b.title = 'Lock target repo to ' + r.id + ' & auto-prime Gemini Web';
      b.addEventListener('click', function () {
        if (window.PatchOrchestrator) window.PatchOrchestrator.selectRepo(r.name, { prime: true });
      });
      ui.repoScroll.appendChild(b);
    });
  }

  function paintModeBtn() {
    if (!ui.modeBtn || !window.DevHubClient) return;
    var cfg = window.DevHubClient.getConfig();
    var isHub = window.DevHubClient.isHubReady();
    ui.modeBtn.textContent = isHub ? 'HUB' : 'GH';
    ui.modeBtn.className = 'cmd-bar-util ' + (isHub ? 'mode-hub' : 'mode-gh');
    ui.modeBtn.title = isHub
      ? ('Dispatch via DEV_HUB (' + cfg.url.slice(0, 42) + '...) - tap to switch to Direct GH')
      : 'Dispatch via Direct GitHub API - tap to switch to DEV_HUB';
  }

  function paintVoiceButtons(vState, isMuted) {
    if (!ui.micBtn) return;
    var st = vState || (window.ExtGeminiLive && window.ExtGeminiLive.getState ? window.ExtGeminiLive.getState() : 'idle');
    var muted = (typeof isMuted === 'boolean') ? isMuted : (window.ExtGeminiLive && window.ExtGeminiLive.isMuted ? window.ExtGeminiLive.isMuted() : false);

    ui.micBtn.classList.remove('is-live', 'is-muted', 'is-connecting');
    if (st === 'connecting') {
      ui.micBtn.classList.add('is-connecting');
      ui.micBtn.textContent = 'CONNECTING...';
    } else if (st === 'live' || st === 'speaking') {
      if (muted) {
        ui.micBtn.classList.add('is-muted');
        ui.micBtn.textContent = 'MIC PAUSED';
      } else {
        ui.micBtn.classList.add('is-live');
        ui.micBtn.textContent = st === 'speaking' ? 'LIVE (SPEAKING)' : 'MIC / LIVE';
      }
    } else {
      ui.micBtn.textContent = 'MIC / LIVE';
    }
  }

  function renderState(s) {
    if (!ui.strip || !s) return;
    ui.strip.setAttribute('data-state', s.state);
    var label = s.state === 'RETRYING'
      ? ('RETRY ' + s.retryCount + '/' + s.maxRetries)
      : (s.state === 'HALTED_NEEDS_USER' ? 'HALTED' : s.state);
    ui.badge.textContent = label;
    ui.statusText.textContent = '[' + s.activeRepo + '] ' + s.statusText;
    ui.progressFill.style.width = Math.max(0, Math.min(100, s.progressPct || 0)) + '%';

    ui.reaskStripBtn.classList.toggle('show', !!s.showReask);
    ui.reaskDrawerBtn.style.display = s.showReask ? '' : 'none';
    ui.rollbackBtn.disabled = !s.rollbackCount;
    ui.rollbackBtn.textContent = s.rollbackCount ? ('ROLLBACK LAST (' + s.rollbackCount + ')') : 'ROLLBACK LAST';
    ui.payloadBtn.classList.toggle('is-busy', s.state === 'WEB_THINKING' || s.state === 'PATCHING' || s.state === 'RETRYING');
    ui.logsBtn.classList.toggle('has-err', s.state === 'HALTED_NEEDS_USER');

    renderRepos();

    if (ui.logBody) {
      ui.logBody.textContent = '';
      var frag = document.createDocumentFragment();
      for (var i = 0; i < s.logs.length; i++) {
        var row = el('div', '', 'cmd-log-line lvl-' + s.logs[i].level, s.logs[i].text);
        frag.appendChild(row);
      }
      ui.logBody.appendChild(frag);
      if (drawerOpen) ui.logBody.scrollTop = ui.logBody.scrollHeight;
    }

    if (s.state === 'HALTED_NEEDS_USER' && !drawerOpen) setDrawer(true);
  }

  function buildConfigModal() {
    var modal = el('div', 'cmd-cfg-modal');
    var card = el('div', 'cmd-cfg-card');
    card.appendChild(el('div', '', '', 'DEV_HUB COMMAND CENTER CONFIG'));

    var lUrl = el('label', '', '', 'DEV_HUB Web App /exec URL');
    var iUrl = el('input', 'cmd-cfg-url'); iUrl.type = 'url'; iUrl.placeholder = 'https://script.google.com/macros/s/.../exec';
    lUrl.appendChild(iUrl);

    var lKey = el('label', '', '', 'HUB_API_KEY (optional)');
    var iKey = el('input', 'cmd-cfg-key'); iKey.type = 'password'; iKey.placeholder = 'Optional shared secret';
    lKey.appendChild(iKey);

    var lMode = el('label', '', '', 'Default Patch Transport');
    var sMode = el('select', 'cmd-cfg-mode');
    sMode.innerHTML = '<option value="hub">DEV_HUB Synchronous Webhook (CODE_PATCH)</option><option value="gh">Direct GitHub API (Fallback)</option>';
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
      renderRepos();
      if (window.PatchOrchestrator) {
        window.PatchOrchestrator.addLog('INFO', 'Loaded ' + repos.length + ' repos (' + res.source + ')');
      }
    }
  }

  function mountHud() {
    var frame = document.getElementById('frame');
    var panesWrap = document.getElementById('panesWrapper');
    if (!frame || !panesWrap || document.getElementById('cmd-repo-bar')) return;

    var openCfg = buildConfigModal();

    var repoBar = el('div', 'cmd-repo-bar');
    ui.repoScroll = el('div', 'cmd-repo-scroll');
    ui.modeBtn = el('button', 'cmd-btn-mode', 'cmd-bar-util', 'HUB'); ui.modeBtn.type = 'button';
    var zenBtn = el('button', 'cmd-btn-zen', 'cmd-bar-util', 'BARS'); zenBtn.type = 'button';
    zenBtn.title = 'Toggle legacy Chrome tab/address bars';
    var cfgBtn = el('button', 'cmd-btn-cfg', 'cmd-bar-util', 'CFG'); cfgBtn.type = 'button';
    cfgBtn.title = 'Configure DEV_HUB /exec URL & API Key';

    repoBar.appendChild(ui.repoScroll);
    repoBar.appendChild(ui.modeBtn);
    repoBar.appendChild(zenBtn);
    repoBar.appendChild(cfgBtn);

    ui.strip = el('div', 'cmd-state-strip');
    ui.strip.setAttribute('data-state', 'IDLE');
    ui.badge = el('div', 'cmd-state-badge', '', 'IDLE');
    var pWrap = el('div', 'cmd-progress-wrap');
    ui.progressFill = el('div', 'cmd-progress-fill');
    ui.statusText = el('div', 'cmd-status-text', '', 'Ready');
    pWrap.appendChild(ui.progressFill);
    pWrap.appendChild(ui.statusText);
    ui.reaskStripBtn = el('button', 'cmd-btn-reask-strip', '', 'RE-ASK AS PATCH');
    ui.reaskStripBtn.type = 'button';
    ui.chevron = el('button', 'cmd-chevron-btn', '', '\u25B2');
    ui.chevron.type = 'button';
    ui.chevron.title = 'Toggle Live Log Drawer';

    ui.strip.appendChild(ui.badge);
    ui.strip.appendChild(pWrap);
    ui.strip.appendChild(ui.reaskStripBtn);
    ui.strip.appendChild(ui.chevron);

    frame.insertBefore(repoBar, panesWrap);
    frame.insertBefore(ui.strip, panesWrap);

    ui.drawer = el('div', 'cmd-log-drawer');
    var act = el('div', 'cmd-log-actions');
    ui.rollbackBtn = el('button', 'cmd-btn-rollback', 'btn-rollback', 'ROLLBACK LAST'); ui.rollbackBtn.type = 'button';
    var retryBtn   = el('button', 'cmd-btn-retry', 'btn-retry', 'RETRY NOW'); retryBtn.type = 'button';
    ui.reaskDrawerBtn = el('button', 'cmd-btn-reask-drawer', 'btn-reask', 'RE-ASK PATCH'); ui.reaskDrawerBtn.type = 'button';
    var syncBtn    = el('button', 'cmd-btn-sync', '', 'SYNC REPO'); syncBtn.type = 'button';
    var copyBtn    = el('button', 'cmd-btn-copy', '', 'COPY'); copyBtn.type = 'button';
    var clearBtn   = el('button', 'cmd-btn-clear', '', 'CLEAR'); clearBtn.type = 'button';
    var closeBtn   = el('button', 'cmd-btn-close-drawer', '', '\u2715'); closeBtn.type = 'button';

    act.appendChild(ui.rollbackBtn);
    act.appendChild(retryBtn);
    act.appendChild(ui.reaskDrawerBtn);
    act.appendChild(syncBtn);
    act.appendChild(el('div', '', 'cmd-log-spacer'));
    act.appendChild(copyBtn);
    act.appendChild(clearBtn);
    act.appendChild(closeBtn);

    ui.logBody = el('div', 'cmd-log-body');
    ui.drawer.appendChild(act);
    ui.drawer.appendChild(ui.logBody);
    document.body.appendChild(ui.drawer);

    var dock = el('div', 'cmd-dock');
    ui.micBtn     = el('button', 'cmd-btn-mic', '', 'MIC / LIVE'); ui.micBtn.type = 'button';
    ui.payloadBtn = el('button', 'cmd-btn-payload', '', 'PAYLOAD'); ui.payloadBtn.type = 'button';
    ui.logsBtn    = el('button', 'cmd-btn-logs', '', 'LOGS'); ui.logsBtn.type = 'button';
    var endBtn    = el('button', 'cmd-btn-end', '', 'END VOICE'); endBtn.type = 'button';

    dock.appendChild(ui.micBtn);
    dock.appendChild(ui.payloadBtn);
    dock.appendChild(ui.logsBtn);
    dock.appendChild(endBtn);
    frame.appendChild(dock);

    document.body.classList.add('cmd-hud-ready');

    function applyZen(on) {
      document.body.classList.toggle('cmd-zen-chrome', !!on);
      zenBtn.classList.toggle('zen-on', !!on);
      try { localStorage.setItem(LS_ZEN, on ? '1' : '0'); } catch (e) {}
      setTimeout(function () { try { window.dispatchEvent(new Event('resize')); } catch (e2) {} }, 20);
    }
    try { applyZen(localStorage.getItem(LS_ZEN) === '1'); } catch (e0) {}

    zenBtn.addEventListener('click', function () { applyZen(!document.body.classList.contains('cmd-zen-chrome')); });
    cfgBtn.addEventListener('click', openCfg);
    ui.modeBtn.addEventListener('click', function () {
      var c = window.DevHubClient.getConfig();
      if (c.mode === 'gh' && !c.url) { openCfg(); return; }
      window.DevHubClient.setConfig({ mode: c.mode === 'hub' ? 'gh' : 'hub' });
      paintModeBtn();
    });

    pWrap.addEventListener('click', function () { setDrawer(!drawerOpen); });
    ui.chevron.addEventListener('click', function () { setDrawer(!drawerOpen); });
    ui.logsBtn.addEventListener('click', function () { setDrawer(!drawerOpen); });
    closeBtn.addEventListener('click', function () { setDrawer(false); });

    ui.reaskStripBtn.addEventListener('click', function () { window.PatchOrchestrator.reaskAsPatch(); });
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

    ui.payloadBtn.addEventListener('click', function () {
      if (window.PatchOrchestrator) window.PatchOrchestrator.executePayload('');
    });

    endBtn.addEventListener('click', function () {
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
    refreshRepoList();
    setTimeout(function () { try { window.dispatchEvent(new Event('resize')); } catch (e) {} }, 60);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountHud);
  else mountHud();
})();