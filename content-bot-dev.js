// content-bot-dev.js — Injects Gemini Voice (🎤) and Nuts Mode (🥜) into the bot /dev patch bar when framed inside EXT OS.
(function () {
  'use strict';

  if (window === window.top) return;
  var extOrigin = '';
  try { extOrigin = chrome.runtime.getURL('').replace(/\/$/, ''); } catch (e) { return; }
  var anc = location.ancestorOrigins;
  if (!anc || (anc.length !== 1 && anc.length !== 2) || anc[anc.length - 1] !== extOrigin) return;

  function $(id) { return document.getElementById(id); }

  var bar = $('bar');
  var ins = $('ins');
  var bPay = $('bPay');
  var bAuto = $('bAuto');
  var bApply = $('bApply');
  if (!bar || !ins || !bPay || !bAuto || !bApply) return;
  if ($('ext-bot-nuts')) return;

  var DELTA = { prompt: false, user: false, delta: true };
  var DEV_SPLIT = '===' + 'SPLIT' + '===';
  var DEV_BLOCK = '===' + 'BLOCK' + '===';

  var nutsOn = false;
  var busy = false;
  var tries = 0;
  var loopArmed = false;
  var req = '';
  var tags = [];
  var sent = [];
  var seenSig = '';
  var seenReply = '';
  var applyTimer = 0;

  try {
    nutsOn = sessionStorage.getItem('ext-bot-nuts') === '1';
    req = sessionStorage.getItem('ext-bot-req') || '';
    tries = Number(sessionStorage.getItem('ext-bot-tries') || 0) || 0;
    loopArmed = sessionStorage.getItem('ext-bot-armed') === '1';
  } catch (e) {}

  function up(msg) {
    try { window.parent.postMessage(msg, '*'); } catch (e) {}
  }

  function saveState() {
    try {
      sessionStorage.setItem('ext-bot-nuts', nutsOn ? '1' : '0');
      sessionStorage.setItem('ext-bot-req', req);
      sessionStorage.setItem('ext-bot-tries', String(tries));
      sessionStorage.setItem('ext-bot-armed', loopArmed ? '1' : '0');
    } catch (e) {}
  }

  function botFlash(title, sub, tone, ms) {
    var el = $('flash');
    var tEl = $('flashTitle');
    var sEl = $('flashSub');
    if (!el || !tEl || !sEl) return;
    el.setAttribute('data-tone', tone || 'info');
    tEl.textContent = String(title || '');
    sEl.textContent = String(sub || '');
    el.classList.remove('pulse');
    void el.offsetWidth;
    el.classList.add('show', 'pulse');
    clearTimeout(botFlash.h);
    botFlash.h = setTimeout(function () { el.classList.remove('show', 'pulse'); }, ms || 2400);
  }

  function botPop(title, text) {
    var p = $('pop');
    var pt = $('popT');
    var pp = $('popP');
    if (!p || !pt || !pp) return;
    pt.textContent = title;
    pp.textContent = text;
    p.style.display = 'block';
  }

  function getSecret() {
    var s = '';
    try { s = localStorage.getItem('dp-secret') || sessionStorage.getItem('dp-secret') || ''; } catch (e) {}
    return s || 'none';
  }

  async function api(name, body) {
    var res;
    try {
      res = await fetch('/dev/api/' + name, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-dev-secret': getSecret() },
        body: JSON.stringify(body || {}),
        cache: 'no-store'
      });
    } catch (e) {
      return { ok: false, error: 'Cannot reach bot server.' };
    }
    try { return await res.json(); } catch (e2) {
      return { ok: false, error: 'Bad reply (' + res.status + ')' };
    }
  }

  function reloadPreview() {
    var f = $('app');
    if (!f) return;
    try { f.contentWindow.location.reload(); } catch (e) { f.src = '/'; }
  }

  function addSent(list) {
    list.forEach(function (t) { if (sent.indexOf(t) < 0) sent.push(t); });
  }

  function sendToGemini(text) {
    up({ sendToAI: String(text), nuts: true });
    up({ copyToClipboard: String(text) });
  }

  async function doNutsPayload(force) {
    if (busy) return;
    var text = ins.value.trim();
    var typed = (text.match(/@[\w./$-]+/g) || []).filter(function (t) { return t.toLowerCase() !== '@auto'; });
    var fresh = typed.filter(function (t) { return sent.indexOf(t) < 0; });
    var followUp = !force && sent.length > 0 && typed.length > 0;
    var r = followUp
      ? await api('payload', { instruction: (fresh.length ? fresh : typed).join(' '), flags: DELTA })
      : await api('payload', { instruction: text });
    if (!r.ok) {
      botFlash('PAYLOAD FAILED', r.error || 'Could not build payload', 'err', 3500);
      return;
    }
    seenSig = '';
    seenReply = '';
    tries = 0;
    loopArmed = true;
    if (r.hasTags) ins.value = ins.value.replace(/\s*@[\w$-]+/g, '').trim();
    if (r.idx) {
      req = text;
      tags = [];
      sent = [];
    } else if (!r.hasTags) {
      req = '';
      tags = [];
      sent = [];
    } else {
      addSent(typed);
    }
    saveState();
    sendToGemini(r.text);
    botFlash(r.idx ? 'NUTS: INDEX SENT' : 'NUTS: PAYLOAD SENT', 'Sent directly to AI pane', 'info', 2200);
  }

  async function applyNutsPatch(patchText) {
    if (busy) return;
    busy = true;
    try {
      botFlash('NUTS: APPLYING PATCH', 'Validating syntax, parity & canary...', 'warn', 15000);
      var r = await api('apply', { patch: patchText });
      if (r.ok) {
        loopArmed = false;
        clearTimeout(applyTimer);
        applyTimer = 0;
        tries = 0;
        req = '';
        tags = [];
        sent = [];
        saveState();
        var filesTxt = (r.changed || []).join(', ');
        if (r.stage === 'pushed') {
          var shaTxt = (r.push && r.push.sha) ? ' (' + r.push.sha.slice(0, 7) + ')' : '';
          botFlash('PATCHED & PUSHED', filesTxt + shaTxt, 'ok', 3400);
        } else {
          botFlash('PATCH APPLIED', filesTxt + (r.note ? ' — ' + r.note : ''), 'ok', 3000);
        }
        if (r.kind === 'page') reloadPreview();
      } else if (r.noop) {
        loopArmed = false;
        saveState();
        botFlash('NO CHANGES', r.error || 'NEW equals OLD', 'warn', 2600);
      } else {
        botPop('PATCH REJECTED' + (r.reasonCode ? ' [' + r.reasonCode + ']' : ''), r.error || 'failed');
        if (nutsOn && loopArmed && r.report && tries < 3) {
          tries += 1;
          seenSig = '';
          loopArmed = true;
          saveState();
          sendToGemini(r.report);
          botFlash('NUTS: AUTO-FIX ' + tries + '/3', 'Error sent back to AI pane', 'err', 3400);
        } else {
          loopArmed = false;
          saveState();
          botFlash('PATCH REJECTED', (r.reasonCode ? '[' + r.reasonCode + '] ' : '') + 'Stopped', 'err', 3800);
        }
      }
    } finally {
      busy = false;
    }
  }

  async function handleAiReply(d) {
    if (!nutsOn || !loopArmed || busy) return;
    var text = String(d.aiReply || '');
    var codes = (Array.isArray(d.aiCode) ? d.aiCode : []).filter(function (c) {
      return typeof c === 'string' && c.indexOf(DEV_SPLIT) >= 0;
    });
    var patch = codes.length ? codes.join('\n' + DEV_BLOCK + '\n') : (text.indexOf(DEV_SPLIT) >= 0 ? text : '');
    if (patch) {
      clearTimeout(applyTimer);
      botFlash('NUTS: PATCH DETECTED', d.aiFinal ? 'Applying patch...' : 'Waiting for AI reply to settle...', 'info', 2600);
      applyTimer = setTimeout(function () {
        applyTimer = 0;
        if (!nutsOn || !loopArmed) return;
        var sig = patch.length + ':' + patch.slice(0, 60) + ':' + patch.slice(-60);
        if (sig === seenSig) return;
        seenSig = sig;
        applyNutsPatch(patch);
      }, d.aiFinal === true ? 1500 : 5000);
      return;
    }
    if (!text.trim() || text.length > 4000) return;
    var rsig = text.length + ':' + text.slice(-80);
    if (rsig === seenReply) return;
    var c = await api('classify', { text: text });
    if (!c || !c.ok || c.kind !== 'tags' || !Array.isArray(c.tags) || !c.tags.length) return;
    seenReply = rsig;
    if (c.req) req = c.req;
    c.tags.forEach(function (t) { if (tags.indexOf(t) < 0) tags.push(t); });
    saveState();
    var fresh = c.tags.filter(function (t) { return sent.indexOf(t) < 0; });
    var ask = fresh.length ? fresh : c.tags;
    var followUp = sent.length > 0;
    var r = followUp
      ? await api('payload', { instruction: ask.join(' '), flags: DELTA })
      : await api('payload', { instruction: (req + ' ' + tags.join(' ')).trim() });
    if (r && r.ok) {
      addSent(ask);
      sendToGemini(r.text);
      botFlash('NUTS: ' + ask.length + ' FILE(S) SENT', ask.join(' '), 'info', 2500);
    }
  }

  // ── Inject styles + 🎤 Voice button + 🥜 Nuts Mode button into the bot toolbar ──
    var st = document.createElement('style');
  st.textContent =
    '#ext-bot-nuts.on{background:#ff4d4d!important;color:#fff!important;border-color:#ff4d4d!important;animation:extPulse 1s ease-in-out infinite alternate}' +
    '#ext-bot-mic.rec{background:#ff2d55!important;color:#fff!important;border-color:#ff2d55!important;animation:extPulse .8s ease-in-out infinite alternate}' +
    '#ext-bot-mic.wait{background:#ffd400!important;color:#000432!important;border-color:#ffd400!important}' +
    '#ext-bot-mic.speak{background:#00ff85!important;color:#000432!important;border-color:#00ff85!important;animation:extPulse .6s ease-in-out infinite alternate}' +
    '@keyframes extPulse{from{opacity:.6}to{opacity:1}}';
  document.head.appendChild(st);

  var micBtn = document.createElement('button');
  micBtn.id = 'ext-bot-mic';
  micBtn.type = 'button';
  micBtn.textContent = '\uD83C\uDFA4';
  micBtn.title = 'Gemini Voice (Hindi -> AI-ready prompt). Shift+click = force auto-send';
  ins.parentNode.insertBefore(micBtn, ins.nextSibling);

  var nutsBtn = document.createElement('button');
  nutsBtn.id = 'ext-bot-nuts';
  nutsBtn.type = 'button';
  nutsBtn.textContent = '\uD83E\uDD5C';
  bAuto.parentNode.insertBefore(nutsBtn, bAuto.nextSibling);

  var origPlaceholder = ins.placeholder || '';

  function paintNuts() {
    nutsBtn.classList.toggle('on', nutsOn);
    nutsBtn.title = 'Nuts Mode (' + (nutsOn ? 'ON' : 'OFF') + '): auto-send to AI pane, auto-fetch @files, auto-apply patch, auto-retry errors';
    bApply.style.display = nutsOn ? 'none' : '';
  }

  function syncNutsToParent() {
    up({ botDevPaneReady: true, botNutsMode: nutsOn });
    up({ nutsMode: nutsOn });
  }

    function setVoiceUi(state) {
    micBtn.classList.remove('rec', 'wait', 'speak');
    if (state === 'live' || state === 'recording') {
      micBtn.classList.add('rec');
      micBtn.textContent = '\u23F9';
      ins.placeholder = 'Gemini Live listening... tap \u23F9 to end';
    } else if (state === 'speaking') {
      micBtn.classList.add('speak');
      micBtn.textContent = '\uD83D\uDD0A';
      ins.placeholder = 'Gemini speaking... speak anytime to interrupt';
    } else if (state === 'connecting' || state === 'thinking') {
      micBtn.classList.add('wait');
      micBtn.textContent = '\u23F3';
      ins.placeholder = 'Connecting Gemini Live...';
    } else {
      micBtn.textContent = '\uD83C\uDFA4';
      ins.placeholder = origPlaceholder;
    }
  }

  micBtn.addEventListener('click', function (e) {
    e.preventDefault();
    e.stopPropagation();
    up({ extVoiceReq: 'toggle', autoSend: nutsOn || !!e.shiftKey });
  });

  nutsBtn.addEventListener('click', function () {
    nutsOn = !nutsOn;
    clearTimeout(applyTimer);
    applyTimer = 0;
    seenSig = '';
    seenReply = '';
    if (nutsOn) {
      tries = 0;
      if (bAuto.classList.contains('on')) bAuto.click();
    }
    saveState();
    paintNuts();
    syncNutsToParent();
    botFlash(nutsOn ? 'NUTS MODE ON' : 'NUTS MODE OFF', nutsOn ? 'Hands-free AI loop active for bot' : 'Back to normal mode', nutsOn ? 'ok' : 'warn', 2000);
  });

  // Intercept ▲ and Enter while Nuts Mode is ON so payloads go straight to Gemini pane
  bPay.addEventListener('click', function (e) {
    if (!nutsOn) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    doNutsPayload(!!e.shiftKey);
  }, true);

  ins.addEventListener('keydown', function (e) {
    if (!nutsOn || e.key !== 'Enter') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    doNutsPayload(!!e.shiftKey);
  }, true);

  window.addEventListener('message', function (e) {
    if (e.source !== window.parent) return;
    var d = e.data;
    if (!d || typeof d !== 'object') return;
    if (typeof d.extVoiceState === 'string') {
      setVoiceUi(d.extVoiceState);
      return;
    }
        if (typeof d.extVoiceResult === 'string') {
      var txt = d.extVoiceResult.trim();
      if (!txt) return;
      var keepTags = (ins.value.match(/@[\w./$-]+/g) || []).filter(function (t) {
        return txt.toLowerCase().indexOf(t.toLowerCase()) < 0;
      });
      ins.value = keepTags.length ? (txt + ' ' + keepTags.join(' ')).trim() : txt;
      ins.dispatchEvent(new Event('input', { bubbles: true }));
      botFlash('VOICE PROMPT READY', 'Review or say "click payload" to start', 'ok', 1800);
      return;
    }
    if (d.extTriggerPayload === true) {
      var pTxt = typeof d.prompt === 'string' ? d.prompt.trim() : '';
      if (pTxt) {
        var keep2 = (ins.value.match(/@[\w./$-]+/g) || []).filter(function (t) {
          return pTxt.toLowerCase().indexOf(t.toLowerCase()) < 0;
        });
        ins.value = keep2.length ? (pTxt + ' ' + keep2.join(' ')).trim() : pTxt;
        ins.dispatchEvent(new Event('input', { bubbles: true }));
      }
      if (nutsOn) doNutsPayload(false);
      else bPay.click();
      return;
    }
    if (typeof d.aiReply === 'string') {
      handleAiReply(d);
    }
  });

  paintNuts();
  syncNutsToParent();
  setTimeout(syncNutsToParent, 1500);
})();
