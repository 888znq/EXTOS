/* EXTOS_CMD_CENTER_V4 - 50/50 Split + Bottom Bar: [Repo] [Prompt Input] [Pencil/Mic] [PAYLOAD] [LOGS] */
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
  var hcPopOpen = false;
  var repos = [];
  var ui = {};

  /* BARE_METAL_TELEMETRY_PILL_V1 */
  function injectTelemetryStyles() {
    if (document.getElementById('cmd-hc-style')) return;
    var st = document.createElement('style');
    st.id = 'cmd-hc-style';
    st.textContent =
      '#cmd-hc-pill{display:inline-flex;align-items:center;gap:5px;height:24px;padding:0 7px;' +
      'background:#000432;color:#ffffff;border:1px solid rgba(255,255,255,0.32);border-radius:6px;' +
      'font:700 10px ui-monospace,Menlo,Consolas,monospace;letter-spacing:0.2px;cursor:pointer;' +
      'white-space:nowrap;flex-shrink:0;outline:none;line-height:1;}' +
      '#cmd-hc-pill:hover{border-color:#00ff88;}' +
      '#cmd-hc-dot{width:6px;height:6px;border-radius:50%;background:#facc15;flex-shrink:0;}' +
      '#cmd-hc-dot.ok{background:#00ff88;box-shadow:0 0 6px rgba(0,255,136,0.7);}' +
      '#cmd-hc-dot.err{background:#ff4d6d;box-shadow:0 0 6px rgba(255,77,109,0.7);}' +
      '#cmd-hc-popover{position:fixed;right:10px;bottom:44px;width:440px;max-width:calc(100vw - 20px);' +
      'background:#000432;color:#ffffff;border:1px solid rgba(255,255,255,0.38);border-radius:8px;' +
      'box-shadow:0 10px 28px rgba(0,0,0,0.75);z-index:2147483000;display:none;overflow:hidden;' +
      'font:11px ui-monospace,Menlo,Consolas,monospace;}' +
      '#cmd-hc-popover.open{display:block;}' +
      '#cmd-hc-pop-head{display:flex;align-items:center;justify-content:space-between;gap:8px;' +
      'padding:6px 10px;border-bottom:1px solid rgba(255,255,255,0.18);font-weight:700;font-size:10px;}' +
      '#cmd-hc-pop-meta{color:#38bdf8;font-weight:600;}' +
      '#cmd-hc-pop-close{background:transparent;color:#ffffff;border:1px solid rgba(255,255,255,0.28);' +
      'border-radius:4px;padding:1px 6px;cursor:pointer;font:700 10px ui-monospace,monospace;}' +
      '#cmd-hc-pop-body{max-height:240px;overflow:auto;padding:6px 8px;}' +
      '#cmd-hc-table{width:100%;border-collapse:collapse;font-size:10px;}' +
      '#cmd-hc-table th,#cmd-hc-table td{padding:3px 5px;text-align:left;border-bottom:1px solid rgba(255,255,255,0.1);white-space:nowrap;}' +
      '#cmd-hc-table th{color:#7c8bb5;font-weight:700;}' +
      '#cmd-hc-table td.fast{color:#00ff88;font-weight:700;}' +
      '#cmd-hc-empty{padding:10px 4px;color:#7c8bb5;text-align:center;}';
    document.head.appendChild(st);
  }

  function setHcPopover(open) {
    hcPopOpen = !!open;
    if (ui.hcPopover) ui.hcPopover.classList.toggle('open', hcPopOpen);
    if (hcPopOpen) renderHotCacheTelemetry();
  }

  function renderHotCacheTelemetry(snap) {
    if (!ui.hcPill || !ui.hcDot || !ui.hcLabel) return;
    var hc = window.HotCache;
    var status = snap || (hc && typeof hc.getStatus === 'function' ? hc.getStatus() : null);
    var list = (hc && typeof hc.getMetrics === 'function') ? hc.getMetrics() : (status && status.metrics ? status.metrics : []);
    var last = list.length ? list[list.length - 1] : (status ? status.lastMetric : null);

    var sse = status ? status.sseState : 'idle';
    ui.hcDot.classList.remove('ok', 'err');
    if (sse === 'online' || (last && last.t_gql_commit >= 0 && sse !== 'error')) {
      ui.hcDot.classList.add('ok');
    } else if (sse === 'error') {
      ui.hcDot.classList.add('err');
    }

    if (last) {
      ui.hcLabel.textContent = Math.round(last.t_l1_read || 0) + 'ms / ' + Math.round(last.t_gql_commit || 0) + 'ms';
      ui.hcPill.title = 'HotCache (' + sse + ') | Last: ' + last.repo + ' @ ' + (last.commit || '') +
        ' | L1=' + last.t_l1_read + 'ms guard=' + last.t_guard + 'ms gql=' + last.t_gql_commit + 'ms total=' + last.t_total + 'ms';
    } else {
      ui.hcLabel.textContent = '0ms / --';
      ui.hcPill.title = 'HotCache (' + sse + ') | Click for last 10 patch metrics';
    }

    if (!hcPopOpen || !ui.hcPopBody) return;
    if (ui.hcPopMeta) {
      var pInfo = '';
      if (window.UniversalRepo && typeof window.UniversalRepo.getPrefixStats === 'function') {
        var ps = window.UniversalRepo.getPrefixStats();
        if (ps && ps.frozen) pInfo = ' | \u2744+' + ps.overlayCount + ' hits:' + ps.hits;
      }
      ui.hcPopMeta.textContent = 'SSE:' + String(sse).toUpperCase() + pInfo;
    }

    ui.hcPopBody.textContent = '';
    var recent = list.slice(-10).reverse();
    if (!recent.length) {
      ui.hcPopBody.appendChild(el('div', 'cmd-hc-empty', '', 'No HotCache commits yet (L1 RAM active)'));
      return;
    }

    var tbl = el('table', 'cmd-hc-table');
    var thead = document.createElement('thead');
    var hr = document.createElement('tr');
    ['REPO', 'SHA', 'L1', 'GRD', 'GQL', 'TOT', 'MODE'].forEach(function (h) {
      hr.appendChild(el('th', '', '', h));
    });
    thead.appendChild(hr);
    tbl.appendChild(thead);

    var tbody = document.createElement('tbody');
    recent.forEach(function (m) {
      var tr = document.createElement('tr');
      tr.appendChild(el('td', '', '', String(m.repo || '').slice(0, 12)));
      tr.appendChild(el('td', '', '', String(m.commit || '--').slice(0, 7)));
      tr.appendChild(el('td', '', 'fast', Math.round(m.t_l1_read || 0) + 'ms'));
      tr.appendChild(el('td', '', '', Math.round(m.t_guard || 0) + 'ms'));
      tr.appendChild(el('td', '', (m.t_gql_commit <= 500 ? 'fast' : ''), Math.round(m.t_gql_commit || 0) + 'ms'));
      tr.appendChild(el('td', '', '', Math.round(m.t_total || 0) + 'ms'));
      tr.appendChild(el('td', '', '', String(m.mode || '').slice(0, 10)));
      tbody.appendChild(tr);
    });
    tbl.appendChild(tbody);
    ui.hcPopBody.appendChild(tbl);
  }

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
    if (/-apk$/i.test(nm)) return 'https://github.com/888znq/' + nm + '/releases/tag/latest';
    return KNOWN_URLS[up] || '';
  }

  function loadUrlIntoFrame(frameEl, url) {
    if (!frameEl || !url) return;
    var go = function () { try { frameEl.src = url; } catch (e) {} };
    if (typeof installFrameRule === 'function') installFrameRule().then(go, go);
    else go();
  }

  function reloadLeftPreview() {
    var left = document.getElementById('viewTop');
    if (!left) return;
    var cur = left.getAttribute('src') || left.src || '';
    var targetUrl = previewUrlForRepo(window.PatchOrchestrator ? window.PatchOrchestrator.getActiveRepo() : 'DRVBOT') || DEFAULT_PREVIEW_URL;
    if (!cur || cur === 'about:blank') { loadUrlIntoFrame(left, targetUrl); return; }
    var clean = cur.replace(/([?&])_cb=\d+(&|$)/, function (_, pre, post) { return post ? pre : ''; }).replace(/[?&]$/, '');
    loadUrlIntoFrame(left, clean + (clean.indexOf('?') >= 0 ? '&' : '?') + '_cb=' + Date.now());
  }

  function ensureFiftyFiftySplit() {
    try {
      var isPort = window.innerHeight > window.innerWidth * 1.05;
      if (typeof state !== 'undefined' && state && typeof makeSplit === 'function' && typeof leafNode === 'function' && typeof renderLayout === 'function') {
        var dir = isPort ? 'c' : 'r';
        var split = makeSplit(dir, [leafNode('top'), leafNode('bottom')]);
        split.s = [0.5, 0.5];
        state.layout = split;
        renderLayout();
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
    var match = list.find(function (r) { return r.name.toLowerCase() === active.toLowerCase(); });
    if (match && ui.repoSel.value !== match.name) ui.repoSel.value = match.name;
  }

  function paintModeToggle(mode) {
    if (!ui.modeToggleBtn) return;
    var isVoice = mode === 'voice';
    ui.modeToggleBtn.classList.toggle('is-voice', isVoice);
    ui.modeToggleBtn.textContent = isVoice ? '\uD83C\uDFA4' : '\u270E';
    ui.modeToggleBtn.title = isVoice
      ? 'Voice mode (mic) - click for Write mode (pencil)'
      : 'Write mode (pencil) - click for Voice mode (mic)';
    if (ui.promptInput) {
      ui.promptInput.placeholder = isVoice
        ? 'Voice drafting active... speak or edit prompt'
        : 'Write prompt... (Enter or PAYLOAD to send)';
    }
  }

  var STAGES = ['PULL', 'AI', 'CHECK', 'COMMIT', 'BUILD', 'LIVE'];

  function paintStages(s) {
    var at = STAGES.indexOf(s.stage);
    var halted = s.state === 'HALTED_NEEDS_USER', retry = s.state === 'RETRYING';
    var finished = s.state === 'VERIFIED' || (s.state === 'IDLE' && !!s.pulledRepo);
    ui.stageBar.textContent = '';
    STAGES.forEach(function (name, i) {
      var cls = i < at ? 'done' : i > at ? '' : halted ? 'bad' : retry ? 'warn' : finished ? 'done' : 'now';
      ui.stageBar.appendChild(el('span', '', cls, (i ? '> ' : '') + name));
    });
    var note = halted ? s.statusText : retry ? 'RETRY ' + s.retryCount + '/' + s.maxRetries : s.outcome;
    if (note) ui.stageBar.appendChild(el('span', '', halted ? 'bad' : retry ? 'warn' : 'done', note));
  }

  function renderState(s) {
    if (!ui.dock || !s) return;
    paintStages(s);
    ui.dock.setAttribute('data-state', s.state);
    ui.progressFill.style.width = Math.max(0, Math.min(100, s.progressPct || 0)) + '%';

    paintModeToggle(s.inputMode || 'write');
    ui.reaskBtn.classList.toggle('show', !!s.showReask);
    ui.rollbackBtn.disabled = !s.rollbackCount;
    ui.rollbackBtn.textContent = s.rollbackCount ? ('ROLLBACK (' + s.rollbackCount + ')') : 'ROLLBACK';
    ui.payloadBtn.classList.toggle('is-busy', s.state === 'WEB_THINKING' || s.state === 'PATCHING' || s.state === 'RETRYING');
    ui.logsBtn.classList.toggle('has-err', s.state === 'HALTED_NEEDS_USER');
    ui.logsBtn.textContent = s.state === 'RETRYING' ? ('RETRY ' + s.retryCount + '/' + s.maxRetries) : s.state === 'HALTED_NEEDS_USER' ? 'HALTED' : s.state === 'BUILDING' ? 'BUILD' : s.state === 'VERIFIED' ? 'LIVE' : 'LOGS';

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
    var iUrl = el('input', 'cmd-cfg-url'); iUrl.type = 'url';
    lUrl.appendChild(iUrl);

    var lKey = el('label', '', '', 'HUB_API_KEY (optional)');
    var iKey = el('input', 'cmd-cfg-key'); iKey.type = 'password';
    lKey.appendChild(iKey);

    var row = el('div', '', 'cfg-row');
    var bSave = el('button', '', 'save', 'SAVE'); bSave.type = 'button';
    var bClose = el('button', '', '', 'CLOSE'); bClose.type = 'button';
    row.appendChild(bSave);
    row.appendChild(bClose);

    card.appendChild(lUrl);
    card.appendChild(lKey);
    card.appendChild(row);
    modal.appendChild(card);
    document.body.appendChild(modal);

    bSave.addEventListener('click', function () {
      window.DevHubClient.setConfig({ url: iUrl.value, apiKey: iKey.value, mode: 'hub' });
      refreshRepoList();
      modal.classList.remove('open');
    });
    bClose.addEventListener('click', function () { modal.classList.remove('open'); });
    modal.addEventListener('click', function (ev) { if (ev.target === modal) modal.classList.remove('open'); });

    return function openCfg() {
      var c = window.DevHubClient.getConfig();
      iUrl.value = c.url;
      iKey.value = c.apiKey;
      modal.classList.add('open');
    };
  }

  async function refreshRepoList() {
    if (!window.DevHubClient) return;
    var res = await window.DevHubClient.fetchRepos();
    if (res && Array.isArray(res.repos) && res.repos.length) {
      repos = res.repos;
      populateRepoDropdown();
    }
  }

  function mountHud() {
    var frame = document.getElementById('frame');
    if (!frame || document.getElementById('cmd-dock')) return;

    var openCfg = buildConfigModal();

    /* Collapsible Log Drawer */
    ui.drawer = el('div', 'cmd-log-drawer');
    var act = el('div', 'cmd-log-actions');
    ui.rollbackBtn = el('button', 'cmd-btn-rollback', 'btn-rollback', 'ROLLBACK'); ui.rollbackBtn.type = 'button';
    var retryBtn   = el('button', 'cmd-btn-retry', 'btn-retry', 'RETRY'); retryBtn.type = 'button';
    ui.reaskBtn    = el('button', 'cmd-btn-reask', 'btn-reask', 'RE-ASK'); ui.reaskBtn.type = 'button';
    var reloadBtn  = el('button', 'cmd-btn-reload', '', 'RELOAD LEFT'); reloadBtn.type = 'button';
    var cfgBtn     = el('button', 'cmd-btn-cfg', '', 'CFG'); cfgBtn.type = 'button';
    var legacyBtn  = el('button', 'cmd-btn-legacy', '', 'LEGACY UI'); legacyBtn.type = 'button';
    var copyBtn    = el('button', 'cmd-btn-copy', '', 'COPY'); copyBtn.type = 'button';
    var clearBtn   = el('button', 'cmd-btn-clear', '', 'CLEAR'); clearBtn.type = 'button';
    var closeBtn   = el('button', 'cmd-btn-close-drawer', '', '\u2715'); closeBtn.type = 'button';

    [ui.rollbackBtn, retryBtn, ui.reaskBtn, reloadBtn, cfgBtn, legacyBtn, el('div', '', 'cmd-log-spacer'), copyBtn, clearBtn, closeBtn]
      .forEach(function (n) { act.appendChild(n); });

    ui.logBody = el('div', 'cmd-log-body');
    ui.drawer.appendChild(act);
    ui.drawer.appendChild(ui.logBody);
    document.body.appendChild(ui.drawer);

    /* Bottom Bar Order: [Repo] [Prompt Input Box] [Pencil/Mic Toggle] [PAYLOAD] [LOGS] */
    ui.dock = el('div', 'cmd-dock');
    ui.dock.setAttribute('data-state', 'IDLE');

    var pTrack = el('div', 'cmd-progress-track');
    ui.progressFill = el('div', 'cmd-progress-fill');
    pTrack.appendChild(ui.progressFill);

    ui.repoSel = el('select', 'cmd-repo-select');
    ui.repoSel.setAttribute('aria-label', 'Target Repository');

    ui.promptInput = el('input', 'cmd-prompt-input');
    ui.promptInput.type = 'text';
    ui.promptInput.autocomplete = 'off';
    ui.promptInput.spellcheck = false;
    ui.promptInput.placeholder = 'Write prompt... (Enter or PAYLOAD to send)';
    ui.promptInput.setAttribute('aria-label', 'Prompt input');

    ui.modeToggleBtn = el('button', 'cmd-btn-mode-toggle', '', '\u270E');
    ui.modeToggleBtn.type = 'button';

    ui.payloadBtn = el('button', 'cmd-btn-payload', '', 'PAYLOAD');
    ui.payloadBtn.type = 'button';

    injectTelemetryStyles();

    ui.hcPill = el('button', 'cmd-hc-pill');
    ui.hcPill.type = 'button';
    ui.hcPill.setAttribute('aria-label', 'HotCache Telemetry');
    ui.hcDot = el('span', 'cmd-hc-dot');
    ui.hcLabel = el('span', 'cmd-hc-label', '', '0ms / --');
    ui.hcPill.appendChild(ui.hcDot);
    ui.hcPill.appendChild(ui.hcLabel);

    ui.hcPopover = el('div', 'cmd-hc-popover');
    var hcHead = el('div', 'cmd-hc-pop-head');
    hcHead.appendChild(el('span', '', '', 'HOTCACHE TELEMETRY (LAST 10)'));
    ui.hcPopMeta = el('span', 'cmd-hc-pop-meta', '', 'SSE:IDLE');
    var hcClose = el('button', 'cmd-hc-pop-close', '', '\u2715');
    hcClose.type = 'button';
    hcHead.appendChild(ui.hcPopMeta);
    hcHead.appendChild(hcClose);
    ui.hcPopBody = el('div', 'cmd-hc-pop-body');
    ui.hcPopover.appendChild(hcHead);
    ui.hcPopover.appendChild(ui.hcPopBody);
    document.body.appendChild(ui.hcPopover);

    ui.hcPill.addEventListener('click', function (ev) {
      ev.stopPropagation();
      setHcPopover(!hcPopOpen);
    });
    hcClose.addEventListener('click', function () { setHcPopover(false); });
    document.addEventListener('click', function (ev) {
      if (!hcPopOpen) return;
      if (ui.hcPopover && !ui.hcPopover.contains(ev.target) && ev.target !== ui.hcPill) {
        setHcPopover(false);
      }
    });

    ui.logsBtn = el('button', 'cmd-btn-logs', '', 'LOGS');
    ui.logsBtn.type = 'button';

    [pTrack, ui.repoSel, ui.promptInput, ui.modeToggleBtn, ui.payloadBtn, ui.hcPill, ui.logsBtn]
      .forEach(function (n) { ui.dock.appendChild(n); });
    ui.stageBar = el('div', 'cmd-stage');
    frame.appendChild(ui.stageBar);
    frame.appendChild(ui.dock);

    document.body.classList.add('cmd-hud-ready');

    function applyLegacyUi(showLegacy) {
      document.body.classList.remove('cmd-clean-ui');
      try { localStorage.setItem(LS_LEGACY_UI, showLegacy ? '1' : '0'); } catch (e) {}
      setTimeout(function () { try { window.dispatchEvent(new Event('resize')); } catch (e2) {} }, 25);
    }
    document.body.classList.remove('cmd-clean-ui'); try { localStorage.removeItem(LS_LEGACY_UI); } catch (e0) {}

    /* Repo Dropdown: changing OR re-selecting the same repo triggers 1st context prompt */
    var selOpen = false;
    var selChanged = false;
    ui.repoSel.addEventListener('change', function () {
      selChanged = true;
      selOpen = false;
      if (window.PatchOrchestrator) window.PatchOrchestrator.selectRepo(ui.repoSel.value, { prime: true, switchPane: true });
    });
    ui.repoSel.addEventListener('click', function () {
      if (!selOpen) {
        selOpen = true;
        selChanged = false;
      } else {
        selOpen = false;
        if (!selChanged && window.PatchOrchestrator) {
          window.PatchOrchestrator.selectRepo(ui.repoSel.value, { prime: true, switchPane: true });
        }
      }
    });
    ui.repoSel.addEventListener('blur', function () { selOpen = false; selChanged = false; });

    /* Prompt Input Box -> keep synced with #dev-instruction & Enter submits PAYLOAD */
    var devBox = document.getElementById('dev-instruction');
    ui.promptInput.addEventListener('input', function () {
      if (devBox && devBox.value !== ui.promptInput.value) devBox.value = ui.promptInput.value;
    });
    ui.promptInput.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' && !ev.shiftKey) {
        ev.preventDefault();
        if (window.PatchOrchestrator) window.PatchOrchestrator.executePayload(ui.promptInput.value);
      }
    });

    ui.modeToggleBtn.addEventListener('click', function () {
      if (window.PatchOrchestrator) window.PatchOrchestrator.toggleInputMode();
    });

    ui.payloadBtn.addEventListener('click', function () {
      if (window.PatchOrchestrator) window.PatchOrchestrator.executePayload(ui.promptInput.value);
    });

    ui.logsBtn.addEventListener('click', function () { setDrawer(!drawerOpen); });
    closeBtn.addEventListener('click', function () { setDrawer(false); });
    legacyBtn.addEventListener('click', function () { applyLegacyUi(document.body.classList.contains('cmd-clean-ui')); });
    cfgBtn.addEventListener('click', openCfg);
    reloadBtn.addEventListener('click', reloadLeftPreview);
    ui.reaskBtn.addEventListener('click', function () { window.PatchOrchestrator.reaskAsPatch(); });
    ui.rollbackBtn.addEventListener('click', function () { window.PatchOrchestrator.rollbackLast(); });
    retryBtn.addEventListener('click', function () { window.PatchOrchestrator.retryNow(); });
    clearBtn.addEventListener('click', function () { window.PatchOrchestrator.clearLogs(); });
    copyBtn.addEventListener('click', function () {
      var text = (window.PatchOrchestrator.getState().logs || []).map(function (x) { return x.text; }).join('\n');
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).catch(function () {});
      copyBtn.textContent = 'COPIED';
      setTimeout(function () { copyBtn.textContent = 'COPY'; }, 1200);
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
      var delayMs = 3000; /* fired only after the deploy is confirmed */
      if (window.PatchOrchestrator) {
        window.PatchOrchestrator.addLog('INFO', 'Left preview auto-refresh in ' + Math.round(delayMs / 1000) + 's (' + repo + ')');
      }
      setTimeout(reloadLeftPreview, delayMs);
    });

    if (window.PatchOrchestrator) window.PatchOrchestrator.subscribe(renderState);
    if (window.HotCache && typeof window.HotCache.subscribe === 'function') {
      window.HotCache.subscribe(renderHotCacheTelemetry);
    } else {
      renderHotCacheTelemetry();
    }
    window.addEventListener('extos-hotcache-update', function (ev) {
      renderHotCacheTelemetry(ev && ev.detail);
    });

    populateRepoDropdown();
    refreshRepoList();
    setTimeout(ensureFiftyFiftySplit, 250);
    setTimeout(function () {
      if (window.PatchOrchestrator) window.PatchOrchestrator.pingGeminiPanes();
      try { window.dispatchEvent(new Event('resize')); } catch (e) {}
    }, 900);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountHud);
  else mountHud();
})();