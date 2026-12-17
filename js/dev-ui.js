// Dev UI: AI loop, clipboard/runtime watch, @filepath files map, GitHub push, dev buttons, voice & shot.
'use strict';

  // ════════ DEV AI LOOP ════════
  function devNutsApply(patch, fin) {
    clearTimeout(devNutsTimer);
    devToast(fin ? '🥜 Reply finished: applying patch…' : '🥜 Making sure the reply is complete…', 3000);
    devNutsTimer = setTimeout(function () {
      devNutsTimer = 0;
      if (!devNuts || !devLoopArmed) return;
      const sig = patch.length + ':' + patch.slice(0, 60) + ':' + patch.slice(-60);
      if (sig === devNutsSeen) { devToast('🥜 Same patch already applied, skipped', 3000); return; }
      devSetNutsSeen(sig);
      devApplyText(patch);
    }, fin ? 250 : 2500);
  }
  // kind: 'patch' (not applied, nothing changed) or 'runtime' (applied, but the page throws)
  function devNutsSendError(msg, kind, extra) {
    if (!devNuts || !devLoopArmed) return;
    if (devTries + 1 > DEV_ERR_MAX) { devToast('🥜 Auto-fix stopped after ' + DEV_ERR_MAX + ' failed tries: fix it by hand (use Copy error)', 8000); devSetArmed(false); return; }
    devSetTries(devTries + 1);
    devSetNutsSeen('');
    devSetArmed(true);
    let r;
    if (kind === 'runtime') {
      r = 'RUNTIME ERROR after your last patch: the patch was applied and saved, but the extension page now throws.\n\n' + msg + '\n\n' + (extra ? 'CODE AROUND THE ERROR:\n\n' + extra + '\n\n' : '') +
        'Find the cause and resend a corrected patch in the same format: the WHOLE patch in ONE fenced code block (==== FILE: name ==== header, OLD' + DEV_SPLIT + 'NEW, no prose inside the fence), plus at most one plain sentence before the fence naming the confirmed cause. Immediately after the closing fence, output only the single line ===END_PATCH=== (nothing else after it).';
    } else {
      r = 'PATCH ERROR: your last patch was NOT applied and nothing was changed (all blocks are applied together or not at all).\n\nError: ' + msg;
      if (/^(Block \d+ of \d+ failed: )?(Chunk not found|Ambiguous|Low confidence)/.test(msg) && devFailOld) {
        try {
          const hitF = devSelectFilesForOld(devFailOld, devWorkspace);
          if (hitF.length) r += '\n\nCURRENT CODE (copy the OLD text from here exactly):\n\n' + devFormatDirectSource(hitF, devWorkspace);
        } catch (e) {}
      }
      r += '\n\nFix it and resend ALL blocks of the corrected patch in the same format: the WHOLE patch in ONE fenced code block (==== FILE: name ==== header, OLD' + DEV_SPLIT + 'NEW, ' + DEV_BLOCK + ' between blocks, no prose inside the fence), plus at most one plain sentence before the fence naming the confirmed cause. Immediately after the closing fence, output only the single line ===END_PATCH=== (nothing else after it).';
    }
    devToast('🥜 ' + (kind === 'runtime' ? 'Runtime error after the patch' : 'Patch failed') + ': sending it to the AI (try ' + devTries + '/' + DEV_ERR_MAX + ')', 4000);
    setTimeout(function () {
      devSendAIWait(r, 0);
      try { const p = document.getElementById('dev-err-popup'); if (p) p.remove(); } catch (e) {}
    }, 500);
  }
  function devFire(tags) {
    tags.forEach(function (t) { if (devTags.indexOf(t) < 0) devTags.push(t); });
    const p = devMakePayload((devReq + ' ' + devTags.join(' ')).trim());
    if (!p) return;
    devToast('⚡ Auto-patch: ' + devTags.length + ' file(s) tagged, sending directly', 2500);
    devDeliver(p.text, p.files ? p.files.length : 0);
  }
  var devTagRounds = 0;
  function devOnReply(d) {
    /* EXTOS_FAST_TAG_LOOP_FIX */
    const text = d.aiReply;
    const codes = (d.aiCode || []).filter(function (c) { return c.indexOf(DEV_SPLIT) >= 0; });
    const patch = codes.length ? codes.join('\n' + DEV_BLOCK + '\n') : (text.indexOf(DEV_SPLIT) >= 0 ? text : '');
    if (patch) {
      devTagRounds = 0;
      devLastPatch = patch;
      if (devNuts) {
        if (!devLoopArmed) return;
        devNutsApply(patch, d.aiFinal === true);
      }
      else devToast(devAuto ? '\uD83D\uDCCB Patch ready: copy the AI reply and it applies by itself (or press \u2318)' : '\uD83D\uDCCB Patch ready: press \u2318 to apply it', 5000);
      return;
    }
    if (devNuts && !devLoopArmed) return;
    if (text.length > 5000 || text.indexOf('DIRECT MODULAR CODE') >= 0 || text.indexOf('PATCH ERROR') >= 0) return;

    const sig = text.length + ':' + text.slice(0, 40) + ':' + text.slice(-80);
    if (sig === devSeenReply) return;

    // 1. Collect explicit @filepath tags + any bare workspace paths mentioned by the AI (e.g. js/dev-ui.js)
    const found = [];
    const addTag = function (t) {
      const clean = String(t || '').replace(/[.,;:!?)\]`'"]+$/, '');
      if (!clean || found.indexOf(clean) >= 0) return;
      if (devKnownTag(clean)) found.push(clean);
    };
    (text.match(/@[\w./$-]+/g) || []).forEach(addTag);
    const wsKeys = Object.keys(devWorkspace || {});
    for (let i = 0; i < wsKeys.length; i++) {
      const k = wsKeys[i];
      if (k && text.indexOf(k) >= 0) addTag('@' + k);
    }

    // 2. If AI asked for legacy @partN instead of real files, auto-nudge it once with exact filenames
    if (!found.length) {
      if (devNuts && /@part\d+\b/i.test(text) && devTagRounds < 3) {
        devSeenReply = sig;
        devTagRounds++;
        if (typeof window.__extFlashEvent === 'function') {
          window.__extFlashEvent('EXTOS', 'AI asked for @partN - redirecting to real @filepath tags...', 'warn', 2600);
        }
        devSendAIWait('There are no @partN chunks. Reply ONLY with exact @filepath tokens from the workspace (for example @js/dev-ui.js @css/theme-overrides.css) with no questions, or output the patch now.', 0);
      }
      return;
    }

    devSeenReply = sig;
    if (devTagRounds >= 4) {
      devTagRounds = 0;
      devToast('\u26A0 Stopped after 4 file-request rounds - resend prompt manually', 4500);
      return;
    }
    devTagRounds++;

    // Keep the user's real request intact; never replace devReq with AI follow-up questions
    if (!devReq) {
      const box = document.getElementById('dev-instruction') || document.getElementById('dev-input');
      const v = box && box.value ? box.value.trim() : '';
      if (v) devSetReq(v);
    }
    if (typeof window.__extFlashEvent === 'function') {
      window.__extFlashEvent('EXTOS', 'Auto-sending ' + found.length + ' requested file(s): ' + found.join(' '), 'warn', 2600);
    }
    devFire(found);
  }
      window.addEventListener('message', function (e) {
      const d = e.data;
      if (!d || typeof d !== 'object') return;
      if (window.__hubLoopActive === true || window.__botNutsActive === true || window.__uniLoopRepo || window.__apkLoopRepo || (window.PatchOrchestrator && document.body && document.body.classList.contains('cmd-hud-ready'))) return;
      if (!paneFromSource(e.source)) return;
      if (d.aiStreaming === true) {
        if (devNuts && devNutsTimer) {
          clearTimeout(devNutsTimer);
          devNutsTimer = 0;
        }
        return;
      }
      if (typeof d.aiReply !== 'string') return;
      if (!(devAuto || devNuts)) return;
      devOnReply(d);
    });
        // ════════ DEV CLIPBOARD WATCH (auto mode works like the HTML tool: copy the AI reply = next step runs by itself) ════════
    (function devClipWatch() {
      let seen = null, reading = false;
      setInterval(function () {
        if (!devAuto) seen = null;
        if (document.hidden || window.__botNutsActive === true || window.__apkLoopRepo) return;
        if (!devAuto || devNuts || devBusy || reading) return;
        if (!Object.keys(devWorkspace).length) return;
        reading = true;
        navigator.clipboard.readText().then(function (text) {
          reading = false;
          text = text || '';
          if (seen === null) { seen = text; return; }
          if (text === seen) return;
          seen = text;
          if (!text.trim() || /^\s*PATCH ERROR/.test(text) || text.indexOf('DIRECT MODULAR CODE') >= 0 || text.indexOf('Surgery Scenarios') >= 0) return;
          if (text.indexOf(DEV_SPLIT) >= 0) {
            devLastPatch = text;
            devSetNutsSeen('');
            devApplyText(text).then(function (ok) {
              if (ok) { devLastPatch = ''; devSetReq(''); devTags = []; devSeenReply = ''; }
            });
            return;
          }
          if (text.length > 4000) return;
          const found = (text.match(/@[\w./$-]+/g) || []).map(function (t) { return t.replace(/[.,;:!?)]+$/, ''); }).filter(function (t, i, a) { return a.indexOf(t) === i && devKnownTag(t); });
          if (!found.length) return;
          const sig = text.length + ':' + text.slice(-80);
          if (sig === devSeenReply) return;
          devSeenReply = sig;
          const req = text.replace(/@[\w./$-]+/g, ' ').replace(/\s+/g, ' ').trim();
          if (req) devSetReq(req);
                  devFire(found);
              }, function () { reading = false; });
            }, 1200);
          })();
  // ════════ DEV WATCH ════════
  (function devWatchStart() {
    let pend = null;
    try { pend = JSON.parse(sessionStorage.getItem('split-view:dev-pending') || 'null'); sessionStorage.removeItem('split-view:dev-pending'); } catch (e) { pend = null; }
    if (!pend || !pend.t || Date.now() - pend.t > 120000) return;
    setTimeout(function () {
      const errs = devSessionErrors();
      if (!errs.length) {
        devSetTries(0);
        devToast('✅ Patched files loaded without errors', 3000);
        return;
      }
      const txt = errs.slice(0, 5).map(function (e) { return devFmtErr(e); }).join('\n');
      devToast('⚠️ New error after the patch (' + errs.length + '): ' + errs[0].m.slice(0, 60), 6000);
      if (!devNuts || !devLoopArmed) return;
      let extra = '';
      try {
        const e1 = errs[0];
        if (e1 && e1.f && devWorkspace[e1.f] != null) extra = '==== FILE: ' + e1.f + ' ====\n' + devWorkspace[e1.f];
      } catch (e2) {}
      devNutsSendError(txt, 'runtime', extra);
    }, 6000);
  })();
  // ════════ DEV TOOLS ════════
  function devEsc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function devScan() {
    const box = $('dev-instruction');
    const instr = box ? box.value.trim() : '';
    if (!Object.keys(devWorkspace).length) { devToast('❌ No files loaded'); return; }
    if (!instr) { devToast('⚠️ Type what to find in the instruction box first'); return; }
    const pats = [], labels = [];
    (instr.match(/#[0-9a-f]{3,8}\b/gi) || []).forEach(function (h) {
      const hex = h.slice(1);
      pats.push('(?:^|[^0-9a-f])' + devEsc(hex) + '(?![0-9a-f])');
      labels.push(h);
      if (hex.length === 6) {
        const r = parseInt(hex.slice(0, 2), 16), g = parseInt(hex.slice(2, 4), 16), b = parseInt(hex.slice(4, 6), 16);
        pats.push('(?:^|[^0-9])' + r + '\\s*,\\s*' + g + '\\s*,\\s*' + b + '(?![0-9])');
        labels.push('rgb(' + r + ',' + g + ',' + b + ')');
      }
    });
    if (!pats.length) {
      (instr.match(/`[^`]+`|"[^"]+"|'[^']+'/g) || []).forEach(function (q) { pats.push(devEsc(q.slice(1, -1))); labels.push(q.slice(1, -1)); });
    }
    if (!pats.length) { pats.push(devEsc(instr)); labels.push(instr); }
    let re;
    try { re = new RegExp(pats.join('|'), 'gi'); } catch (e) { devToast('❌ Bad search term'); return; }
    const units = devSortFiles(Object.keys(devWorkspace)).map(function (f) {
      return { label: 'FILE ' + f, tag: '@' + f, t: devWorkspace[f], s: 1, names: devFileSymbols(devWorkspace[f]) };
    });
    const hits = [];
    let total = 0;
    units.forEach(function (u) {
      let cnt = 0, m;
      const lns = [];
      re.lastIndex = 0;
      while ((m = re.exec(u.t)) !== null) {
        cnt++;
        if (m[0].length === 0) re.lastIndex++;
        const ln = u.s + u.t.slice(0, m.index + m[0].length - 1).split('\n').length - 1;
        if (lns.length < 8 && lns.indexOf(ln) < 0) lns.push(ln);
      }
      if (cnt) { total += cnt; hits.push({ u: u, cnt: cnt, lns: lns }); }
    });
    const out = ['SCAN REPORT', 'Searched: ' + labels.join('  |  '), 'Modular files: ' + Object.keys(devWorkspace).length, 'Found ' + total + ' matches in ' + hits.length + ' places:', ''];
    hits.forEach(function (h) {
      out.push(h.u.label + ' x' + h.cnt + (h.u.names.length ? ' [' + h.u.names.slice(0, 3).join(', ') + ']' : '') + ' lines: ' + h.lns.join(', '));
    });
    const tags = hits.filter(function (h) { return h.u.tag; }).map(function (h) { return h.u.tag; });
    if (tags.length) out.push('', 'TAGS: ' + tags.join(' '));
    if (!hits.length) out.push('No literal matches found.');
    devCopyText(out.join('\n'), function (ok) { devToast(ok ? '🔍 Scan report copied: paste it to the AI' : '❌ Failed to copy report'); });
  }
  // old => new in every js / html / css file (manifest.json and rules.json are never touched this way)
  async function devReplaceAll() {
    const box = $('dev-instruction');
    const halves = (box ? box.value : '').split('=>');
    if (halves.length !== 2) { devToast('⚠️ Type it like:  old => new'); return; }
    const from = halves[0].trim(), to = halves[1].trim();
    if (!from) { devToast('⚠️ Nothing to find before =>'); return; }
    if (!Object.keys(devWorkspace).length) { devToast('❌ No files loaded'); return; }
    if (devBusy) return;
    devBusy = true;
    try {
      await devFreshen();
      const hf = from.match(/^#([0-9a-f]{6})$/i), ht = to.match(/^#([0-9a-f]{6})$/i);
      const before = {}, per = [];
      let total = 0;
      Object.keys(devWorkspace).forEach(function (f) {
        if (!/\.(js|html|css)$/i.test(f)) return;
        const text = devWorkspace[f];
        let cnt = 0;
        let out = text.replace(new RegExp(devEsc(from), hf ? 'gi' : 'g'), function () { cnt++; return to; });
        if (hf && ht) {
          const a = [0, 2, 4].map(function (i) { return parseInt(hf[1].substr(i, 2), 16); });
          const b = [0, 2, 4].map(function (i) { return parseInt(ht[1].substr(i, 2), 16); });
          const re = new RegExp('(rgba?\\(\\s*)' + a[0] + '\\s*,\\s*' + a[1] + '\\s*,\\s*' + a[2] + '(?![0-9])', 'gi');
          out = out.replace(re, function (all, pre) { cnt++; return pre + b[0] + ',' + b[1] + ',' + b[2]; });
        }
        if (cnt) { before[f] = text; devWorkspace[f] = out; per.push(f + ' x' + cnt); total += cnt; }
      });
      if (!total) { devToast('ℹ No matches found for: ' + from); return; }
      const guard = devGuardChanges(before);
      if (guard) {
        Object.keys(before).forEach(function (f) { devWorkspace[f] = before[f]; });
        devShowErr(guard);
        return;
      }
      if (window.CloudSync) window.CloudSync.hold(10000);
      await devCommit(before, 'replace everywhere: ' + from.slice(0, 30) + ' => ' + to.slice(0, 30) + ' (' + per.join(', ') + ')');
      devToast('🔁 Replaced ' + total + ' matches (' + per.join(', ') + '). ↶ undoes it', 4000);
      setTimeout(savePatchedFiles, 300);
    } finally { devBusy = false; }
  }
  async function devAddTagsFromClipboard() {
    let text = '';
    try { text = await navigator.clipboard.readText(); } catch (err) { devToast("❌ Couldn't read clipboard"); return; }
    const found = (text.match(/@[\w./$-]+/g) || []).map(function (t) { return t.replace(/[.,;:!?)]+$/, ''); });
    if (!found.length) { devToast('ℹ No @file tags found in clipboard'); return; }
    const box = $('dev-instruction');
    if (!box) return;
    const have = (box.value.match(/@[\w./$-]+/g) || []).map(function (x) { return x.toLowerCase(); });
    const add = found.filter(function (t, i) { return found.indexOf(t) === i && have.indexOf(t.toLowerCase()) < 0; });
    if (!add.length) { devToast('ℹ Those tags are already in the box'); return; }
    box.value = (box.value.trim() + ' ' + add.join(' ')).trim();
    devToast('📎 Added ' + add.length + ' file tag(s): press ▲');
  }
  // Modular files map: tap any file header to add / remove its @filepath tag in the instruction box
  const devMap = { ov: null, scroller: null, search: null, count: null, heads: [], open: false, files: [], btn: null };
  function devMapIsOn(f) {
    const box = $('dev-instruction');
    return !!box && new RegExp('(^|\\s)@' + devEsc(f) + '(?=\\s|$)', 'i').test(box.value);
  }
  function devMapToggle(f) {
    const box = $('dev-instruction');
    if (!box) return;
    let v = box.value;
    const re = new RegExp('(^|\\s)@' + devEsc(f) + '(?=\\s|$)', 'i');
    if (re.test(v)) v = v.replace(re, '').replace(/^\s+/, '');
    else v = v + ((v && !/\s$/.test(v)) ? ' ' : '') + '@' + f;
    box.value = v;
    devMapPaint();
  }
  function devMapPaint() {
    let on = 0;
    devMap.heads.forEach(function (h) {
      const s = devMapIsOn(h.f);
      if (s) on++;
      h.el.style.background = s ? '#FFD700' : '#E2E8F0';
      h.el.style.color = '#000432';
    });
    if (devMap.count) devMap.count.textContent = on + ' tagged';
  }
  function devDedent(text) {
    const lines = text.split('\n');
    let min = 1e9;
    lines.forEach(function (l) { if (!l.trim()) return; const k = l.match(/^[ \t]*/)[0].length; if (k < min) min = k; });
    if (min === 1e9 || min === 0) return text;
    return lines.map(function (x) { return x.slice(Math.min(min, x.length - x.replace(/^[ \t]+/, '').length)); }).join('\n');
  }
  function devMk(tag, css, txt) { const e = document.createElement(tag); if (css) e.style.cssText = css; if (txt !== undefined) e.textContent = txt; return e; }
  function devMapRender() {
    const q = (devMap.search.value || '').toLowerCase().trim().replace(/^@/, '');
    devMap.scroller.textContent = '';
    devMap.heads = [];
    let shown = 0;
    const preview = function (text) {
      const ls = String(text || '').split('\n').filter(function (x) { return x.trim(); }).slice(0, 5);
      return devDedent(ls.join('\n')).split('\n').map(function (x) { return x.length > 140 ? x.slice(0, 140) + '…' : x; }).join('\n') + '\n…';
    };
    devMap.files.forEach(function (item) {
      const label = item.syms.slice(0, 8).join(', ');
      if (q && item.f.toLowerCase().indexOf(q) < 0 && label.toLowerCase().indexOf(q) < 0 && item.low.indexOf(q) < 0) return;
      shown++;
      const sec = devMk('div', 'margin:0 0 10px;');
      const hd = devMk('div', 'position:sticky;top:0;z-index:2;cursor:pointer;padding:8px 14px;font-weight:800;font-size:12px;border-radius:999px;margin:0 6px 4px;word-break:break-word;', '@' + item.f + '   ·   ' + item.lines + 'L (' + item.kb + 'k)' + (label ? '   ·   ' + label : ''));
      hd.addEventListener('click', function () { devMapToggle(item.f); });
      const pre = devMk('pre', 'margin:0 10px;padding:6px 10px;background:rgba(255,255,255,0.08);color:#fff;border-radius:10px;font-size:11px;white-space:pre;overflow-x:auto;cursor:zoom-in;user-select:text;-webkit-user-select:text;', preview(item.t));
      let expanded = false;
      pre.addEventListener('click', function () {
        expanded = !expanded;
        if (expanded) { pre.textContent = devDedent(item.t); pre.style.maxHeight = '60vh'; pre.style.overflow = 'auto'; pre.style.cursor = 'zoom-out'; }
        else { pre.textContent = preview(item.t); pre.style.maxHeight = ''; pre.style.overflow = ''; pre.style.overflowX = 'auto'; pre.style.cursor = 'zoom-in'; }
      });
      sec.appendChild(hd);
      sec.appendChild(pre);
      devMap.scroller.appendChild(sec);
      devMap.heads.push({ f: item.f, el: hd });
    });
    if (!shown) devMap.scroller.appendChild(devMk('div', 'padding:20px;text-align:center;color:#fff;', 'No modular file matches.'));
    devMapPaint();
  }
  function devMapClose() {
    if (devMap.ov) devMap.ov.style.display = 'none';
    devMap.open = false;
    if (devMap.btn) devMap.btn.classList.remove('dv-on');
  }
  function devMapOpen() {
    if (!Object.keys(devWorkspace).length) { devToast('❌ No files loaded'); return; }
    devMap.files = devSortFiles(Object.keys(devWorkspace)).map(function (f) {
      const t = devWorkspace[f] || '';
      return { f: f, t: t, low: t.toLowerCase(), lines: t.split('\n').length, kb: (Math.round(t.length / 100) / 10).toFixed(1), syms: devFileSymbols(t) };
    });
    if (!devMap.ov) {
      const ov = devMk('div', 'position:fixed;left:0;right:0;top:0;bottom:0;z-index:2147483000;background:#000432;display:none;flex-direction:column;font-family:monospace;color:#fff;');
      const head = devMk('div', 'display:flex;gap:6px;align-items:center;padding:8px;border-bottom:1px solid #fff;flex-wrap:wrap;');
      head.appendChild(devMk('b', 'font-size:13px;', '🧩 MODULAR FILES MAP'));
      const search = devMk('input', 'flex:1 1 140px;min-width:0;background:#E2E8F0;color:#000432;border:none;border-radius:999px;padding:5px 12px;font-size:12px;');
      search.placeholder = 'search file / symbol / code...';
      search.addEventListener('input', devMapRender);
      const count = devMk('span', 'font-size:11px;', '0 tagged');
      const pill = 'background:transparent;color:#fff;border:1px solid #fff;border-radius:999px;padding:4px 10px;font-size:11px;font-weight:700;cursor:pointer;font-family:inherit;';
      const bClr = devMk('button', pill, 'CLEAR');
      bClr.addEventListener('click', function () {
        const box = $('dev-instruction');
        if (box) box.value = box.value.replace(/(^|\s)@[\w./$-]+(?=\s|$)/g, '').replace(/^\s+/, '');
        devMapPaint();
      });
      const bClose = devMk('button', pill, '✕');
      bClose.addEventListener('click', devMapClose);
      [search, count, bClr, bClose].forEach(function (x) { head.appendChild(x); });
      const hint = devMk('div', 'padding:4px 10px;font-size:10px;opacity:0.8;', 'Tap a header = add or remove its @filepath tag. Tap code below = expand/collapse. Direct mode auto-selects relevant files even without tags.');
      const scroller = devMk('div', 'flex:1 1 auto;overflow:auto;padding:6px 0;');
      ov.appendChild(head); ov.appendChild(hint); ov.appendChild(scroller);
      document.body.appendChild(ov);
      devMap.ov = ov; devMap.scroller = scroller; devMap.search = search; devMap.count = count;
      const box = $('dev-instruction');
      if (box) box.addEventListener('input', function () { if (devMap.open) devMapPaint(); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && devMap.open) devMapClose(); });
    }
    devMap.search.value = '';
    devMapRender();
    devMap.ov.style.display = 'flex';
    devMap.open = true;
    if (devMap.btn) devMap.btn.classList.add('dv-on');
  }
    // ════════ DEV PUSH TO GITHUB (⬆) ════════
  // One tap: compares the workspace with the repo and pushes only the changed text files as ONE commit.
  const DEV_GH = { owner: '888znq', repo: 'EXTOS', branch: 'main' };
  const DEV_GH_TEXT = /\.(js|html|json|css)$/i;
  let devPushBusy = false;
                async function devGhToken(force) {
          let currentTok = '';
          try { currentTok = (localStorage.getItem('split-view:bot-gh-token') || localStorage.getItem('split-view:gh-token') || '').trim(); } catch (e) {}
          let tok = force ? '' : currentTok;
          if (!force && !tok) {
            try {
              const base = (window.SPLIT_FIREBASE_CONFIG && window.SPLIT_FIREBASE_CONFIG.databaseURL) || '';
              if (base) {
                const cleanBase = base.replace(/\/$/, '');
                const r0 = await fetch(cleanBase + '/splitView/keys.json', { cache: 'no-store' });
                const c0 = r0.ok ? await r0.json() : null;
                if (c0 && typeof c0 === 'object') tok = String(c0.ghToken || c0.token || '').trim();
                if (!tok) {
                  const r = await fetch(cleanBase + '/aicompiler/gh_config.json', { cache: 'no-store' });
                  const c = r.ok ? await r.json() : null;
                  if (c && typeof c === 'object') tok = String(c.token || c.pat || c.ghToken || c.gh_token || c.github_token || '').trim();
                  else if (typeof c === 'string') tok = c.trim();
                }
              }
            } catch (e) {}
          }
          if (!tok && window.BotRepo && typeof window.BotRepo.config === 'function') {
            await window.BotRepo.config();
            try { tok = (localStorage.getItem('split-view:bot-gh-token') || localStorage.getItem('split-view:gh-token') || '').trim(); } catch (e) {}
          }
          if (!tok) {
            const entered = String(window.prompt('GitHub token for ' + DEV_GH.owner + '/' + DEV_GH.repo + ' (needs contents: write):', currentTok) || '').trim();
            tok = entered || (force ? currentTok : '');
          }
          if (tok) {
            try {
              localStorage.setItem('split-view:gh-token', tok);
              localStorage.setItem('split-view:bot-gh-token', tok);
              localStorage.removeItem('split-view:gh-reprompt');
            } catch (e) {}
            if (force) {
              try {
                const base2 = (window.SPLIT_FIREBASE_CONFIG && window.SPLIT_FIREBASE_CONFIG.databaseURL) || '';
                if (base2) {
                  await fetch(base2.replace(/\/$/, '') + '/splitView/keys.json', {
                    method: 'PATCH',
                    body: JSON.stringify({ ghToken: tok, updatedAt: Date.now() }),
                    cache: 'no-store'
                  });
                }
              } catch (e) {}
            }
          }
          return tok;
        }
  async function devGh(token, method, path, body) {
    const headers = { 'Authorization': 'Bearer ' + token, 'Accept': 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
    if (body) headers['Content-Type'] = 'application/json';
    const res = await fetch('https://api.github.com/repos/' + DEV_GH.owner + '/' + DEV_GH.repo + path, {
      method: method, cache: 'no-store', headers: headers, body: body ? JSON.stringify(body) : undefined
    });
    let data = null;
    try { data = await res.json(); } catch (e) {}
    if (!res.ok) {
      const err = new Error(method + ' ' + path.split('?')[0] + ' -> ' + res.status + ' ' + ((data && data.message) || res.statusText));
      err.status = res.status;
      throw err;
    }
    return data;
  }
  async function devGitBlobSha(text) {
    const enc = new TextEncoder();
    const body = enc.encode(text);
    const head = enc.encode('blob ' + body.length + '\0');
    const all = new Uint8Array(head.length + body.length);
    all.set(head, 0);
    all.set(body, head.length);
    const dig = await crypto.subtle.digest('SHA-1', all);
    return Array.from(new Uint8Array(dig)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  }
  async function devPushToGitHub(ev) {
    if (devPushBusy) return;
    const btn = $('dev-btn-push');
    if (!Object.keys(devWorkspace).length) { devToast('⚠ Link the project folder first: nothing to push', 4000); return; }
    devPushBusy = true;
    if (btn) { btn.disabled = true; btn.textContent = '⏳'; }
    try {
      let reprompt = false;
      try { reprompt = localStorage.getItem('split-view:gh-reprompt') === '1'; } catch (e) {}
      const token = await devGhToken(!!(ev && ev.shiftKey) || reprompt);
      if (!token) { devToast('⬆ Push cancelled: no GitHub token', 3500); return; }
      devToast('⬆ Comparing with ' + DEV_GH.owner + '/' + DEV_GH.repo + '…', 4000);
      const ref = await devGh(token, 'GET', '/git/ref/heads/' + DEV_GH.branch);
      const headSha = ref.object.sha;
      const headCommit = await devGh(token, 'GET', '/git/commits/' + headSha);
      const baseTree = headCommit.tree.sha;
      const tree = await devGh(token, 'GET', '/git/trees/' + baseTree + '?recursive=1');
      if (tree.truncated) throw new Error('The repo tree is too large to compare in one request');
      const remote = {};
      tree.tree.forEach(function (e) { if (e.type === 'blob') remote[e.path] = e; });
      const entries = [], changed = [];
      const names = Object.keys(devWorkspace).filter(function (f) { return DEV_GH_TEXT.test(f) && f.indexOf('..') < 0; });
      for (const f of names) {
        const text = String(devWorkspace[f]).replace(/\r\n/g, '\n');
        const r = remote[f];
        if (r && r.sha === await devGitBlobSha(text)) continue;
        changed.push(f);
        entries.push({ path: f, mode: r ? r.mode : '100644', type: 'blob', content: text });
      }
            const remoteText = Object.keys(remote).filter(function (p) { return !/^\.|^(?:node_modules|_to_delete)\//.test(p) && DEV_GH_TEXT.test(p); });
      let removed = remoteText.filter(function (p) { return !(p in devWorkspace); });
      if (removed.length > Math.max(2, Math.floor(remoteText.length / 3))) {
        if (!confirm(removed.length + ' repo files are missing locally (' + removed.slice(0, 6).join(', ') + ').\n\nOK = push ONLY your changed local files (keep those ' + removed.length + ' remote files untouched)\nCancel = abort push')) {
          devToast('⬆ Push cancelled', 3000);
          return;
        }
        removed = [];
      }
      removed.forEach(function (p) { entries.push({ path: p, mode: remote[p].mode, type: 'blob', sha: null }); });
      if (!entries.length) { devToast('⬆ Nothing to push: GitHub already matches', 4000); return; }
      const newTree = await devGh(token, 'POST', '/git/trees', { base_tree: baseTree, tree: entries });
      const shown = changed.concat(removed.map(function (p) { return '-' + p; }));
      const msg = 'EXT OS patch: ' + shown.slice(0, 5).join(', ') + (shown.length > 5 ? ' +' + (shown.length - 5) + ' more' : '');
      const commit = await devGh(token, 'POST', '/git/commits', { message: msg, tree: newTree.sha, parents: [headSha] });
      await devGh(token, 'PATCH', '/git/refs/heads/' + DEV_GH.branch, { sha: commit.sha });
      devLog('PUSH', msg + ' | ' + commit.sha);
      devToast('⬆ Pushed ' + entries.length + ' file(s) to ' + DEV_GH.branch + ' (' + commit.sha.slice(0, 7) + ')', 5000);
    } catch (e) {
      const m = String((e && e.message) || e);
      if (e && e.status === 401) { try { localStorage.setItem('split-view:gh-reprompt', '1'); } catch (x) {} }
      try { devLog('ERROR', 'PUSH ERROR: ' + m); } catch (x) {}
      devToast('⚠ Push failed: see the error box', 5000);
      devErrPopup('PUSH ERROR', m + (e && e.status === 401 ? '\nToken rejected: press ⬆ again and enter a new one.' : ''));
    } finally {
      devPushBusy = false;
      if (btn) { btn.disabled = false; btn.textContent = '⬆'; }
    }
  }
  // ════════ DEV BUTTONS ════════
  (function devInitButtons() {
    const bar = $('dev-control-bar');
    const payloadBtn = $('dev-btn-payload');
    const pasteBtn = $('dev-btn-paste');
    if (!bar || !payloadBtn || !pasteBtn) return;
    const css = document.createElement('style');
    css.textContent =
      '#dev-control-bar .dev-btn.dv-x { font-size: 14px; font-weight: 400; font-family: system-ui, -apple-system, "Segoe UI", "Segoe UI Emoji", sans-serif; line-height: 1; }' +
      '#dev-control-bar .dev-btn.dv-x:disabled { opacity: 0.35; cursor: default; }' +
      '#dev-control-bar .dev-btn.dv-x.dv-on { background: #7df5c0; color: #000432; }' +
      '#dev-control-bar .dev-btn.dv-x.dv-nuts.dv-on { background: #ff4d4d; color: #ffffff; animation: dvPulse 1s ease-in-out infinite alternate; }' +
      '@keyframes dvPulse { from { opacity: 0.6; } to { opacity: 1; } }';
    document.head.appendChild(css);
    const mkBtn = function (id, txt, title) {
      const b = document.createElement('button');
      b.id = id; b.type = 'button'; b.className = 'dev-btn dv-x'; b.textContent = txt; b.title = title; b.setAttribute('aria-label', title);
      return b;
    };
    const autoBtn = mkBtn('dev-btn-auto', '⚡', '');
    const nutsBtn = mkBtn('dev-btn-nuts', '🥜', '');
    nutsBtn.classList.add('dv-nuts');
    payloadBtn.parentNode.insertBefore(autoBtn, payloadBtn.nextSibling);
    payloadBtn.parentNode.insertBefore(nutsBtn, autoBtn.nextSibling);
    let ref = pasteBtn;
    const after = function (el) { ref.parentNode.insertBefore(el, ref.nextSibling); ref = el; return el; };
    const tagsBtn = after(mkBtn('dev-btn-tags', '📎', 'Copy the AI reply first, then press: adds its @tags to the instruction box'));
    const scanBtn = after(mkBtn('dev-btn-scan', '🔍', 'Scan every file for the text in the instruction box and copy a report'));
    const repBtn = after(mkBtn('dev-btn-replace', '🔁', 'Replace everywhere (js, html, css): type  old => new  in the instruction box'));
    const mapBtn = after(mkBtn('dev-btn-map', '🧩', 'Modular files map: tap any @filepath to add/remove it in the instruction box'));
        const undoBtn = after(mkBtn('dev-btn-undo', '↶', 'Undo'));
    const redoBtn = after(mkBtn('dev-btn-redo', '↷', 'Redo'));
    const pushBtn = after(mkBtn('dev-btn-push', '⬆', 'Push changed files to GitHub (' + DEV_GH.owner + '/' + DEV_GH.repo + ', ' + DEV_GH.branch + ') in one commit. Shift+click = enter a new token'));
    const keyBtn = after(mkBtn('dev-btn-keys', '🔑', 'Configure GitHub Token, Gemini Key, Bot Repo & Branch in Firebase'));
        const botBtn = after(mkBtn('dev-btn-botbar', '🤖', 'Show / hide the Direct bot popup'));
    botBtn.addEventListener('click', function () {
      if (window.BotRepo && typeof window.BotRepo.toggleUi === 'function') botBtn.classList.toggle('dv-on', window.BotRepo.toggleUi());
    });
    devMap.btn = mapBtn;
          function paintAuto() {
          autoBtn.classList.toggle('dv-on', devAuto);
          pasteBtn.style.display = (devAuto || devNuts) ? 'none' : '';
          autoBtn.title = devAuto ? 'Auto-patch ON: auto-pastes into AI pane and handles @filepath replies. Click to turn OFF' : 'Auto-patch OFF. Click to turn ON';
        }
    function paintNuts() {
      nutsBtn.classList.toggle('dv-on', devNuts);
      nutsBtn.title = 'Total nuts mode (' + (devNuts ? 'ON' : 'OFF') + '): auto-paste into the AI, keep it scrolled until the reply is complete, apply the patch, send errors back';
    }
    autoBtn.addEventListener('click', function () {
      devAuto = !devAuto;
      try { localStorage.setItem('split-view:dev-auto', String(devAuto)); } catch (e) {}
      paintAuto();
      devToast(devAuto ? '⚡ Auto-patch ON: type your request and press ▲' : '🖐 Auto-patch OFF', 3000);
    });
        nutsBtn.addEventListener('click', function () {
      devNuts = !devNuts;
      window.__nutsMode = devNuts;
      clearTimeout(devNutsTimer);
      devNutsTimer = 0;
      devSetNutsSeen('');
      try { sessionStorage.setItem('split-view:dev-nuts', devNuts ? '1' : '0'); } catch (e) {}
      if (devNuts) devSetTries(0);
      else devSetArmed(false);
      devPostNuts(devNuts);
      if (typeof window.__broadcastNutsMode === 'function') window.__broadcastNutsMode(devNuts);
      paintNuts();
      paintAuto();
      devToast(devNuts ? '🥜 NUTS MODE ON: auto paste + auto patch after the full reply' : '🖐 Nuts mode OFF', 4000);
    });
    tagsBtn.addEventListener('click', devAddTagsFromClipboard);
    scanBtn.addEventListener('click', devScan);
    repBtn.addEventListener('click', devReplaceAll);
    mapBtn.addEventListener('click', function () { if (devMap.open) devMapClose(); else devMapOpen(); });
        undoBtn.addEventListener('click', function () { devStep(devHist.undo, devHist.redo, 'undo'); });
    redoBtn.addEventListener('click', function () { devStep(devHist.redo, devHist.undo, 'redo'); });
    pushBtn.addEventListener('click', devPushToGitHub);
    keyBtn.addEventListener('click', function () {
      if (window.BotRepo && typeof window.BotRepo.openKeyVault === 'function') {
        window.BotRepo.openKeyVault();
      } else if (window.BotRepo && typeof window.BotRepo.config === 'function') {
        window.BotRepo.config();
      } else {
        devGhToken(true);
      }
    });
          /* HANDS_FREE_NUTS_DEFAULT */
          devAuto = true;
          devNuts = true;
          window.__nutsMode = true;
          try {
            localStorage.setItem('split-view:dev-auto', 'true');
            sessionStorage.setItem('split-view:dev-nuts', '1');
          } catch (e) {}
          ['dev-inc-user', 'dev-inc-prompt', 'dev-inc-source', 'dev-inc-lite'].forEach(function (cid) {
            var cb = document.getElementById(cid);
            if (cb) cb.checked = true;
          });

                paintAuto();
          paintNuts();
          devUndoUi();
          if (devNuts) setTimeout(function () {
            devPostNuts(true);
            if (typeof window.__broadcastNutsMode === 'function') window.__broadcastNutsMode(true);
          }, 1500);
        })();
        devHistLoad();
    // ════════ DEV GEMINI VOICE-TO-PROMPT (🎤) ════════
      (function devVoiceInit() {
      var ins = $('dev-instruction');
      if (!ins || !ins.parentNode || $('dev-btn-voice')) return;

      var btn = document.createElement('button');
      btn.id = 'dev-btn-voice';
      btn.type = 'button';
      btn.className = 'dev-btn dv-x';
      btn.textContent = '\uD83C\uDFA4';
      btn.title = 'Gemini Live Voice (speak & listen, build prompt, trigger payload). Shift+click = update API key';
      btn.setAttribute('aria-label', 'Gemini Live Voice');
      ins.parentNode.insertBefore(btn, ins.nextSibling);

      function paneWin(k) {
        return (k && panes[k] && panes[k].view && panes[k].view.contentWindow) || null;
      }

      function botPaneVisible() {
        return !!(window.__botPaneKey && visibleKeys().indexOf(window.__botPaneKey) >= 0 && paneWin(window.__botPaneKey));
      }

      function writeLocalPrompt(text) {
        var keepTags = (ins.value.match(/@[\w$-]+/g) || []).filter(function (t) {
          return text.toLowerCase().indexOf(t.toLowerCase()) < 0;
        });
        ins.value = keepTags.length ? (text + ' ' + keepTags.join(' ')).trim() : text;
        ins.dispatchEvent(new Event('input', { bubbles: true }));
      }

      if (window.ExtGeminiLive) {
        window.ExtGeminiLive.init({
          button: btn,
          toast: devToast,
          errPopup: devErrPopup,
          log: devLog,
          getTargetList: function () {
            return window.UniversalRepo ? window.UniversalRepo.getTargetOptions() : [];
          },
          setTarget: function (id) {
            if (window.UniversalRepo) window.UniversalRepo.setSelectedId(id);
          },
          getTargetLabel: function (k) {
            if (window.UniversalRepo) {
              var rec = window.UniversalRepo.resolveTarget(k);
              if (rec) return rec.name;
            }
            return k === '__drvbot__' ? 'DRVBOT' : (k ? 'Bot /dev' : 'EXT OS');
          },
          toggleTarget: function (k) {
            if (window.UniversalRepo) {
              var list = window.UniversalRepo.getTargetOptions();
              if (list.length > 1) {
                var cur = k || window.UniversalRepo.getSelectedId();
                var idx = list.findIndex(function (x) { return x.id === cur; });
                var next = list[(idx + 1) % list.length].id;
                window.UniversalRepo.setSelectedId(next);
                return next;
              }
            }
            if (k) return '';
            return botPaneVisible() ? window.__botPaneKey : (window.BotRepo ? '__drvbot__' : '');
          },
          sendPaneState: function (k, st) {
            var w = paneWin(k);
            if (w) { try { w.postMessage({ extVoiceState: st }, '*'); } catch (e) {} }
          },
          writePrompt: function (k, text) {
            var rec = window.UniversalRepo ? window.UniversalRepo.resolveTarget(k) : null;
            if (rec && rec.kind !== 'extos') {
              window.UniversalRepo.setPrompt(rec.id, text);
              if (rec.name.toUpperCase() === 'DRVBOT' && window.BotRepo) window.BotRepo.setPrompt(text);
              devToast('\u26A1 Prompt written for ' + rec.name, 2400);
              return;
            }
            var w = paneWin(k);
            if (w) {
              try { w.postMessage({ extVoiceResult: text, autoSend: false }, '*'); } catch (e) {}
              devToast('\uD83D\uDCDD Prompt written to bot input', 2400);
              return;
            }
            writeLocalPrompt(text);
            devToast('\uD83D\uDCDD Prompt written to EXT OS input', 2400);
          },
          triggerPayload: function (k, optPrompt) {
            var rec = window.UniversalRepo ? window.UniversalRepo.resolveTarget(k) : null;
            if (rec && rec.kind !== 'extos') {
              window.UniversalRepo.runLoop(rec.id, optPrompt || '');
              devToast('\u26A1 Universal Patch Loop started (' + rec.name + ')', 2400);
              return;
            }
            var w = paneWin(k);
            if (w) {
              try { w.postMessage({ extTriggerPayload: true, prompt: optPrompt || '' }, '*'); } catch (e) {}
              devToast('\u25B2 Triggered bot Payload', 2400);
              return;
            }
            if (optPrompt) writeLocalPrompt(optPrompt);
            devPayloadClick();
          }
        });
      }

      window.__devVoiceToggle = function (targetPaneKey) {
        if (window.ExtGeminiLive) window.ExtGeminiLive.toggle(targetPaneKey || '');
      };

      btn.addEventListener('click', function (e) {
        if (!window.ExtGeminiLive) {
          devErrPopup('VOICE ERROR', 'voice-live.js did not load.');
          return;
        }
        if (e.shiftKey) {
          window.ExtGeminiLive.updateKey();
          return;
        }
        var useBot = botPaneVisible() && (focusKey === window.__botPaneKey || window.__botNutsActive === true);
        window.ExtGeminiLive.toggle(useBot ? window.__botPaneKey : '');
      });
    })();

      

          

      

          
  (function devShotInit() {
      var mapBtn = $('dev-btn-map'), ins = $('dev-instruction');
      if (!mapBtn || !mapBtn.parentNode || !ins) return;
      var isOpen = false, drawing = false, boxes = [], cur = null, sx = 0, sy = 0;
      var btn = document.createElement('button');
      btn.id = 'dev-btn-shot';
      btn.type = 'button';
      btn.className = 'dev-btn dv-x';
      btn.textContent = '📷';
      btn.title = 'Screenshot facts: draw boxes over the UI; the elements under them (styles, what covers them, code parts) go into the next payload and their @parts are tagged';
      btn.setAttribute('aria-label', 'Screenshot facts');
      mapBtn.parentNode.insertBefore(btn, mapBtn.nextSibling);
      var ov = document.createElement('div');
      ov.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;z-index:2147483200;display:none;cursor:crosshair;background:rgba(0,0,0,0.25);touch-action:none;outline:2px dashed #ffffff;outline-offset:-2px;';
      var bar = document.createElement('div');
      bar.style.cssText = 'position:fixed;z-index:2147483201;top:8px;left:50%;transform:translateX(-50%);display:none;gap:6px;align-items:center;background:#000432;border:1px solid #ffffff;border-radius:999px;padding:5px 10px;color:#ffffff;font:700 11px monospace;';
      bar.innerHTML = '<span>Drag boxes over the UI</span><button type="button" data-a="undo" title="Remove last box">↶</button><button type="button" data-a="done" title="Collect the facts">✓ Done</button><button type="button" data-a="clear" title="Remove the stored facts">🗑</button><button type="button" data-a="x" title="Cancel">✕</button>';
      document.body.appendChild(ov);
      document.body.appendChild(bar);
      Array.prototype.forEach.call(bar.querySelectorAll('button'), function (b) {
        b.style.cssText = 'background:transparent;border:1px solid #ffffff;color:#ffffff;padding:3px 10px;border-radius:999px;font:700 11px monospace;cursor:pointer;';
      });
      function place(d, b) { d.style.left = b.x + 'px'; d.style.top = b.y + 'px'; d.style.width = b.w + 'px'; d.style.height = b.h + 'px'; }
      function mkBox(b) {
        var d = document.createElement('div');
        d.style.cssText = 'position:absolute;border:2px solid #ff2d2d;background:rgba(255,45,45,0.15);pointer-events:none;';
        place(d, b);
        ov.appendChild(d);
        return d;
      }
      function clearBoxes() {
        boxes.forEach(function (b) { if (b.el && b.el.parentNode) b.el.parentNode.removeChild(b.el); });
        boxes = [];
      }
      function paintBtn(on) { btn.style.background = on ? '#FFD700' : ''; btn.style.color = on ? '#000432' : ''; }
      window.__devShotClear = function () { paintBtn(false); };
      function closeShot() {
        ov.style.display = 'none';
        bar.style.display = 'none';
        isOpen = false;
        drawing = false;
        cur = null;
        clearBoxes();
      }
      function openShot() {
        clearBoxes();
        ov.style.display = 'block';
        bar.style.display = 'flex';
        isOpen = true;
      }
      ov.addEventListener('pointerdown', function (e) {
        if (e.target !== ov) return;
        sx = e.clientX;
        sy = e.clientY;
        drawing = true;
        cur = { x: sx, y: sy, w: 0, h: 0, el: null };
        cur.el = mkBox(cur);
        try { ov.setPointerCapture(e.pointerId); } catch (e1) {}
        e.preventDefault();
      });
      ov.addEventListener('pointermove', function (e) {
        if (!drawing || !cur) return;
        var x = Math.max(0, Math.min(window.innerWidth, e.clientX)), y = Math.max(0, Math.min(window.innerHeight, e.clientY));
        cur.x = Math.min(sx, x);
        cur.y = Math.min(sy, y);
        cur.w = Math.abs(x - sx);
        cur.h = Math.abs(y - sy);
        place(cur.el, cur);
      });
      function endDraw() {
        if (!drawing || !cur) return;
        drawing = false;
        if (cur.w < 8 || cur.h < 8) { if (cur.el.parentNode) cur.el.parentNode.removeChild(cur.el); }
        else boxes.push(cur);
        cur = null;
      }
      ov.addEventListener('pointerup', endDraw);
      ov.addEventListener('pointercancel', endDraw);
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && isOpen) closeShot(); });
      function rank(el) { return (el.id ? 2 : 0) + (/^(BUTTON|INPUT|SELECT|TEXTAREA|A|CANVAS)$/.test(el.tagName.toUpperCase()) ? 1 : 0); }
      function finish() {
        if (!boxes.length) { devToast('⚠️ Draw at least one box first'); return; }
        var bx = boxes.map(function (b) { return { x: b.x, y: b.y, w: b.w, h: b.h }; });
        closeShot();
        var wsSnap = devWorkspace || {};
        var cache = Object.create(null), all = document.body.querySelectorAll('*'), cand = [], tags = [], i, el, r, ix, iy;
        var skip = /^(SCRIPT|STYLE|LINK|META|BR|NOSCRIPT|HTML|HEAD|BODY)$/, tagOk = /^(BUTTON|INPUT|SELECT|TEXTAREA|A|LABEL|CANVAS|IMG|IFRAME)$/;
        bx.forEach(function (b) {
          for (i = 0; i < all.length && i < 5000; i++) {
            el = all[i];
            if (skip.test(el.tagName.toUpperCase()) || (el.closest && el.closest('svg'))) continue;
            r = el.getBoundingClientRect();
            if (r.width < 2 || r.height < 2) continue;
            ix = Math.min(b.x + b.w, r.right) - Math.max(b.x, r.left);
            iy = Math.min(b.y + b.h, r.bottom) - Math.max(b.y, r.top);
            if (ix <= 0 || iy <= 0 || (ix * iy) / (r.width * r.height) < 0.5) continue;
            if (!(el.id || tagOk.test(el.tagName.toUpperCase()) || devOwnText(el))) continue;
            if (cand.indexOf(el) < 0) cand.push(el);
          }
        });
        cand = cand.map(function (el2, k) { return { el: el2, i: k }; })
          .sort(function (p, q) { return (rank(q.el) - rank(p.el)) || (p.i - q.i); })
          .slice(0, 8)
          .map(function (p) { return p.el; });
        var lines = cand.map(function (e2, k) {
          var rr = e2.getBoundingClientRect(), cs = getComputedStyle(e2), cx = rr.left + rr.width / 2, cy = rr.top + rr.height / 2, top = null, cover, pt, tx = devOwnText(e2).slice(0, 30), html = '';
          if (cx < 0 || cy < 0 || cx > window.innerWidth || cy > window.innerHeight) cover = 'center is outside the viewport';
          else {
            try { top = document.elementFromPoint(cx, cy); } catch (e3) {}
            if (!top) cover = 'nothing';
            else if (top === e2 || e2.contains(top)) cover = 'the element itself (clickable)';
            else cover = devElBrief(top) + '  <-- NOT this element: it covers or intercepts it';
          }
          pt = devElFiles(e2, wsSnap, cache);
          pt.forEach(function (f) { var t = '@' + f; if (tags.indexOf(t) < 0) tags.push(t); });
          try { html = e2.cloneNode(false).outerHTML.slice(0, 170); } catch (e4) {}
          return (k + 1) + '. ' + devElBrief(e2) + (tx ? ' "' + tx + '"' : '') + '  ' + Math.round(rr.width) + 'x' + Math.round(rr.height) + ' at (' + Math.round(rr.left) + ',' + Math.round(rr.top) + ')' +
            '\n   style: display:' + cs.display + ' position:' + cs.position + ' z-index:' + cs.zIndex + ' overflow:' + cs.overflow + ' visibility:' + cs.visibility + ' opacity:' + cs.opacity + ' pointer-events:' + cs.pointerEvents +
            '\n   on top at its center: ' + cover + (pt.length ? '\n   code: ' + pt.map(function (f) { return '@' + f; }).join(' ') : '') + '\n   tag: ' + html;
        });
        window.__devShot = '[SCREENSHOT FACTS: viewport ' + window.innerWidth + 'x' + window.innerHeight + ' px, pixel ratio ' + window.devicePixelRatio + '. No image is attached. Boxes I drew: ' +
          bx.map(function (b, k) { return (k + 1) + '=(' + Math.round(b.x) + ',' + Math.round(b.y) + ' ' + Math.round(b.w) + 'x' + Math.round(b.h) + ')'; }).join(' ') +
          '. Elements under the boxes, with the modular files that mention them:\n' + (lines.length ? lines.join('\n') : '(none detected)') + ']';
        var have = (ins.value.match(/@[\w./$-]+/g) || []).map(function (x) { return x.toLowerCase(); });
        var add = tags.slice(0, 4).filter(function (t) { return have.indexOf(t.toLowerCase()) < 0; });
        if (add.length) {
          ins.value = (ins.value.trim() + ' ' + add.join(' ')).trim();
          ins.dispatchEvent(new Event('input', { bubbles: true }));
        }
        paintBtn(true);
        devToast('📷 ' + cand.length + ' element(s) captured' + (add.length ? ', ' + add.length + ' file(s) tagged' : '') + ': press ▲', 5000);
      }
      bar.addEventListener('click', function (e) {
        var a = e.target && e.target.getAttribute ? e.target.getAttribute('data-a') : null;
        if (a === 'undo') {
          var last = boxes.pop();
          if (last && last.el && last.el.parentNode) last.el.parentNode.removeChild(last.el);
        } else if (a === 'done') finish();
        else if (a === 'clear') { window.__devShot = ''; paintBtn(false); closeShot(); devToast('🗑 Screenshot facts removed'); }
        else if (a === 'x') closeShot();
      });
      btn.addEventListener('click', function () { if (isOpen) closeShot(); else openShot(); });
    })();
    if (window.CloudSync) window.CloudSync.say = function (m) { devToast(m, 4000); };
  initDevWorkspace();
