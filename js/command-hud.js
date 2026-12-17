/* EXTOS_CMD_CENTER_V4 - 50/50 Split + Bottom Bar: [Repo] [Prompt Input] [Pencil/Mic] [PAYLOAD] [LOGS] */
(function () {
  'use strict';

  var GEMINI_URL = 'https://gemini.google.com/app';
  var AI_PROVIDERS = [
    {
      id: 'gemini', label: 'Gemini', url: GEMINI_URL,
      match: /^https:\/\/gemini\.google\.com/i, color: '#60A5FA',
      svg: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c.7 5.2 4.8 9.3 10 10-5.2.7-9.3 4.8-10 10-.7-5.2-4.8-9.3-10-10 5.2-.7 9.3-4.8 10-10z" fill="#60A5FA"/><circle cx="12" cy="12" r="2.2" fill="#E0F2FE"/></svg>'
    },
    {
      id: 'claude', label: 'Claude', url: 'https://claude.ai/new',
      match: /^https:\/\/claude\.ai/i, color: '#E8835C',
      svg: '<svg viewBox="0 0 24 24" fill="none" stroke="#E8835C" stroke-width="2.1" stroke-linecap="round" aria-hidden="true"><path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6L5.6 18.4"/><circle cx="12" cy="12" r="2.5" fill="#E8835C" stroke="none"/></svg>'
    },
    {
      id: 'chatgpt', label: 'ChatGPT', url: 'https://chatgpt.com/',
      match: /^https:\/\/(?:chatgpt\.com|chat\.openai\.com)/i, color: '#10A37F',
      svg: '<svg viewBox="0 0 24 24" fill="none" stroke="#10A37F" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.2a4.3 4.3 0 0 1 4.2 3.2 4.3 4.3 0 0 1 3.7 5.8 4.3 4.3 0 0 1-1.9 6.3 4.3 4.3 0 0 1-6 1.5 4.3 4.3 0 0 1-6-1.5 4.3 4.3 0 0 1-1.9-6.3 4.3 4.3 0 0 1 3.7-5.8A4.3 4.3 0 0 1 12 3.2z"/><polygon points="12,8.4 15.1,10.2 15.1,13.8 12,15.6 8.9,13.8 8.9,10.2" stroke="#34D399" stroke-width="1.5"/></svg>'
    },
    {
      id: 'deepseek', label: 'DeepSeek', url: 'https://chat.deepseek.com/',
      match: /^https:\/\/chat\.deepseek\.com/i, color: '#6085FF',
      svg: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 13.5c0-4.2 3.4-7 8-7 3.8 0 6.5 2 7.5 4.8 1.2-.8 2-1.9 2.3-3.1.4 2.2-.3 4.4-1.8 5.6-1.2 3.2-4.3 5.2-8.2 5.2-4.5 0-7.8-2.3-7.8-5.5z" fill="#6085FF"/><circle cx="9.2" cy="12" r="1.3" fill="#0D1117"/><path d="M6.5 16.5c2 .8 4.5.9 6.8.1" stroke="#0D1117" stroke-width="1.4" stroke-linecap="round"/></svg>'
    },
    {
      id: 'qwen', label: 'Qwen', url: 'https://chat.qwen.ai/',
      match: /^https:\/\/(?:chat\.qwen\.ai|chat\.qwenlm\.ai|tongyi\.aliyun\.com)/i, color: '#A78BFA',
      svg: '<svg viewBox="0 0 24 24" fill="none" stroke="#A78BFA" stroke-width="1.9" stroke-linejoin="round" aria-hidden="true"><polygon points="12,2.5 20,7.2 20,16.8 12,21.5 4,16.8 4,7.2"/><circle cx="12" cy="12" r="3.4" fill="#A78BFA" stroke="none"/><path d="M14.5 14.5L19.5 19.5" stroke="#DDD6FE" stroke-width="2" stroke-linecap="round"/></svg>'
    },
    {
      id: 'kimi', label: 'Kimi', url: 'https://www.kimi.com/',
      match: /^https:\/\/(?:www\.)?(?:kimi\.com|kimi\.ai|kimi\.moonshot\.cn)/i, color: '#38BDF8',
      svg: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15.8 3.6a8.6 8.6 0 1 0 4.6 15.2A7 7 0 0 1 15.8 3.6z" fill="#38BDF8"/><path d="M17.5 5.2l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" fill="#E0F2FE"/></svg>'
    },
    {
      id: 'grok', label: 'Grok', url: 'https://grok.com/',
      match: /^https:\/\/grok\.com/i, color: '#F3F4F6',
      svg: '<svg viewBox="0 0 24 24" fill="none" stroke="#F3F4F6" stroke-width="2.1" stroke-linecap="round" aria-hidden="true"><path d="M16.5 6.4A7.5 7.5 0 1 0 19.4 13"/><path d="M4.5 19.5L19.8 4.2"/></svg>'
    },
    {
      id: 'aistudio', label: 'AI Studio', url: 'https://aistudio.google.com/prompts/new_chat',
      match: /^https:\/\/aistudio\.google\.com/i, color: '#34D399',
      svg: '<svg viewBox="0 0 24 24" fill="none" stroke="#34D399" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.5 6.5L3 12l4.5 5.5M16.5 6.5L21 12l-4.5 5.5"/><path d="M12 7.5c.4 2.4 2.1 4.1 4.5 4.5-2.4.4-4.1 2.1-4.5 4.5-.4-2.4-2.1-4.1-4.5-4.5 2.4-.4 4.1-2.1 4.5-4.5z" fill="#34D399" stroke="none"/></svg>'
    },
    {
      id: 'mistral', label: 'Mistral', url: 'https://chat.mistral.ai/chat',
      match: /^https:\/\/chat\.mistral\.ai/i, color: '#FB923C',
      svg: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="4" height="4" fill="#FDE047"/><rect x="17" y="4" width="4" height="4" fill="#FDE047"/><rect x="3" y="8" width="8" height="4" fill="#FB923C"/><rect x="13" y="8" width="8" height="4" fill="#FB923C"/><rect x="3" y="12" width="18" height="4" fill="#F97316"/><rect x="3" y="16" width="4" height="4" fill="#EA580C"/><rect x="10" y="16" width="4" height="4" fill="#EA580C"/><rect x="17" y="16" width="4" height="4" fill="#EA580C"/></svg>'
    },
    {
      id: 'zai', label: 'Z.ai', url: 'https://chat.z.ai/',
      match: /^https:\/\/(?:chat\.)?z\.ai/i, color: '#22D3EE',
      svg: '<svg viewBox="0 0 24 24" fill="none" stroke="#22D3EE" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 6h14L5 18h14"/></svg>'
    },
    {
      id: 'perplexity', label: 'Perplexity', url: 'https://www.perplexity.ai/',
      match: /^https:\/\/(?:www\.)?perplexity\.ai/i, color: '#2DD4BF',
      svg: '<svg viewBox="0 0 24 24" fill="none" stroke="#2DD4BF" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v18M4.5 9h15v8.5h-15z"/><path d="M7.5 4.5L12 9l4.5-4.5M7.5 19.5L12 15l4.5 4.5"/></svg>'
    },
    {
      id: 'openrouter', label: 'OpenRouter', url: 'https://openrouter.ai/chat',
      match: /^https:\/\/openrouter\.ai/i, color: '#C084FC',
      svg: '<svg viewBox="0 0 24 24" fill="none" stroke="#C084FC" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h6l4-6h6M10 12l4 6h6"/><path d="M17.5 3.5L20 6l-2.5 2.5M17.5 15.5L20 18l-2.5 2.5"/></svg>'
    }
  ];
  var LS_AI_PROVIDER = 'extos:ai-provider-v1';
  var aiMenuOpen = false;
  var repoMenuOpen = false;

  var ICON_PENCIL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>';
  var ICON_MIC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M8 21h8"/></svg>';
  var ICON_PAYLOAD = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 2L11 13"/><polygon points="22,2 15,22 11,13 2,9" fill="currentColor" fill-opacity="0.22"/></svg>';

  var REPO_ICONS = {
    EXTOS:  { color: '#38BDF8', path: '<rect x="3" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5"/>' },
    DRVBOT: { color: '#34D399', path: '<path d="M4 18V6M8 15v-5M12 17V9M16 13V5M20 18v-7"/><path d="M3 19h18"/>' },
    FFTBOT: { color: '#FBBF24', path: '<polygon points="13,2 4,14 11,14 10,22 20,10 13,10"/>' },
    BCK:    { color: '#60A5FA', path: '<path d="M6.5 18h11a4 4 0 0 0 .8-7.9A5.5 5.5 0 0 0 7.7 8.4 4.2 4.2 0 0 0 6.5 18z"/>' },
    CMP:    { color: '#C084FC', path: '<polygon points="12,3 21,8 12,13 3,8"/><path d="M3 12.5l9 5 9-5M3 17l9 5 9-5"/>' },
    FFM:    { color: '#F472B6', path: '<rect x="3" y="5" width="18" height="14" rx="2"/><polygon points="10,9 16,12 10,15" fill="currentColor" stroke="none"/>' },
    MIP:    { color: '#2DD4BF', path: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>' },
    MTG:    { color: '#FB923C', path: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>' },
    OFF:    { color: '#F87171', path: '<path d="M12 3v9M7.2 6.2a7.5 7.5 0 1 0 9.6 0"/>' },
    PTT:    { color: '#A78BFA', path: '<path d="M4.9 19.1a10 10 0 0 1 0-14.2M7.8 16.2a6 6 0 0 1 0-8.4M16.2 7.8a6 6 0 0 1 0 8.4M19.1 4.9a10 10 0 0 1 0 14.2"/><circle cx="12" cy="12" r="2" fill="currentColor"/>' },
    SYN:    { color: '#22D3EE', path: '<path d="M21 12a9 9 0 0 1-15.4 6.4M3 12a9 9 0 0 1 15.4-6.4"/><path d="M18 3v4h-4M6 21v-4h4"/>' },
    SYS:    { color: '#818CF8', path: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>' },
    TNL:    { color: '#F59E0B', path: '<path d="M10 13a5 5 0 0 0 7.1.3l2.6-2.6a5 5 0 0 0-7.1-7.1L11 5.2"/><path d="M14 11a5 5 0 0 0-7.1-.3L4.3 13.3a5 5 0 1 0 7.1 7.1L13 18.8"/>' }
  };

  var REPO_FALLBACK_ICONS = [
    { color: '#38BDF8', path: '<polyline points="4,17 10,11 4,5"/><line x1="12" y1="19" x2="20" y2="19"/>' },
    { color: '#34D399', path: '<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><path d="M6 8.5v7M18 8.5c0 4-3 5-12 5"/>' },
    { color: '#A78BFA', path: '<path d="M12 2l8.5 5v10L12 22l-8.5-5V7L12 2z"/><path d="M12 22V12M20.5 7L12 12 3.5 7"/>' },
    { color: '#FB923C', path: '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>' },
    { color: '#F472B6', path: '<polyline points="8,6 2,12 8,18"/><polyline points="16,6 22,12 16,18"/><line x1="14" y1="4" x2="10" y2="20"/>' },
    { color: '#2DD4BF', path: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a13 13 0 0 1 0 18M12 3a13 13 0 0 0 0 18"/>' },
    { color: '#FBBF24', path: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.7-3.7a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z"/>' },
    { color: '#60A5FA', path: '<path d="M4.5 16.5c-1.5 1.3-2 5-2 5s3.7-.5 5-2c.7-.8.7-2-.1-2.8-.8-.8-2-.8-2.9-.2z"/><path d="M12 15l-3-3a22 22 0 0 1 2-4c2-2.7 5-4 8.5-4.5-.5 3.5-1.8 6.5-4.5 8.5a22 22 0 0 1-3 3z"/>' }
  ];

  function getRepoIconSvg(repoName) {
    var key = String(repoName || '').trim().toUpperCase();
    var spec = REPO_ICONS[key];
    if (!spec && /(?:APK|ANDROID|VANI)/i.test(key)) {
      spec = { color: '#A3E635', path: '<rect x="6" y="2.5" width="12" height="19" rx="2.2"/><line x1="10" y1="18" x2="14" y2="18"/>' };
    }
    if (!spec) {
      var h = 0;
      for (var i = 0; i < key.length; i++) h = ((h * 31) + key.charCodeAt(i)) >>> 0;
      spec = REPO_FALLBACK_ICONS[h % REPO_FALLBACK_ICONS.length];
    }
    return '<svg viewBox="0 0 24 24" fill="none" stroke="' + spec.color + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + spec.path + '</svg>';
  }
  var DEFAULT_PREVIEW_URL = 'https://drvbot-bridge-888znq.onrender.com/';
  var LS_LEGACY_UI = 'split-view:cmd-legacy-ui';
  var LS_SYNCED_REPOS = 'extos:synced-repos-v1';
  var DEFAULT_GH_OWNER = '888znq';
  var GH_TOKEN_RE = /^(?:ghp_|gho_|ghu_|ghs_|github_pat_)[A-Za-z0-9_]{10,}$/;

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
  var repoSyncInFlight = null;
  var lastRepoSyncAt = 0;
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
    var done = false;
    var go = function () {
      if (done) return;
      done = true;
      try { frameEl.removeAttribute('sandbox'); } catch (e0) {}
      try { frameEl.src = url; } catch (e) {}
    };
    if (typeof installFrameRule === 'function') {
      setTimeout(go, 350);
      try { installFrameRule().then(go, go); } catch (e1) { go(); }
    } else {
      go();
    }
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
      var curAi = getActiveAiProvider();
      var isKnownAi = AI_PROVIDERS.some(function (p) { return p.match.test(rSrc); });
      if (!isKnownAi) loadUrlIntoFrame(right, curAi.url);
    }
  }

  function findAiProviderById(id) {
    for (var i = 0; i < AI_PROVIDERS.length; i++) {
      if (AI_PROVIDERS[i].id === id) return AI_PROVIDERS[i];
    }
    return AI_PROVIDERS[0];
  }

  function findAiProviderByUrl(url) {
    var s = String(url || '');
    for (var i = 0; i < AI_PROVIDERS.length; i++) {
      if (AI_PROVIDERS[i].match.test(s)) return AI_PROVIDERS[i];
    }
    return null;
  }

  function isAnyAiUrl(url) {
    return !!(findAiProviderByUrl(url) || (typeof window.__isAiUrl === 'function' && window.__isAiUrl(url)));
  }

  function getActiveAiProvider() {
    var saved = '';
    try { saved = localStorage.getItem(LS_AI_PROVIDER) || ''; } catch (e) {}
    return findAiProviderById(saved || 'gemini');
  }

  function getAiTargetFrame() {
    var visFrames = [];
    var allFrames = document.querySelectorAll('#panesWrapper .pane iframe, iframe.pane-view, #viewBottom, #viewTop');
    for (var vi = 0; vi < allFrames.length; vi++) {
      var pEl = allFrames[vi].closest && allFrames[vi].closest('.pane');
      if (!pEl || !pEl.hidden) visFrames.push(allFrames[vi]);
    }
    try {
      if (window.__aiPaneKey && typeof panes !== 'undefined' && panes && panes[window.__aiPaneKey] && panes[window.__aiPaneKey].view) {
        var kp = panes[window.__aiPaneKey];
        if (!kp.container || !kp.container.hidden) return kp.view;
      }
    } catch (e) {}
    for (var i = 0; i < visFrames.length; i++) {
      var src = visFrames[i].getAttribute('src') || visFrames[i].src || '';
      if (isAnyAiUrl(src)) return visFrames[i];
    }
    for (var j = 0; j < allFrames.length; j++) {
      var src2 = allFrames[j].getAttribute('src') || allFrames[j].src || '';
      if (isAnyAiUrl(src2)) return allFrames[j];
    }
    var vb = document.getElementById('viewBottom');
    if (vb && (!vb.closest || !vb.closest('.pane') || !vb.closest('.pane').hidden)) return vb;
    return visFrames[visFrames.length - 1] || vb || document.getElementById('viewTop');
  }

  var lastMenuToggleAt = 0;

  function ensurePopoverHost(menuEl) {
    if (!menuEl) return;
    var host = document.fullscreenElement || document.webkitFullscreenElement || document.body;
    if (host && menuEl.parentNode !== host) host.appendChild(menuEl);
  }

  function positionPopoverAbove(menuEl, anchorEl, alignRight) {
    if (!menuEl) return;
    var dockH = (ui.dock && ui.dock.getBoundingClientRect().height) || 28;
    var bottomPx = Math.round(dockH + 4);
    var leftPx = 6;
    if (anchorEl) {
      var r = anchorEl.getBoundingClientRect();
      if (r.width > 0 || r.height > 0) {
        bottomPx = Math.max(30, Math.round(window.innerHeight - r.top + 4));
        var menuW = menuEl.offsetWidth || 174;
        leftPx = alignRight ? Math.round(r.right - menuW) : Math.round(r.left);
        leftPx = Math.max(6, Math.min(Math.round(window.innerWidth - menuW - 6), leftPx));
      } else if (alignRight) {
        var fallbackW = menuEl.offsetWidth || 174;
        leftPx = Math.max(6, Math.round(window.innerWidth - fallbackW - 8));
      }
    }
    menuEl.style.bottom = bottomPx + 'px';
    menuEl.style.left = leftPx + 'px';
    menuEl.style.right = 'auto';
  }

  function setRepoMenu(open) {
    repoMenuOpen = !!open;
    if (repoMenuOpen) {
      lastMenuToggleAt = Date.now();
      if (aiMenuOpen) setAiMenu(false);
    }
    if (!ui.repoMenu) return;
    if (repoMenuOpen) {
      ensurePopoverHost(ui.repoMenu);
      ui.repoMenu.classList.add('open');
      positionPopoverAbove(ui.repoMenu, ui.repoBtn || ui.repoWrap, false);
    } else {
      ui.repoMenu.classList.remove('open');
    }
  }

  function setAiMenu(open) {
    aiMenuOpen = !!open;
    if (aiMenuOpen) {
      lastMenuToggleAt = Date.now();
      if (repoMenuOpen) setRepoMenu(false);
    }
    if (!ui.aiMenu) return;
    if (aiMenuOpen) {
      ensurePopoverHost(ui.aiMenu);
      ui.aiMenu.classList.add('open');
      positionPopoverAbove(ui.aiMenu, ui.aiToggleBtn, true);
    } else {
      ui.aiMenu.classList.remove('open');
    }
  }

  function syncAiToggleUi(provider) {
    if (!ui.aiToggleBtn) return;
    var p = provider || getActiveAiProvider();
    ui.aiToggleBtn.setAttribute('data-ai', p.id);
    ui.aiToggleBtn.innerHTML = p.svg || '';
    ui.aiToggleBtn.title = 'AI: ' + p.label + ' — Click to pick AI (Right-click to cycle)';
    ui.aiToggleBtn.setAttribute('aria-label', 'Switch AI provider (current: ' + p.label + ')');
    if (ui.aiMenu) {
      var opts = ui.aiMenu.querySelectorAll('.cmd-ai-opt');
      for (var i = 0; i < opts.length; i++) {
        opts[i].classList.toggle('is-active', opts[i].getAttribute('data-ai') === p.id);
      }
    }
  }

  function selectAiProvider(provider) {
    var next = typeof provider === 'string' ? findAiProviderById(provider) : (provider || AI_PROVIDERS[0]);
    setAiMenu(false);
    try { localStorage.setItem(LS_AI_PROVIDER, next.id); } catch (e) {}
    syncAiToggleUi(next);
    var frame = getAiTargetFrame();
    if (frame) {
      try {
        var paneEl = frame.closest && frame.closest('.pane');
        var pk = paneEl && paneEl.getAttribute('data-pane');
        if (pk) {
          window.__aiPaneKey = pk;
          if (window.__aiReadyPanes) delete window.__aiReadyPanes[pk];
        }
      } catch (e0) {}
      loadUrlIntoFrame(frame, next.url);
      if (window.PatchOrchestrator) window.PatchOrchestrator.addLog('INFO', 'AI pane -> ' + next.label + ' (' + next.url + ')');
    }
  }

  function cycleAiProvider() {
    var frame = getAiTargetFrame();
    var curSrc = frame ? (frame.getAttribute('src') || frame.src || '') : '';
    var cur = findAiProviderByUrl(curSrc) || getActiveAiProvider();
    var idx = AI_PROVIDERS.indexOf(cur);
    var next = AI_PROVIDERS[(idx + 1) % AI_PROVIDERS.length];
    selectAiProvider(next);
  }

  function setDrawer(open) {
    drawerOpen = !!open;
    if (ui.drawer) ui.drawer.classList.toggle('open', drawerOpen);
    if (drawerOpen && ui.logBody) ui.logBody.scrollTop = ui.logBody.scrollHeight;
  }

  var REPO_SENTINEL = '__current__';

  function syncRepoSentinel(label) {
    var name = label || 'EXTOS';
    if (ui.repoSel) {
      var cur = ui.repoSel.querySelector('option[value="' + REPO_SENTINEL + '"]');
      if (cur) {
        cur.textContent = name;
        ui.repoSel.value = REPO_SENTINEL;
      }
    }
    if (ui.repoBtn) {
      ui.repoBtn.setAttribute('data-repo', name);
      ui.repoBtn.innerHTML = getRepoIconSvg(name);
      ui.repoBtn.title = 'Repo: ' + name + ' — Click to switch repo (Right-click: logs)';
      ui.repoBtn.setAttribute('aria-label', 'Repository: ' + name);
    }
    if (ui.repoMenu) {
      var opts = ui.repoMenu.querySelectorAll('.cmd-repo-opt');
      for (var i = 0; i < opts.length; i++) {
        opts[i].classList.toggle('is-active', String(opts[i].getAttribute('data-repo') || '').toLowerCase() === name.toLowerCase());
      }
    }
  }

  function populateRepoDropdown() {
    if (!ui.repoSel) return;
    var active = window.PatchOrchestrator ? window.PatchOrchestrator.getActiveRepo() : '';
    var list = repos.slice();
    var sig = list.length ? list.map(function (r) { return r.name; }).join('|') : '__SYNCING__';
    if (ui.repoSel.dataset.sig !== sig) {
      ui.repoSel.textContent = '';
      if (ui.repoMenu) ui.repoMenu.textContent = '';
      if (!list.length) {
        var ph = document.createElement('option');
        ph.value = '';
        ph.textContent = 'Syncing...';
        ph.disabled = true;
        ui.repoSel.appendChild(ph);
      } else {
        var cur = document.createElement('option');
        cur.value = REPO_SENTINEL;
        cur.hidden = true;
        cur.disabled = true;
        cur.style.display = 'none';
        ui.repoSel.appendChild(cur);
        list.forEach(function (r) {
          var o = document.createElement('option');
          o.value = r.name;
          o.textContent = r.name;
          ui.repoSel.appendChild(o);
          if (ui.repoMenu) {
            var opt = el('button', '', 'cmd-repo-opt');
            opt.type = 'button';
            opt.setAttribute('role', 'menuitem');
            opt.setAttribute('data-repo', r.name);
            opt.title = r.name;
            opt.setAttribute('aria-label', r.name);
            opt.innerHTML = getRepoIconSvg(r.name);
            opt.addEventListener('click', function (ev) {
              ev.stopPropagation();
              setRepoMenu(false);
              syncRepoSentinel(r.name);
              if (window.PatchOrchestrator) window.PatchOrchestrator.selectRepo(r.name, { prime: true, switchPane: true });
            });
            ui.repoMenu.appendChild(opt);
          }
        });
      }
      ui.repoSel.dataset.sig = sig;
    }
    if (!list.length) {
      syncRepoSentinel(active || 'EXTOS');
      return;
    }
    var match = active ? list.find(function (r) { return r.name.toLowerCase() === active.toLowerCase(); }) : null;
    syncRepoSentinel(match ? match.name : list[0].name);
  }

  function paintModeToggle(mode) {
    if (!ui.modeToggleBtn) return;
    var isVoice = mode === 'voice';
    ui.modeToggleBtn.classList.toggle('is-voice', isVoice);
    ui.modeToggleBtn.innerHTML = isVoice ? ICON_MIC : ICON_PENCIL;
    ui.modeToggleBtn.title = isVoice
      ? 'Voice mode (mic) - click for Write mode (pencil)'
      : 'Write mode (pencil) - click for Voice mode (mic)';
    if (ui.promptInput) {
      ui.promptInput.placeholder = '';
      ui.promptInput.title = isVoice
        ? 'Voice drafting active... speak or edit prompt'
        : 'Write prompt... (Enter or Send icon)';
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

  var barPrevState = 'IDLE';
  var barResetTimer = 0;
  var barLastErrSig = '';
  var barLastErrFull = '';
  var manualStreamPct = 0;
  var manualStreamClearTimer = 0;

  window.addEventListener('extos-cmd-manual-stream', function (ev) {
    if (!ui.dock || !ui.barFill) return;
    var activeStates = { PRIMING: 1, WEB_THINKING: 1, RETRYING: 1, PATCHING: 1, BUILDING: 1 };
    if (activeStates[barPrevState]) return;
    var streaming = !!(ev && ev.detail && ev.detail.streaming);
    clearTimeout(manualStreamClearTimer);
    manualStreamClearTimer = 0;
    if (streaming) {
      clearTimeout(barResetTimer);
      barResetTimer = 0;
      manualStreamPct = Math.min(54, manualStreamPct ? (manualStreamPct + 3) : 16);
      ui.dock.classList.remove('is-error', 'is-done');
      ui.dock.classList.add('is-running');
      ui.barFill.style.width = manualStreamPct + '%';
      manualStreamClearTimer = setTimeout(function () {
        manualStreamClearTimer = 0;
        if (!activeStates[barPrevState] && manualStreamPct > 0) {
          manualStreamPct = 0;
          if (ui.dock && ui.barFill) {
            ui.dock.classList.remove('is-running');
            ui.barFill.style.width = '0%';
          }
        }
      }, 20000);
    } else if (manualStreamPct > 0) {
      manualStreamPct = 0;
      ui.dock.classList.remove('is-running');
      if (!ui.dock.classList.contains('is-done') && !ui.dock.classList.contains('is-error')) {
        ui.barFill.style.width = '0%';
      }
    }
  });

  function copyPlainText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () {
        try {
          var ta = document.createElement('textarea');
          ta.value = text;
          ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
          document.body.appendChild(ta);
          ta.select();
          var ok = document.execCommand('copy');
          ta.remove();
          return ok;
        } catch (e) { return false; }
      });
    }
    return Promise.resolve(false);
  }

  function extractErrorSummary(s) {
    var logsArr = Array.isArray(s.logs) ? s.logs : [];
    var errs = logsArr.filter(function (x) { return x && x.level === 'ERR'; }).slice(-3).map(function (x) { return x.text; });
    var head = String(s.statusText || 'Patch loop error').trim();
    var shortMsg = errs.length ? errs[errs.length - 1] : head;
    var full = '[EXTOS PATCH ERROR]\nRepo: ' + (s.activeRepo || 'EXTOS') + (s.stage ? (' | Stage: ' + s.stage) : '') +
      '\nStatus: ' + head + (errs.length ? ('\nDetails:\n' + errs.join('\n')) : '');
    return { shortMsg: shortMsg, full: full };
  }

  function paintRepoProgress(s) {
    if (!ui.dock || !ui.barFill || !s) return;
    var st = s.state || 'IDLE';
    var stage = s.stage || '';
    var activeStates = { PRIMING: 1, WEB_THINKING: 1, RETRYING: 1, PATCHING: 1, BUILDING: 1 };
    var isBusy = !!activeStates[st];
    var wasBusy = !!activeStates[barPrevState];
    var pct = 0;

    if (st === 'HALTED_NEEDS_USER') {
      clearTimeout(barResetTimer);
      clearTimeout(manualStreamClearTimer);
      barResetTimer = 0;
      manualStreamClearTimer = 0;
      manualStreamPct = 0;
      pct = 100;
      ui.dock.classList.remove('is-running', 'is-done');
      ui.dock.classList.add('is-error');
      ui.barFill.style.width = '100%';
      var errObj = extractErrorSummary(s);
      barLastErrFull = errObj.full;
      if (ui.errBanner && ui.errText && barLastErrSig !== errObj.full) {
        barLastErrSig = errObj.full;
        ui.errText.textContent = errObj.shortMsg;
        ui.errBanner.classList.add('open');
      }
    } else if (isBusy) {
      clearTimeout(barResetTimer);
      clearTimeout(manualStreamClearTimer);
      barResetTimer = 0;
      manualStreamClearTimer = 0;
      manualStreamPct = 0;
      barLastErrSig = '';
      if (ui.errBanner) ui.errBanner.classList.remove('open');
      if (st === 'PRIMING') pct = Math.max(12, Math.min(28, s.progressPct || 18));
      else if (st === 'WEB_THINKING') pct = Math.max(12, Math.min(62, s.progressPct || 18));
      else if (st === 'RETRYING') pct = Math.max(52, Math.min(64, s.progressPct || 56));
      else if (st === 'PATCHING') pct = stage === 'COMMIT' ? 82 : 68;
      else if (st === 'BUILDING' || stage === 'BUILD') pct = 92;
      else pct = Math.max(12, Math.min(95, s.progressPct || 24));
      ui.dock.classList.remove('is-error', 'is-done');
      ui.dock.classList.add('is-running');
      ui.barFill.style.width = pct + '%';
    } else if (st === 'VERIFIED' || (st === 'IDLE' && wasBusy && (s.progressPct || 0) >= 100)) {
      clearTimeout(manualStreamClearTimer);
      manualStreamClearTimer = 0;
      manualStreamPct = 0;
      if (ui.errBanner) ui.errBanner.classList.remove('open');
      ui.dock.classList.remove('is-error', 'is-running');
      ui.dock.classList.add('is-done');
      ui.barFill.style.width = '100%';
      pct = 100;
      clearTimeout(barResetTimer);
      barResetTimer = setTimeout(function () {
        barResetTimer = 0;
        if (ui.dock && ui.barFill && !ui.dock.classList.contains('is-running') && !ui.dock.classList.contains('is-error')) {
          ui.dock.classList.remove('is-done');
          ui.barFill.style.width = '0%';
        }
      }, 1500);
    } else {
      if (!ui.dock.classList.contains('is-done') && !(manualStreamPct > 0)) {
        ui.dock.classList.remove('is-error', 'is-running');
        ui.barFill.style.width = '0%';
      }
    }

    barPrevState = st;
    var tip = (s.activeRepo || 'REPO') + (stage ? ' | ' + stage : '') + (s.statusText ? ' - ' + s.statusText : '');
    if (ui.repoWrap) ui.repoWrap.title = tip;
    if (ui.repoSel) ui.repoSel.title = tip + ' (Right-click: logs)';
  }

  function renderState(s) {
    if (!ui.dock || !s) return;
    paintStages(s);
    paintRepoProgress(s);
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

    /* Red error banner (#cmd-err-banner) surfaces HALTED errors cleanly with Copy & Paste-to-AI */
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
      refreshRepoList(true);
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

  function readSyncedRepoCache() {
    try {
      var raw = localStorage.getItem(LS_SYNCED_REPOS);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return (parsed && Array.isArray(parsed.repos)) ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  function writeSyncedRepoCache(payload) {
    try {
      localStorage.setItem(LS_SYNCED_REPOS, JSON.stringify(payload));
    } catch (e) {}
  }

  function extractGhToken(val, depth) {
    if (!val || depth > 4) return '';
    if (typeof val === 'string') {
      var s = val.trim();
      if (GH_TOKEN_RE.test(s)) return s;
      if ((s.charAt(0) === '{' || s.charAt(0) === '[') && s.length < 20000) {
        try { return extractGhToken(JSON.parse(s), depth + 1); } catch (e) {}
      }
      return '';
    }
    if (typeof val === 'object') {
      var keys = Object.keys(val);
      var lim = Math.min(keys.length, 60);
      for (var i = 0; i < lim; i++) {
        var found = extractGhToken(val[keys[i]], depth + 1);
        if (found) return found;
      }
    }
    return '';
  }

  function readChromeStorageArea(area) {
    return new Promise(function (resolve) {
      if (!area || typeof area.get !== 'function') { resolve(null); return; }
      try {
        area.get(null, function (items) {
          void (window.chrome && chrome.runtime && chrome.runtime.lastError);
          resolve(items || null);
        });
      } catch (e) { resolve(null); }
    });
  }

  async function findGitHubToken() {
    var sources = [];
    try { if (window.DevHubClient && typeof window.DevHubClient.getConfig === 'function') sources.push(window.DevHubClient.getConfig()); } catch (e) {}
    try { if (window.HotCache && typeof window.HotCache.getConfig === 'function') sources.push(window.HotCache.getConfig()); } catch (e) {}
    try { if (window.HotCache && typeof window.HotCache.getToken === 'function') sources.push(window.HotCache.getToken()); } catch (e) {}
    for (var i = 0; i < sources.length; i++) {
      var t = extractGhToken(sources[i], 0);
      if (t) return t;
    }
    try {
      for (var li = 0; li < localStorage.length; li++) {
        var k = localStorage.key(li);
        if (!k || k === LS_SYNCED_REPOS) continue;
        var lt = extractGhToken(localStorage.getItem(k), 0);
        if (lt) return lt;
      }
    } catch (e2) {}
    if (window.chrome && chrome.storage) {
      var loc = await readChromeStorageArea(chrome.storage.local);
      var ct = extractGhToken(loc, 0);
      if (ct) return ct;
      var syn = await readChromeStorageArea(chrome.storage.sync);
      var st = extractGhToken(syn, 0);
      if (st) return st;
    }
    return '';
  }

  async function fetchGitHubRepoPages(baseUrl, token, etag) {
    var all = [];
    var page1Etag = '';
    for (var page = 1; page <= 5; page++) {
      var headers = { Accept: 'application/vnd.github+json' };
      if (token) headers.Authorization = 'Bearer ' + token;
      if (page === 1 && etag) headers['If-None-Match'] = etag;
      var sep = baseUrl.indexOf('?') >= 0 ? '&' : '?';
      var res = await fetch(baseUrl + sep + 'page=' + page, {
        method: 'GET',
        headers: headers,
        cache: 'no-store'
      });
      if (page === 1 && res.status === 304) return { ok: true, notModified: true };
      if (!res.ok) return { ok: false, status: res.status };
      if (page === 1) page1Etag = res.headers.get('etag') || '';
      var batch = await res.json();
      if (!Array.isArray(batch)) return { ok: false, status: 500 };
      all = all.concat(batch);
      if (batch.length < 100) break;
    }
    return { ok: true, notModified: false, repos: all, etag: page1Etag };
  }

  async function fetchLiveGitHubRepos(force) {
    var cached = readSyncedRepoCache();
    var token = await findGitHubToken();
    var canEtag = function (mode) {
      return !force && cached && cached.authMode === mode && cached.etag && cached.repos.length > 0 && cached.repos.length < 100;
    };

    if (token) {
      try {
        var authRes = await fetchGitHubRepoPages(
          'https://api.github.com/user/repos?per_page=100&affiliation=owner&sort=updated',
          token,
          canEtag('auth') ? cached.etag : ''
        );
        if (authRes.ok) {
          if (authRes.notModified) return { ok: true, notModified: true, usedAuth: true, repos: cached.repos, etag: cached.etag };
          var ownerMatches = authRes.repos.filter(function (r) {
            return r && r.owner && String(r.owner.login || '').toLowerCase() === DEFAULT_GH_OWNER.toLowerCase();
          });
          return {
            ok: true,
            notModified: false,
            usedAuth: true,
            repos: ownerMatches.length ? ownerMatches : authRes.repos,
            etag: authRes.etag
          };
        }
      } catch (e) {}
    }

    try {
      var pubRes = await fetchGitHubRepoPages(
        'https://api.github.com/users/' + encodeURIComponent(DEFAULT_GH_OWNER) + '/repos?per_page=100&type=owner&sort=updated',
        '',
        canEtag('public') ? cached.etag : ''
      );
      if (pubRes.ok) {
        if (pubRes.notModified) return { ok: true, notModified: true, usedAuth: false, repos: cached.repos, etag: cached.etag };
        return { ok: true, notModified: false, usedAuth: false, repos: pubRes.repos, etag: pubRes.etag };
      }
    } catch (e2) {}

    return { ok: false };
  }

  async function refreshRepoList(force) {
    if (repoSyncInFlight) return repoSyncInFlight;
    repoSyncInFlight = (async function () {
      var hubPromise = (window.DevHubClient && typeof window.DevHubClient.fetchRepos === 'function')
        ? Promise.resolve(window.DevHubClient.fetchRepos()).catch(function () { return null; })
        : Promise.resolve(null);
      var ghPromise = fetchLiveGitHubRepos(!!force).catch(function () { return { ok: false }; });

      var results = await Promise.all([ghPromise, hubPromise]);
      var ghRes = results[0] || { ok: false };
      var hubRes = results[1];
      var hubList = (hubRes && Array.isArray(hubRes.repos)) ? hubRes.repos : [];
      var hubByName = {};
      hubList.forEach(function (r) {
        if (r && r.name) hubByName[String(r.name).toLowerCase()] = r;
      });

      if (ghRes.ok) {
        lastRepoSyncAt = Date.now();
        if (ghRes.notModified && Array.isArray(ghRes.repos)) {
          repos = ghRes.repos.map(function (r) {
            var hub = r && r.name ? hubByName[String(r.name).toLowerCase()] : null;
            return (hub && hub.url && !r.url) ? Object.assign({}, r, { url: hub.url }) : r;
          });
        } else {
          repos = (ghRes.repos || []).filter(function (g) { return g && g.name; }).map(function (g) {
            var name = String(g.name).trim();
            var hub = hubByName[name.toLowerCase()] || null;
            var id = g.full_name || (hub && hub.id) || (DEFAULT_GH_OWNER + '/' + name);
            var homepage = (g.homepage && /^https?:\/\//i.test(String(g.homepage).trim())) ? String(g.homepage).trim() : '';
            var apkUrl = /-apk$/i.test(name) ? ('https://github.com/' + id + '/releases/tag/latest') : '';
            var pagesUrl = g.has_pages ? ('https://' + DEFAULT_GH_OWNER.toLowerCase() + '.github.io/' + name + '/') : '';
            var item = {
              id: id,
              name: name,
              url: (hub && hub.url) || KNOWN_URLS[name.toUpperCase()] || homepage || apkUrl || pagesUrl || '',
              private: !!g.private,
              default_branch: g.default_branch || (hub && hub.default_branch) || 'main'
            };
            if (hub && hub.kind) item.kind = hub.kind;
            return item;
          });
          writeSyncedRepoCache({
            repos: repos,
            etag: ghRes.etag || '',
            authMode: ghRes.usedAuth ? 'auth' : 'public',
            ts: lastRepoSyncAt
          });
        }
        populateRepoDropdown();
      } else if (!repos.length && hubList.length) {
        repos = hubList;
        populateRepoDropdown();
      }
    })().finally(function () {
      repoSyncInFlight = null;
    });
    return repoSyncInFlight;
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

    ui.barFill = el('div', 'cmd-bar-fill');

    ui.errBanner = el('div', 'cmd-err-banner');
    ui.errText = el('div', 'cmd-err-text');
    var errBtns = el('div', 'cmd-err-btns');
    var errCopyBtn = el('button', 'cmd-err-copy', '', 'COPY'); errCopyBtn.type = 'button';
    var errAiBtn = el('button', 'cmd-err-ai', '', 'PASTE TO AI'); errAiBtn.type = 'button';
    var errLogsBtn = el('button', 'cmd-err-logs', '', 'LOGS'); errLogsBtn.type = 'button';
    var errCloseBtn = el('button', 'cmd-err-close', '', '\u2715'); errCloseBtn.type = 'button';
    [errCopyBtn, errAiBtn, errLogsBtn, errCloseBtn].forEach(function (n) { errBtns.appendChild(n); });
    ui.errBanner.appendChild(ui.errText);
    ui.errBanner.appendChild(errBtns);
    document.body.appendChild(ui.errBanner);

    errCopyBtn.addEventListener('click', function () {
      copyPlainText(barLastErrFull || ui.errText.textContent || '').then(function (ok) {
        errCopyBtn.textContent = ok ? 'COPIED \u2713' : 'FAILED';
        setTimeout(function () { errCopyBtn.textContent = 'COPY'; }, 1400);
      });
    });
    errAiBtn.addEventListener('click', function () {
      var txt = barLastErrFull || ui.errText.textContent || '';
      copyPlainText(txt);
      var frames = document.querySelectorAll('#panesWrapper iframe');
      var posted = false;
      for (var fi = 0; fi < frames.length; fi++) {
        var fsrc = frames[fi].getAttribute('src') || frames[fi].src || '';
        if (isAnyAiUrl(fsrc)) {
          try { frames[fi].contentWindow.postMessage({ draftToAI: txt }, '*'); posted = true; } catch (e) {}
        }
      }
      if (!posted) {
        var rf = document.getElementById('viewBottom');
        if (rf && rf.contentWindow) { try { rf.contentWindow.postMessage({ draftToAI: txt }, '*'); posted = true; } catch (e2) {} }
      }
      errAiBtn.textContent = posted ? 'IN AI BOX \u2713' : 'COPIED \u2713';
      setTimeout(function () { errAiBtn.textContent = 'PASTE TO AI'; }, 1500);
    });
    errLogsBtn.addEventListener('click', function () { setDrawer(!drawerOpen); });
    errCloseBtn.addEventListener('click', function () {
      ui.errBanner.classList.remove('open');
      ui.dock.classList.remove('is-error');
      ui.barFill.style.width = '0%';
    });

    ui.repoWrap = el('div', 'cmd-repo-wrap');
    ui.repoFill = el('div', 'cmd-repo-fill');
    ui.repoSel = el('select', 'cmd-repo-select');
    ui.repoSel.setAttribute('aria-label', 'Target Repository');
    ui.repoBtn = el('button', 'cmd-repo-btn');
    ui.repoBtn.type = 'button';
    ui.repoBtn.innerHTML = getRepoIconSvg('EXTOS');
    ui.repoBtn.title = 'Repository';
    ui.repoBtn.setAttribute('aria-label', 'Switch Repository');
    ui.repoWrap.appendChild(ui.repoFill);
    ui.repoWrap.appendChild(ui.repoSel);
    ui.repoWrap.appendChild(ui.repoBtn);

    ui.repoMenu = el('div', 'cmd-repo-menu');
    ui.repoMenu.setAttribute('role', 'menu');
    document.body.appendChild(ui.repoMenu);

    ui.promptInput = el('input', 'cmd-prompt-input');
    ui.promptInput.type = 'text';
    ui.promptInput.autocomplete = 'off';
    ui.promptInput.spellcheck = false;
    ui.promptInput.placeholder = '';
    ui.promptInput.title = 'Write prompt... (Enter or Send icon)';
    ui.promptInput.setAttribute('aria-label', 'Prompt input');

    ui.modeToggleBtn = el('button', 'cmd-btn-mode-toggle');
    ui.modeToggleBtn.type = 'button';
    ui.modeToggleBtn.innerHTML = ICON_PENCIL;

    ui.shotBtn = el('button', 'cmd-btn-shot');
    ui.shotBtn.type = 'button';
    ui.shotBtn.title = 'Lightshot Screenshot (Alt+Shift+S)';
    ui.shotBtn.setAttribute('aria-label', 'Lightshot Screenshot');
    ui.shotBtn.innerHTML = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><defs><mask id="lsLeafCut"><rect width="24" height="24" fill="#FFFFFF"/><path d="M5.5 19.5C9 15 12.8 10.6 18 6" fill="none" stroke="#000000" stroke-width="1.6" stroke-linecap="round"/></mask></defs><path d="M5 20c1.5-5.5 4.2-10.2 8.2-13.5C15.5 4.6 18 3.6 20.5 3.5c-.2 2.8-1.2 5.7-3 8.1l-2.3-.5 1.4 1.6c-1.8 1.9-4.1 3.3-6.8 4.1l-1.5-1 .6 1.5c-1.3.4-2.6.8-3.9 2.7z" fill="#E6EDF3" mask="url(#lsLeafCut)"/><path d="M4.2 20.8L8.2 16.5" fill="none" stroke="#E6EDF3" stroke-width="1.6" stroke-linecap="round"/></svg>';

    ui.payloadBtn = el('button', 'cmd-btn-payload');
    ui.payloadBtn.type = 'button';
    ui.payloadBtn.title = 'Send Payload (Enter)';
    ui.payloadBtn.setAttribute('aria-label', 'Send Payload');
    ui.payloadBtn.innerHTML = ICON_PAYLOAD;

    injectTelemetryStyles();

    var navyStyle = document.createElement('style');
    navyStyle.textContent =
      '#cmd-dock{background:#0D1117 !important;border-top:1px solid rgba(255,255,255,0.12) !important;}' +
      '#cmd-dock #cmd-prompt-input,#cmd-dock button{background-color:transparent !important;border-color:rgba(255,255,255,0.10) !important;color:#E6EDF3 !important;}' +
      '#cmd-dock button svg{pointer-events:none !important;}' +
      '#cmd-dock #cmd-btn-payload{color:#38BDF8 !important;}' +
      '#cmd-dock #cmd-btn-payload.is-busy{color:#34D399 !important;}' +
      '#cmd-dock #cmd-btn-mode-toggle.is-voice{color:#34D399 !important;}' +
      '#cmd-dock button:hover{background-color:rgba(255,255,255,0.09) !important;}' +
      '#cmd-dock #cmd-prompt-input::placeholder{color:rgba(230,237,243,0.35) !important;}' +
      '#cmd-ai-menu,#cmd-repo-menu{position:fixed !important;z-index:2147483640 !important;display:none !important;gap:5px;padding:6px;background:#0D1117 !important;border:1px solid rgba(255,255,255,0.16) !important;border-radius:8px;box-shadow:0 -10px 28px rgba(0,0,0,0.82);pointer-events:auto !important;}' +
      '#cmd-ai-menu.open,#cmd-repo-menu.open{display:grid !important;visibility:visible !important;opacity:1 !important;}' +
      '#cmd-ai-menu{grid-template-columns:repeat(4,36px) !important;}' +
      '#cmd-repo-menu{grid-template-columns:repeat(4,36px) !important;max-height:260px;overflow-y:auto;}' +
      '#cmd-ai-menu .cmd-ai-opt,#cmd-repo-menu .cmd-repo-opt{display:inline-flex !important;align-items:center;justify-content:center;width:36px;height:34px;padding:0;border:1px solid rgba(255,255,255,0.08);border-radius:6px;background:#161B22 !important;color:#E6EDF3 !important;cursor:pointer;}' +
      '#cmd-ai-menu .cmd-ai-opt.is-active,#cmd-repo-menu .cmd-repo-opt.is-active{background:rgba(56,189,248,0.18) !important;border-color:#38BDF8 !important;}' +
      '#cmd-ai-menu .cmd-ai-opt svg,#cmd-repo-menu .cmd-repo-opt svg{width:18px;height:18px;display:block;pointer-events:none !important;}';
    document.head.appendChild(navyStyle);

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

    ui.tabsBtn = el('button', 'cmd-btn-tabs');
    ui.tabsBtn.type = 'button';
    ui.tabsBtn.setAttribute('aria-label', 'EXTOS Internal Tabs');
    ui.tabsDot = el('span', 'cmd-tabs-dot');
    ui.tabsCount = el('span', 'cmd-tabs-count', '', 'TABS');
    ui.tabsBtn.appendChild(ui.tabsDot);
    ui.tabsBtn.appendChild(ui.tabsCount);

    ui.aiToggleBtn = el('button', 'cmd-btn-ai-toggle');
    ui.aiToggleBtn.type = 'button';

    ui.aiMenu = el('div', 'cmd-ai-menu');
    ui.aiMenu.setAttribute('role', 'menu');
    AI_PROVIDERS.forEach(function (prov) {
      var opt = el('button', '', 'cmd-ai-opt');
      opt.type = 'button';
      opt.setAttribute('role', 'menuitem');
      opt.setAttribute('data-ai', prov.id);
      opt.title = prov.label;
      opt.setAttribute('aria-label', prov.label);
      opt.innerHTML = prov.svg || '';
      opt.addEventListener('click', function (ev) {
        ev.stopPropagation();
        selectAiProvider(prov);
      });
      ui.aiMenu.appendChild(opt);
    });
    document.body.appendChild(ui.aiMenu);
    syncAiToggleUi(getActiveAiProvider());

    ui.logsBtn = el('button', 'cmd-btn-logs', '', 'LOGS');
    ui.logsBtn.type = 'button';

    [ui.barFill, pTrack, ui.repoWrap, ui.promptInput, ui.aiToggleBtn, ui.modeToggleBtn, ui.shotBtn, ui.tabsBtn, ui.payloadBtn, ui.hcPill, ui.logsBtn]
      .forEach(function (n) { ui.dock.appendChild(n); });
    ui.stageBar = el('div', 'cmd-stage');
    frame.appendChild(ui.stageBar);
    frame.appendChild(ui.dock);

    document.body.classList.add('cmd-hud-ready');
    document.body.classList.add('ui-lite'); /* UI-LITE: remove this line to restore the original UI */

    function applyLegacyUi(showLegacy) {
      document.body.classList.remove('cmd-clean-ui');
      try { localStorage.setItem(LS_LEGACY_UI, showLegacy ? '1' : '0'); } catch (e) {}
      setTimeout(function () { try { window.dispatchEvent(new Event('resize')); } catch (e2) {} }, 25);
    }
    document.body.classList.remove('cmd-clean-ui'); try { localStorage.removeItem(LS_LEGACY_UI); } catch (e0) {}

    /* Repo Dropdown: hidden sentinel option guarantees native change fires even when re-selecting the pre-selected repo */
    ui.repoSel.addEventListener('change', function () {
      var chosen = ui.repoSel.value;
      if (!chosen || chosen === REPO_SENTINEL) return;
      syncRepoSentinel(chosen);
      if (window.PatchOrchestrator) window.PatchOrchestrator.selectRepo(chosen, { prime: true, switchPane: true });
    });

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

        ui.repoWrap.addEventListener('contextmenu', function (ev) {
      ev.preventDefault();
      setDrawer(!drawerOpen);
    });

    /* ===== UI-LITE (temporary, reversible; inert without body.ui-lite) ===== */
    ui.repoBtn.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      setRepoMenu(!repoMenuOpen);
    });
    ui.aiToggleBtn.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      setAiMenu(!aiMenuOpen);
    });
    ui.aiMenu.addEventListener('click', function (ev) {
      ev.stopPropagation();
      var opt = ev.target && ev.target.closest ? ev.target.closest('.cmd-ai-opt') : null;
      if (!opt) return;
      var aiId = opt.getAttribute('data-ai');
      if (aiId) selectAiProvider(aiId);
    });
    ui.aiToggleBtn.addEventListener('contextmenu', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      cycleAiProvider();
    });
    document.addEventListener('click', function (ev) {
      if (Date.now() - lastMenuToggleAt < 80) return;
      if (aiMenuOpen && ui.aiMenu && !ui.aiMenu.contains(ev.target) && !ui.aiToggleBtn.contains(ev.target)) {
        setAiMenu(false);
      }
      if (repoMenuOpen && ui.repoMenu && !ui.repoMenu.contains(ev.target) && !ui.repoWrap.contains(ev.target)) {
        setRepoMenu(false);
      }
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') {
        if (aiMenuOpen) setAiMenu(false);
        if (repoMenuOpen) setRepoMenu(false);
      }
    });
    window.addEventListener('message', function (ev) {
      var d = ev && ev.data;
      if (!d || typeof d !== 'object') return;
      if (d.splitViewTap) {
        if (aiMenuOpen) setAiMenu(false);
        if (repoMenuOpen) setRepoMenu(false);
      }
      if (!d.aiPaneReady || typeof d.aiSite !== 'string') return;
      var s = d.aiSite.toLowerCase().trim();
      var detected = findAiProviderByUrl(/^https?:\/\//.test(s) ? s : ('https://' + s));
      if (detected) {
        try { localStorage.setItem(LS_AI_PROVIDER, detected.id); } catch (e) {}
        syncAiToggleUi(detected);
      }
    });

    /* Move the orientation toggle & fullscreen controls (same nodes, same listeners) into the bottom bar */
    (function relocateSplitControls() {
      if (!document.body.classList.contains('ui-lite')) return;
      var tries = 0;
      (function tick() {
        var ob = document.getElementById('orientBtn');
        var fsb = document.querySelector('.fs-btn');
        [ob, fsb].forEach(function (n) {
          if (n && n.parentNode !== ui.dock) ui.dock.insertBefore(n, ui.payloadBtn);
        });
        if ((++tries < 15) || ((!ob || !fsb) && tries < 40)) setTimeout(tick, 400);
      })();
      setTimeout(function () { try { window.dispatchEvent(new Event('resize')); } catch (e) {} }, 40);
    })();

    ui.shotBtn.addEventListener('click', function () {
      if (window.ExtLightshot) window.ExtLightshot.open();
    });

    ui.tabsBtn.addEventListener('click', function () {
      if (window.ExtosTabs) window.ExtosTabs.toggleOverlay();
    });
    ui.tabsBtn.addEventListener('contextmenu', function (ev) {
      ev.preventDefault();
      if (window.ExtosTabs) window.ExtosTabs.toggleCapture();
    });
    if (window.ExtosTabs) window.ExtosTabs.syncDockBtn();

    ui.payloadBtn.addEventListener('click', function () {
      if (window.PatchOrchestrator) window.PatchOrchestrator.executePayload(ui.promptInput.value);
    });

    ui.logsBtn.addEventListener('click', function () { setDrawer(!drawerOpen); });
    closeBtn.addEventListener('click', function () { setDrawer(false); });
    legacyBtn.addEventListener('click', function () { applyLegacyUi(document.body.classList.contains('cmd-clean-ui')); });
    cfgBtn.addEventListener('click', openCfg);
    reloadBtn.addEventListener('click', function () {
      refreshRepoList(true);
      reloadLeftPreview();
    });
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

    var cachedRepos = readSyncedRepoCache();
    if (cachedRepos && cachedRepos.repos.length) repos = cachedRepos.repos;
    populateRepoDropdown();
    refreshRepoList(false);
    var syncOnFocus = function () {
      if (document.visibilityState === 'hidden') return;
      if (Date.now() - lastRepoSyncAt > 15000) refreshRepoList(false);
    };
    window.addEventListener('focus', syncOnFocus);
    document.addEventListener('visibilitychange', syncOnFocus);
    setTimeout(ensureFiftyFiftySplit, 250);
    setTimeout(function () {
      if (window.PatchOrchestrator) window.PatchOrchestrator.pingGeminiPanes();
      try { window.dispatchEvent(new Event('resize')); } catch (e) {}
    }, 900);
  }

    /* LIGHTSHOT_FULL_ENGINE_V1 */
  (function initLightshot() {
    var PALETTE = ['#ff2d2d', '#facc15', '#00e676', '#38bdf8', '#3b82f6', '#e879f9', '#ffffff', '#000000'];
    var HANDLE_SIZE = 7;
    var isOpen = false;
    var srcImg = null;
    var vw = 0, vh = 0, dpr = 1;
    var sel = null;
    var tool = 'select';
    var color = '#ff2d2d';
    var strokeSize = 3;
    var shapes = [];
    var redoStack = [];
    var mode = 'none';
    var activeHandle = '';
    var dragStart = null;
    var selStart = null;
    var draftShape = null;
    var sizeTimer = 0;

    var ov, canvas, ctx, hintEl, dimEl, toolsBar, actionsBar, colorPop, colorDot, colorNative, sizeBadge, textEd;
    var toolBtns = {};

    function toast(msg, ms) {
      if (typeof window.devToast === 'function') window.devToast(msg, ms || 2600);
      else if (window.PatchOrchestrator) window.PatchOrchestrator.addLog('INFO', msg);
    }

    function postImageToGemini(dataUrl, filename) {
      var frames = document.querySelectorAll('#panesWrapper iframe');
      var sent = false;
      for (var i = 0; i < frames.length; i++) {
        var src = frames[i].getAttribute('src') || frames[i].src || '';
        if (isAnyAiUrl(src)) {
          try {
            frames[i].contentWindow.postMessage({ attachImageToAI: dataUrl, filename: filename }, '*');
            sent = true;
          } catch (e) {}
        }
      }
      if (!sent) {
        var right = document.getElementById('viewBottom');
        if (right && right.contentWindow) {
          try {
            right.contentWindow.postMessage({ attachImageToAI: dataUrl, filename: filename }, '*');
            sent = true;
          } catch (e2) {}
        }
      }
      return sent;
    }

    var lastShotCapErr = '';
    var shotOpening = false;

    function captureOneFormat(opts) {
      return new Promise(function (resolve) {
        if (!window.chrome || !chrome.tabs || typeof chrome.tabs.captureVisibleTab !== 'function') {
          lastShotCapErr = 'chrome.tabs.captureVisibleTab unavailable';
          resolve('');
          return;
        }
        var done = false;
        var timer = setTimeout(function () {
          if (!done) { done = true; lastShotCapErr = 'captureVisibleTab timeout'; resolve(''); }
        }, 6000);
        var cb = function (url) {
          if (done) return;
          done = true;
          clearTimeout(timer);
          if (typeof url === 'string' && url.indexOf('data:image/') === 0) {
            lastShotCapErr = '';
            resolve(url);
          } else {
            lastShotCapErr = (chrome.runtime && chrome.runtime.lastError && chrome.runtime.lastError.message) || 'captureVisibleTab empty';
            resolve('');
          }
        };
        try {
          if (window.__EXTOS_CLOUD_MODE__) chrome.tabs.captureVisibleTab(opts, cb);
          else chrome.tabs.captureVisibleTab(null, opts, cb);
        } catch (e) {
          if (!done) { done = true; clearTimeout(timer); lastShotCapErr = String((e && e.message) || e); resolve(''); }
        }
      });
    }

    async function captureViaChrome() {
      var u = await captureOneFormat({ format: 'jpeg', quality: 92 });
      if (!u) u = await captureOneFormat({ format: 'png' });
      if (!u && lastShotCapErr && typeof window.devLog === 'function') {
        window.devLog('SHOT', 'captureVisibleTab skipped: ' + lastShotCapErr);
      }
      return u;
    }

    function captureViaDisplayMedia() {
      /* Never trigger Chrome's getDisplayMedia tab-sharing permission prompt */
      return Promise.resolve('');
    }

    function makeIconBtn(svg, title, cls, onClick) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'ls-btn' + (cls ? ' ' + cls : '');
      b.title = title;
      b.setAttribute('aria-label', title);
      b.innerHTML = svg;
      b.addEventListener('click', function (ev) {
        ev.stopPropagation();
        onClick(ev, b);
      });
      return b;
    }

    function setTool(next) {
      commitTextEditor();
      tool = next;
      Object.keys(toolBtns).forEach(function (k) {
        toolBtns[k].classList.toggle('active', k === tool);
      });
      if (ov) ov.style.cursor = tool === 'text' ? 'text' : 'crosshair';
    }

    function setColor(c) {
      color = c;
      if (colorDot) colorDot.style.background = c;
      if (colorNative) colorNative.value = c;
      if (textEd && textEd.style.display !== 'none') textEd.style.color = c;
      if (colorPop) {
        var sw = colorPop.querySelectorAll('.ls-swatch');
        for (var i = 0; i < sw.length; i++) sw[i].classList.toggle('active', sw[i].dataset.c === c);
      }
    }

    function flashSizeBadge() {
      if (!sizeBadge) return;
      sizeBadge.textContent = 'SIZE: ' + strokeSize + 'px (scroll wheel to adjust)';
      sizeBadge.style.display = 'block';
      clearTimeout(sizeTimer);
      sizeTimer = setTimeout(function () { sizeBadge.style.display = 'none'; }, 1100);
    }

    function ensureDom() {
      if (ov) return;
      ov = el('div', 'ls-overlay');
      canvas = document.createElement('canvas');
      canvas.id = 'ls-canvas';
      ctx = canvas.getContext('2d');
      hintEl = el('div', 'ls-hint', '', 'Select area (drag or double-click for full screen, Esc to cancel)');
      dimEl = el('div', 'ls-dim');
      sizeBadge = el('div', 'ls-size-badge');

      toolsBar = el('div', 'ls-tools', 'ls-bar');
      actionsBar = el('div', 'ls-actions', 'ls-bar');

      var toolDefs = [
        ['select', 'Move / Resize Selection (V)', '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 3l14 9-7 1-3 7z"/></svg>'],
        ['pen', 'Pen (P)', '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>'],
        ['line', 'Line (L)', '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><line x1="5" y1="19" x2="19" y2="5"/></svg>'],
        ['arrow', 'Arrow (A)', '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><line x1="5" y1="19" x2="19" y2="5"/><polyline points="10 5 19 5 19 14"/></svg>'],
        ['rect', 'Rectangle (R)', '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="5" width="16" height="14"/></svg>'],
        ['ellipse', 'Ellipse / Circle (E)', '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><ellipse cx="12" cy="12" rx="8" ry="6"/></svg>'],
        ['marker', 'Marker / Highlighter (M)', '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 11l-6 6v3h9l3-3"/><path d="M22 12l-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"/></svg>'],
        ['text', 'Text (T)', '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h16M12 6v14M9 20h6"/></svg>'],
        ['blur', 'Blur / Pixelate (B)', '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><rect x="4" y="4" width="4" height="4"/><rect x="12" y="4" width="4" height="4"/><rect x="8" y="8" width="4" height="4"/><rect x="16" y="8" width="4" height="4"/><rect x="4" y="12" width="4" height="4"/><rect x="12" y="12" width="4" height="4"/><rect x="8" y="16" width="4" height="4"/><rect x="16" y="16" width="4" height="4"/></svg>']
      ];

      toolDefs.forEach(function (d) {
        var b = makeIconBtn(d[2], d[1], '', function () { setTool(d[0]); });
        toolBtns[d[0]] = b;
        toolsBar.appendChild(b);
      });

      toolsBar.appendChild(el('div', '', 'ls-sep'));

      var colorBtn = makeIconBtn('<span id="ls-color-dot"></span>', 'Color Picker', '', function (ev, btn) {
        var open = !colorPop.classList.contains('open');
        colorPop.classList.toggle('open', open);
        if (open) {
          var r = btn.getBoundingClientRect();
          colorPop.style.left = Math.max(6, Math.min(vw - 134, r.left - 126)) + 'px';
          colorPop.style.top = Math.max(6, Math.min(vh - 110, r.top)) + 'px';
        }
      });
      colorDot = colorBtn.querySelector('#ls-color-dot');
      toolsBar.appendChild(colorBtn);

      var sizeBtn = makeIconBtn('<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><circle cx="12" cy="12" r="5"/></svg>', 'Stroke / Font Size (or Scroll Wheel)', '', function () {
        var sizes = [2, 3, 5, 8, 12, 18];
        var idx = sizes.indexOf(strokeSize);
        strokeSize = sizes[(idx + 1) % sizes.length];
        flashSizeBadge();
      });
      toolsBar.appendChild(sizeBtn);

      toolsBar.appendChild(el('div', '', 'ls-sep'));
      toolsBar.appendChild(makeIconBtn('<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>', 'Undo (Ctrl+Z)', '', undo));
      toolsBar.appendChild(makeIconBtn('<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/></svg>', 'Redo (Ctrl+Y)', '', redo));
      toolsBar.appendChild(makeIconBtn('<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>', 'Clear Annotations', '', function () {
        if (!shapes.length) return;
        redoStack = shapes.slice();
        shapes = [];
        render();
      }));

      actionsBar.appendChild(makeIconBtn('<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>', 'Attach to Gemini AI (Enter)', 'ls-ai', actionAttachAI));
      actionsBar.appendChild(makeIconBtn('<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="1"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/></svg>', 'Copy (Ctrl+C)', '', actionCopy));
      actionsBar.appendChild(makeIconBtn('<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>', 'Save PNG (Ctrl+S)', '', actionSave));
      actionsBar.appendChild(makeIconBtn('<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>', 'Print (Ctrl+P)', '', actionPrint));
      actionsBar.appendChild(makeIconBtn('<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>', 'Search Similar Images on Google Lens', '', actionGoogleSearch));
      actionsBar.appendChild(makeIconBtn('<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>', 'Share / Open Image in New Tab', '', actionShare));
      actionsBar.appendChild(el('div', '', 'ls-sep'));
      actionsBar.appendChild(makeIconBtn('<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>', 'Full Screen Selection (Ctrl+A)', '', selectFullScreen));
      actionsBar.appendChild(makeIconBtn('<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>', 'Close (Esc)', 'ls-close', close));

      colorPop = el('div', 'ls-color-pop');
      PALETTE.forEach(function (c) {
        var sw = document.createElement('button');
        sw.type = 'button';
        sw.className = 'ls-swatch' + (c === color ? ' active' : '');
        sw.style.background = c;
        sw.dataset.c = c;
        sw.addEventListener('click', function (ev) {
          ev.stopPropagation();
          setColor(c);
          colorPop.classList.remove('open');
        });
        colorPop.appendChild(sw);
      });
      colorNative = document.createElement('input');
      colorNative.id = 'ls-color-native';
      colorNative.type = 'color';
      colorNative.value = color;
      colorNative.addEventListener('input', function () { setColor(colorNative.value); });
      colorPop.appendChild(colorNative);

      textEd = document.createElement('textarea');
      textEd.id = 'ls-text-editor';
      textEd.spellcheck = false;
      textEd.addEventListener('keydown', function (ev) {
        ev.stopPropagation();
        if (ev.key === 'Escape') {
          textEd.value = '';
          textEd.style.display = 'none';
        } else if (ev.key === 'Enter' && !ev.shiftKey) {
          ev.preventDefault();
          commitTextEditor();
        }
      });
      textEd.addEventListener('input', function () {
        textEd.style.height = 'auto';
        textEd.style.height = Math.max(24, textEd.scrollHeight) + 'px';
        textEd.style.width = Math.max(90, Math.min(vw - 20, textEd.scrollWidth + 16)) + 'px';
      });

      ov.appendChild(canvas);
      ov.appendChild(hintEl);
      ov.appendChild(dimEl);
      ov.appendChild(toolsBar);
      ov.appendChild(actionsBar);
      ov.appendChild(colorPop);
      ov.appendChild(sizeBadge);
      ov.appendChild(textEd);
      document.body.appendChild(ov);

      canvas.addEventListener('pointerdown', onPointerDown);
      canvas.addEventListener('pointermove', onPointerMove);
      canvas.addEventListener('pointerup', onPointerUp);
      canvas.addEventListener('pointercancel', onPointerUp);
      canvas.addEventListener('dblclick', function () { if (!sel) selectFullScreen(); });
      ov.addEventListener('wheel', function (ev) {
        if (!isOpen) return;
        ev.preventDefault();
        strokeSize = Math.max(1, Math.min(24, strokeSize + (ev.deltaY < 0 ? 1 : -1)));
        if (textEd && textEd.style.display !== 'none') textEd.style.fontSize = Math.max(14, strokeSize * 4 + 4) + 'px';
        flashSizeBadge();
      }, { passive: false });
    }

    function commitTextEditor() {
      if (!textEd || textEd.style.display === 'none') return;
      var txt = textEd.value.replace(/\s+$/, '');
      var tx = parseFloat(textEd.dataset.x || '0');
      var ty = parseFloat(textEd.dataset.y || '0');
      var fs = parseFloat(textEd.dataset.fs || '16');
      textEd.style.display = 'none';
      textEd.value = '';
      if (txt) {
        shapes.push({ type: 'text', x: tx, y: ty, text: txt, color: color, size: fs });
        redoStack = [];
        render();
      }
    }

    function openTextEditor(x, y) {
      commitTextEditor();
      var fs = Math.max(14, strokeSize * 4 + 4);
      textEd.dataset.x = String(x);
      textEd.dataset.y = String(y);
      textEd.dataset.fs = String(fs);
      textEd.style.left = Math.max(4, Math.min(vw - 120, x)) + 'px';
      textEd.style.top = Math.max(4, Math.min(vh - 40, y)) + 'px';
      textEd.style.color = color;
      textEd.style.fontSize = fs + 'px';
      textEd.style.width = '110px';
      textEd.style.height = Math.round(fs * 1.5) + 'px';
      textEd.value = '';
      textEd.style.display = 'block';
      setTimeout(function () { textEd.focus(); }, 0);
    }

    function normalizeRect(x1, y1, x2, y2) {
      return {
        x: Math.max(0, Math.min(x1, x2)),
        y: Math.max(0, Math.min(y1, y2)),
        w: Math.min(vw, Math.abs(x2 - x1)),
        h: Math.min(vh, Math.abs(y2 - y1))
      };
    }

    function getHandles(r) {
      var mx = r.x + r.w / 2, my = r.y + r.h / 2;
      return [
        { id: 'nw', x: r.x, y: r.y, cur: 'nwse-resize' },
        { id: 'n', x: mx, y: r.y, cur: 'ns-resize' },
        { id: 'ne', x: r.x + r.w, y: r.y, cur: 'nesw-resize' },
        { id: 'e', x: r.x + r.w, y: my, cur: 'ew-resize' },
        { id: 'se', x: r.x + r.w, y: r.y + r.h, cur: 'nwse-resize' },
        { id: 's', x: mx, y: r.y + r.h, cur: 'ns-resize' },
        { id: 'sw', x: r.x, y: r.y + r.h, cur: 'nesw-resize' },
        { id: 'w', x: r.x, y: my, cur: 'ew-resize' }
      ];
    }

    function hitHandle(px, py) {
      if (!sel) return null;
      var hs = getHandles(sel);
      for (var i = 0; i < hs.length; i++) {
        if (Math.abs(px - hs[i].x) <= HANDLE_SIZE + 4 && Math.abs(py - hs[i].y) <= HANDLE_SIZE + 4) return hs[i];
      }
      return null;
    }

    function inSel(px, py) {
      return !!(sel && px >= sel.x && px <= sel.x + sel.w && py >= sel.y && py <= sel.y + sel.h);
    }

    function drawArrow(c, x1, y1, x2, y2, w, col) {
      var angle = Math.atan2(y2 - y1, x2 - x1);
      var head = Math.max(12, w * 4.5);
      var sx = x2 - Math.cos(angle) * (head * 0.65);
      var sy = y2 - Math.sin(angle) * (head * 0.65);
      c.save();
      c.strokeStyle = col;
      c.fillStyle = col;
      c.lineWidth = w;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(x1, y1);
      c.lineTo(sx, sy);
      c.stroke();
      c.beginPath();
      c.moveTo(x2, y2);
      c.lineTo(x2 - head * Math.cos(angle - Math.PI / 6.5), y2 - head * Math.sin(angle - Math.PI / 6.5));
      c.lineTo(x2 - head * Math.cos(angle + Math.PI / 6.5), y2 - head * Math.sin(angle + Math.PI / 6.5));
      c.closePath();
      c.fill();
      c.restore();
    }

    function drawBlurRect(c, sh) {
      if (!srcImg) return;
      var r = normalizeRect(sh.x1, sh.y1, sh.x2, sh.y2);
      if (r.w < 2 || r.h < 2) return;
      var sx = r.x * (srcImg.naturalWidth / vw);
      var sy = r.y * (srcImg.naturalHeight / vh);
      var sw = Math.max(1, r.w * (srcImg.naturalWidth / vw));
      var shh = Math.max(1, r.h * (srcImg.naturalHeight / vh));
      var blk = Math.max(8, (sh.size || 3) * 3);
      var pw = Math.max(1, Math.round(r.w / blk));
      var ph = Math.max(1, Math.round(r.h / blk));
      var tmp = document.createElement('canvas');
      tmp.width = pw;
      tmp.height = ph;
      tmp.getContext('2d').drawImage(srcImg, sx, sy, sw, shh, 0, 0, pw, ph);
      c.save();
      c.imageSmoothingEnabled = false;
      c.drawImage(tmp, 0, 0, pw, ph, r.x, r.y, r.w, r.h);
      c.restore();
    }

    function drawShape(c, sh) {
      if (!sh) return;
      c.save();
      if (sh.type === 'pen' || sh.type === 'marker') {
        var pts = sh.pts || [];
        if (pts.length > 1) {
          c.strokeStyle = sh.color;
          c.lineCap = 'round';
          c.lineJoin = 'round';
          if (sh.type === 'marker') {
            c.globalAlpha = 0.38;
            c.lineWidth = Math.max(14, sh.size * 4.5);
          } else {
            c.lineWidth = sh.size;
          }
          c.beginPath();
          c.moveTo(pts[0].x, pts[0].y);
          for (var i = 1; i < pts.length; i++) c.lineTo(pts[i].x, pts[i].y);
          c.stroke();
        }
      } else if (sh.type === 'line') {
        c.strokeStyle = sh.color;
        c.lineWidth = sh.size;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(sh.x1, sh.y1);
        c.lineTo(sh.x2, sh.y2);
        c.stroke();
      } else if (sh.type === 'arrow') {
        drawArrow(c, sh.x1, sh.y1, sh.x2, sh.y2, sh.size, sh.color);
      } else if (sh.type === 'rect') {
        c.strokeStyle = sh.color;
        c.lineWidth = sh.size;
        c.strokeRect(sh.x1, sh.y1, sh.x2 - sh.x1, sh.y2 - sh.y1);
      } else if (sh.type === 'ellipse') {
        var cx = (sh.x1 + sh.x2) / 2, cy = (sh.y1 + sh.y2) / 2;
        var rx = Math.abs(sh.x2 - sh.x1) / 2, ry = Math.abs(sh.y2 - sh.y1) / 2;
        if (rx > 0.5 && ry > 0.5) {
          c.strokeStyle = sh.color;
          c.lineWidth = sh.size;
          c.beginPath();
          c.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
          c.stroke();
        }
      } else if (sh.type === 'blur') {
        drawBlurRect(c, sh);
      } else if (sh.type === 'text') {
        c.font = '700 ' + (sh.size || 16) + 'px system-ui, -apple-system, Segoe UI, sans-serif';
        c.fillStyle = sh.color;
        c.textBaseline = 'top';
        c.shadowColor = 'rgba(0,0,0,0.75)';
        c.shadowBlur = 3;
        var lines = String(sh.text || '').split('\n');
        var lh = Math.round((sh.size || 16) * 1.25);
        for (var li = 0; li < lines.length; li++) c.fillText(lines[li], sh.x, sh.y + li * lh);
      }
      c.restore();
    }

    function positionToolbars() {
      if (!sel || sel.w < 6 || sel.h < 6 || mode === 'select-new') {
        toolsBar.classList.remove('show');
        actionsBar.classList.remove('show');
        dimEl.style.display = 'none';
        return;
      }
      dimEl.textContent = Math.round(sel.w) + ' × ' + Math.round(sel.h);
      dimEl.style.display = 'block';
      dimEl.style.left = Math.max(4, Math.min(vw - 90, sel.x)) + 'px';
      dimEl.style.top = (sel.y > 24 ? sel.y - 22 : sel.y + 4) + 'px';

      toolsBar.classList.remove('ls-compact');
      toolsBar.classList.add('show');
      actionsBar.classList.add('show');

      var aW = actionsBar.offsetWidth || 280;
      var aH = actionsBar.offsetHeight || 34;
      var aTop = sel.y + sel.h + 6;
      if (aTop + aH > vh - 4) aTop = sel.y - aH - 6;
      if (aTop < 4) aTop = Math.max(4, sel.y + sel.h - aH - 6);
      var aLeft = Math.max(4, Math.min(vw - aW - 4, sel.x + sel.w - aW));
      actionsBar.style.left = Math.round(aLeft) + 'px';
      actionsBar.style.top = Math.round(aTop) + 'px';

      var tW = toolsBar.offsetWidth || 34;
      var tH = toolsBar.offsetHeight || 430;
      var tLeft = sel.x + sel.w + 6;
      if (tLeft + tW > vw - 4) tLeft = sel.x - tW - 6;
      if (tLeft < 4) tLeft = vw - tW - 6;
      var overlapsActionsX = (tLeft < aLeft + aW + 4) && (tLeft + tW + 4 > aLeft);
      var maxBottom = overlapsActionsX ? (aTop - 6) : (vh - 4);
      if (tH > maxBottom - 4) {
        toolsBar.classList.add('ls-compact');
        tW = toolsBar.offsetWidth || 28;
        tH = toolsBar.offsetHeight || 360;
        if (tLeft + tW > vw - 4) tLeft = vw - tW - 6;
      }
      var tTop = Math.min(maxBottom - tH, sel.y + sel.h - tH);
      tTop = Math.max(4, tTop);
      if (overlapsActionsX && tTop + tH > aTop - 4) {
        tLeft = Math.max(4, aLeft - tW - 6);
        tTop = Math.max(4, Math.min(vh - tH - 4, sel.y + sel.h - tH));
      }
      toolsBar.style.left = Math.round(tLeft) + 'px';
      toolsBar.style.top = Math.round(tTop) + 'px';
    }

    function render() {
      if (!isOpen || !ctx || !srcImg) return;
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, vw, vh);
      ctx.drawImage(srcImg, 0, 0, vw, vh);

      ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
      ctx.fillRect(0, 0, vw, vh);

      if (sel && sel.w > 1 && sel.h > 1) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(sel.x, sel.y, sel.w, sel.h);
        ctx.clip();
        ctx.drawImage(srcImg, 0, 0, vw, vh);
        for (var i = 0; i < shapes.length; i++) drawShape(ctx, shapes[i]);
        if (draftShape) drawShape(ctx, draftShape);
        ctx.restore();

        ctx.save();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(sel.x + 0.5, sel.y + 0.5, sel.w - 1, sel.h - 1);
        ctx.restore();

        var hs = getHandles(sel);
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#000432';
        ctx.lineWidth = 1;
        for (var h = 0; h < hs.length; h++) {
          ctx.fillRect(hs[h].x - HANDLE_SIZE / 2, hs[h].y - HANDLE_SIZE / 2, HANDLE_SIZE, HANDLE_SIZE);
          ctx.strokeRect(hs[h].x - HANDLE_SIZE / 2, hs[h].y - HANDLE_SIZE / 2, HANDLE_SIZE, HANDLE_SIZE);
        }
      }
      ctx.restore();
      positionToolbars();
    }

    function onPointerDown(ev) {
      if (ev.button !== 0) return;
      colorPop.classList.remove('open');
      commitTextEditor();
      var px = ev.clientX, py = ev.clientY;
      hintEl.style.display = 'none';

      var h = hitHandle(px, py);
      if (h && sel) {
        mode = 'resize';
        activeHandle = h.id;
        dragStart = { x: px, y: py };
        selStart = { x: sel.x, y: sel.y, w: sel.w, h: sel.h };
        canvas.setPointerCapture(ev.pointerId);
        return;
      }

      if (sel && inSel(px, py)) {
        if (tool === 'text') {
          openTextEditor(px, py);
          return;
        }
        if (tool === 'select') {
          mode = 'move';
          dragStart = { x: px, y: py };
          selStart = { x: sel.x, y: sel.y, w: sel.w, h: sel.h };
          canvas.setPointerCapture(ev.pointerId);
          return;
        }
        mode = 'draw';
        dragStart = { x: px, y: py };
        if (tool === 'pen' || tool === 'marker') {
          draftShape = { type: tool, pts: [{ x: px, y: py }], color: color, size: strokeSize };
        } else {
          draftShape = { type: tool, x1: px, y1: py, x2: px, y2: py, color: color, size: strokeSize };
        }
        canvas.setPointerCapture(ev.pointerId);
        render();
        return;
      }

      mode = 'select-new';
      dragStart = { x: px, y: py };
      sel = { x: px, y: py, w: 0, h: 0 };
      shapes = [];
      redoStack = [];
      canvas.setPointerCapture(ev.pointerId);
      render();
    }

    function onPointerMove(ev) {
      var px = Math.max(0, Math.min(vw, ev.clientX));
      var py = Math.max(0, Math.min(vh, ev.clientY));

      if (mode === 'none') {
        if (!sel) {
          hintEl.style.display = 'block';
          hintEl.style.left = Math.min(vw - 260, px + 14) + 'px';
          hintEl.style.top = Math.min(vh - 30, py + 14) + 'px';
          ov.style.cursor = 'crosshair';
          return;
        }
        var hh = hitHandle(px, py);
        if (hh) ov.style.cursor = hh.cur;
        else if (inSel(px, py)) ov.style.cursor = tool === 'select' ? 'move' : (tool === 'text' ? 'text' : 'crosshair');
        else ov.style.cursor = 'crosshair';
        return;
      }

      if (mode === 'select-new') {
        sel = normalizeRect(dragStart.x, dragStart.y, px, py);
        render();
        return;
      }

      if (mode === 'move' && selStart) {
        var dx = px - dragStart.x, dy = py - dragStart.y;
        sel.x = Math.max(0, Math.min(vw - selStart.w, selStart.x + dx));
        sel.y = Math.max(0, Math.min(vh - selStart.h, selStart.y + dy));
        render();
        return;
      }

      if (mode === 'resize' && selStart) {
        var l = selStart.x, t = selStart.y, r = selStart.x + selStart.w, b = selStart.y + selStart.h;
        if (activeHandle.indexOf('w') >= 0) l = px;
        if (activeHandle.indexOf('e') >= 0) r = px;
        if (activeHandle.indexOf('n') >= 0) t = py;
        if (activeHandle.indexOf('s') >= 0) b = py;
        sel = normalizeRect(l, t, r, b);
        render();
        return;
      }

      if (mode === 'draw' && draftShape) {
        if (draftShape.type === 'pen' || draftShape.type === 'marker') {
          draftShape.pts.push({ x: px, y: py });
        } else {
          var ex = px, ey = py;
          if (ev.shiftKey && (draftShape.type === 'rect' || draftShape.type === 'ellipse')) {
            var side = Math.max(Math.abs(px - draftShape.x1), Math.abs(py - draftShape.y1));
            ex = draftShape.x1 + (px >= draftShape.x1 ? side : -side);
            ey = draftShape.y1 + (py >= draftShape.y1 ? side : -side);
          } else if (ev.shiftKey && (draftShape.type === 'line' || draftShape.type === 'arrow')) {
            var ang = Math.round(Math.atan2(py - draftShape.y1, px - draftShape.x1) / (Math.PI / 4)) * (Math.PI / 4);
            var dist = Math.hypot(px - draftShape.x1, py - draftShape.y1);
            ex = draftShape.x1 + Math.cos(ang) * dist;
            ey = draftShape.y1 + Math.sin(ang) * dist;
          }
          draftShape.x2 = ex;
          draftShape.y2 = ey;
        }
        render();
      }
    }

    function onPointerUp(ev) {
      if (mode === 'none') return;
      try { canvas.releasePointerCapture(ev.pointerId); } catch (e) {}
      if (mode === 'select-new') {
        if (!sel || sel.w < 8 || sel.h < 8) sel = null;
        else if (tool === 'select') setTool('arrow');
      } else if (mode === 'draw' && draftShape) {
        var valid = (draftShape.pts && draftShape.pts.length > 1) ||
          (draftShape.x1 !== undefined && (Math.abs(draftShape.x2 - draftShape.x1) > 2 || Math.abs(draftShape.y2 - draftShape.y1) > 2));
        if (valid) {
          shapes.push(draftShape);
          redoStack = [];
        }
        draftShape = null;
      }
      mode = 'none';
      activeHandle = '';
      render();
    }

    function undo() {
      commitTextEditor();
      if (!shapes.length) return;
      redoStack.push(shapes.pop());
      render();
    }

    function redo() {
      commitTextEditor();
      if (!redoStack.length) return;
      shapes.push(redoStack.pop());
      render();
    }

    function selectFullScreen() {
      sel = { x: 0, y: 0, w: vw, h: vh };
      hintEl.style.display = 'none';
      if (tool === 'select') setTool('arrow');
      render();
    }

    function exportCroppedCanvas() {
      commitTextEditor();
      if (!srcImg) return null;
      var r = (sel && sel.w >= 4 && sel.h >= 4) ? sel : { x: 0, y: 0, w: vw, h: vh };
      var scaleX = srcImg.naturalWidth / vw;
      var scaleY = srcImg.naturalHeight / vh;
      var sx = Math.round(r.x * scaleX);
      var sy = Math.round(r.y * scaleY);
      var sw = Math.max(1, Math.round(r.w * scaleX));
      var sh = Math.max(1, Math.round(r.h * scaleY));
      var out = document.createElement('canvas');
      out.width = sw;
      out.height = sh;
      var oc = out.getContext('2d');
      oc.drawImage(srcImg, sx, sy, sw, sh, 0, 0, sw, sh);
      oc.save();
      oc.scale(scaleX, scaleY);
      oc.translate(-r.x, -r.y);
      for (var i = 0; i < shapes.length; i++) drawShape(oc, shapes[i]);
      oc.restore();
      return out;
    }

    function canvasToBlob(c) {
      return new Promise(function (resolve) { c.toBlob(resolve, 'image/png'); });
    }

    function shotFilename() {
      var d = new Date();
      var p = function (n) { return String(n).padStart(2, '0'); };
      return 'EXTOS-shot-' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()) + '.png';
    }

    async function copyBlobToClipboard(blob) {
      try {
        if (navigator.clipboard && window.ClipboardItem) {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
          return true;
        }
      } catch (e) {}
      return false;
    }

    async function actionCopy() {
      var c = exportCroppedCanvas();
      if (!c) return;
      var blob = await canvasToBlob(c);
      var ok = blob ? await copyBlobToClipboard(blob) : false;
      close();
      toast(ok ? 'Screenshot copied to clipboard' : 'Clipboard copy blocked - use Save PNG');
    }

    async function actionAttachAI() {
      var c = exportCroppedCanvas();
      if (!c) return;
      var name = shotFilename();
      var dataUrl = c.toDataURL('image/png');
      var blob = await canvasToBlob(c);
      if (blob) copyBlobToClipboard(blob);
      var sent = postImageToGemini(dataUrl, name);
      close();
      if (ui.promptInput) {
        try { ui.promptInput.focus(); } catch (e) {}
      }
      toast(sent ? 'Screenshot attached to Gemini (+ copied to clipboard)' : 'Screenshot copied to clipboard - press Ctrl+V in AI pane');
    }

    function actionSave() {
      var c = exportCroppedCanvas();
      if (!c) return;
      var a = document.createElement('a');
      a.download = shotFilename();
      a.href = c.toDataURL('image/png');
      document.body.appendChild(a);
      a.click();
      a.remove();
      close();
      toast('Saved ' + a.download);
    }

    function actionPrint() {
      var c = exportCroppedCanvas();
      if (!c) return;
      var dataUrl = c.toDataURL('image/png');
      close();
      var f = document.createElement('iframe');
      f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
      document.body.appendChild(f);
      var doc = f.contentWindow.document;
      doc.open();
      doc.write('<html><body style="margin:0;display:flex;align-items:center;justify-content:center;"><img src="' + dataUrl + '" style="max-width:100%;max-height:100vh;" onload="window.print();"></body></html>');
      doc.close();
      setTimeout(function () { if (f.parentNode) f.parentNode.removeChild(f); }, 60000);
    }

    async function actionGoogleSearch() {
      var c = exportCroppedCanvas();
      if (!c) return;
      var blob = await canvasToBlob(c);
      if (blob) await copyBlobToClipboard(blob);
      close();
      window.open('https://lens.google.com/', '_blank', 'noopener');
      toast('Copied screenshot - press Ctrl+V on Google Lens');
    }

    async function actionShare() {
      var c = exportCroppedCanvas();
      if (!c) return;
      var name = shotFilename();
      var blob = await canvasToBlob(c);
      if (blob && navigator.share && navigator.canShare) {
        try {
          var f = new File([blob], name, { type: 'image/png' });
          if (navigator.canShare({ files: [f] })) {
            await navigator.share({ files: [f], title: name });
            close();
            return;
          }
        } catch (e) {}
      }
      var dataUrl = c.toDataURL('image/png');
      if (blob) copyBlobToClipboard(blob);
      var w = window.open('', '_blank');
      if (w) {
        w.document.title = name;
        w.document.body.style.cssText = 'margin:0;background:#000432;display:flex;align-items:center;justify-content:center;min-height:100vh;';
        var im = w.document.createElement('img');
        im.src = dataUrl;
        im.style.cssText = 'max-width:100%;max-height:100vh;box-shadow:0 8px 32px rgba(0,0,0,0.7);';
        w.document.body.appendChild(im);
      }
      close();
      toast('Opened screenshot in new tab (+ copied)');
    }

    function close() {
      if (!isOpen) return;
      commitTextEditor();
      isOpen = false;
      mode = 'none';
      sel = null;
      shapes = [];
      redoStack = [];
      draftShape = null;
      srcImg = null;
      if (ov) ov.classList.remove('open');
      if (toolsBar) toolsBar.classList.remove('show');
      if (actionsBar) actionsBar.classList.remove('show');
      if (colorPop) colorPop.classList.remove('open');
      if (dimEl) dimEl.style.display = 'none';
      if (ui.shotBtn) ui.shotBtn.classList.remove('is-active');
    }

    async function open() {
      if (isOpen) { close(); return; }
      ensureDom();
      if (ui.shotBtn) ui.shotBtn.classList.add('is-active');
      var dataUrl = await captureViaChrome();
      if (!dataUrl) dataUrl = await captureViaDisplayMedia();
      if (!dataUrl) {
        if (ui.shotBtn) ui.shotBtn.classList.remove('is-active');
        toast('Screenshot capture unavailable in this window');
        return;
      }
      var img = new Image();
      img.onload = function () {
        srcImg = img;
        vw = window.innerWidth;
        vh = window.innerHeight;
        dpr = window.devicePixelRatio || 1;
        canvas.width = Math.round(vw * dpr);
        canvas.height = Math.round(vh * dpr);
        sel = null;
        shapes = [];
        redoStack = [];
        draftShape = null;
        mode = 'none';
        isOpen = true;
        setTool('select');
        ov.classList.add('open');
        hintEl.style.display = 'block';
        hintEl.style.left = Math.round(vw / 2 - 140) + 'px';
        hintEl.style.top = '18px';
        render();
      };
      img.onerror = function () {
        if (ui.shotBtn) ui.shotBtn.classList.remove('is-active');
        toast('Failed to decode screenshot');
      };
      img.src = dataUrl;
    }

    document.addEventListener('keydown', function (ev) {
      if (ev.altKey && ev.shiftKey && (ev.key === 'S' || ev.key === 's')) {
        ev.preventDefault();
        open();
        return;
      }
      if (!isOpen) return;
      if (textEd && textEd.style.display !== 'none') return;
      var k = ev.key.toLowerCase();
      if (ev.key === 'Escape') { ev.preventDefault(); close(); return; }
      if ((ev.ctrlKey || ev.metaKey) && k === 'z') { ev.preventDefault(); if (ev.shiftKey) redo(); else undo(); return; }
      if ((ev.ctrlKey || ev.metaKey) && k === 'y') { ev.preventDefault(); redo(); return; }
      if ((ev.ctrlKey || ev.metaKey) && k === 'c') { ev.preventDefault(); actionCopy(); return; }
      if ((ev.ctrlKey || ev.metaKey) && k === 's') { ev.preventDefault(); actionSave(); return; }
      if ((ev.ctrlKey || ev.metaKey) && k === 'p') { ev.preventDefault(); actionPrint(); return; }
      if ((ev.ctrlKey || ev.metaKey) && k === 'a') { ev.preventDefault(); selectFullScreen(); return; }
      if (ev.key === 'Enter' && sel) { ev.preventDefault(); actionAttachAI(); return; }
      if (!ev.ctrlKey && !ev.metaKey && !ev.altKey) {
        if (k === 'v') setTool('select');
        else if (k === 'p') setTool('pen');
        else if (k === 'l') setTool('line');
        else if (k === 'a') setTool('arrow');
        else if (k === 'r') setTool('rect');
        else if (k === 'e') setTool('ellipse');
        else if (k === 'm') setTool('marker');
        else if (k === 't') setTool('text');
        else if (k === 'b') setTool('blur');
        else if (sel && (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight' || ev.key === 'ArrowUp' || ev.key === 'ArrowDown')) {
          ev.preventDefault();
          var step = ev.shiftKey ? 10 : 1;
          if (ev.key === 'ArrowLeft') sel.x = Math.max(0, sel.x - step);
          if (ev.key === 'ArrowRight') sel.x = Math.min(vw - sel.w, sel.x + step);
          if (ev.key === 'ArrowUp') sel.y = Math.max(0, sel.y - step);
          if (ev.key === 'ArrowDown') sel.y = Math.min(vh - sel.h, sel.y + step);
          render();
        }
      }
    });

    function render() {
      if (!isOpen || !ctx) return;
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, vw, vh);
      if (srcImg) ctx.drawImage(srcImg, 0, 0, vw, vh);

      ctx.fillStyle = srcImg ? 'rgba(0, 0, 0, 0.52)' : 'rgba(0, 0, 0, 0.36)';
      ctx.fillRect(0, 0, vw, vh);

      if (sel && sel.w > 1 && sel.h > 1) {
        if (!srcImg) ctx.clearRect(sel.x, sel.y, sel.w, sel.h);
        ctx.save();
        ctx.beginPath();
        ctx.rect(sel.x, sel.y, sel.w, sel.h);
        ctx.clip();
        if (srcImg) ctx.drawImage(srcImg, 0, 0, vw, vh);
        for (var i = 0; i < shapes.length; i++) drawShape(ctx, shapes[i]);
        if (draftShape) drawShape(ctx, draftShape);
        ctx.restore();

        ctx.save();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(sel.x + 0.5, sel.y + 0.5, sel.w - 1, sel.h - 1);
        ctx.restore();

        var hs = getHandles(sel);
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#000432';
        ctx.lineWidth = 1;
        for (var h = 0; h < hs.length; h++) {
          ctx.fillRect(hs[h].x - HANDLE_SIZE / 2, hs[h].y - HANDLE_SIZE / 2, HANDLE_SIZE, HANDLE_SIZE);
          ctx.strokeRect(hs[h].x - HANDLE_SIZE / 2, hs[h].y - HANDLE_SIZE / 2, HANDLE_SIZE, HANDLE_SIZE);
        }
      }
      ctx.restore();
      positionToolbars();
    }

    function exportCroppedCanvas() {
      commitTextEditor();
      var r = (sel && sel.w >= 4 && sel.h >= 4) ? sel : { x: 0, y: 0, w: vw, h: vh };
      var scaleX = srcImg ? (srcImg.naturalWidth / vw) : dpr;
      var scaleY = srcImg ? (srcImg.naturalHeight / vh) : dpr;
      var sx = Math.round(r.x * scaleX);
      var sy = Math.round(r.y * scaleY);
      var sw = Math.max(1, Math.round(r.w * scaleX));
      var sh = Math.max(1, Math.round(r.h * scaleY));
      var out = document.createElement('canvas');
      out.width = sw;
      out.height = sh;
      var oc = out.getContext('2d');
      if (srcImg) {
        oc.drawImage(srcImg, sx, sy, sw, sh, 0, 0, sw, sh);
      } else {
        oc.fillStyle = '#000432';
        oc.fillRect(0, 0, sw, sh);
      }
      oc.save();
      oc.scale(scaleX, scaleY);
      oc.translate(-r.x, -r.y);
      for (var i = 0; i < shapes.length; i++) drawShape(oc, shapes[i]);
      oc.restore();
      return out;
    }

    async function open() {
      if (shotOpening) return;
      if (isOpen) { close(); return; }
      shotOpening = true;
      ensureDom();
      if (ui.shotBtn) ui.shotBtn.classList.add('is-active');
      var dataUrl = await captureViaChrome();
      shotOpening = false;

      function launchOverlay(imgObj) {
        srcImg = imgObj || null;
        vw = window.innerWidth;
        vh = window.innerHeight;
        dpr = window.devicePixelRatio || 1;
        canvas.width = Math.round(vw * dpr);
        canvas.height = Math.round(vh * dpr);
        sel = null;
        shapes = [];
        redoStack = [];
        draftShape = null;
        mode = 'none';
        isOpen = true;
        setTool('select');
        ov.classList.toggle('ls-live', !srcImg);
        ov.classList.add('open');
        hintEl.textContent = srcImg
          ? 'Select area (drag or double-click for full screen, Esc to cancel)'
          : 'Live overlay (click EXTOS Bridge icon once for full pixel capture, Esc to cancel)';
        hintEl.style.display = 'block';
        hintEl.style.left = Math.round(Math.max(12, vw / 2 - 180)) + 'px';
        hintEl.style.top = '18px';
        render();
      }

      if (!dataUrl) {
        launchOverlay(null);
        return;
      }
      var img = new Image();
      img.onload = function () { launchOverlay(img); };
      img.onerror = function () { launchOverlay(null); };
      img.src = dataUrl;
    }

    window.ExtLightshot = { open: open, close: close };
  })();

  /* EXTOS_INTERNAL_TABS_V1 - Open new-tab links inside EXTOS instead of Chrome new tabs */
  (function initExtosTabs() {
    var LS_CAPTURE_KEY = 'extos:capture-new-tabs';
    var captureEnabled = true;
    try {
      if (localStorage.getItem(LS_CAPTURE_KEY) === '0') captureEnabled = false;
    } catch (e) {}

    var tabs = [];
    var activeTabId = null;
    var overlayOpen = false;
    var nextTabSeq = 1;
    var myTabId = null;
    var myWindowId = null;
    var bypassUntil = 0;
    var lastOpenUrl = '';
    var lastOpenAt = 0;
    var claimedTabs = {};
    var pendingTabs = {};
    var nativeWindowOpen = typeof window.open === 'function' ? window.open.bind(window) : null;

    var overlayEl, listEl, urlInput, viewportEl, captureBtn, reloadBtn, toLeftBtn, popoutBtn;

    function toast(msg) {
      if (typeof window.devToast === 'function') window.devToast(msg, 2400);
      else if (window.PatchOrchestrator) window.PatchOrchestrator.addLog('INFO', msg);
    }

    function isInterceptableUrl(raw) {
      var s = String(raw || '').trim();
      return /^https?:\/\//i.test(s);
    }

    function normalizeInputUrl(raw) {
      var s = String(raw || '').trim();
      if (!s) return '';
      if (/^https?:\/\//i.test(s)) return s;
      if (/^localhost(:\d+)?(\/|$)/i.test(s)) return 'http://' + s;
      if (/^[\w-]+(\.[\w-]+)+([\/:?#].*)?$/i.test(s) && s.indexOf(' ') < 0) return 'https://' + s;
      return 'https://www.google.com/search?q=' + encodeURIComponent(s);
    }

    function labelFromUrl(url) {
      if (!url) return 'New Tab';
      try {
        var u = new URL(url);
        var host = u.hostname.replace(/^www\./i, '');
        var seg = u.pathname && u.pathname !== '/' ? u.pathname.replace(/\/$/, '') : '';
        return seg ? (host + seg.slice(0, 22)) : host;
      } catch (e) {
        return String(url).slice(0, 28);
      }
    }

    function faviconForUrl(url) {
      if (!isInterceptableUrl(url)) return '';
      try {
        var u = new URL(url);
        return 'https://www.google.com/s2/favicons?sz=32&domain=' + encodeURIComponent(u.hostname);
      } catch (e) {
        return '';
      }
    }

    function injectTabStyles() {
      if (document.getElementById('extos-tabs-style')) return;
      var st = document.createElement('style');
      st.id = 'extos-tabs-style';
      st.textContent =
        '#cmd-btn-tabs{display:inline-flex;align-items:center;gap:5px;height:24px;padding:0 7px;' +
        'background:#000432;color:#ffffff;border:1px solid rgba(255,255,255,0.32);border-radius:6px;' +
        'font:700 10px ui-monospace,Menlo,Consolas,monospace;letter-spacing:0.2px;cursor:pointer;' +
        'white-space:nowrap;flex-shrink:0;outline:none;line-height:1;}' +
        '#cmd-btn-tabs:hover{border-color:#00ff88;}' +
        '#cmd-btn-tabs.has-tabs{border-color:#38bdf8;}' +
        '#cmd-btn-tabs.is-open{background:#0d1f66;border-color:#00ff88;}' +
        '#cmd-tabs-dot{width:6px;height:6px;border-radius:50%;background:#64748b;flex-shrink:0;}' +
        '#cmd-tabs-dot.on{background:#00ff88;box-shadow:0 0 6px rgba(0,255,136,0.7);}' +
        '#extos-tabs-overlay{position:fixed;top:0;left:0;right:0;bottom:38px;background:#000432;' +
        'display:flex;flex-direction:column;z-index:9000;visibility:hidden;opacity:0;pointer-events:none;' +
        'font:12px system-ui,-apple-system,Segoe UI,sans-serif;color:#ffffff;}' +
        '#extos-tabs-overlay.open{visibility:visible;opacity:1;pointer-events:auto;}' +
        '#extos-tabs-strip{display:flex;align-items:center;gap:4px;height:32px;padding:0 6px;' +
        'background:#020624;border-bottom:1px solid rgba(255,255,255,0.16);flex-shrink:0;user-select:none;}' +
        '#extos-tab-workspace{display:inline-flex;align-items:center;gap:4px;height:24px;padding:0 8px;' +
        'border-radius:5px;background:#0b1548;color:#38bdf8;border:1px solid rgba(56,189,248,0.45);' +
        'font:700 10px ui-monospace,Menlo,Consolas,monospace;cursor:pointer;white-space:nowrap;flex-shrink:0;}' +
        '#extos-tab-workspace:hover{border-color:#00ff88;color:#ffffff;}' +
        '#extos-tabs-list{display:flex;align-items:center;gap:3px;flex:1;min-width:0;overflow-x:auto;scrollbar-width:none;}' +
        '#extos-tabs-list::-webkit-scrollbar{display:none;}' +
        '.extos-tab-item{display:inline-flex;align-items:center;gap:5px;height:24px;max-width:196px;min-width:76px;' +
        'padding:0 5px 0 8px;border-radius:5px;background:rgba(255,255,255,0.06);color:#cbd5e1;' +
        'border:1px solid rgba(255,255,255,0.14);font:600 11px system-ui,-apple-system,Segoe UI,sans-serif;' +
        'cursor:pointer;flex-shrink:0;}' +
        '.extos-tab-item:hover{background:rgba(255,255,255,0.12);color:#ffffff;}' +
        '.extos-tab-item.active{background:#0d1f66;color:#ffffff;border-color:#00ff88;}' +
        '.extos-tab-fav{width:13px;height:13px;border-radius:2px;flex-shrink:0;object-fit:contain;}' +
        '.extos-tab-title{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;min-width:0;}' +
        '.extos-tab-close{background:transparent;border:none;color:#94a3b8;font-size:12px;line-height:1;' +
        'padding:1px 4px;border-radius:3px;cursor:pointer;flex-shrink:0;}' +
        '.extos-tab-close:hover{background:rgba(255,77,109,0.28);color:#ff4d6d;}' +
        '.extos-strip-btn{height:24px;padding:0 7px;border-radius:5px;background:rgba(255,255,255,0.07);' +
        'color:#e2e8f0;border:1px solid rgba(255,255,255,0.22);font:700 10px ui-monospace,Menlo,Consolas,monospace;' +
        'cursor:pointer;white-space:nowrap;flex-shrink:0;}' +
        '.extos-strip-btn:hover{border-color:#00ff88;color:#ffffff;}' +
        '#extos-tab-capture-btn.on{border-color:rgba(0,255,136,0.55);color:#00ff88;}' +
        '#extos-tabs-toolbar{display:flex;align-items:center;gap:5px;height:32px;padding:0 8px;' +
        'background:#050b33;border-bottom:1px solid rgba(255,255,255,0.14);flex-shrink:0;}' +
        '#extos-tab-url{flex:1;min-width:0;height:24px;padding:0 8px;border-radius:5px;background:#000432;' +
        'color:#ffffff;border:1px solid rgba(255,255,255,0.24);font:11px ui-monospace,Menlo,Consolas,monospace;outline:none;}' +
        '#extos-tab-url:focus{border-color:#38bdf8;}' +
        '#extos-tabs-viewport{position:relative;flex:1;min-height:0;background:#000432;overflow:hidden;}' +
        '.extos-tab-pane{position:absolute;inset:0;display:none;background:#ffffff;}' +
        '.extos-tab-pane.active{display:flex;flex-direction:column;}' +
        '.extos-tab-pane.is-start{background:#000432;color:#ffffff;align-items:center;justify-content:center;padding:24px;overflow:auto;}' +
        '.extos-tab-frame{width:100%;height:100%;border:0;background:#ffffff;flex:1;}' +
        '.extos-start-card{width:100%;max-width:560px;background:rgba(255,255,255,0.04);' +
        'border:1px solid rgba(255,255,255,0.16);border-radius:10px;padding:20px;box-sizing:border-box;}' +
        '.extos-start-title{font:700 13px ui-monospace,Menlo,Consolas,monospace;color:#38bdf8;margin-bottom:12px;letter-spacing:0.6px;}' +
        '.extos-start-form{display:flex;gap:6px;margin-bottom:14px;}' +
        '.extos-start-input{flex:1;min-width:0;height:32px;padding:0 10px;border-radius:6px;background:#020624;' +
        'color:#ffffff;border:1px solid rgba(255,255,255,0.28);font:12px ui-monospace,Menlo,Consolas,monospace;outline:none;}' +
        '.extos-start-input:focus{border-color:#00ff88;}' +
        '.extos-start-go{height:32px;padding:0 14px;border-radius:6px;background:#00ff88;color:#000432;' +
        'border:none;font:800 11px ui-monospace,Menlo,Consolas,monospace;cursor:pointer;}' +
        '.extos-start-grid{display:flex;flex-wrap:wrap;gap:6px;}' +
        '.extos-start-chip{padding:5px 10px;border-radius:6px;background:#0b1548;color:#e2e8f0;' +
        'border:1px solid rgba(255,255,255,0.18);font:700 10px ui-monospace,Menlo,Consolas,monospace;cursor:pointer;}' +
        '.extos-start-chip:hover{border-color:#00ff88;color:#00ff88;}' +
        '.extos-start-note{margin-top:12px;font:10px ui-monospace,Menlo,Consolas,monospace;color:#7c8bb5;}';
      document.head.appendChild(st);
    }

    function syncOverlayBounds() {
      if (!overlayEl) return;
      var bottomPx = 38;
      if (ui.dock) {
        var r = ui.dock.getBoundingClientRect();
        if (r && r.height > 0) bottomPx = Math.max(30, Math.round(window.innerHeight - r.top));
      }
      overlayEl.style.bottom = bottomPx + 'px';
      if (ui.drawer) {
        var dz = parseInt(window.getComputedStyle(ui.drawer).zIndex, 10);
        if (dz && dz > 50) overlayEl.style.zIndex = String(Math.min(9000, dz - 10));
      }
    }

    function syncDockBtn() {
      if (!ui.tabsBtn) return;
      ui.tabsBtn.classList.toggle('has-tabs', tabs.length > 0);
      ui.tabsBtn.classList.toggle('is-open', overlayOpen);
      if (ui.tabsDot) ui.tabsDot.classList.toggle('on', captureEnabled);
      if (ui.tabsCount) ui.tabsCount.textContent = tabs.length ? ('TABS (' + tabs.length + ')') : 'TABS';
      ui.tabsBtn.title = 'EXTOS New Tabs (' + (captureEnabled ? 'Auto-Capture ON' : 'Auto-Capture OFF') +
        ') | Click: open/toggle tabs | Right-click: toggle capture';
      if (captureBtn) {
        captureBtn.classList.toggle('on', captureEnabled);
        captureBtn.textContent = captureEnabled ? 'CAPTURE: ON' : 'CAPTURE: OFF';
      }
    }

    function ensureOverlay() {
      if (overlayEl) return;
      injectTabStyles();
      overlayEl = el('div', 'extos-tabs-overlay');

      var strip = el('div', 'extos-tabs-strip');
      var wsBtn = el('button', 'extos-tab-workspace', '', '\u26A1 SPLIT');
      wsBtn.type = 'button';
      wsBtn.title = 'Return to 50/50 Split Workspace (Esc)';
      wsBtn.addEventListener('click', function () { setOverlayOpen(false); });

      listEl = el('div', 'extos-tabs-list');

      var addBtn = el('button', 'extos-tab-add', 'extos-strip-btn', '+');
      addBtn.type = 'button';
      addBtn.title = 'New EXTOS Tab (Alt+T)';
      addBtn.addEventListener('click', function () { openTab('', 'New Tab'); });

      captureBtn = el('button', 'extos-tab-capture-btn', 'extos-strip-btn', '');
      captureBtn.type = 'button';
      captureBtn.title = 'Open new-tab links inside EXTOS instead of Chrome';
      captureBtn.addEventListener('click', function () { toggleCapture(); });

      var closeAllBtn = el('button', 'extos-tab-close-all', 'extos-strip-btn', 'CLOSE ALL');
      closeAllBtn.type = 'button';
      closeAllBtn.addEventListener('click', function () { closeAllTabs(); });

      [wsBtn, listEl, addBtn, captureBtn, closeAllBtn].forEach(function (n) { strip.appendChild(n); });

      var toolbar = el('div', 'extos-tabs-toolbar');
      reloadBtn = el('button', 'extos-tab-reload', 'extos-strip-btn', '\u21BB');
      reloadBtn.type = 'button';
      reloadBtn.title = 'Reload current EXTOS tab';
      reloadBtn.addEventListener('click', function () {
        var t = getActiveTab();
        if (t && t.url && t.frame) loadUrlIntoFrame(t.frame, t.url);
      });

      urlInput = el('input', 'extos-tab-url');
      urlInput.type = 'text';
      urlInput.autocomplete = 'off';
      urlInput.spellcheck = false;
      urlInput.placeholder = 'Enter URL or search... (Enter to open in this EXTOS tab)';
      urlInput.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          var target = normalizeInputUrl(urlInput.value);
          if (!target) return;
          var t = getActiveTab();
          if (t) navigateTab(t.id, target);
          else openTab(target);
        }
      });

      toLeftBtn = el('button', 'extos-tab-to-left', 'extos-strip-btn', '\u25E7 LEFT');
      toLeftBtn.type = 'button';
      toLeftBtn.title = 'Load this URL into the Left Split Pane';
      toLeftBtn.addEventListener('click', function () {
        var t = getActiveTab();
        var left = document.getElementById('viewTop');
        if (t && t.url && left) {
          loadUrlIntoFrame(left, t.url);
          setOverlayOpen(false);
          toast('Loaded in left split pane');
        }
      });

      popoutBtn = el('button', 'extos-tab-popout', 'extos-strip-btn', '\u2197 CHROME');
      popoutBtn.type = 'button';
      popoutBtn.title = 'Open this URL in a normal Chrome tab';
      popoutBtn.addEventListener('click', function () {
        var t = getActiveTab();
        if (t && t.url) openInChromeTab(t.url);
      });

      [reloadBtn, urlInput, toLeftBtn, popoutBtn].forEach(function (n) { toolbar.appendChild(n); });

      viewportEl = el('div', 'extos-tabs-viewport');

      overlayEl.appendChild(strip);
      overlayEl.appendChild(toolbar);
      overlayEl.appendChild(viewportEl);
      document.body.appendChild(overlayEl);

      window.addEventListener('resize', syncOverlayBounds);
      syncOverlayBounds();
      syncDockBtn();
    }

    function getActiveTab() {
      for (var i = 0; i < tabs.length; i++) {
        if (tabs[i].id === activeTabId) return tabs[i];
      }
      return null;
    }

    function setOverlayOpen(open) {
      ensureOverlay();
      overlayOpen = !!open && tabs.length > 0;
      syncOverlayBounds();
      overlayEl.classList.toggle('open', overlayOpen);
      syncDockBtn();
    }

    function renderTabStrip() {
      if (!listEl) return;
      listEl.textContent = '';
      var active = getActiveTab();
      tabs.forEach(function (t) {
        var item = el('div', '', 'extos-tab-item' + (t.id === activeTabId ? ' active' : ''));
        item.title = t.url || 'EXTOS New Tab';

        var favSrc = faviconForUrl(t.url);
        if (favSrc) {
          var fav = document.createElement('img');
          fav.className = 'extos-tab-fav';
          fav.src = favSrc;
          fav.alt = '';
          fav.addEventListener('error', function () { fav.style.display = 'none'; });
          item.appendChild(fav);
        }

        item.appendChild(el('span', '', 'extos-tab-title', t.title || labelFromUrl(t.url)));

        var closeBtn = el('button', '', 'extos-tab-close', '\u2715');
        closeBtn.type = 'button';
        closeBtn.title = 'Close tab';
        closeBtn.addEventListener('click', function (ev) {
          ev.stopPropagation();
          closeTab(t.id);
        });
        item.appendChild(closeBtn);

        item.addEventListener('click', function () { activateTab(t.id); });
        item.addEventListener('auxclick', function (ev) {
          if (ev.button === 1) {
            ev.preventDefault();
            closeTab(t.id);
          }
        });
        listEl.appendChild(item);
      });

      if (urlInput) urlInput.value = active ? (active.url || '') : '';
      if (reloadBtn) reloadBtn.disabled = !(active && active.url);
      if (toLeftBtn) toLeftBtn.disabled = !(active && active.url);
      if (popoutBtn) popoutBtn.disabled = !(active && active.url);
      syncDockBtn();
    }

    function buildStartPane(tabObj) {
      tabObj.pane.textContent = '';
      tabObj.pane.classList.add('is-start');
      var card = el('div', '', 'extos-start-card');
      card.appendChild(el('div', '', 'extos-start-title', 'EXTOS NEW TAB'));

      var form = document.createElement('form');
      form.className = 'extos-start-form';
      var inp = el('input', '', 'extos-start-input');
      inp.type = 'text';
      inp.placeholder = 'Paste URL or type search...';
      inp.autocomplete = 'off';
      var goBtn = el('button', '', 'extos-start-go', 'OPEN');
      goBtn.type = 'submit';
      form.appendChild(inp);
      form.appendChild(goBtn);
      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var target = normalizeInputUrl(inp.value);
        if (target) navigateTab(tabObj.id, target);
      });
      card.appendChild(form);

      var grid = el('div', '', 'extos-start-grid');
      var quick = [
        { name: 'Google', url: 'https://www.google.com/' },
        { name: 'GitHub', url: 'https://github.com/888znq' },
        { name: 'Gemini', url: GEMINI_URL }
      ];
      var srcRepos = repos.length ? repos.slice(0, 8) : [];
      srcRepos.forEach(function (r) {
        if (r && r.url) quick.push({ name: r.name, url: r.url });
      });
      quick.forEach(function (q) {
        var chip = el('button', '', 'extos-start-chip', q.name);
        chip.type = 'button';
        chip.addEventListener('click', function () { navigateTab(tabObj.id, q.url); });
        grid.appendChild(chip);
      });
      card.appendChild(grid);
      card.appendChild(el('div', '', 'extos-start-note',
        'Links opened in a new tab automatically route here while CAPTURE is ON. Press Esc to jump back to Split View.'));
      tabObj.pane.appendChild(card);
      setTimeout(function () { try { inp.focus(); } catch (e) {} }, 20);
    }

    function attachFrameHooks(tabObj) {
      if (!tabObj || !tabObj.frame) return;
      tabObj.frame.addEventListener('load', function () {
        try {
          var fdoc = tabObj.frame.contentDocument;
          var fwin = tabObj.frame.contentWindow;
          if (fdoc) {
            if (fdoc.title) {
              tabObj.title = fdoc.title;
              renderTabStrip();
            }
            if (fwin && fwin.location && isInterceptableUrl(fwin.location.href)) {
              tabObj.url = fwin.location.href;
              renderTabStrip();
            }
            hookDocument(fdoc, fwin);
          }
        } catch (e) {}
      });
    }

    function navigateTab(id, url) {
      var tabObj = null;
      for (var i = 0; i < tabs.length; i++) {
        if (tabs[i].id === id) { tabObj = tabs[i]; break; }
      }
      if (!tabObj) return;
      tabObj.url = url;
      tabObj.title = labelFromUrl(url);
      tabObj.pane.classList.remove('is-start');
      if (!tabObj.frame) {
        tabObj.pane.textContent = '';
        var f = document.createElement('iframe');
        f.className = 'extos-tab-frame';
        f.setAttribute('allow', 'clipboard-read; clipboard-write; microphone; camera; fullscreen; autoplay; display-capture');
        f.setAttribute('referrerpolicy', 'no-referrer-when-downgrade');
        tabObj.frame = f;
        tabObj.pane.appendChild(f);
        attachFrameHooks(tabObj);
      }
      loadUrlIntoFrame(tabObj.frame, url);
      renderTabStrip();
    }

    function activateTab(id) {
      activeTabId = id;
      tabs.forEach(function (t) {
        t.pane.classList.toggle('active', t.id === activeTabId);
      });
      setOverlayOpen(true);
      renderTabStrip();
    }

    function openTab(url, title) {
      ensureOverlay();
      var cleanUrl = String(url || '').trim();
      if (cleanUrl && cleanUrl === lastOpenUrl && (Date.now() - lastOpenAt) < 250) {
        return getActiveTab();
      }
      if (cleanUrl) {
        lastOpenUrl = cleanUrl;
        lastOpenAt = Date.now();
      }

      var id = 'exttab-' + (nextTabSeq++);
      var pane = el('div', '', 'extos-tab-pane');
      viewportEl.appendChild(pane);
      var tabObj = {
        id: id,
        url: cleanUrl,
        title: title || labelFromUrl(cleanUrl),
        pane: pane,
        frame: null
      };
      tabs.push(tabObj);

      if (cleanUrl) {
        navigateTab(id, cleanUrl);
      } else {
        buildStartPane(tabObj);
      }
      activateTab(id);
      return tabObj;
    }

    function closeTab(id) {
      var idx = -1;
      for (var i = 0; i < tabs.length; i++) {
        if (tabs[i].id === id) { idx = i; break; }
      }
      if (idx < 0) return;
      var removed = tabs.splice(idx, 1)[0];
      if (removed && removed.pane && removed.pane.parentNode) removed.pane.parentNode.removeChild(removed.pane);

      if (!tabs.length) {
        activeTabId = null;
        setOverlayOpen(false);
        renderTabStrip();
        return;
      }
      if (activeTabId === id) {
        var next = tabs[Math.min(idx, tabs.length - 1)];
        activateTab(next.id);
      } else {
        renderTabStrip();
      }
    }

    function closeAllTabs() {
      tabs.forEach(function (t) {
        if (t.pane && t.pane.parentNode) t.pane.parentNode.removeChild(t.pane);
      });
      tabs = [];
      activeTabId = null;
      setOverlayOpen(false);
      renderTabStrip();
    }

    function openInChromeTab(url) {
      if (!url) return;
      bypassUntil = Date.now() + 2500;
      if (window.chrome && chrome.tabs && typeof chrome.tabs.create === 'function') {
        try {
          chrome.tabs.create({ url: url });
          return;
        } catch (e) {}
      }
      if (nativeWindowOpen) nativeWindowOpen(url, '_blank', 'noopener');
    }

    function toggleCapture() {
      captureEnabled = !captureEnabled;
      try { localStorage.setItem(LS_CAPTURE_KEY, captureEnabled ? '1' : '0'); } catch (e) {}
      syncDockBtn();
      toast(captureEnabled ? 'New tabs now open inside EXTOS' : 'New tabs now open in Chrome');
    }

    function toggleOverlay() {
      if (overlayOpen) {
        setOverlayOpen(false);
      } else if (tabs.length) {
        setOverlayOpen(true);
      } else {
        openTab('', 'New Tab');
      }
    }

    function claimChromeTab(tabId, url, title, tabWindowId) {
      if (!captureEnabled || Date.now() < bypassUntil) return;
      if (!isInterceptableUrl(url)) return;
      if (claimedTabs[tabId]) return;
      claimedTabs[tabId] = Date.now();
      Object.keys(claimedTabs).forEach(function (k) {
        if (Date.now() - claimedTabs[k] > 15000) delete claimedTabs[k];
      });
      if (pendingTabs[tabId]) {
        clearTimeout(pendingTabs[tabId]);
        delete pendingTabs[tabId];
      }

      openTab(url, title || '');

      if (window.chrome && chrome.tabs) {
        if (typeof chrome.tabs.remove === 'function') {
          try {
            chrome.tabs.remove(tabId, function () { void (chrome.runtime && chrome.runtime.lastError); });
          } catch (e) {}
        }
        if (myTabId != null && typeof chrome.tabs.update === 'function') {
          try {
            chrome.tabs.update(myTabId, { active: true }, function () { void (chrome.runtime && chrome.runtime.lastError); });
          } catch (e2) {}
        }
        if (myWindowId != null && tabWindowId != null && tabWindowId !== myWindowId &&
            chrome.windows && typeof chrome.windows.update === 'function') {
          try {
            chrome.windows.update(myWindowId, { focused: true }, function () { void (chrome.runtime && chrome.runtime.lastError); });
          } catch (e3) {}
        }
      }
    }

    function resolveMyTabId() {
      if (!window.chrome || !chrome.tabs) return;
      if (typeof chrome.tabs.getCurrent === 'function') {
        try {
          chrome.tabs.getCurrent(function (t) {
            if (t && t.id != null) {
              myTabId = t.id;
              myWindowId = t.windowId;
              return;
            }
            if (typeof chrome.tabs.query === 'function') {
              try {
                chrome.tabs.query({ active: true, currentWindow: true }, function (arr) {
                  if (arr && arr[0] && arr[0].id != null) {
                    myTabId = arr[0].id;
                    myWindowId = arr[0].windowId;
                  }
                });
              } catch (e2) {}
            }
          });
        } catch (e) {}
      }
    }

    function setupChromeInterceptors() {
      if (!window.chrome) return;
      resolveMyTabId();

      if (chrome.webNavigation && chrome.webNavigation.onCreatedNavigationTarget &&
          typeof chrome.webNavigation.onCreatedNavigationTarget.addListener === 'function') {
        chrome.webNavigation.onCreatedNavigationTarget.addListener(function (details) {
          if (!captureEnabled || Date.now() < bypassUntil || !details) return;
          if (myTabId != null && details.sourceTabId === myTabId && isInterceptableUrl(details.url)) {
            claimChromeTab(details.tabId, details.url, '', null);
          }
        });
      }

      if (chrome.tabs && chrome.tabs.onCreated && typeof chrome.tabs.onCreated.addListener === 'function') {
        chrome.tabs.onCreated.addListener(function (tab) {
          if (!captureEnabled || Date.now() < bypassUntil || !tab) return;
          if (myTabId == null) { resolveMyTabId(); return; }
          if (tab.id === myTabId || tab.openerTabId !== myTabId) return;
          var url = tab.pendingUrl || tab.url || '';
          if (isInterceptableUrl(url)) {
            claimChromeTab(tab.id, url, tab.title || '', tab.windowId);
          } else if (!url || url === 'about:blank') {
            pendingTabs[tab.id] = setTimeout(function () { delete pendingTabs[tab.id]; }, 3500);
          }
        });
      }

      if (chrome.tabs && chrome.tabs.onUpdated && typeof chrome.tabs.onUpdated.addListener === 'function') {
        chrome.tabs.onUpdated.addListener(function (tabId, changeInfo, tab) {
          if (!pendingTabs[tabId]) return;
          var url = (changeInfo && changeInfo.url) || (tab && (tab.pendingUrl || tab.url)) || '';
          if (!url || url === 'about:blank') return;
          if (isInterceptableUrl(url)) {
            claimChromeTab(tabId, url, (tab && tab.title) || '', tab ? tab.windowId : null);
          } else {
            clearTimeout(pendingTabs[tabId]);
            delete pendingTabs[tabId];
          }
        });
      }

      if (chrome.tabs && chrome.tabs.onRemoved && typeof chrome.tabs.onRemoved.addListener === 'function') {
        chrome.tabs.onRemoved.addListener(function (tabId) {
          if (pendingTabs[tabId]) {
            clearTimeout(pendingTabs[tabId]);
            delete pendingTabs[tabId];
          }
        });
      }
    }

    function hookDocument(doc, win) {
      if (!doc || doc.__extosTabHooked) return;
      doc.__extosTabHooked = true;

      function findAnchor(target) {
        return target && typeof target.closest === 'function' ? target.closest('a[href], area[href]') : null;
      }

      doc.addEventListener('click', function (ev) {
        if (!captureEnabled || ev.defaultPrevented || ev.button !== 0) return;
        var a = findAnchor(ev.target);
        if (!a || a.hasAttribute('download') || a.getAttribute('data-extos-native') === '1') return;
        var raw = (a.getAttribute('href') || '').trim();
        if (!raw || raw.charAt(0) === '#' || /^(javascript|mailto|tel):/i.test(raw)) return;
        var tgt = String(a.getAttribute('target') || '').trim().toLowerCase();
        var wantsNew = (tgt && tgt !== '_self' && tgt !== '_parent' && tgt !== '_top') ||
          ev.ctrlKey || ev.metaKey || ev.shiftKey;
        if (!wantsNew) return;
        var href = a.href;
        if (!isInterceptableUrl(href)) return;
        ev.preventDefault();
        ev.stopPropagation();
        openTab(href, (a.textContent || '').trim());
      }, true);

      doc.addEventListener('auxclick', function (ev) {
        if (!captureEnabled || ev.defaultPrevented || ev.button !== 1) return;
        var a = findAnchor(ev.target);
        if (!a || a.hasAttribute('download') || a.getAttribute('data-extos-native') === '1') return;
        var href = a.href;
        if (!isInterceptableUrl(href)) return;
        ev.preventDefault();
        ev.stopPropagation();
        openTab(href, (a.textContent || '').trim());
      }, true);

      if (win && typeof win.open === 'function' && !win.__extosOpenHooked) {
        var origOpen = win.open.bind(win);
        win.__extosOpenHooked = true;
        win.open = function (url, target, features) {
          if (!captureEnabled || Date.now() < bypassUntil) {
            return origOpen(url, target, features);
          }
          var raw = url == null ? '' : String(url).trim();
          if (!raw || raw === 'about:blank') {
            bypassUntil = Date.now() + 1200;
            return origOpen(url, target, features);
          }
          var resolved = '';
          try { resolved = new URL(raw, win.location.href).href; } catch (e) { resolved = raw; }
          if (isInterceptableUrl(resolved)) {
            var created = openTab(resolved);
            return (created && created.frame && created.frame.contentWindow) || {
              closed: false,
              focus: function () { if (created) activateTab(created.id); },
              close: function () { if (created) closeTab(created.id); }
            };
          }
          return origOpen(url, target, features);
        };
      }
    }

    hookDocument(document, window);
    setupChromeInterceptors();

    window.addEventListener('message', function (ev) {
      var d = ev && ev.data;
      if (!d || typeof d !== 'object') return;
      var u = d.openInExtosTab || d.extosOpenUrl;
      if (u && isInterceptableUrl(u)) openTab(u, d.title || '');
    });

    document.addEventListener('keydown', function (ev) {
      if (ev.altKey && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey) {
        var k = ev.key.toLowerCase();
        if (k === 't') {
          ev.preventDefault();
          openTab('', 'New Tab');
          return;
        }
        if (k === 'w' && overlayOpen && activeTabId) {
          ev.preventDefault();
          closeTab(activeTabId);
          return;
        }
      }
      if (ev.key === 'Escape' && overlayOpen) {
        var lsOv = document.getElementById('ls-overlay');
        if (lsOv && lsOv.classList.contains('open')) return;
        ev.preventDefault();
        setOverlayOpen(false);
      }
    });

    window.ExtosTabs = {
      open: openTab,
      close: closeTab,
      closeAll: closeAllTabs,
      toggleOverlay: toggleOverlay,
      toggleCapture: toggleCapture,
      setOverlayOpen: setOverlayOpen,
      syncDockBtn: syncDockBtn,
      isCaptureEnabled: function () { return captureEnabled; },
      getTabs: function () { return tabs.map(function (t) { return { id: t.id, url: t.url, title: t.title }; }); }
    };
  })();

  /* EXTOS_EVENT_FLASH_SUPPRESSOR_V1 - Visually disable EXTOS EVENT flash overlay while preserving all event logic */
  (function disableEventFlashUi() {
    var EVENT_TEXT_RE = /\bEXTOS\s*[•·\u2022\u00B7|]\s*EVENT\b/i;
    var FLASH_ID_CLS_RE = /(?:event[-_]?flash|extos[-_]?flash|extos[-_]?event|edge[-_]?flash|screen[-_]?flash|flash[-_]?vignette|vignette[-_]?flash|pulse[-_]?overlay|glow[-_]?overlay)/i;
    var BODY_FLASH_CLS_RE = /(?:event[-_]?flash|extos[-_]?flash|screen[-_]?flash|edge[-_]?flash)/i;
    var PROTECTED_ID_RE = /^(?:frame|panesWrapper|viewTop|viewBottom|tabBar|taskbarMain|devBottomBar|ext-voice-bar|apk-dock|warpBgCanvas|cmd-|ls-|extos-tab)/i;
    var SKIP_TAGS = { SCRIPT: 1, STYLE: 1, LINK: 1, META: 1, TITLE: 1, HEAD: 1, HTML: 1, BODY: 1, IFRAME: 1, CANVAS: 1, SVG: 1 };

    function isProtected(el) {
      if (!el || el.nodeType !== 1) return true;
      if (SKIP_TAGS[el.tagName]) return true;
      if (el.id && PROTECTED_ID_RE.test(el.id)) return true;
      return false;
    }

    function containsProtected(el) {
      if (!el || el.nodeType !== 1) return true;
      if (isProtected(el)) return true;
      if (el.querySelector && el.querySelector('#frame, #panesWrapper, #cmd-dock, #ls-overlay, #extos-tabs-overlay')) return true;
      return false;
    }

    function getOverlayRoot(el) {
      var cur = el;
      var root = null;
      var frame = document.getElementById('frame');
      while (cur && cur.nodeType === 1) {
        if (cur === document.body || cur === document.documentElement || cur === frame) break;
        if (!containsProtected(cur)) root = cur;
        cur = cur.parentElement;
      }
      return root;
    }

    function hideNode(el) {
      if (!el || el.nodeType !== 1 || containsProtected(el)) return;
      if (el.getAttribute('data-extos-event-flash-hidden') !== '1') {
        el.setAttribute('data-extos-event-flash-hidden', '1');
      }
      if (el.style && (el.style.getPropertyValue('display') !== 'none' || el.style.getPropertyPriority('display') !== 'important')) {
        el.style.setProperty('display', 'none', 'important');
        el.style.setProperty('opacity', '0', 'important');
        el.style.setProperty('visibility', 'hidden', 'important');
        el.style.setProperty('animation', 'none', 'important');
        el.style.setProperty('pointer-events', 'none', 'important');
      }
    }

    function isFullscreenVignetteOverlay(el, strictCyan) {
      if (!el || el.nodeType !== 1 || containsProtected(el)) return false;
      if ((el.textContent || '').trim()) return false;
      var cs;
      try { cs = window.getComputedStyle(el); } catch (e) { return false; }
      if (!cs || cs.position !== 'fixed' || cs.pointerEvents !== 'none') return false;
      var r = el.getBoundingClientRect();
      if (r.width < window.innerWidth * 0.9 || r.height < window.innerHeight * 0.9) return false;
      var hasFx = (cs.boxShadow && cs.boxShadow !== 'none') ||
        (cs.backgroundImage && cs.backgroundImage !== 'none') ||
        (cs.animationName && cs.animationName !== 'none') ||
        (cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent');
      if (!hasFx) return false;
      if (!strictCyan) return true;
      var blob = (cs.boxShadow || '') + ' ' + (cs.backgroundImage || '') + ' ' + (cs.borderColor || '');
      return /radial-gradient|rgba?\(\s*0\s*,\s*(?:1[89]\d|2\d\d)\s*,\s*2\d\d|rgba?\(\s*56\s*,\s*189\s*,\s*248|cyan/i.test(blob);
    }

    function hideSiblingVignettes() {
      var containers = [document.body, document.documentElement, document.getElementById('frame')];
      for (var c = 0; c < containers.length; c++) {
        var parent = containers[c];
        if (!parent || !parent.children) continue;
        for (var i = 0; i < parent.children.length; i++) {
          if (isFullscreenVignetteOverlay(parent.children[i], false)) hideNode(parent.children[i]);
        }
      }
    }

    function matchesFlashEl(el) {
      if (!el || el.nodeType !== 1 || isProtected(el)) return false;
      var idCls = (el.id || '') + ' ' + (typeof el.className === 'string' ? el.className : '');
      if (idCls.trim() && FLASH_ID_CLS_RE.test(idCls)) return true;
      var txt = el.textContent || '';
      if (txt.length <= 400 && EVENT_TEXT_RE.test(txt)) return true;
      if (el.shadowRoot && EVENT_TEXT_RE.test(el.shadowRoot.textContent || '')) return true;
      return false;
    }

    function inspectNode(node) {
      if (!node) return;
      var el = node.nodeType === 1 ? node : node.parentElement;
      if (!el || el.nodeType !== 1) return;
      if (el.getAttribute('data-extos-event-flash-hidden') === '1') {
        hideNode(el);
        return;
      }
      if (el.closest && el.closest('#panesWrapper, #tabBar, #taskbarMain, #cmd-dock, #cmd-ai-menu, #cmd-repo-menu, #cmd-log-drawer, #cmd-err-banner, #cmd-cfg-modal, #cmd-hc-popover, #ls-overlay, #extos-tabs-overlay')) {
        return;
      }
      var root = getOverlayRoot(el);
      if (matchesFlashEl(el) || (root && matchesFlashEl(root))) {
        if (root) hideNode(root);
        hideSiblingVignettes();
        return;
      }
      if (root && isFullscreenVignetteOverlay(root, true)) {
        hideNode(root);
        return;
      }
      if (el.querySelectorAll && !containsProtected(el)) {
        var kids = el.querySelectorAll('*');
        for (var i = 0; i < kids.length; i++) {
          if (matchesFlashEl(kids[i])) {
            var kr = getOverlayRoot(kids[i]);
            if (kr) hideNode(kr);
            hideSiblingVignettes();
            return;
          }
        }
      }
    }

    function stripBodyFlashClasses() {
      [document.documentElement, document.body].forEach(function (target) {
        if (!target || !target.classList) return;
        Array.prototype.slice.call(target.classList).forEach(function (cls) {
          if (BODY_FLASH_CLS_RE.test(cls)) target.classList.remove(cls);
        });
      });
    }

    function scanTopLevel() {
      stripBodyFlashClasses();
      var containers = [document.body, document.documentElement, document.getElementById('frame')];
      for (var c = 0; c < containers.length; c++) {
        var parent = containers[c];
        if (!parent || !parent.children) continue;
        for (var i = 0; i < parent.children.length; i++) inspectNode(parent.children[i]);
      }
    }

    if (typeof MutationObserver === 'function' && document.documentElement) {
      var obs = new MutationObserver(function (muts) {
        for (var i = 0; i < muts.length; i++) {
          var m = muts[i];
          if (m.type === 'attributes') {
            if (m.target === document.body || m.target === document.documentElement) stripBodyFlashClasses();
            else inspectNode(m.target);
          } else if (m.type === 'characterData') {
            inspectNode(m.target);
          } else if (m.type === 'childList' && m.addedNodes && m.addedNodes.length) {
            for (var j = 0; j < m.addedNodes.length; j++) inspectNode(m.addedNodes[j]);
          }
        }
      });
      obs.observe(document.documentElement, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ['class', 'style']
      });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scanTopLevel);
    scanTopLevel();
  })();

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountHud);
  else mountHud();
})();