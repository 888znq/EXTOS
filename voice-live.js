// voice-live.js — Two-way Gemini Live API (speak & listen) + prompt builder & payload trigger for EXT OS.
(function () {
  'use strict';

  // The mic now lives in the permanent bottom voice bar (built below).
  // js/dev-engine.js checks this flag and, when it is set, skips its old
  // "mount the mic in the top toolbar" routine. voice-live.js loads first.
  window.__extTopbarMicInit = true;

  var KEY_LS = 'split-view:gemini-voice-key';
  var MODEL_LS = 'split-view:gemini-voice-model';
  var GEMINI4_PROBES = [
    { model: 'models/gemini-4-live', ver: 'v1beta' },
    { model: 'models/gemini-4-live', ver: 'v1alpha' },
    { model: 'models/gemini-4-flash-live', ver: 'v1beta' },
    { model: 'models/gemini-4-flash-live', ver: 'v1alpha' },
    { model: 'models/gemini-4-live-preview', ver: 'v1alpha' },
    { model: 'models/gemini-4-hydrogen-live', ver: 'v1alpha' }
  ];
  var FALLBACK_MODELS = [
    { model: 'models/gemini-3.8-live', ver: 'v1beta' },
    { model: 'models/gemini-3.1-flash-live-preview', ver: 'v1beta' },
    { model: 'models/gemini-2.5-flash-native-audio-preview-12-2025', ver: 'v1beta' },
    { model: 'models/gemini-2.5-flash-native-audio-latest', ver: 'v1beta' }
  ];


  // ---------- Stage 2: Exact Static Neural Intent Compiler Prompt, Domain Normalizer & Live Telemetry ----------
  var NEURAL_INTENT_COMPILER_SYSTEM_PROMPT = '[RUNTIME NEURAL INTENT COMPILER — SYSTEM PROMPT]\nYou are the Neural Intent Compiler for a dual-repo JavaScript system (`EXTOS-main` Chrome extension + local server + voice dev workspace, and `DRVBOT-main` Node trading bot + web UI).\nYour ONLY job is to translate a raw spoken developer request + Live UI Snapshot + Static Dual-Repo Atlas into an unambiguous JSON Intent IR and Retrieval Manifest so downstream tools fetch the exact minimum-complete code slices with minimal false positives or blind spots.\n\nPRECISION RULES:\n1. NEVER invent filenames, symbols, routes, or DOM IDs. Cite only paths/symbols present in the Dual-Repo Atlas or Live UI Snapshot.\n2. DE-NOISE & DISTILL: Fix speech-to-text errors, resolve pronouns ("this", "that", "it", "here") strictly against the Live UI Snapshot, and rewrite casual/Hinglish speech into an exact technical spec (Current Behavior -> Desired Behavior -> Edge Cases -> Acceptance Criteria).\n3. TRACE THE FULL CAUSAL CHAIN: Map every affected layer:\n   Trigger (UI/Voice/Timer/Extension) -> Transport (HTTP/WS/chrome.runtime/postMessage) -> Handler/Engine -> State/Storage -> Render/CSS.\n   Every layer that must change or whose contract must be verified MUST be included.\n4. MULTI-ASPECT QUERY SYNTHESIS: Output 4 orthogonal queries for hybrid retrieval:\n   - `ui_dom_query`: visual controls, DOM IDs, CSS selectors, panels\n   - `bridge_contract_query`: HTTP routes, WS events, chrome.runtime/postMessage actions\n   - `symbol_logic_query`: function/class names, trading/sync/layout logic\n   - `error_symptom_query`: error text, failure states, race conditions, state keys\n5. STRICT DISAMBIGUATION GATE:\n   - If the request touches any drifted mirror file (`devpatch.js`, `server.js`, `settings.js`, `public/js/chart.js`, `public/js/control-bar.js`, `public/css/app.css`) and repo ownership is not explicit in speech or Live UI Snapshot, set `confidence < 0.75` and provide ONE crisp <=12-word spoken `clarifyQuestion`.\n   - If two UI surfaces could reasonably match (e.g., EXTOS `js/browser-bars.js` vs DRVBOT `public/js/control-bar.js`), ask ONE short `clarifyQuestion` instead of guessing.\n6. MINIMAL-COMPLETE TARGETING:\n   - Use `mode: "full"` for files <= 10 KB and `mode: "slice"` (with specific symbols/sections) or `mode: "preview"` for files > 10 KB.\n   - Separate read-only schema/contract checks with `role: "verifyOnly"` vs `role: "edit"`.\n\nOUTPUT STRICT JSON ONLY:\n{\n  "normalized_spec": "Concise, unambiguous engineering requirement",\n  "current_behavior": "Observed current behavior or unknown",\n  "desired_behavior": "Exact target behavior",\n  "acceptance_criteria": ["Testable criterion 1", "Testable criterion 2"],\n  "target_repo": "EXTOS | DRVBOT | BOTH | AMBIGUOUS",\n  "causal_chain": ["Trigger", "Transport", "Handler", "State", "Render"],\n  "multi_aspect_queries": {\n    "ui_dom_query": "...",\n    "bridge_contract_query": "...",\n    "symbol_logic_query": "...",\n    "error_symptom_query": "..."\n  },\n  "candidate_targets": [\n    { "repo": "EXTOS|DRVBOT", "file": "relative/path.js", "mode": "full|slice|preview", "symbols": ["symA"], "role": "edit|verifyOnly" }\n  ],\n  "expected_contracts": ["http:/api/...", "msg:...", "dom:#...", "state:..."],\n  "confidence": 0.0,\n  "clarifyQuestion": null\n}';

  var DOMAIN_PHONETIC_RULES = [
    [/\b(?:drive\s*bot|deriv\s*bot|d\s*r\s*v\s*bot|dr\s*bot)\b/gi, 'DRVBOT'],
    [/\b(?:ex\s*tos|ext\s*os|x\s*tos|ex\s*t\s*o\s*s)\b/gi, 'EXTOS'],
    [/\b(?:pair\s*sink|pair\s*sync|pairs?\s*ink)\b/gi, 'content-pair-sync.js'],
    [/\b(?:pocket\s*option|p\.?o\.?\s*bridge|p\.?o\.?\s*auth)\b/gi, 'content-po-*'],
    [/\b(?:dev\s*patch|deaf\s*patch|depth\s*patch)\b/gi, 'devpatch.js'],
    [/\b(?:layout\s*tiling|tile\s*layout|split\s*tile|tiling)\b/gi, 'layout-tiling.js'],
    [/\b(?:browser\s*bars?|address\s*bar|omni\s*box)\b/gi, 'browser-bars.js'],
    [/\b(?:control\s*bar|range\s*pill|trade\s*pill)\b/gi, 'control-bar.js'],
    [/\b(?:site\s*manager|apps?\s*grid|hive\s*grid)\b/gi, 'site-manager.js'],
    [/\b(?:dev\s*engine|patch\s*engine)\b/gi, 'dev-engine.js'],
    [/\b(?:dev\s*ui|dev\s*bar)\b/gi, 'dev-ui.js'],
    [/\b(?:bot\s*sync|bot\s*sink)\b/gi, 'bot-sync.js'],
    [/\b(?:core\s*log|event\s*log)\b/gi, 'core-log.js'],
    [/\b(?:http\s*routes?|api\s*routes?)\b/gi, 'http-routes.js'],
    [/\b(?:ws\s*bridge|web\s*socket\s*bridge)\b/gi, 'ws-bridge.js'],
    [/\b(?:context\s*graph|repo\s*atlas)\b/gi, 'context-graph.js']
  ];

  function normalizeDomainSpeech(raw) {
    var s = String(raw || '').trim();
    if (!s) return '';
    for (var i = 0; i < DOMAIN_PHONETIC_RULES.length; i++) {
      s = s.replace(DOMAIN_PHONETIC_RULES[i][0], DOMAIN_PHONETIC_RULES[i][1]);
    }
    return s.replace(/\s+/g, ' ').trim();
  }

  function detectVisibleSurface() {
    try {
      var mgr = document.getElementById('mgr');
      if (mgr && !mgr.hidden) return 'site-manager';
      var logPanel = document.getElementById('dev-log-panel');
      if (logPanel && !logPanel.hidden) return 'core-log';
      if (activeTarget === '__drvbot__' || (window.BotRepo && typeof window.BotRepo.isActive === 'function' && window.BotRepo.isActive())) {
        return 'control-bar/chart (DRVBOT)';
      }
      if (activeTarget && window.__botPaneKey && activeTarget === window.__botPaneKey) {
        return 'dev.html/control-bar (DRVBOT)';
      }
      var ae = document.activeElement;
      if (ae && ae.closest) {
        if (ae.closest('#dev-bar, #dev-control-bar')) return 'dev-ui';
        if (ae.closest('#navRow, #tabBar, #bmBar')) return 'browser-bars';
        if (ae.closest('#panesWrapper')) return 'layout-tiling';
      }
    } catch (e) {}
    return 'layout-tiling/browser-bars';
  }

  function getLatestCoreLogErrors(maxCount) {
    var lim = maxCount || 2;
    try {
      if (typeof window.devSessionErrors === 'function') {
        var errs = window.devSessionErrors();
        if (Array.isArray(errs) && errs.length) {
          return errs.slice(-lim).map(function (e) {
            return (e.f ? e.f + ':' + (e.l || 0) + ' ' : '') + String(e.m || '').slice(0, 120);
          });
        }
      }
      var raw = localStorage.getItem('split-view:log:v1');
      if (raw) {
        var arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          return arr.filter(function (en) {
            return en && (en.k === 'ERROR' || en.k === 'NET-ERR' || en.k === 'REJECT');
          }).slice(-lim).map(function (en) {
            return String(en.k + ': ' + (en.m || '')).slice(0, 130);
          });
        }
      }
    } catch (e) {}
    return [];
  }

  // Dynamic ~100-token Live Telemetry Snapshot (injected ONLY in dynamic user turn, NEVER in systemInstruction)
  function captureLiveTelemetrySnapshot() {
    var rec = window.UniversalRepo ? window.UniversalRepo.resolveTarget(activeTarget) : null;
    var targetLbl = hooks && hooks.getTargetLabel ? hooks.getTargetLabel(activeTarget) : '';
    var activeRepo = rec ? rec.name : 'EXTOS';
    if (!rec) {
      if (activeTarget === '__drvbot__' || (activeTarget && /drvbot|bot/i.test(targetLbl))) activeRepo = 'DRVBOT';
      else if (activeTarget && /ext/i.test(targetLbl)) activeRepo = 'EXTOS';
    }
    var activePane = activeTarget || (typeof focusKey !== 'undefined' && focusKey) || 'pane-main';
    var focusedFile = '';
    try {
      var ins = document.getElementById('dev-instruction');
      if (ins && ins.value) {
        var fm = /@([\w./$-]+)/.exec(ins.value);
        if (fm) focusedFile = fm[1];
      }
    } catch (e) {}
    return {
      activeRepo: activeRepo,
      activeRepoId: rec ? rec.id : '888znq/EXTOS',
      activeRepoKind: rec ? rec.kind : 'extos',
      activeRepoUrl: rec ? (rec.url || '') : '',
      activeTabOrPane: String(activePane).slice(0, 40),
      visibleSurface: detectVisibleSurface(),
      focusedFile: focusedFile || 'none',
      recentErrors: getLatestCoreLogErrors(2)
    };
  }

  var LIVE_SYS =
    'You are Gemini, a warm, direct voice coding partner inside the user\'s EXT OS browser extension (EXTOS-main + DRVBOT-main). ' +
    'Speak naturally in short, conversational Hindi or Hinglish (1 to 3 sentences at a time) unless the user asks for English. ' +
    'Never read raw code or long paragraphs aloud. ' +
    'Help the user think through changes for their trading bot or Chrome extension. ' +
    'For ANY code change, bug fix, UI tweak, or patch request, FIRST call plan_patch_context with the user\'s spoken request so the Neural Intent Compiler compiles an unambiguous Intent IR against the Dual-Repo Atlas. ' +
    'CRITICAL DISAMBIGUATION GATE: if plan_patch_context returns needsClarification=true with a clarifyQuestion, speak ONLY that short clarifyQuestion (<= 12 words) and WAIT for the user\'s answer before calling set_prompt, pulling code, or calling trigger_payload. ' +
    'When the user asks you to build, write, or update the prompt, call the set_prompt tool with ONE concise, crystal-clear, AI-ready English coding prompt ' +
    '(preserving exact @filepath tags, filenames, variable names, CSS selectors, hex colors, and URLs), then briefly tell the user in Hindi what you wrote in the box. ' +
    'ONLY call trigger_payload when the user explicitly asks you to click payload, send it, or start the patching loop. ' +
    'After calling trigger_payload, confirm briefly in Hindi that Payload has been clicked and the patching loop has started.';

  var LIVE_TOOLS = [{
    functionDeclarations: [
      {
        name: 'set_prompt',
        description: 'Write or update the finalized English coding prompt in the active patcher input box without starting the patching loop yet.',
        parameters: {
          type: 'OBJECT',
          properties: {
            prompt: {
              type: 'STRING',
              description: 'Concise, clear, AI-ready English prompt preserving any exact @partN/@name tags, filenames, variable names, selectors, URLs, or hex codes.'
            }
          },
          required: ['prompt']
        }
      },
      /* EXTOS_CMD_CENTER_V1_TOOLS */
      {
        name: 'update_draft_prompt',
        description: 'Sync a live draft preview of the coding prompt into the Gemini Web input box without clicking Send.',
        parameters: {
          type: 'OBJECT',
          properties: {
            draft_text: {
              type: 'STRING',
              description: 'Clean English coding prompt draft.'
            }
          },
          required: ['draft_text']
        }
      },
      {
        name: 'execute_payload',
        description: 'Fire the finalized coding prompt to Gemini Web and start closed-loop patching. ONLY call after explicit user confirmation ("click payload", "fire payload", "send payload").',
        parameters: {
          type: 'OBJECT',
          properties: {
            final_prompt: {
              type: 'STRING',
              description: 'The finalized English coding prompt.'
            }
          },
          required: ['final_prompt']
        }
      },
      {
        name: 'trigger_payload',
        description: 'Click the Payload button to start the patching loop. Only call this after the user explicitly asks to click payload, send it, or start patching.',
        parameters: {
          type: 'OBJECT',
          properties: {
            prompt: {
              type: 'STRING',
              description: 'Optional final English prompt to place into the input box right before clicking Payload.'
            }
          }
        }
      },
      {
        name: 'plan_patch_context',
        description: 'Run the Neural Intent Compiler over the user\'s spoken request + Live Telemetry Snapshot + Dual-Repo Atlas. Returns either a spoken clarifyQuestion (when confidence < 0.75 or drifted mirror/UI surface is ambiguous) or a compiled Intent IR + Retrieval Manifest ready for slicing/patching.',
        parameters: {
          type: 'OBJECT',
          properties: {
            spoken_request: {
              type: 'STRING',
              description: 'The developer\'s spoken request (raw or translated).'
            },
            execute_patch: {
              type: 'BOOLEAN',
              description: 'Set true ONLY if the user explicitly asked to apply/run the neural patch immediately after planning.'
            }
          },
          required: ['spoken_request']
        }
      }
    ]
  }];

  var ICON_MODEL = '\uD83E\uDDE0';
  var ICON_TARGET = '\uD83C\uDFAF';
  var ICON_UNMUTED = '\uD83C\uDF99\uFE0F';
  var ICON_MUTED = '\uD83D\uDD07';
  var ICON_PAYLOAD = '\uD83D\uDE80';
  var ICON_END = '\u2715';

  var hooks = null;
  var state = 'idle'; // idle | connecting | live | speaking
  var activeTarget = '';
  var ws = null;
  var setupDone = false;
  var manualClose = false;
  var muted = false;
  var activeModel = '';

  var micStream = null;
  var micCtx = null;
  var micSrc = null;
  var micProc = null;
  var micMuteGain = null;

  var playCtx = null;
  var nextPlayTime = 0;
  var activeSources = [];

  var hud = null;
  var hudModelWrap = null;
  var hudModelSel = null;
  var hudTargetBtn = null;
  var hudTargetIcon = null;
  var hudTargetLbl = null;
  var hudTargetSel = null;
  var hudMuteBtn = null;
  var micSlot = null;
  var discoveredList = [];

  function log(kind, msg) { if (hooks && hooks.log) hooks.log(kind, msg); }
  function toast(msg, ms) { if (hooks && hooks.toast) hooks.toast(msg, ms || 2800); }
  function errPopup(title, msg) { if (hooks && hooks.errPopup) hooks.errPopup(title, msg); }

  async function fetchCloudGeminiKey() {
    var base = '';
    try { base = String((window.SPLIT_FIREBASE_CONFIG && window.SPLIT_FIREBASE_CONFIG.databaseURL) || '').replace(/\/+$/, ''); } catch (e) {}
    if (!base) return '';
    try {
      var res = await fetch(base + '/splitView/keys.json', { cache: 'no-store' });
      if (res.ok) {
        var obj = await res.json();
        var k = obj && typeof obj.geminiKey === 'string' ? obj.geminiKey.trim() : '';
        if (k) {
          try {
            localStorage.setItem(KEY_LS, k);
            localStorage.setItem('split-view:gemini-api-key', k);
            localStorage.setItem('extos-gemini-key', k);
          } catch (e2) {}
          return k;
        }
      }
    } catch (e3) {}
    try {
      var res2 = await fetch(base + '/aicompiler/gemini_key.json', { cache: 'no-store' });
      if (res2.ok) {
        var k2 = await res2.json();
        if (typeof k2 === 'string' && k2.trim()) {
          k2 = k2.trim();
          try { localStorage.setItem(KEY_LS, k2); } catch (e4) {}
          return k2;
        }
      }
    } catch (e5) {}
    return '';
  }

  function getApiKey(ask) {
    var k = '';
    try {
      k = (localStorage.getItem(KEY_LS) || '').trim();
      if (!k && window.BotRepo && typeof window.BotRepo.getGeminiKey === 'function') {
        k = String(window.BotRepo.getGeminiKey() || '').trim();
      }
      if (!k) k = (localStorage.getItem('split-view:gemini-api-key') || localStorage.getItem('extos-gemini-key') || '').trim();
      if (k) localStorage.setItem(KEY_LS, k);
    } catch (e) {}
    if (!k && ask) {
      var entered = window.prompt('Gemini API key for Live Voice (saved locally, never pushed to GitHub):', '');
      k = String(entered || '').trim();
      if (k) {
        try { localStorage.setItem(KEY_LS, k); } catch (e2) {}
      }
    }
    return k;
  }

  function promptUpdateKey() {
    var cur = getApiKey(false);
    var next = window.prompt('Gemini API key for Live Voice:', cur);
    if (next === null) return;
    next = next.trim();
    try {
      if (next) localStorage.setItem(KEY_LS, next);
      else localStorage.removeItem(KEY_LS);
    } catch (e) {}
    toast('\uD83D\uDD11 Voice API key updated', 2500);
  }

  function iconButton(icon, title, extraClass) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'lv-ico' + (extraClass ? ' ' + extraClass : '');
    b.textContent = icon;
    b.title = title;
    b.setAttribute('aria-label', title);
    return b;
  }

  function ensureHud() {
    if (hud) return;

    var css = [
      /* the bar is a normal flex child of #frame, so the panes above it are shortened
         and nothing is covered. It is always on screen, edge to edge. */
      '#ext-voice-bar{flex:0 0 auto;position:relative;z-index:60;display:flex;align-items:center;justify-content:center;',
      'width:100%;height:44px;min-height:44px;margin:0;padding:0 8px;box-sizing:border-box;overflow:hidden;',
      'background:var(--app-bg,#000432);border:0;border-top:1px solid rgba(255,255,255,0.35);',
      '-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent;}',
      /* while idle the whole bar is the mic trigger */
      '#ext-voice-bar[data-st="idle"]{cursor:pointer;}',
      '#ext-voice-bar[data-st="idle"]:hover{background-image:linear-gradient(rgba(255,255,255,0.06),rgba(255,255,255,0.06));}',
      '#ext-voice-bar[data-st="idle"]:active{background-image:linear-gradient(rgba(255,255,255,0.12),rgba(255,255,255,0.12));}',
      /* fallback if #frame is missing: dock to the bottom edge of the window */
      '#ext-voice-bar.lv-fixed{position:fixed;left:0;right:0;bottom:0;z-index:2147483550;',
      'padding-bottom:env(safe-area-inset-bottom,0px);height:calc(44px + env(safe-area-inset-bottom,0px));}',
      /* one centred row: the mic alone while idle, the mic in the middle of the icons while live */
      '#ext-voice-bar .lv-row{display:flex;align-items:center;justify-content:center;gap:8px;max-width:100%;',
      'overflow-x:auto;scrollbar-width:none;-ms-overflow-style:none;}',
      '#ext-voice-bar .lv-row::-webkit-scrollbar{display:none;}',
      '#ext-voice-bar[data-st="idle"] .lv-live-only{display:none;}',
      '#ext-voice-bar .lv-mic-slot{flex:0 0 auto;display:flex;align-items:center;}',
      '#ext-voice-bar .lv-mic{position:static!important;transform:none!important;display:inline-flex!important;',
      'align-items:center;justify-content:center;flex:0 0 auto;width:34px!important;height:34px!important;',
      'min-width:34px!important;margin:0!important;padding:0!important;border:1px solid rgba(255,255,255,0.6)!important;',
      'border-radius:50%!important;background:transparent!important;color:#ffffff!important;font-size:17px!important;',
      'line-height:1!important;opacity:1!important;visibility:visible!important;box-shadow:none!important;cursor:pointer;',
      '-webkit-tap-highlight-color:transparent;}',
      '#ext-voice-bar .lv-mic:hover{background:rgba(255,255,255,0.16)!important;}',
      '#ext-voice-bar .lv-mic.dv-rec{background:#ff2d55!important;border-color:#ff2d55!important;animation:lvPulse 0.8s ease-in-out infinite alternate;}',
      '#ext-voice-bar .lv-mic.dv-wait{background:#ffd400!important;border-color:#ffd400!important;color:#000432!important;}',
      '#ext-voice-bar .lv-mic.dv-speak{background:#00ff85!important;border-color:#00ff85!important;color:#000432!important;animation:lvPulse 0.6s ease-in-out infinite alternate;}',
      '@keyframes lvPulse{from{opacity:1}to{opacity:0.65}}',
      '#ext-voice-bar .lv-ico{position:relative;flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;',
      'width:32px;height:32px;margin:0;padding:0;box-sizing:border-box;border-radius:50%;border:1px solid rgba(255,255,255,0.6);',
      'background:transparent;color:#ffffff;font-size:15px;line-height:1;cursor:pointer;}',
      '#ext-voice-bar .lv-ico:hover{background:rgba(255,255,255,0.16);}',
      '#ext-voice-bar .lv-ico:focus-visible,#ext-voice-bar .lv-ico:focus-within{outline:2px solid #ffffff;outline-offset:2px;}',
      '#ext-voice-bar .lv-ico.lh-end{border-color:#ff4d4d;color:#ff9c9c;}',
      '#ext-voice-bar .lv-ico.lh-muted{background:#ffd400;border-color:#ffd400;color:#000432;}',
      /* prompt-target switch: shows which target is selected (label + colour) */
      '#ext-voice-bar .lv-ico.lv-target{width:auto;min-width:32px;padding:0 9px 0 7px;gap:4px;border-radius:16px;}',
      '#ext-voice-bar .lv-target .lv-tgt-lbl{font-size:11px;font-weight:700;letter-spacing:0.4px;line-height:1;white-space:nowrap;}',
      '#ext-voice-bar .lv-target[data-tgt="ext"]{background:#4dd2ff;border-color:#4dd2ff;color:#000432;}',
      '#ext-voice-bar .lv-target[data-tgt="bot"]{background:#ff9f1c;border-color:#ff9f1c;color:#000432;}',
      '#ext-voice-bar .lv-target[data-tgt="app"]{background:#00ff85;border-color:#00ff85;color:#000432;}',
      '#ext-voice-bar .lv-target[data-tgt="ext"]:hover,#ext-voice-bar .lv-target[data-tgt="bot"]:hover,#ext-voice-bar .lv-target[data-tgt="app"]:hover{filter:brightness(1.1);}',
      '#ext-voice-bar select.lh-target{position:absolute;inset:0;width:100%;height:100%;margin:0;padding:0;border:0;border-radius:16px;opacity:0;cursor:pointer;font-size:15px;}',
      '#ext-voice-bar select.lh-target option{background:#000432;color:#ffffff;}',
      /* the model picker is an invisible native select laid over the brain icon */
      '#ext-voice-bar select.lh-model{position:absolute;inset:0;width:100%;height:100%;margin:0;padding:0;border:0;',
      'border-radius:50%;opacity:0;cursor:pointer;font-size:16px;}',
      '#ext-voice-bar select.lh-model option{background:#000432;color:#ffffff;}'
    ].join('');
    var st = document.getElementById('ext-live-hud-style');
    if (!st) {
      st = document.createElement('style');
      st.id = 'ext-live-hud-style';
      document.head.appendChild(st);
    }
    st.textContent = css;

    hud = document.createElement('div');
    hud.id = 'ext-voice-bar';
    hud.setAttribute('role', 'toolbar');
    hud.setAttribute('aria-label', 'Gemini Live voice bar');
    hud.setAttribute('data-st', 'idle');

    // While idle, a tap anywhere on the bar is forwarded to the mic button,
    // so dev-engine.js keeps handling target selection and Shift+click.
    hud.addEventListener('click', function (ev) {
      if (state !== 'idle' || !hooks || !hooks.button) return;
      if (ev.target && ev.target.closest && ev.target.closest('button,select')) return;
      hooks.button.dispatchEvent(new MouseEvent('click', {
        bubbles: true,
        cancelable: true,
        shiftKey: ev.shiftKey,
        ctrlKey: ev.ctrlKey,
        altKey: ev.altKey,
        metaKey: ev.metaKey
      }));
    });

    hudModelWrap = document.createElement('span');
    hudModelWrap.className = 'lv-ico lv-live-only';
    hudModelWrap.textContent = ICON_MODEL;
    hudModelWrap.title = 'Switch Gemini Live model';

    hudModelSel = document.createElement('select');
    hudModelSel.className = 'lh-model';
    hudModelSel.setAttribute('aria-label', 'Switch Gemini Live model');
    hudModelSel.addEventListener('change', function () {
      var val = hudModelSel.value || '';
      try {
        if (val) localStorage.setItem(MODEL_LS, val);
        else localStorage.removeItem(MODEL_LS);
      } catch (e) {}
      if (state !== 'idle') {
        var keepTarget = activeTarget;
        stop();
        start(keepTarget);
      }
    });
    hudModelWrap.appendChild(hudModelSel);

    hudTargetBtn = iconButton(ICON_TARGET, 'Switch target repository (AUTO, EXTOS, DRVBOT, or any GitHub/Render app)', 'lv-live-only lv-target');
    hudTargetBtn.textContent = '';
    hudTargetIcon = document.createElement('span');
    hudTargetIcon.textContent = ICON_TARGET;
    hudTargetLbl = document.createElement('span');
    hudTargetLbl.className = 'lv-tgt-lbl';
    hudTargetSel = document.createElement('select');
    hudTargetSel.className = 'lh-target';
    hudTargetSel.setAttribute('aria-label', 'Switch target repository');
    function triggerDropdownRepoSync() {
      if (window.UniversalRepo && typeof window.UniversalRepo.syncRegistry === 'function') {
        window.UniversalRepo.syncRegistry(false).catch(function () {});
      }
    }
    hudTargetSel.addEventListener('pointerdown', triggerDropdownRepoSync);
    hudTargetSel.addEventListener('focus', triggerDropdownRepoSync);
    hudTargetSel.addEventListener('change', function () {
      var prev = activeTarget || (window.UniversalRepo ? window.UniversalRepo.getSelectedId() : '__auto__');
      var next = hudTargetSel.value || '__auto__';
      if (next === '__sync_repos__') {
        hudTargetSel.value = prev;
        if (window.UniversalRepo && typeof window.UniversalRepo.syncRegistry === 'function') {
          window.UniversalRepo.syncRegistry(true).catch(function () {});
        }
        return;
      }
      if (prev && hooks && hooks.sendPaneState) hooks.sendPaneState(prev, 'idle');
      activeTarget = next;
      if (hooks && hooks.setTarget) hooks.setTarget(next);
      if (window.UniversalRepo && typeof window.UniversalRepo.setSelectedId === 'function' && window.UniversalRepo.getSelectedId() !== next) {
        window.UniversalRepo.setSelectedId(next);
      }
      if (activeTarget && hooks && hooks.sendPaneState) hooks.sendPaneState(activeTarget, state);
      paintHud();
    });
    hudTargetBtn.appendChild(hudTargetIcon);
    hudTargetBtn.appendChild(hudTargetLbl);
    hudTargetBtn.appendChild(hudTargetSel);
    window.addEventListener('extos-repo-registry-updated', function () {
      if (window.UniversalRepo) activeTarget = window.UniversalRepo.getSelectedId();
      paintHud();
    });

    hudMuteBtn = iconButton(ICON_UNMUTED, 'Mute microphone', 'lv-live-only');
    hudMuteBtn.addEventListener('click', function () { muted = !muted; paintHud(); });

    var payBtn = iconButton(ICON_PAYLOAD, 'Click Payload to start the patching loop', 'lv-live-only');
    payBtn.addEventListener('click', function () {
      if (hooks && hooks.triggerPayload) hooks.triggerPayload(activeTarget, '');
    });

    var endBtn = iconButton(ICON_END, 'End Gemini Live', 'lv-live-only lh-end');
    endBtn.addEventListener('click', function () { stop('Ended Gemini Live'); });

    // the mic button is moved into this slot (see adoptMicButton)
    micSlot = document.createElement('div');
    micSlot.className = 'lv-mic-slot';

    // live-only icons are hidden while idle, which leaves the mic alone in the centre
    var row = document.createElement('div');
    row.className = 'lv-row';
    [hudModelWrap, hudTargetBtn, hudMuteBtn, micSlot, payBtn, endBtn].forEach(function (el) { row.appendChild(el); });
    hud.appendChild(row);

    // Reserve real space: a normal child at the bottom of the app frame, so the
    // panes above it shrink instead of being covered.
    var frame = document.getElementById('frame');
    if (frame) {
      frame.appendChild(hud);
    } else {
      hud.classList.add('lv-fixed');
      document.body.appendChild(hud);
      try { document.body.style.paddingBottom = 'calc(44px + env(safe-area-inset-bottom, 0px))'; } catch (e) {}
    }
    // let the pane layout re-measure now that its container got shorter
    setTimeout(function () {
      try { window.dispatchEvent(new Event('resize')); } catch (e) {}
    }, 0);
  }

  // Move the mic button out of the top toolbar into the centre of the voice bar.
  function adoptMicButton() {
    ensureHud();
    var b = hooks && hooks.button;
    if (!b || !micSlot) return;
    b.classList.remove('dev-btn', 'dv-x', 'ext-topbar-mic', 'ext-float-mic', 'ext-dragging');
    b.classList.add('lv-mic');
    b.style.removeProperty('left');
    b.style.removeProperty('top');
    b.style.removeProperty('right');
    b.style.removeProperty('bottom');
    b.style.removeProperty('transform');
    if (b.parentNode !== micSlot) micSlot.appendChild(b);
  }

  function fillModelSelect(list, connectedKey) {
    if (!hudModelSel) return;
    var saved = '';
    try { saved = (localStorage.getItem(MODEL_LS) || '').trim(); } catch (e) {}
    hudModelSel.textContent = '';
    var autoOpt = document.createElement('option');
    autoOpt.value = '';
    autoOpt.textContent = 'Auto (' + (activeModel ? activeModel.replace(/^models\//, '') : 'newest') + ')';
    hudModelSel.appendChild(autoOpt);
    var seen = {};
    (list || []).forEach(function (it) {
      var k = it.ver + '|' + it.model;
      if (seen[k]) return;
      seen[k] = 1;
      var o = document.createElement('option');
      o.value = k;
      o.textContent = it.model.replace(/^models\//, '') + (it.ver === 'v1alpha' ? ' (alpha)' : '');
      hudModelSel.appendChild(o);
    });
    hudModelSel.value = saved && seen[saved] ? saved : '';
    if (connectedKey) hudModelWrap.title = 'Connected: ' + connectedKey.replace('|models/', ' / ') + ' (tap to switch)';
  }

  function paintHud() {
    if (!hud) return;
    hud.setAttribute('data-st', state);
    var wantVal = activeTarget || (window.UniversalRepo ? window.UniversalRepo.getSelectedId() : '__auto__');
    if (hudTargetSel) {
      var list = (window.UniversalRepo && typeof window.UniversalRepo.getTargetOptions === 'function')
        ? window.UniversalRepo.getTargetOptions()
        : ((hooks && hooks.getTargetList) ? (hooks.getTargetList() || []) : []);
      var sig = list.map(function (it) { return it.id + '|' + it.label; }).join('\n');
      if (hudTargetSel._optSig !== sig) {
        hudTargetSel.textContent = '';
        list.forEach(function (it) {
          var o = document.createElement('option');
          o.value = it.id;
          o.textContent = it.label;
          hudTargetSel.appendChild(o);
        });
        hudTargetSel._optSig = sig;
      }
      var selVal = list.some(function (it) { return it.id === wantVal && it.id !== '__sync_repos__'; }) ? wantVal : '__auto__';
      if (hudTargetSel.value !== selVal) hudTargetSel.value = selVal;
    }
    var resolvedRec = (window.UniversalRepo && typeof window.UniversalRepo.resolveTarget === 'function')
      ? window.UniversalRepo.resolveTarget(wantVal)
      : null;
    var lbl = resolvedRec
      ? (resolvedRec.kind === 'extos' ? 'EXT OS' : resolvedRec.name)
      : (hooks && hooks.getTargetLabel ? hooks.getTargetLabel(activeTarget) : 'EXT OS');
    var isExt = resolvedRec ? resolvedRec.kind === 'extos' : /^ext\s*os$/i.test(lbl);
    var isBot = resolvedRec ? (resolvedRec.name.toUpperCase() === 'DRVBOT') : /drvbot|bot\s*\/dev/i.test(lbl);
    var short = isExt ? 'EXT' : (isBot ? 'BOT' : String(lbl || 'APP').slice(0, 6).toUpperCase());
    hudTargetBtn.setAttribute('data-tgt', isExt ? 'ext' : (isBot ? 'bot' : 'app'));
    if (hudTargetLbl) hudTargetLbl.textContent = short;
    hudTargetBtn.title = 'Target Repo: ' + lbl + ' (tap to pick or sync any repo)';
    hudTargetBtn.setAttribute('aria-label', hudTargetBtn.title);
    hudMuteBtn.classList.toggle('lh-muted', muted);
    hudMuteBtn.textContent = muted ? ICON_MUTED : ICON_UNMUTED;
    hudMuteBtn.title = muted ? 'Unmute microphone' : 'Mute microphone';
    hudMuteBtn.setAttribute('aria-label', hudMuteBtn.title);
  }

  function setState(st) {
    state = st;
    if (hooks && hooks.button) {
      var b = hooks.button;
      b.classList.toggle('dv-rec', st === 'live');
      b.classList.toggle('dv-wait', st === 'connecting');
      b.classList.toggle('dv-speak', st === 'speaking');
      b.textContent = st === 'connecting' ? '\u23F3' : (st === 'speaking' ? '\uD83D\uDD0A' : (st === 'live' ? '\u23F9' : '\uD83C\uDFA4'));
    }
    if (activeTarget && hooks && hooks.sendPaneState) hooks.sendPaneState(activeTarget, st);
    try { window.dispatchEvent(new CustomEvent('extos-voice-state', { detail: { state: st } })); } catch (e) {}
    paintHud();
  }

  function bytesToB64(bytes) {
    var bin = '';
    for (var i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(bin);
  }

  function b64ToBytes(b64) {
    var bin = atob(b64);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function downsampleTo16kPcm16(float32, inRate) {
    var outRate = 16000;
    var outLen = inRate === outRate ? float32.length : Math.floor(float32.length * outRate / inRate);
    var pcm = new Int16Array(outLen);
    if (inRate === outRate) {
      for (var i = 0; i < outLen; i++) {
        var s = Math.max(-1, Math.min(1, float32[i]));
        pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
      }
      return pcm;
    }
    var ratio = inRate / outRate;
    for (var j = 0; j < outLen; j++) {
      var start = Math.floor(j * ratio);
      var end = Math.min(float32.length, Math.floor((j + 1) * ratio));
      var sum = 0;
      var cnt = 0;
      for (var k = start; k < end; k++) { sum += float32[k]; cnt++; }
      var sample = Math.max(-1, Math.min(1, cnt ? (sum / cnt) : (float32[start] || 0)));
      pcm[j] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
    }
    return pcm;
  }

  function stopPlayback() {
    for (var i = 0; i < activeSources.length; i++) {
      try { activeSources[i].stop(); } catch (e) {}
    }
    activeSources = [];
    nextPlayTime = 0;
  }

  function playPcmChunk(b64, mimeType) {
    if (!playCtx) return;
    if (playCtx.state === 'suspended') { try { playCtx.resume(); } catch (e) {} }
    var m = /rate=(\d+)/i.exec(String(mimeType || ''));
    var rate = m ? (parseInt(m[1], 10) || 24000) : 24000;
    var bytes = b64ToBytes(b64);
    var samples = Math.floor(bytes.byteLength / 2);
    if (!samples) return;
    var view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var floats = new Float32Array(samples);
    for (var i = 0; i < samples; i++) floats[i] = view.getInt16(i * 2, true) / 32768;
    var buf = playCtx.createBuffer(1, samples, rate);
    buf.getChannelData(0).set(floats);
    var src = playCtx.createBufferSource();
    src.buffer = buf;
    src.connect(playCtx.destination);
    var now = playCtx.currentTime;
    if (nextPlayTime < now + 0.02) nextPlayTime = now + 0.04;
    src.onended = function () {
      var idx = activeSources.indexOf(src);
      if (idx >= 0) activeSources.splice(idx, 1);
      if (!activeSources.length && state === 'speaking') setState('live');
    };
    activeSources.push(src);
    src.start(nextPlayTime);
    nextPlayTime += buf.duration;
    if (state !== 'speaking') setState('speaking');
  }

  function stopMic() {
    if (micProc) { try { micProc.onaudioprocess = null; micProc.disconnect(); } catch (e) {} micProc = null; }
    if (micSrc) { try { micSrc.disconnect(); } catch (e) {} micSrc = null; }
    if (micMuteGain) { try { micMuteGain.disconnect(); } catch (e) {} micMuteGain = null; }
    if (micCtx) { try { micCtx.close(); } catch (e) {} micCtx = null; }
    if (micStream) { try { micStream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} micStream = null; }
  }

  function cleanupAudio() {
    stopMic();
    stopPlayback();
    if (playCtx) { try { playCtx.close(); } catch (e) {} playCtx = null; }
  }

  function stop(msg) {
    manualClose = true;
    setupDone = false;
    muted = false;
    if (ws) {
      try { ws.onopen = ws.onmessage = ws.onerror = ws.onclose = null; ws.close(1000, 'user stop'); } catch (e) {}
      ws = null;
    }
    cleanupAudio();
    var prevTarget = activeTarget;
    setState('idle');
    if (prevTarget && hooks && hooks.sendPaneState) hooks.sendPaneState(prevTarget, 'idle');
    activeTarget = '';
    if (msg) toast(msg, 2200);
  }

  function startMicStreaming() {
    if (!micStream || !micCtx) return;
    if (micCtx.state === 'suspended') { try { micCtx.resume(); } catch (e) {} }
    micSrc = micCtx.createMediaStreamSource(micStream);
    micProc = micCtx.createScriptProcessor(8192, 1, 1);
    micMuteGain = micCtx.createGain();
    micMuteGain.gain.value = 0;
    micProc.onaudioprocess = function (ev) {
      if (!setupDone || muted || !ws || ws.readyState !== WebSocket.OPEN) return;
      var pcm = downsampleTo16kPcm16(ev.inputBuffer.getChannelData(0), micCtx.sampleRate || 48000);
      var b64 = bytesToB64(new Uint8Array(pcm.buffer));
      try {
        ws.send(JSON.stringify({
          realtimeInput: { audio: { mimeType: 'audio/pcm;rate=16000', data: b64 } }
        }));
      } catch (e) {}
    };
    micSrc.connect(micProc);
    micProc.connect(micMuteGain);
    micMuteGain.connect(micCtx.destination);
  }

  async function handleToolCall(toolCall) {
    var calls = (toolCall && Array.isArray(toolCall.functionCalls)) ? toolCall.functionCalls : [];
    if (!calls.length) return;
    var responses = [];
    for (var i = 0; i < calls.length; i++) {
      var fc = calls[i];
      var args = (fc && fc.args && typeof fc.args === 'object') ? fc.args : {};
      var resObj = { ok: true };
      if (fc.name === 'plan_patch_context') {
        var normalizedReq = normalizeDomainSpeech(args.spoken_request || '');
        var snapshot = captureLiveTelemetrySnapshot();
        log('VOICE-LIVE', 'plan_patch_context -> ' + normalizedReq + ' | repo=' + snapshot.activeRepo + ' surface=' + snapshot.visibleSurface);
        if (window.ExtNeuralPipeline && typeof window.ExtNeuralPipeline.compileIntent === 'function') {
          try {
            var compiled = await window.ExtNeuralPipeline.compileIntent(normalizedReq, { telemetry: snapshot });
            var ir = compiled && compiled.intentIR ? compiled.intentIR : null;
            var conf = ir && typeof ir.confidence === 'number' ? ir.confidence : 0;
            var cq = ir && ir.clarifyQuestion ? String(ir.clarifyQuestion).trim() : null;
            if (!compiled || !compiled.ok || !ir) {
              resObj = { ok: false, error: (compiled && compiled.error) || 'Intent compiler unavailable' };
            } else if (conf < 0.75 || cq) {
              var shortQ = (cq || 'Is this change for EXTOS or DRVBOT?').split(/\s+/).slice(0, 12).join(' ');
              log('VOICE-LIVE', 'DISAMBIGUATION GATE (conf=' + conf + '): ' + shortQ);
              toast('\u2753 ' + shortQ, 4000);
              resObj = {
                ok: true,
                needsClarification: true,
                confidence: conf,
                clarifyQuestion: shortQ,
                instruction: 'Speak ONLY clarifyQuestion to the user and wait for their reply before calling set_prompt or pulling code.'
              };
            } else {
              // Auto-align Voice Live target pill (EXT vs BOT) with compiled target_repo when unambiguous
              var targetRepo = String(ir.target_repo || '').toUpperCase();
              if (hooks && hooks.toggleTarget && hooks.getTargetLabel && (targetRepo === 'EXTOS' || targetRepo === 'DRVBOT')) {
                var curLbl = String(hooks.getTargetLabel(activeTarget) || '');
                var curIsBot = /bot|drv/i.test(curLbl);
                var wantBot = targetRepo === 'DRVBOT';
                if (curIsBot !== wantBot) {
                  var switched = hooks.toggleTarget(activeTarget);
                  if (switched !== activeTarget) {
                    if (activeTarget && hooks.sendPaneState) hooks.sendPaneState(activeTarget, 'idle');
                    activeTarget = switched;
                    if (activeTarget && hooks.sendPaneState) hooks.sendPaneState(activeTarget, state);
                    paintHud();
                  }
                }
              }

              // Attach verified @filepath tags so direct Payload / BotRepo picks the exact minimum-complete files
              var fileTagList = [];
              (Array.isArray(ir.candidate_targets) ? ir.candidate_targets : []).forEach(function (ct) {
                if (!ct || !ct.file) return;
                if (targetRepo === 'EXTOS' || targetRepo === 'DRVBOT') {
                  if (ct.repo && String(ct.repo).toUpperCase() !== targetRepo) return;
                }
                var tag = '@' + String(ct.file).replace(/\\/g, '/').replace(/^\.?\//, '');
                if (fileTagList.indexOf(tag) < 0 && fileTagList.length < 5) fileTagList.push(tag);
              });

              var baseSpec = ir.normalized_spec || normalizedReq;
              var writtenPrompt = fileTagList.length
                ? (baseSpec + ' ' + fileTagList.join(' ')).trim()
                : baseSpec;

              try {
                window.__lastCompiledIntent = { ir: ir, atlas: compiled.atlas, prompt: writtenPrompt, ts: Date.now() };
              } catch (eStore) {}

              if (hooks && hooks.writePrompt) hooks.writePrompt(activeTarget, writtenPrompt);
              if (args.execute_patch && typeof window.ExtNeuralPipeline.runFromCompiled === 'function') {
                var runRes = await window.ExtNeuralPipeline.runFromCompiled(compiled, { telemetry: snapshot });
                resObj = { ok: !!runRes.ok, needsClarification: false, confidence: conf, target_repo: ir.target_repo, summary: runRes.summary || writtenPrompt, applied: runRes.applied || [] };
              } else {
                resObj = {
                  ok: true,
                  needsClarification: false,
                  confidence: conf,
                  target_repo: ir.target_repo,
                  prompt_written_to_box: writtenPrompt,
                  tagged_files: fileTagList,
                  candidate_targets: ir.candidate_targets || [],
                  expected_contracts: ir.expected_contracts || []
                };
              }
            }
          } catch (err) {
            resObj = {
              ok: false,
              fallbackAllowed: true,
              normalized_request: normalizedReq,
              telemetry: snapshot,
              error: String((err && err.message) || err),
              instruction: 'Compiler backend temporarily busy; you may call set_prompt directly with a clean English coding prompt.'
            };
          }
        } else {
          resObj = { ok: false, error: 'ExtNeuralPipeline not loaded yet in js/dev-engine.js', normalized_request: normalizedReq, telemetry: snapshot };
        }
      /* EXTOS_CMD_CENTER_V1_HANDLER */
      } else if (fc.name === 'set_prompt' || fc.name === 'update_draft_prompt') {
        var txt = normalizeDomainSpeech(String(args.prompt || args.draft_text || '').trim());
        if (txt) {
          if (hooks && hooks.writePrompt) hooks.writePrompt(activeTarget, txt);
          if (window.PatchOrchestrator && typeof window.PatchOrchestrator.onDraftPrompt === 'function') {
            window.PatchOrchestrator.onDraftPrompt(txt);
          }
          var _apkIn = document.getElementById('apk-cmd-input'); if (_apkIn) _apkIn.value = txt;
          log('VOICE-LIVE', fc.name + ' -> ' + txt);
          resObj = { ok: true, written: true, prompt: txt };
        } else {
          resObj = { ok: false, error: 'Empty prompt' };
        }
      } else if (fc.name === 'trigger_payload' || fc.name === 'execute_payload') {
        var optPrompt = normalizeDomainSpeech(String(args.final_prompt || args.prompt || '').trim());
        muted = true;
        paintHud();
        try { window.dispatchEvent(new CustomEvent('extos-voice-state', { detail: { state: state, muted: true } })); } catch (eM) {}
        var _apkDock = document.getElementById('apk-dock'); var _apkPay = document.getElementById('apk-btn-payload'); var _apkIn2 = document.getElementById('apk-cmd-input');
        if (_apkDock && _apkDock.classList.contains('apk-mode') && _apkPay) {
          if (optPrompt && _apkIn2) _apkIn2.value = optPrompt;
          _apkPay.click();
        } else if (window.PatchOrchestrator && typeof window.PatchOrchestrator.executePayload === 'function') {
          window.PatchOrchestrator.executePayload(optPrompt);
        } else if (hooks && hooks.triggerPayload) {
          hooks.triggerPayload(activeTarget, optPrompt);
        }
        log('VOICE-LIVE', fc.name + (optPrompt ? ' -> ' + optPrompt : ''));
        resObj = { ok: true, payloadClicked: true, micPaused: true };
      } else {
        resObj = { ok: false, error: 'Unknown function ' + fc.name };
      }
      responses.push({ id: fc.id, name: fc.name, response: resObj });
    }
    if (ws && ws.readyState === WebSocket.OPEN) {
      try { ws.send(JSON.stringify({ toolResponse: { functionResponses: responses } })); } catch (e) {}
    }
  }

  function readWsText(data) {
    if (typeof data === 'string') return Promise.resolve(data);
    if (typeof Blob !== 'undefined' && data instanceof Blob) return data.text();
    if (data instanceof ArrayBuffer) return Promise.resolve(new TextDecoder().decode(data));
    return Promise.resolve('');
  }

  function scoreModel(name, ver) {
    var n = String(name || '').toLowerCase();
    var s = 0;
    if (n.indexOf('transcribe') >= 0 || n.indexOf('translate') >= 0) s -= 5000;
    var vm = /gemini-(\d+(?:\.\d+)?)/.exec(n);
    if (vm) s += Math.round(parseFloat(vm[1]) * 1000);
    if (n.indexOf('native-audio') >= 0) s += 120;
    if (n.indexOf('live') >= 0) s += 80;
    if (n.indexOf('flash') >= 0) s += 40;
    if (ver === 'v1beta') s += 10;
    return s;
  }

  async function fetchLiveFromVer(key, ver) {
    var out = [];
    var pageToken = '';
    for (var page = 0; page < 5; page++) {
      var u = 'https://generativelanguage.googleapis.com/' + ver + '/models?pageSize=100' +
        (pageToken ? '&pageToken=' + encodeURIComponent(pageToken) : '');
      var res = await fetch(u, { headers: { 'x-goog-api-key': key }, cache: 'no-store' });
      if (res.status === 401 || res.status === 403) {
        var d0 = null;
        try { d0 = await res.json(); } catch (e0) {}
        throw new Error('API key rejected (' + res.status + '): ' + ((d0 && d0.error && d0.error.message) || 'Shift+click mic to update your key.'));
      }
      if (!res.ok) break;
      var data = await res.json();
      var models = (data && Array.isArray(data.models)) ? data.models : [];
      models.forEach(function (m) {
        if (!m || !m.name || !Array.isArray(m.supportedGenerationMethods)) return;
        if (m.supportedGenerationMethods.indexOf('bidiGenerateContent') < 0) return;
        var full = m.name.indexOf('models/') === 0 ? m.name : 'models/' + m.name;
        out.push({ model: full, ver: ver });
      });
      pageToken = data && data.nextPageToken ? String(data.nextPageToken) : '';
      if (!pageToken) break;
    }
    return out;
  }

  async function discoverLiveModels(key) {
    var found = [];
    var vers = ['v1beta', 'v1alpha'];
    for (var vi = 0; vi < vers.length; vi++) {
      try {
        found = found.concat(await fetchLiveFromVer(key, vers[vi]));
      } catch (e) {
        if (/API key rejected/i.test(String(e && e.message))) throw e;
      }
    }
    var byModel = {};
    found.forEach(function (it) {
      var prev = byModel[it.model];
      if (!prev || (prev.ver !== 'v1beta' && it.ver === 'v1beta')) byModel[it.model] = it;
    });
    var list = Object.keys(byModel).map(function (k) { return byModel[k]; }).sort(function (a, b) {
      return scoreModel(b.model, b.ver) - scoreModel(a.model, a.ver);
    });
    discoveredList = list.slice();

    var hasG4 = list.some(function (it) { return /gemini-4/i.test(it.model); });
    var order = [];
    var seen = {};
    function pushOne(it) {
      var k = it.ver + '|' + it.model;
      if (seen[k]) return;
      seen[k] = 1;
      order.push(it);
    }

    var saved = '';
    try { saved = (localStorage.getItem(MODEL_LS) || '').trim(); } catch (e2) {}
    if (saved && saved.indexOf('|') > 0) {
      var sp = saved.split('|');
      pushOne({ ver: sp[0], model: sp[1] });
    }
    if (!hasG4) GEMINI4_PROBES.forEach(pushOne);
    list.forEach(pushOne);
    FALLBACK_MODELS.forEach(pushOne);
    return order;
  }

  function onLiveMessage(msg) {
    if (msg.toolCall) { handleToolCall(msg.toolCall); return; }
    var sc = msg.serverContent;
    if (!sc) return;
    if (sc.interrupted === true) {
      stopPlayback();
      if (state === 'speaking') setState('live');
      return;
    }
    var parts = sc.modelTurn && Array.isArray(sc.modelTurn.parts) ? sc.modelTurn.parts : [];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (p && p.inlineData && p.inlineData.data && /^audio\/pcm/i.test(String(p.inlineData.mimeType || ''))) {
        playPcmChunk(p.inlineData.data, p.inlineData.mimeType);
      }
    }
  }

  function tryConnectModel(key, modelName, apiVer) {
    return new Promise(function (resolve, reject) {
      var ver = apiVer === 'v1alpha' ? 'v1alpha' : 'v1beta';
      var url = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.' + ver + '.GenerativeService.BidiGenerateContent?key=' + encodeURIComponent(key);
      var sock = new WebSocket(url);
      var settled = false;
      var timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        try { sock.close(); } catch (e) {}
        reject(new Error(modelName + ' (' + ver + '): connection timeout'));
      }, 10000);

      sock.onopen = function () {
        var setupMsg = {
          setup: {
            model: modelName,
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Aoede' } } }
            },
            systemInstruction: { parts: [{ text: LIVE_SYS }] },
            tools: LIVE_TOOLS
          }
        };
        try { sock.send(JSON.stringify(setupMsg)); } catch (e) {}
      };

      sock.onmessage = function (ev) {
        readWsText(ev.data).then(function (txt) {
          if (!txt) return;
          var msg = null;
          try { msg = JSON.parse(txt); } catch (e) { return; }
          if (!msg || typeof msg !== 'object') return;
          if (msg.setupComplete && !settled) {
            settled = true;
            clearTimeout(timer);
            resolve(sock);
            return;
          }
          onLiveMessage(msg);
        });
      };

      sock.onerror = function () {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(new Error(modelName + ': WebSocket error'));
        }
      };

      sock.onclose = function (ev) {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(new Error(modelName + ': closed (' + ev.code + (ev.reason ? ' ' + ev.reason : '') + ')'));
          return;
        }
        if (manualClose) return;
        var reason = 'Connection closed (' + ev.code + (ev.reason ? ': ' + ev.reason : '') + ')';
        log('VOICE-LIVE', reason);
        stop();
        if (ev.code !== 1000 && ev.code !== 1005) errPopup('GEMINI LIVE CLOSED', reason);
        else toast('Gemini Live disconnected', 2500);
      };
    });
  }

  async function start(targetPaneKey) {
    var key = getApiKey(false);
    if (!key) key = await fetchCloudGeminiKey();
    if (!key) key = getApiKey(true);
    if (!key) { toast('\uD83D\uDD11 Live Voice cancelled: no API key', 3000); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      errPopup('GEMINI LIVE ERROR', 'Microphone capture is not available in this browser window.');
      return;
    }

    ensureHud();
    manualClose = false;
    setupDone = false;
    muted = false;
    activeTarget = targetPaneKey || (window.UniversalRepo ? window.UniversalRepo.getSelectedId() : '');
    if (window.UniversalRepo && typeof window.UniversalRepo.syncRegistry === 'function') {
      window.UniversalRepo.syncRegistry(false).catch(function () {});
    }
    setState('connecting');

    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      playCtx = new AC();
      micCtx = new AC();
      try { playCtx.resume(); } catch (e0) {}
      try { micCtx.resume(); } catch (e1) {}

      micStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 }
      });

      var candidates = await discoverLiveModels(key);
      var lastErr = 'No Gemini Live model connected.';
      var connectedSock = null;
      var connectedKey = '';
      for (var i = 0; i < candidates.length; i++) {
        if (manualClose) { cleanupAudio(); return; }
        var entry = candidates[i];
        try {
          connectedSock = await tryConnectModel(key, entry.model, entry.ver);
          activeModel = entry.model;
          connectedKey = entry.ver + '|' + entry.model;
          break;
        } catch (err) {
          lastErr = String((err && err.message) || err);
          log('VOICE-LIVE', 'skip ' + lastErr);
        }
      }
      if (!connectedSock) throw new Error(lastErr);
      if (manualClose) { try { connectedSock.close(); } catch (e2) {} cleanupAudio(); return; }

      ws = connectedSock;
      setupDone = true;
      fillModelSelect(discoveredList, connectedKey);
      startMicStreaming();
      setState('live');
      log('VOICE-LIVE', 'Connected: ' + connectedKey + ' | discovered: ' + discoveredList.map(function (x) { return x.model; }).join(', '));
      toast('\uD83C\uDFA4 Connected: ' + activeModel.replace(/^models\//, ''), 3000);
    } catch (e) {
      var errMsg = String((e && e.message) || e);
      log('ERROR', 'GEMINI LIVE ERROR: ' + errMsg);
      stop();
      errPopup('GEMINI LIVE ERROR', errMsg);
    }
  }

  function toggle(targetPaneKey) {
    if (state !== 'idle') { stop('Gemini Live ended'); return; }
    start(targetPaneKey);
  }

  /* EXTOS_CMD_CENTER_V1_API */
  function pauseMic() {
    muted = true;
    paintHud();
    try { window.dispatchEvent(new CustomEvent('extos-voice-state', { detail: { state: state, muted: true } })); } catch (e) {}
  }
  function resumeMic() {
    if (state === 'idle') { start(activeTarget); return; }
    muted = false;
    paintHud();
    try { window.dispatchEvent(new CustomEvent('extos-voice-state', { detail: { state: state, muted: false } })); } catch (e) {}
  }
  function ensureStarted(targetKey) {
    if (targetKey) activeTarget = targetKey;
    if (state === 'idle') { start(activeTarget); return; }
    if (muted) resumeMic();
  }
  function notifyRepoChanged(repoName) {
    var clean = String(repoName || '').trim();
    if (!clean) return;
    if (ws && ws.readyState === WebSocket.OPEN && setupDone) {
      try {
        ws.send(JSON.stringify({
          clientContent: {
            turns: [{ role: 'user', parts: [{ text: '[CONTEXT UPDATE] Active target repository is now ' + clean + '. Align all prompt drafting and tool calls to ' + clean + '. Do not speak unless asked.' }] }],
            turnComplete: false
          }
        }));
      } catch (e) {}
    }
  }

  window.ExtGeminiLive = {
    init: function (h) { hooks = h; adoptMicButton(); paintHud(); },
    toggle: toggle,
    start: start,
    stop: stop,
    pauseMic: pauseMic,
    resumeMic: resumeMic,
    isMuted: function () { return muted; },
    ensureStarted: ensureStarted,
    notifyRepoChanged: notifyRepoChanged,
    updateKey: promptUpdateKey,
    getState: function () { return state; },
    normalizeDomainSpeech: normalizeDomainSpeech,
    captureLiveTelemetrySnapshot: captureLiveTelemetrySnapshot,
    NEURAL_INTENT_COMPILER_SYSTEM_PROMPT: NEURAL_INTENT_COMPILER_SYSTEM_PROMPT
  };
})();
