/* EXTOS_CMD_CENTER_V5 - Map->Slice->Patch Internal Broker + StrictPatchParser + Streaming FastPath */
(function () {
  'use strict';

  var TOK_SPLIT     = '===' + 'SPLIT' + '===';
  var TOK_BLOCK     = '===' + 'BLOCK' + '===';
  var TOK_DELETE    = '===' + 'DELETE' + '===';
  var TOK_PULL      = '===' + 'PULL' + '===';
  var TOK_END_PULL  = '===' + 'END_PULL' + '===';
  var TOK_END_PATCH = '===' + 'END_PATCH' + '===';
  var TOK_NEED_USER = '===' + 'NEED_USER' + '===';

  var LS_ROLLBACK    = 'split-view:cmd-rollback-stack:v1';
  var LS_ACTIVE_REPO = 'split-view:cmd-active-repo';
  var LS_LOG         = 'split-view:cmd-log';

  var MAX_RETRIES     = 3;
  var MAX_PULL_HOPS   = 5;
  var MAX_SLICE_LINES = 220;
  var MAX_PULL_CHARS  = 20000;
  var MAX_MAP_CHARS   = 12000;
  /* HUB_ACTIONS: DEV_HUB sheet verbs (hub:trades?kind=REAL&limit=50, hub:daily, hub:state, hub:dashboard) */
  var HUB_PULL_RE = /^hub:\s*([a-z]+)\s*(?:\?(.*))?$/i;
  var HUB_ACTIONS = { trades: 1, daily: 1, state: 1, dashboard: 1 };
  var HUB_MAX_CHARS = 12000;
  var MAX_EXPLICIT_RANGE_LINES = 400;
  var SAME_PULL_WINDOW_MS = 20000;
  var TRADE_SNAPSHOT_REPOS = { drvbot: 1 };
  var TRADE_SNAPSHOT_ROWS = 15;
  var TRADE_SNAPSHOT_MAX_CHARS = 3500;
  var STATS_MAX_ROWS = 1000;

  function istDate() {
    try {
      return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    } catch (e) {
      return new Date(Date.now() + 19800000).toISOString().slice(0, 10);
    }
  }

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

  function fastHash(str) {
    var s = String(str || '');
    var h = 5381;
    for (var i = 0; i < s.length; i++) {
      h = ((h << 5) + h) ^ s.charCodeAt(i);
    }
    return (h >>> 0).toString(16);
  }

  function extractCandidatePatchText(rawText) {
    var endRe = new RegExp('^[ \\t]*' + TOK_END_PATCH + '[ \\t]*$', 'gm');
    var raw = String(rawText || '').replace(/\r\n/g, '\n').replace(endRe, '');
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
      return { ok: false, errorCode: 'PARSE_NO_PATCH_FOUND', error: 'No ==== ' + 'FILE: ==== or ' + TOK_SPLIT + ' patch markers found.', failingBlockIndex: 0, failingPath: '' };
    }
    if (!hasFileHdr) {
      return { ok: false, errorCode: 'MALFORMED_PATCH_BLOCK', error: 'Missing ==== ' + 'FILE: <path> ==== header.', failingBlockIndex: 1, failingPath: '' };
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
      else { return { ok: false, errorCode: 'MALFORMED_PATCH_BLOCK', error: 'Block ' + blockIdx + ' missing ==== ' + 'FILE: ====', failingBlockIndex: blockIdx, failingPath: '' }; }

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
        return { ok: false, errorCode: 'MALFORMED_PATCH_BLOCK', error: 'Block ' + blockIdx + ' (' + fp + ') missing ' + TOK_SPLIT + '.', failingBlockIndex: blockIdx, failingPath: fp };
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

  /* BARE_METAL_STREAM_PARSER_V1: Line-buffered streaming parser + mid-stream L1 RAM preflight + Base64 stager */
  var FENCE_MARK = String.fromCharCode(96, 96, 96);

  function utf8ToBase64(str) {
    try {
      var bytes = new TextEncoder().encode(String(str || ''));
      var bin = '';
      for (var i = 0; i < bytes.length; i += 0x8000) {
        bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      }
      return btoa(bin);
    } catch (e) {
      return '';
    }
  }

  function preflightApplyUnique(cur, oldStr, newStr, fp) {
    var hay = String(cur || '').replace(/\r\n/g, '\n');
    var needle = String(oldStr || '').replace(/\r\n/g, '\n');
    var repl = String(newStr || '').replace(/\r\n/g, '\n');
    var pos = hay.indexOf(needle);
    if (pos >= 0) {
      if (hay.indexOf(needle, pos + 1) >= 0) {
        return { ok: false, errorCode: 'AMBIGUOUS_ANCHOR', error: 'Ambiguous match in ' + fp };
      }
      return { ok: true, text: hay.slice(0, pos) + repl + hay.slice(pos + needle.length) };
    }
    var hLines = hay.split('\n');
    var nTrim = needle.split('\n').map(function (l) { return l.trim(); });
    if (nTrim.length > 0 && nTrim.some(function (l) { return l.length > 0; })) {
      var hits = [];
      for (var i = 0; i <= hLines.length - nTrim.length; i++) {
        var ok = true;
        for (var j = 0; j < nTrim.length; j++) {
          if (hLines[i + j].trim() !== nTrim[j]) { ok = false; break; }
        }
        if (ok) {
          hits.push(i);
          if (hits.length > 1) break;
        }
      }
      if (hits.length === 1) {
        var idx = hits[0];
        return { ok: true, text: hLines.slice(0, idx).concat(repl.split('\n'), hLines.slice(idx + nTrim.length)).join('\n') };
      }
      if (hits.length > 1) {
        return { ok: false, errorCode: 'AMBIGUOUS_ANCHOR', error: 'Ambiguous match in ' + fp };
      }
    }
    return { ok: false, errorCode: 'ANCHOR_NOT_FOUND', error: 'Chunk not found in ' + fp };
  }

  function createStreamingPatchParser(onFileReady) {
    var pState = 'IDLE';
    var inFence = false;
    var buf = '';
    var lastSnap = '';
    var curPath = '';
    var oldLines = [];
    var newLines = [];
    var blockCount = 0;
    var emittedBlocks = [];

    var fileLineRe  = /^[ \t]*={2,}\s*FILE:\s*(.*?)\s*={2,}[ \t]*$/i;
    var splitLineRe = /^[ \t]*={3,}\s*SPLIT\s*={3,}[ \t]*$/i;
    var blockLineRe = /^[ \t]*={3,}\s*BLOCK[^=\n]*={3,}[ \t]*$/i;
    var endLineRe   = new RegExp('^[ \\t]*' + TOK_END_PATCH + '[ \\t]*$');

    function emitBlock(isDelete, mode) {
      if (!curPath) return;
      var oldStr = oldLines.join('\n').replace(/^\n+|\n+$/g, '');
      var newStr = newLines.join('\n').replace(/^\n+|\n+$/g, '');
      var del = !!isDelete || newStr.trim() === TOK_DELETE;
      if (!del && mode === 'SPLIT_REPLACE' && !oldStr.trim() && !newStr.trim()) return;
      blockCount++;
      var blk = {
        index: blockCount,
        path: curPath,
        oldStr: del ? '' : oldStr,
        newStr: del ? TOK_DELETE : newStr,
        isDelete: del,
        mode: mode || pState
      };
      emittedBlocks.push(blk);
      if (typeof onFileReady === 'function') {
        try { onFileReady(blk); } catch (e) {}
      }
    }

    function processLine(line) {
      var trimmed = line.trim();
      if (endLineRe.test(trimmed)) {
        if (pState === 'SPLIT_REPLACE' || pState === 'FULL_BLOCK') emitBlock(false, pState);
        pState = 'IDLE';
        oldLines = [];
        newLines = [];
        return;
      }
      if (trimmed.indexOf(FENCE_MARK) === 0) {
        if (!inFence) {
          inFence = true;
          return;
        }
        if (trimmed === FENCE_MARK) {
          if (pState === 'SPLIT_REPLACE' || pState === 'FULL_BLOCK') emitBlock(false, pState);
          inFence = false;
          pState = 'IDLE';
          oldLines = [];
          newLines = [];
          return;
        }
      }

      var fm = fileLineRe.exec(line);
      if (pState === 'IDLE') {
        if (fm) {
          curPath = cleanPath(fm[1]);
          oldLines = [];
          newLines = [];
          pState = 'SPLIT_FIND';
        }
        return;
      }

      if (pState === 'FILE_HEADER') {
        if (!trimmed) return;
        if (fm) {
          curPath = cleanPath(fm[1]);
          oldLines = [];
          newLines = [];
          pState = 'SPLIT_FIND';
          return;
        }
        if (splitLineRe.test(line)) {
          oldLines = [];
          newLines = [];
          pState = 'FULL_BLOCK';
          return;
        }
        if (trimmed === TOK_DELETE) {
          emitBlock(true, 'FULL_BLOCK');
          oldLines = [];
          newLines = [];
          pState = 'IDLE';
          return;
        }
        oldLines = [line];
        newLines = [];
        pState = 'SPLIT_FIND';
        return;
      }

      if (pState === 'SPLIT_FIND') {
        if (splitLineRe.test(line)) {
          var hasOld = oldLines.some(function (l) { return l.trim().length > 0; });
          newLines = [];
          pState = hasOld ? 'SPLIT_REPLACE' : 'FULL_BLOCK';
          return;
        }
        if (trimmed === TOK_DELETE && !oldLines.some(function (l) { return l.trim().length > 0; })) {
          emitBlock(true, 'FULL_BLOCK');
          oldLines = [];
          newLines = [];
          pState = 'IDLE';
          return;
        }
        oldLines.push(line);
        return;
      }

      if (pState === 'SPLIT_REPLACE' || pState === 'FULL_BLOCK') {
        if (blockLineRe.test(line)) {
          emitBlock(false, pState);
          oldLines = [];
          newLines = [];
          pState = 'FILE_HEADER';
          return;
        }
        if (fm) {
          emitBlock(false, pState);
          curPath = cleanPath(fm[1]);
          oldLines = [];
          newLines = [];
          pState = 'SPLIT_FIND';
          return;
        }
        newLines.push(line);
      }
    }

    function feedChunk(chunk) {
      if (!chunk) return;
      buf += String(chunk).replace(/\r\n/g, '\n');
      if (buf.charAt(buf.length - 1) === '\r') return;
      var nlIdx;
      while ((nlIdx = buf.indexOf('\n')) >= 0) {
        var line = buf.slice(0, nlIdx).replace(/\r$/, '');
        buf = buf.slice(nlIdx + 1);
        processLine(line);
      }
    }

    function feedSnapshot(fullText) {
      var txt = String(fullText || '').replace(/\r\n/g, '\n');
      if (!txt || txt === lastSnap) return;
      if (lastSnap && txt.indexOf(lastSnap) === 0) {
        var delta = txt.slice(lastSnap.length);
        lastSnap = txt;
        feedChunk(delta);
        return;
      }
      reset();
      lastSnap = txt;
      feedChunk(txt);
    }

    function finish() {
      if (buf.length) {
        var rem = buf.replace(/\r$/, '');
        buf = '';
        processLine(rem);
      }
      if (pState === 'SPLIT_REPLACE' || pState === 'FULL_BLOCK') {
        emitBlock(false, pState);
        pState = 'IDLE';
        oldLines = [];
        newLines = [];
      }
      return emittedBlocks.slice();
    }

    function reset() {
      pState = 'IDLE';
      inFence = false;
      buf = '';
      lastSnap = '';
      curPath = '';
      oldLines = [];
      newLines = [];
      blockCount = 0;
      emittedBlocks = [];
    }

    return {
      feedChunk: feedChunk,
      feedSnapshot: feedSnapshot,
      finish: finish,
      reset: reset,
      getState: function () { return pState; },
      getBlocks: function () { return emittedBlocks.slice(); }
    };
  }

  /* BARE_METAL_DUAL_TIER_ROUTER_V1 */
  function classifyPatchTier(promptText, namedPaths) {
    var raw = String(promptText || '').trim();
    var forcedFlash = /(?:^|\s)@flash\b/i.test(raw);
    var forcedPro = /(?:^|\s)@(?:pro|think|thinking)\b/i.test(raw);
    var cleanPrompt = raw.replace(/(?:^|\s)@(?:flash|pro|think|thinking)\b/gi, ' ').replace(/\s{2,}/g, ' ').trim();
    if (forcedFlash && !forcedPro) {
      return { tier: 'flash', model: 'gemini-3-flash', reason: 'override:@flash', cleanPrompt: cleanPrompt };
    }
    if (forcedPro) {
      return { tier: 'pro', model: 'gemini-3-pro', reason: 'override:@pro', cleanPrompt: cleanPrompt };
    }
    var fileCount = Array.isArray(namedPaths) ? namedPaths.length : 0;
    var archRe = /\b(architect|architecture|refactor|redesign|rewrite|migrate|migration|multi[- ]?file|cross[- ]?file|protocol|state\s*machine|pipeline|orchestrat|concurrency|race\s*condition|security|schema|end[- ]to[- ]end|all\s+files)\b|@all\b/i;
    var surgicalRe = /\b(fix|tweak|css|style|color|font|padding|margin|label|text|typo|rename|button|icon|hide|show|toggle|log|mute|guard|null|undefined|1[- ]line|single|hotfix|bugfix)\b/i;
    if (fileCount >= 2) {
      return { tier: 'pro', model: 'gemini-3-pro', reason: 'multi_file(' + fileCount + ')', cleanPrompt: cleanPrompt };
    }
    if (archRe.test(cleanPrompt)) {
      return { tier: 'pro', model: 'gemini-3-pro', reason: 'arch_keyword', cleanPrompt: cleanPrompt };
    }
    if (cleanPrompt.length > 360) {
      return { tier: 'pro', model: 'gemini-3-pro', reason: 'long_spec(' + cleanPrompt.length + 'c)', cleanPrompt: cleanPrompt };
    }
    if (fileCount === 1 || surgicalRe.test(cleanPrompt) || cleanPrompt.length <= 160) {
      return { tier: 'flash', model: 'gemini-3-flash', reason: fileCount === 1 ? 'single_file_surgical' : 'surgical_short', cleanPrompt: cleanPrompt };
    }
    return { tier: 'pro', model: 'gemini-3-pro', reason: 'default_complex', cleanPrompt: cleanPrompt };
  }

  /* ============================================================================
   * V5 TOKEN-OPTIMIZED REPO MAP + INTERNAL ===PULL=== SLICE/SYMBOL/GREP ENGINE
   * ============================================================================ */

  function stripStringsForBraces(line) {
    return String(line || '')
      .replace(/\/\/.*$/, '')
      .replace(/'(?:\\.|[^'\\])*'/g, "''")
      .replace(/"(?:\\.|[^"\\])*"/g, '""')
      .replace(/`(?:\\.|[^`\\])*`/g, '``');
  }

  function findBlockEndLine(lines, startIdx, maxScan) {
    var depth = 0;
    var opened = false;
    var limit = Math.min(lines.length, startIdx + (maxScan || 350));
    for (var i = startIdx; i < limit; i++) {
      var clean = stripStringsForBraces(lines[i]);
      for (var c = 0; c < clean.length; c++) {
        var ch = clean.charCodeAt(c);
        if (ch === 123) { depth++; opened = true; }
        else if (ch === 125) {
          depth--;
          if (opened && depth <= 0) return i + 1;
        }
      }
    }
    return Math.min(lines.length, startIdx + 1);
  }

  function extractFileSymbols(filePath, text) {
    var lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
    var syms = [];
    var seen = {};
    var ext = (String(filePath || '').split('.').pop() || '').toLowerCase();

    function pushSym(name, startLine, endLine) {
      if (!name || seen[name]) return;
      seen[name] = 1;
      syms.push({ name: name, start: startLine, end: Math.max(startLine, endLine || startLine) });
    }

    if (ext === 'js' || ext === 'mjs' || ext === 'cjs' || ext === 'ts' || ext === 'jsx' || ext === 'tsx' || ext === 'gs') {
      var fnRe = /^[ \t]{0,8}(?:export\s+(?:default\s+)?)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(/;
      var varFnRe = /^[ \t]{0,8}(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?(?:function\b|\([^)]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>|\{|\[)/;
      var clsRe = /^[ \t]{0,6}(?:export\s+(?:default\s+)?)?class\s+([A-Za-z_$][\w$]*)/;
      for (var i = 0; i < lines.length && syms.length < 24; i++) {
        var ln = lines[i];
        if (ln.length > 2000) continue;
        var m = fnRe.exec(ln) || clsRe.exec(ln) || varFnRe.exec(ln);
        if (m) {
          var endL = ln.indexOf('{') >= 0 ? findBlockEndLine(lines, i, 350) : (i + 1);
          pushSym(m[1], i + 1, endL);
        }
      }
    } else if (ext === 'css') {
      var cssRe = /^[ \t]*(@keyframes\s+[\w-]+|[#.][A-Za-z_][\w-]*)[^{]*\{/;
      for (var c = 0; c < lines.length && syms.length < 20; c++) {
        var cln = lines[c];
        if (cln.length > 1000) continue;
        var cm = cssRe.exec(cln);
        if (cm) pushSym(cm[1].trim(), c + 1, findBlockEndLine(lines, c, 120));
      }
    } else if (ext === 'html' || ext === 'htm') {
      var idRe = /\bid=["']([A-Za-z_][\w-]*)["']/g;
      for (var h = 0; h < lines.length && syms.length < 20; h++) {
        var hln = lines[h];
        if (hln.length > 2000) continue;
        if (/<style\b/i.test(hln)) pushSym('<style>', h + 1, h + 1);
        else if (/<script\b/i.test(hln)) pushSym('<script>', h + 1, h + 1);
        idRe.lastIndex = 0;
        var hm;
        while ((hm = idRe.exec(hln)) && syms.length < 20) {
          pushSym('#' + hm[1], h + 1, h + 1);
        }
      }
    } else if (ext === 'json') {
      var jRe = /^[ \t]{0,4}"([A-Za-z0-9_$-]+)"\s*:/;
      for (var j = 0; j < lines.length && syms.length < 18; j++) {
        var jm = jRe.exec(lines[j]);
        if (jm) pushSym(jm[1], j + 1, j + 1);
      }
    }

    return syms;
  }

  function buildRepoMap(ws, maxChars) {
    var budget = maxChars || MAX_MAP_CHARS;
    var paths = Object.keys(ws || {}).sort();
    var out = [];
    var used = 0;
    for (var i = 0; i < paths.length; i++) {
      var fp = paths[i];
      var content = String(ws[fp] || '').replace(/\r\n/g, '\n');
      var lineCount = content ? content.split('\n').length : 0;
      var syms = extractFileSymbols(fp, content).slice(0, 12);
      var symStr = syms.map(function (s) {
        return s.end > s.start ? (s.name + ':' + s.start + '-' + s.end) : (s.name + ':' + s.start);
      }).join(', ');
      var row = fp + ' (' + lineCount + 'L)' + (symStr ? ' | ' + symStr : '');
      if (used + row.length + 1 > budget) {
        out.push('... +' + (paths.length - i) + ' more file(s) (use grep:term to locate)');
        break;
      }
      out.push(row);
      used += row.length + 1;
    }
    return {
      text: out.join('\n'),
      fileCount: paths.length,
      chars: used
    };
  }

  function parsePullRequest(rawText) {
    var raw = String(rawText || '').replace(/\r\n/g, '\n');
    if (/^[ \t]*(?:\[EXTOS INTERNAL SLICE|PATCHING SESSION INIT \(MAP)/m.test(raw)) return { ok: false, specs: [] };
    if (raw.indexOf(TOK_PULL) < 0) return { ok: false, specs: [] };
    var startRe = new RegExp('^[ \\t]*' + TOK_PULL + '[ \\t]*$', 'gm');
    var endRe   = new RegExp('^[ \\t]*' + TOK_END_PULL + '[ \\t]*$', 'm');
    /* collapsed block (whole reply on one line): put the line breaks back */
    raw = raw.replace(new RegExp('^[ \\t]*' + TOK_PULL + '[ \\t]+(.+?)[ \\t]+' + TOK_END_PULL + '[ \\t]*$', 'gm'), function (_, body) {
      var split = body.replace(/(force:)?[ \t]+(?=(?:force:|grep:|hub:|[\w./-]+\.\w+(?=[:#\s]|$)))/g, function (m, f) { return f ? m : '\n'; });
      return TOK_PULL + '\n' + split + '\n' + TOK_END_PULL;
    });
    var bodies = [];
    var hasExplicitEnd = false;
    var sm;
    while ((sm = startRe.exec(raw)) !== null) {
      var after = raw.slice(sm.index + sm[0].length);
      var em = endRe.exec(after);
      if (em) {
        bodies.push(after.slice(0, em.index));
        hasExplicitEnd = true;
        startRe.lastIndex = sm.index + sm[0].length + em.index + em[0].length;
      } else {
        bodies.push(after);
        hasExplicitEnd = false;
        break;
      }
    }
    if (!bodies.length) return { ok: false, specs: [] };

    var lines = bodies.join('\n').split('\n');
    var specs = [];
    for (var i = 0; i < lines.length; i++) {
      var ln = lines[i].trim().replace(/^[-*]\s+/, '').replace(/^`|`$/g, '').trim();
      if (!ln || /^```/.test(ln)) continue;
      if (ln === TOK_END_PULL) break;

      var force = false;
      if (/^force:/i.test(ln)) {
        force = true;
        ln = ln.slice(6).trim();
      }

      if (/^hub:/i.test(ln)) {
        var hubM = HUB_PULL_RE.exec(ln);
        if (hubM) specs.push({ kind: 'hub', action: hubM[1].toLowerCase(), query: (hubM[2] || '').trim(), force: force });
        continue;
      }

      if (/^grep:/i.test(ln)) {
        var qRaw = ln.slice(5).trim();
        var prefix = '';
        var query = qRaw;
        var colonIdx = qRaw.indexOf(':');
        if (colonIdx > 0) {
          var maybePath = qRaw.slice(0, colonIdx).trim();
          if (/[/.]/.test(maybePath) && !/\s/.test(maybePath)) {
            prefix = cleanPath(maybePath);
            query = qRaw.slice(colonIdx + 1).trim();
          }
        }
        if (query) specs.push({ kind: 'grep', prefix: prefix, query: query, force: force });
        continue;
      }

      var rangeM = /^([^:#\s]+):(\d+)(?:-(\d+))?$/.exec(ln);
      if (rangeM) {
        var s1 = Math.max(1, parseInt(rangeM[2], 10) || 1);
        var s2 = rangeM[3] ? Math.max(s1, parseInt(rangeM[3], 10) || s1) : (s1 + 40);
        specs.push({ kind: 'range', path: cleanPath(rangeM[1]), start: s1, end: s2, force: force });
        continue;
      }

      var symM = /^([^#\s]+)#(.+)$/.exec(ln);
      if (symM) {
        specs.push({ kind: 'symbol', path: cleanPath(symM[1]), symbol: symM[2].trim(), force: force });
        continue;
      }

      var fp = cleanPath(ln);
      if (fp && fp.indexOf('..') < 0 && !/\s/.test(fp)) {
        specs.push({ kind: 'file', path: fp, force: force });
      }
    }

    return { ok: specs.length > 0, hasExplicitEnd: hasExplicitEnd, specs: specs };
  }

  function findWsPath(ws, rawPath) {
    var p = cleanPath(rawPath);
    if (!p || !ws) return '';
    if (Object.prototype.hasOwnProperty.call(ws, p)) return p;
    var lo = p.toLowerCase();
    var keys = Object.keys(ws);
    for (var i = 0; i < keys.length; i++) {
      if (keys[i].toLowerCase() === lo) return keys[i];
    }
    var baseHits = keys.filter(function (k) {
      var kl = k.toLowerCase();
      return kl.slice(-(lo.length + 1)) === '/' + lo;
    });
    return baseHits.length === 1 ? baseHits[0] : '';
  }

  function resolveSliceSpecs(repoName, ws, specs, sentSlices, turnTag) {
    var chunks = [];
    var totalChars = 0;
    var resolvedCount = 0;
    var dedupCount = 0;
    var missingPaths = [];
    var deferred = [];

    function appendSlice(fp, lines, start1, end1, force, explicitRange) {
      var s1 = Math.max(1, Math.min(lines.length, start1));
      var e1 = Math.max(s1, Math.min(lines.length, end1));
      var truncated = false;
      var capLines = explicitRange ? MAX_EXPLICIT_RANGE_LINES : MAX_SLICE_LINES;
      if (e1 - s1 + 1 > capLines) {
        e1 = s1 + capLines - 1;
        truncated = true;
      }
      var body = lines.slice(s1 - 1, e1).join('\n');
      var h = fastHash(body);
      var key = fp + ':' + s1 + '-' + e1;
      if (!force && sentSlices && sentSlices[key] && sentSlices[key].hash === h) {
        dedupCount++;
        chunks.push('[ALREADY IN CHAT] ' + key + ' (unchanged since ' + sentSlices[key].turn + ' — reuse exact lines from above, or prefix force: to reprint)');
        return;
      }
      var hdr = '==== SLICE: ' + fp + ' (L' + s1 + '-L' + e1 + ' / ' + lines.length + 'L' + (truncated ? ', capped — pull L' + (e1 + 1) + '-L' + Math.min(lines.length, e1 + 150) + ' if needed' : '') + ') ====';
      var block = hdr + '\n' + body;
      if (totalChars > 0 && totalChars + block.length > MAX_PULL_CHARS) {
        deferred.push(fp + ':' + s1 + '-' + e1);
        return;
      }
      chunks.push(block);
      totalChars += block.length;
      resolvedCount++;
      if (sentSlices) sentSlices[key] = { hash: h, turn: turnTag || 'earlier' };
    }

    for (var i = 0; i < specs.length; i++) {
      var sp = specs[i];

      if (sp.kind === 'grep') {
        var qLo = sp.query.toLowerCase();
        var prefLo = String(sp.prefix || '').toLowerCase();
        var allPaths = Object.keys(ws || {}).sort();
        var hits = [];
        for (var pIdx = 0; pIdx < allPaths.length && hits.length < 30; pIdx++) {
          var gPath = allPaths[pIdx];
          if (prefLo && gPath.toLowerCase().indexOf(prefLo) !== 0) continue;
          var gLines = String(ws[gPath] || '').replace(/\r\n/g, '\n').split('\n');
          for (var lIdx = 0; lIdx < gLines.length && hits.length < 30; lIdx++) {
            if (gLines[lIdx].toLowerCase().indexOf(qLo) >= 0) {
              hits.push(gPath + ':L' + (lIdx + 1) + ': ' + gLines[lIdx].trim().slice(0, 140));
            }
          }
        }
        var gBlock = '==== GREP: ' + sp.query + (sp.prefix ? ' (in ' + sp.prefix + ')' : '') + ' (' + hits.length + ' hit' + (hits.length === 1 ? '' : 's') + ') ====\n' +
          (hits.length ? hits.join('\n') : '(no matches)');
        chunks.push(gBlock);
        totalChars += gBlock.length;
        resolvedCount++;
        continue;
      }

      var fp = findWsPath(ws, sp.path);
      if (!fp) {
        missingPaths.push(sp.path);
        chunks.push('[FILE NOT IN LOCAL CACHE] ' + sp.path);
        continue;
      }

      var fileLines = String(ws[fp] || '').replace(/\r\n/g, '\n').split('\n');

      if (sp.kind === 'range') {
        appendSlice(fp, fileLines, sp.start, sp.end, sp.force, true);
      } else if (sp.kind === 'symbol') {
        var syms = extractFileSymbols(fp, ws[fp]);
        var wantLo = sp.symbol.toLowerCase();
        var match = syms.find(function (x) { return x.name.toLowerCase() === wantLo; })
          || syms.find(function (x) { return x.name.toLowerCase().indexOf(wantLo) >= 0; });
        if (match) {
          appendSlice(fp, fileLines, Math.max(1, match.start - 3), Math.min(fileLines.length, match.end + 3), sp.force);
        } else {
          var firstHit = -1;
          for (var k = 0; k < fileLines.length; k++) {
            if (fileLines[k].toLowerCase().indexOf(wantLo) >= 0) { firstHit = k + 1; break; }
          }
          if (firstHit > 0) {
            appendSlice(fp, fileLines, Math.max(1, firstHit - 15), Math.min(fileLines.length, firstHit + 45), sp.force);
          } else {
            chunks.push('[SYMBOL NOT FOUND] ' + fp + '#' + sp.symbol + ' — available: ' + syms.slice(0, 15).map(function (s) { return s.name + ':' + s.start + '-' + s.end; }).join(', '));
          }
        }
      } else if (sp.kind === 'file') {
        if (fileLines.length <= MAX_SLICE_LINES) {
          appendSlice(fp, fileLines, 1, fileLines.length, sp.force);
        } else {
          appendSlice(fp, fileLines, 1, MAX_SLICE_LINES, sp.force);
          var fSyms = extractFileSymbols(fp, ws[fp]);
          if (fSyms.length) {
            chunks.push('[SYMBOLS IN ' + fp + '] ' + fSyms.map(function (s) { return s.name + ':' + s.start + '-' + s.end; }).join(', '));
          }
        }
      }
    }

    if (deferred.length) {
      chunks.push('[BUDGET CAP REACHED] Deferred slices (request in next pull if needed): ' + deferred.join(', '));
    }

    return {
      text: chunks.join('\n\n'),
      resolvedCount: resolvedCount,
      dedupCount: dedupCount,
      missingPaths: missingPaths,
      totalChars: totalChars
    };
  }

  window.StrictPatchParser = {
    parse: parseStrictPatch,
    createStreamParser: createStreamingPatchParser,
    buildRepoMap: buildRepoMap,
    parsePullRequest: parsePullRequest
  };
var state = 'IDLE';
  var activeRepo = 'DRVBOT';
  var inputMode = 'write';
  var retryCount = 0;
  var progressPct = 0;
  var statusText = '';
  var showReask = false;
  var lastPrompt = '';
  var lastProcessedSig = '';
  var lastPullSig = '';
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
  var stage = '', outcome = '', pulledRepo = '';
  var primeSeq = 0, primeSent = false;
  var lastRoute = { tier: 'flash', model: 'gemini-3-flash', reason: 'default' };
  var streamSession = null;
  var sentSlices = {};
  var pullHopCount = 0;
  var pullTurnCounter = 0;
  var lastPullAt = 0;

  function perfNow() {
    return (typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now();
  }

  function getStoredGhToken() {
    try {
      return (localStorage.getItem('split-view:bot-gh-token') || localStorage.getItem('split-view:gh-token') || '').trim();
    } catch (e) { return ''; }
  }

  function getDevHubUrl() {
    try {
      return (window.DevHubClient && typeof window.DevHubClient.getConfig === 'function' && window.DevHubClient.getConfig().url) || '';
    } catch (e) { return ''; }
  }

  function resetSessionSlices() {
    sentSlices = {};
    pullHopCount = 0;
    pullTurnCounter = 0;
    lastPullSig = '';
  }

  function invalidateSentSlicesForPaths(paths) {
    if (!Array.isArray(paths) || !paths.length) return;
    var normSet = {};
    for (var i = 0; i < paths.length; i++) {
      var p = cleanPath(paths[i]).toLowerCase();
      if (p) normSet[p] = 1;
    }
    var keys = Object.keys(sentSlices);
    for (var k = 0; k < keys.length; k++) {
      var fp = keys[k].split(':')[0].toLowerCase();
      if (normSet[fp]) delete sentSlices[keys[k]];
    }
  }

  function beginStreamSession(repoName, activeRunId) {
    var sess = {
      repo: repoName,
      runId: activeRunId,
      staged: {},
      errors: [],
      skipped: false,
      totalPreflightMs: 0,
      blockCount: 0,
      parser: null
    };
    sess.parser = createStreamingPatchParser(function (blk) {
      var t0 = perfNow();
      sess.blockCount++;
      var U = window.UniversalRepo;
      var rec = (U && typeof U.resolveTarget === 'function') ? U.resolveTarget(repoName) : null;
      var ws = (rec && typeof U.getCachedFiles === 'function') ? U.getCachedFiles(rec.id) : null;
      if (!rec || !ws) {
        sess.skipped = true;
        return;
      }
      var fp = blk.path;
      if (!fp || fp.indexOf('..') >= 0) {
        sess.errors.push({ path: fp, blockIndex: blk.index, errorCode: 'MALFORMED_PATCH_BLOCK', error: 'Invalid path: ' + fp });
        return;
      }
      var prevEntry = sess.staged[fp];
      var beforeText = prevEntry ? prevEntry.beforeText : ((fp in ws) ? ws[fp] : null);
      var curText = prevEntry ? (prevEntry.isDelete ? '' : prevEntry.afterText) : ((fp in ws) ? ws[fp] : '');
      var afterText = null;

      if (blk.isDelete) {
        afterText = null;
      } else if (!blk.oldStr.trim()) {
        afterText = blk.newStr.replace(/\s+$/, '') + '\n';
      } else {
        if (!(fp in ws) && !prevEntry) {
          sess.skipped = true;
          return;
        }
        var applied = preflightApplyUnique(curText, blk.oldStr, blk.newStr, fp);
        if (!applied.ok) {
          sess.errors.push({ path: fp, blockIndex: blk.index, errorCode: applied.errorCode, error: applied.error });
          sess.totalPreflightMs += (perfNow() - t0);
          return;
        }
        afterText = applied.text;
      }

      if (afterText !== null && U && typeof U.validateFile === 'function') {
        try {
          U.validateFile(fp, afterText, beforeText);
        } catch (vErr) {
          sess.errors.push({ path: fp, blockIndex: blk.index, errorCode: 'SYNTAX_GUARD_FAILED', error: String((vErr && vErr.message) || vErr) });
          sess.totalPreflightMs += (perfNow() - t0);
          return;
        }
      }

      var b64 = afterText !== null ? utf8ToBase64(afterText) : '';
      var dt = perfNow() - t0;
      sess.totalPreflightMs += dt;
      sess.staged[fp] = {
        path: fp,
        beforeText: beforeText,
        afterText: afterText,
        base64: b64,
        isDelete: afterText === null,
        blocks: (prevEntry ? prevEntry.blocks : 0) + 1,
        valid: true,
        t_ms: dt
      };
      if (typeof window.devLog === 'function') {
        window.devLog('STREAM-PF', fp + ' preflight OK in ' + dt.toFixed(1) + 'ms (b64=' + b64.length + 'c)');
      }
    });
    streamSession = sess;
    return sess;
  }

  function feedStreamChunk(chunk) {
    if (!chunk) return false;
    if (!streamSession || streamSession.repo !== activeRepo) beginStreamSession(activeRepo, runId);
    streamSession.parser.feedChunk(chunk);
    return true;
  }

  try {
    var savedRepo = localStorage.getItem(LS_ACTIVE_REPO);
    if (savedRepo) activeRepo = savedRepo;
    var savedRb = JSON.parse(sessionStorage.getItem(LS_ROLLBACK) || '[]');
    if (Array.isArray(savedRb)) appliedCommits = savedRb;
    var savedLog = JSON.parse(localStorage.getItem(LS_LOG) || '[]');
    if (Array.isArray(savedLog)) logs = savedLog;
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
      pullHopCount: pullHopCount,
      cachedSlicesCount: Object.keys(sentSlices).length,
      progressPct: progressPct,
      statusText: statusText,
      showReask: showReask,
      stage: stage,
      outcome: outcome,
      pulledRepo: pulledRepo,
      lastRoute: lastRoute,
      streamPreflight: streamSession ? {
        stagedCount: Object.keys(streamSession.staged).length,
        errorCount: streamSession.errors.length,
        preflightMs: Number(streamSession.totalPreflightMs.toFixed(1))
      } : null,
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
    /* keeps the other patch engines off this run's replies */
    window.__hubHoldUntil = Date.now() + (next === 'BUILDING' ? 1500000 : 15000);
    if (next === 'PRIMING') { stage = 'PULL'; outcome = ''; }
    else if (next === 'WEB_THINKING' || next === 'RETRYING') { stage = 'AI'; outcome = ''; }
    else if (next === 'PATCHING') stage = /^COMMIT/.test(statusText) ? 'COMMIT' : 'CHECK';
    else if (next === 'BUILDING') stage = 'BUILD';
    else if (next === 'VERIFIED') { stage = 'LIVE'; outcome = 'FIXED'; }
    else if (next === 'HALTED_NEEDS_USER') outcome = 'HALTED';
    emit();
  }

  function addLog(level, msg, meta) {
    var line = '[' + istNow() + '] [' + level + '] ' + String(msg || '');
    if (meta && typeof meta === 'object') {
      try { line += ' | ' + JSON.stringify(meta); } catch (e) {}
    }
    logs.push({ level: level, text: line, ts: Date.now() });
    if (logs.length > 400) logs.shift();
    try { localStorage.setItem(LS_LOG, JSON.stringify(logs)); } catch (eLs) {}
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
    var aiRe = /^https:\/\/(?:www\.)?(?:gemini\.google\.com|aistudio\.google\.com|claude\.ai|chatgpt\.com|chat\.openai\.com|chat\.deepseek\.com|chat\.qwen\.ai|chat\.qwenlm\.ai|tongyi\.aliyun\.com|kimi\.com|kimi\.ai|kimi\.moonshot\.cn|grok\.com|chat\.mistral\.ai|perplexity\.ai|poe\.com|copilot\.microsoft\.com|meta\.ai|openrouter\.ai|duck\.ai|chat\.z\.ai|z\.ai)\b/i;
    var frames = document.querySelectorAll('#panesWrapper .pane:not([hidden]) iframe');
    for (var i = 0; i < frames.length; i++) {
      var src = frames[i].getAttribute('src') || frames[i].src || '';
      var isAi = (typeof window.__isAiUrl === 'function' && window.__isAiUrl(src)) || aiRe.test(src);
      if (isAi && isWinAlive(frames[i].contentWindow)) return frames[i].contentWindow;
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
      addLog('ERR', 'postMessage to AI pane failed: ' + String((e && e.message) || e));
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

  function buildFirstContextPrompt(repoName, paths, ws, tradeBlock) {
    var hubUrl = getDevHubUrl();
    var encRepo = encodeURIComponent(repoName);
    var mapObj = ws ? buildRepoMap(ws, MAX_MAP_CHARS) : { text: paths.slice(0, 200).join('\n'), fileCount: paths.length };

    var lines = [
      'PATCHING SESSION INIT (MAP->SLICE->PATCH v5) — Repo: ' + repoName + ' (' + mapObj.fileCount + ' files).',
      'TOKEN RULE: Future tasks arrive WITHOUT full source code attached. Never guess OLD lines from memory.',
      '',
      '=== REPO MAP (file (lines) | symbol:start-end) ===',
      mapObj.text,
      '',
      '=== STEP A: INTERNAL PULL (WORKS IN ANY AI PANE, ZERO WEB FETCH NEEDED) ===',
      'Whenever you need exact code before patching, reply ONLY with a pull block inside a fenced code block (no prose, no patch):',
      TOK_PULL,
      'path/to/file.js:120-200',
      'path/to/file.js#symbolName',
      'grep:searchTerm',
      TOK_END_PULL,
      '(You can combine multiple lines in one pull block; EXTOS intercepts it immediately and replies with ONLY those exact lines. Previously sent unchanged slices are already in chat history—reuse them without re-pulling.)'
    ];

    if (TRADE_SNAPSHOT_REPOS[String(repoName).toLowerCase()]) {
      lines.push(
        '',
        'TRADE DATA: the TRADE SNAPSHOT below is ONLY the last 15 trades, never the day total. For win/loss counts, totals, win rate or PnL over a day, put hub:stats (today) or hub:stats?date=YYYY-MM-DD as a line inside the pull block: EXTOS counts every row exactly and replies with the numbers, so never count rows yourself. For raw rows use hub:trades?kind=REAL&limit=50 (also hub:daily, hub:state, hub:dashboard). VIRTUAL rows are skipped signals: exclude them from win rate and PnL. cum_session_pnl and session_drawdown are push-time snapshots, not per-trade.'
      );
    }

    if (hubUrl) {
      lines.push(
        '',
        '=== FALLBACK EXTERNAL DEV_HUB v3.0 URLS (ONLY IF OUTSIDE EXTOS) ===',
        '- Map: ' + hubUrl + '?action=map&repo=' + encRepo,
        '- Grep: ' + hubUrl + '?action=grep&repo=' + encRepo + '&q=TERM',
        '- Slice: ' + hubUrl + '?action=slice&repo=' + encRepo + '&specs=path:1-120',
        '- Live file: ' + hubUrl + '?action=read&repo=' + encRepo + '&path=FILE_PATH&live=1&format=raw',
        '- 1-click patch: ' + hubUrl + '?action=patch&repo=' + encRepo + '&path=FILE_PATH&message=MSG&patch_b64=BASE64URL',
        '- 1-click rollback: ' + hubUrl + '?action=rollback&repo=' + encRepo + '&path=FILE_PATH'
      );
    }

    lines.push(
      '',
      '=== STEP B: STRICT PATCH FORMAT (WHEN READY TO PATCH) ===',
      'Output the ENTIRE patch inside ONE fenced code block (minimal 2-4 unique OLD context lines):',
      '==== ' + 'FILE: <relative/path> ====',
      '<exact unique OLD lines>',
      TOK_SPLIT,
      '<NEW lines>',
      '(Separate multiple edits with ' + TOK_BLOCK + ' on its own line; every block needs its own FILE header; delete a file with ' + TOK_DELETE + '.)',
      'Immediately after the closing triple-backtick fence, output ONLY the single line ' + TOK_END_PATCH + ' so EXTOS auto-applies, commits, and verifies.',
      'If a task is ambiguous or cannot be patched, explain briefly and end with ' + TOK_NEED_USER + ' on its own line so EXTOS pauses without retrying.',
      '',
      (tradeBlock ? tradeBlock + '\n\n' : '') + 'Do NOT pull or edit anything on this init turn. Reply only: ' + repoName + ' ready.'
    );
    return lines.join('\n');
  }

  async function pullRepo(repoName, requireFull) {
    var U = window.UniversalRepo;
    if (!U) throw new Error('repo registry not loaded');
    var find = function () {
      return U.list().find(function (r) { return r.name.toLowerCase() === repoName.toLowerCase(); });
    };
    var rec = find();
    if (!rec) { await U.syncRegistry(true); rec = find(); }
    if (!rec) throw new Error(repoName + ' is not in the repo registry');
    /* BARE_METAL_L1_PULL_V1: Merge IndexedDB before RAM read; sync full tree on Turn 1 if not yet full */
    var cached = (typeof U.ensureRepoLoaded === 'function')
      ? await U.ensureRepoLoaded(rec.id)
      : ((typeof U.getCachedFiles === 'function') ? U.getCachedFiles(rec.id) : null);
    var isFull = (typeof U.isFullySynced === 'function') ? U.isFullySynced(rec.id) : false;
    if (requireFull && !isFull) {
      try {
        cached = (await U.syncRepo(rec.id, false)) || cached;
      } catch (syncErr) {
        if (!cached || !Object.keys(cached).length) throw syncErr;
        addLog('WARN', 'Full tree sync skipped (using cache): ' + String((syncErr && syncErr.message) || syncErr));
      }
    }
    var paths = cached ? Object.keys(cached).sort() : [];
    if (paths.length) return { rec: rec, paths: paths, ws: cached };
    /* syncRepo returns early (maybe empty) while another sync of this repo is running */
    for (var t = 0; t < 10 && !paths.length; t++) {
      if (t) await new Promise(function (r) { setTimeout(r, 2000); });
      cached = (await U.syncRepo(rec.id, false)) || {};
      paths = Object.keys(cached).sort();
    }
    if (!paths.length) throw new Error('no files pulled for ' + repoName);
    return { rec: rec, paths: paths, ws: cached };
  }

  function selectRepo(repoName, opts) {
    var clean = String(repoName || '').trim();
    if (!clean) return false;
    var shortName = clean.indexOf('/') >= 0 ? clean.split('/')[1] : clean;
    if (state === 'BUILDING') addLog('WARN', 'Build watch for ' + activeRepo + ' cancelled: repo switched');
    runId++;
    activeRepo = shortName;
    pulledRepo = '';
    showReask = false;
    retryCount = 0;
    inputMode = 'write';
    resetSessionSlices();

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

    addLog('INFO', 'Repo -> ' + activeRepo + ' (v5 Repo Map init)');
    if (opts && opts.prime === false) {
      pendingPrimeRepo = '';
      setState('IDLE', '', 0);
      return true;
    }

    setState('PRIMING', 'Mapping ' + activeRepo, 25);
    var seq = ++primeSeq, repo = activeRepo;
    primeSent = false;
    pullRepo(repo, true).then(function (p) {
      return fetchTradeSnapshot(repo).then(function (tb) { return { p: p, tb: tb }; });
    }).then(function (pk) {
      var p = pk.p;
      if (seq !== primeSeq || state !== 'PRIMING') return;
      var promptTxt = buildFirstContextPrompt(repo, p.paths, p.ws, pk.tb);
      addLog('OK', 'MAP ' + repo + ': ' + p.paths.length + ' files (' + promptTxt.length + 'c)');
      primeSent = true;
      lastProcessedSig = '';
      if (postToGemini({ sendToAI: promptTxt, nuts: false, hubWatch: true })) {
        pendingPrimeRepo = '';
      } else {
        primeSent = false;
        pendingPrimeRepo = repo;
        setState('PRIMING', 'Waiting for AI pane', 15);
      }
    }).catch(function (e) {
      if (seq === primeSeq) halt('PULL: ' + String((e && e.message) || e));
    });
    return true;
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
    var hadEmptyPrompt = !txt;
    if (!txt) {
      txt = 'Apply the requested code change for ' + activeRepo + ' now using strict ==== ' + 'FILE: <path> ====, non-empty OLD anchor, ' + TOK_SPLIT + ', NEW, ' + TOK_BLOCK + ', and ' + TOK_END_PATCH + ' after the closing fence.';
    }

    if (window.ExtGeminiLive && typeof window.ExtGeminiLive.pauseMic === 'function') {
      window.ExtGeminiLive.pauseMic();
    }

    var forceInlineCode = /(?:^|\s)@code\b/i.test(txt);
    var forceResetSlices = /(?:^|\s)@fresh\b/i.test(txt);
    if (forceResetSlices) resetSessionSlices();

    lastPrompt = txt;
    lastProcessedSig = '';
    lastPullSig = '';
    retryCount = 0;
    pullHopCount = 0;
    lastErrSig = '';
    var id = ++runId, repo = activeRepo;
    showReask = false;
    setState('WEB_THINKING', 'Task -> ' + repo, 14);

    pullRepo(repo).then(function (p) {
      if (id !== runId || state !== 'WEB_THINKING') return;
      var lo = txt.toLowerCase();
      var named = p.paths.filter(function (f) { return lo.indexOf(f.toLowerCase()) >= 0; });
      var route = classifyPatchTier(txt, named);
      lastRoute = { tier: route.tier, model: route.model, reason: route.reason };
      var cleanTxt = (route.cleanPrompt || txt)
        .replace(/(?:^|\s)@(?:code|fresh)\b/gi, ' ')
        .replace(/\s{2,}/g, ' ')
        .trim();

      beginStreamSession(repo, id);

      var msg = '';
      if (forceInlineCode) {
        msg = window.UniversalRepo.buildPrompt(p.rec.id, cleanTxt, named.length ? named : undefined);
      } else {
        var hintLine = named.length ? ('Hinted file(s): ' + named.join(', ') + '\n') : '';
        if (TRADE_SNAPSHOT_REPOS[String(repo).toLowerCase()] && /trade|pnl|profit|balance|\bwin(?:s|rate| rate)?\b|\bloss(?:es)?\b|drawdown|session/i.test(cleanTxt)) {
          hintLine += 'For win/loss counts or day totals put hub:stats (or hub:stats?date=YYYY-MM-DD) in the pull block; for raw rows hub:trades?kind=REAL&limit=N (also hub:daily, hub:state). Never count rows from the snapshot.\n';
        }
        msg = [
          '[TASK ' + repo + '] ' + cleanTxt,
          hintLine + 'If you need exact lines/symbols not already in chat, reply ONLY with ' + TOK_PULL + ' ... ' + TOK_END_PULL + ' in a fenced code block, one request per line (e.g. path:start-end, path#symbol, or grep:term).',
          'Otherwise reply directly with ONE fenced patch block (==== ' + 'FILE: <path> ====, unique OLD, ' + TOK_SPLIT + ', NEW) + ' + TOK_END_PATCH + '.'
        ].join('\n');
      }

      addLog('INFO', 'PAYLOAD [' + route.tier.toUpperCase() + (forceInlineCode ? '·CODE' : '·SLIM') + '] -> ' + repo, { model: route.model, reason: route.reason, chars: msg.length });
      if (!postToGemini({ sendToAI: msg, nuts: false, hubWatch: true, modelTier: route.tier, preferredModel: route.model, preserveEditorPrompt: hadEmptyPrompt })) return halt('AI pane unreachable');
      setState('WEB_THINKING', 'AI thinking -> ' + repo, 22);
      if (promptEl) promptEl.value = '';
    }).catch(function (e) {
      if (id === runId) halt('PAYLOAD: ' + String((e && e.message) || e));
    });
    return true;
  }

  function halt(reason) {
    inputMode = 'write';
    clearTimeout(endTimer);
    addLog('ERR', 'HALTED ' + activeRepo + ': ' + reason);
    setState('HALTED_NEEDS_USER', 'HALTED: ' + String(reason).slice(0, 60), 100);
  }

  async function watchDeploy(repo, sha, paths) {
    var id = ++runId;
    setState('BUILDING', 'BUILD ' + String(sha).slice(0, 7), 85);
    var r = await window.DevHubClient.confirmDeploy(repo, sha, paths);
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
      'Fix and resend the COMPLETE delta patch in ONE fenced code block using ==== ' + 'FILE: <path> ====, non-empty OLD anchor, ' + TOK_SPLIT + ', NEW, ' + TOK_BLOCK + ', and ' + TOK_END_PATCH + ' after the closing fence. (Or emit ' + TOK_PULL + ' if you need more lines.)';
    addLog('WARN', 'Auto-repair ' + retryCount + '/' + MAX_RETRIES + ' (' + errorCode + ')');
    lastProcessedSig = '';
    beginStreamSession(activeRepo, runId);
    if (!postToGemini({ sendToAI: prompt, nuts: false, hubWatch: true, modelTier: lastRoute.tier, preferredModel: lastRoute.model })) halt('AI pane unreachable');
  }

  function schedulePreviewRefresh(repoName) {
    try {
      window.dispatchEvent(new CustomEvent('extos-cmd-patch-verified', { detail: { repo: repoName } }));
    } catch (e) {}
  }

  function hubCaveats(action) {
    return action === 'trades'
      ? '\n(VIRTUAL rows = skipped signals: exclude from win rate and PnL. cum_session_pnl/session_drawdown are push-time snapshots, not per-trade. balance_after can lag one trade.)'
      : '';
  }

  async function fetchStatsBlock(sp) {
    var q = sp.query || '';
    var dm = /(?:^|&)date=(\d{4}-\d{2}-\d{2})/i.exec(q);
    var date = dm ? dm[1] : istDate();
    var pm = /(?:^|&)pair=([A-Za-z0-9_]+)/i.exec(q);
    var label = 'stats?date=' + date + (pm ? '&pair=' + pm[1] : '');
    var C = window.DevHubClient;
    if (!C || typeof C.readHubData !== 'function') return '[HUB ERROR] hub:' + label + ' - DevHubClient.readHubData missing (hard reload EXTOS)';
    var r;
    try { r = await C.readHubData('trades', 'kind=REAL&date=' + date + (pm ? '&pair=' + pm[1] : '') + '&limit=' + STATS_MAX_ROWS, 25000); }
    catch (e) { r = { ok: false, error: String((e && e.message) || e) }; }
    if (!r || !r.ok) return '[HUB ERROR] hub:' + label + ' - ' + String((r && r.error) || 'failed');
    var rows = null, data = r.json;
    if (Array.isArray(data)) rows = data;
    else if (data && typeof data === 'object') {
      var ks = Object.keys(data);
      for (var i = 0; i < ks.length && !rows; i++) { if (Array.isArray(data[ks[i]])) rows = data[ks[i]]; }
    }
    if (!rows) return '[HUB ERROR] hub:' + label + ' - reply had no rows array';
    var seen = {}, dups = 0, real = [];
    rows.forEach(function (x) {
      if (!x || typeof x !== 'object' || String(x.record_kind || 'REAL').toUpperCase() === 'VIRTUAL') return;
      var id = x.contract_id != null ? String(x.contract_id) : '';
      if (id) { if (seen[id]) { dups++; return; } seen[id] = 1; }
      real.push(x);
    });
    if (!real.length) return '==== HUB STATS: ' + label + ' ====\nREAL trades: 0 (no rows for this date: no trades yet, or the date filter uses a different day boundary)';
    var w = 0, l = 0, z = 0, net = 0;
    real.forEach(function (x) {
      var pv = parseFloat(x.profit);
      if (!isFinite(pv)) return;
      net += pv;
      if (pv > 0) w++; else if (pv < 0) l++; else z++;
    });
    net = Math.round(net * 100) / 100;
    var hasTs = real[0].timestamp_utc != null;
    var ord = hasTs ? real.slice().sort(function (a, b) {
      var x = String(a.timestamp_utc), y = String(b.timestamp_utc);
      return x < y ? -1 : (x > y ? 1 : 0);
    }) : real;
    var first = ord[0], last = ord[ord.length - 1];
    var tsKey = last.timestamp_ist != null ? 'timestamp_ist' : 'timestamp_utc';
    var out = [
      '==== HUB STATS: ' + label + ' (counted by EXTOS from every returned REAL row; VIRTUAL skipped) ====',
      'REAL trades: ' + real.length + ' | wins (profit>0): ' + w + ' | losses (profit<0): ' + l + (z ? ' | zero-profit: ' + z : ''),
      'win rate: ' + (Math.round(w / real.length * 1000) / 10) + '% | net profit: ' + net,
      'range: ' + first[tsKey] + ' -> ' + last[tsKey]
    ];
    if (hasTs && last.cum_day_pnl !== undefined && last.cum_day_pnl !== '') {
      var cum = parseFloat(last.cum_day_pnl);
      if (isFinite(cum)) {
        out.push('day-PnL check: sum(profit)=' + net + ' vs newest cum_day_pnl=' + cum + ' -> ' +
          (Math.abs(cum - net) <= 0.05 ? 'OK, rows complete' : 'MISMATCH (' + (Math.round((cum - net) * 100) / 100) + '): rows missing, capped, or a different day boundary - say the counts are unverified'));
      }
    }
    if (dups) out.push('duplicates removed (same contract_id): ' + dups);
    if (rows.length >= STATS_MAX_ROWS) out.push('[WARNING] ' + rows.length + ' rows returned = fetch cap; counts may be incomplete');
    return out.join('\n');
  }

  async function fetchHubBlock(sp) {
    if (sp.action === 'stats') return fetchStatsBlock(sp);
    var query = sp.query || '';
    if (sp.action === 'trades' && !/(^|&)limit=/i.test(query)) query += (query ? '&' : '') + 'limit=50';
    var label = sp.action + (query ? '?' + query : '');
    if (!HUB_ACTIONS[sp.action]) return '[HUB UNKNOWN] hub:' + label + ' - use hub:stats, hub:trades, hub:daily, hub:state or hub:dashboard';
    if (!window.DevHubClient || typeof window.DevHubClient.readHubData !== 'function') {
      return '[HUB ERROR] hub:' + label + ' - DevHubClient.readHubData missing (hard reload EXTOS)';
    }
    var r;
    try { r = await window.DevHubClient.readHubData(sp.action, query); }
    catch (e) { r = { ok: false, error: String((e && e.message) || e) }; }
    if (!r || !r.ok) return '[HUB ERROR] hub:' + label + ' - ' + String((r && r.error) || 'failed');
    var body = String(r.text || '');
    var cut = '';
    if (body.length > HUB_MAX_CHARS) {
      body = body.slice(0, HUB_MAX_CHARS);
      cut = '\n[TRUNCATED at ' + HUB_MAX_CHARS + ' chars - narrow with limit= or date=YYYY-MM-DD]';
    }
    return '==== HUB DATA: ' + label + ' ====\n' + body + cut + hubCaveats(sp.action);
  }

  function formatTradeSnapshot(data, rawText) {
    var head = '=== DRVBOT TRADE SNAPSHOT (LAST 15 TRADES ONLY - NOT the day total; for totals pull hub:stats) ===';
    var tail = 'Day totals / win-loss counts: pull hub:stats (exact). Raw rows: hub:trades?kind=REAL&limit=50 | hub:daily | hub:state | hub:dashboard. Only trades from the current day are pushed to the sheet. VIRTUAL rows are skipped signals.';
    var rows = null;
    if (Array.isArray(data)) rows = data;
    else if (data && typeof data === 'object') {
      var ks = Object.keys(data);
      for (var i = 0; i < ks.length && !rows; i++) { if (Array.isArray(data[ks[i]])) rows = data[ks[i]]; }
    }
    if (!rows) return head + '\n' + String(rawText || '').slice(0, TRADE_SNAPSHOT_MAX_CHARS) + '\n' + tail;
    rows = rows.filter(function (r) { return r && typeof r === 'object' && String(r.record_kind || 'REAL').toUpperCase() !== 'VIRTUAL'; });
    if (!rows.length) return head + '\n(no REAL trades returned)\n' + tail;
    var sorted = rows[0].timestamp_utc != null;
    if (sorted) {
      rows = rows.slice().sort(function (a, b) {
        var x = String(a.timestamp_utc), y = String(b.timestamp_utc);
        return y < x ? -1 : (y > x ? 1 : 0);
      });
    }
    rows = rows.slice(0, TRADE_SNAPSHOT_ROWS);
    var pref = ['timestamp_ist', 'pair', 'direction', 'stake', 'mg_step', 'outcome', 'profit', 'cum_day_pnl', 'balance_after'];
    var cols = pref.filter(function (k) { return rows[0][k] !== undefined; });
    var lines = [];
    if (cols.length >= 3) {
      lines.push(cols.join('|'));
      rows.forEach(function (r) {
        lines.push(cols.map(function (k) { return String(r[k] == null ? '' : r[k]); }).join('|'));
      });
    } else {
      rows.forEach(function (r) { lines.push(JSON.stringify(r)); });
    }
    var net = 0, w = 0, l = 0;
    rows.forEach(function (r) {
      var pv = parseFloat(r.profit);
      if (isFinite(pv)) { net += pv; if (pv > 0) w++; else if (pv < 0) l++; }
    });
    var sum = 'last ' + rows.length + ' REAL trades' + (sorted ? ' (newest first)' : '') +
      ' | profit>0: ' + w + ' | profit<0: ' + l + ' | net of these: ' + (Math.round(net * 100) / 100) +
      (sorted && rows[0].cum_day_pnl !== undefined && rows[0].cum_day_pnl !== '' ? ' | day PnL now: ' + rows[0].cum_day_pnl : '');
    var out = head + '\n' + sum + '\n' + lines.join('\n');
    if (out.length > TRADE_SNAPSHOT_MAX_CHARS) out = out.slice(0, TRADE_SNAPSHOT_MAX_CHARS) + '\n[TRUNCATED]';
    return out + '\n' + tail;
  }

  async function fetchTradeSnapshot(repo) {
    if (!TRADE_SNAPSHOT_REPOS[String(repo || '').toLowerCase()]) return '';
    var C = window.DevHubClient;
    if (!C || typeof C.readHubData !== 'function') return '';
    try {
      var r = await Promise.race([
        C.readHubData('trades', 'kind=REAL&limit=' + TRADE_SNAPSHOT_ROWS, 8000),
        new Promise(function (res) { setTimeout(function () { res({ ok: false, error: 'timeout' }); }, 9000); })
      ]);
      if (!r || !r.ok) {
        var why = String((r && r.error) || 'failed');
        addLog('WARN', 'Trade snapshot skipped: ' + why);
        return '[TRADE SNAPSHOT UNAVAILABLE: ' + why.slice(0, 120) + ' - pull hub:trades?kind=REAL&limit=50 if the task needs trades]';
      }
      var block = formatTradeSnapshot(r.json, r.text);
      addLog('OK', 'Trade snapshot ready (' + block.length + 'c)');
      return block;
    } catch (e) {
      addLog('WARN', 'Trade snapshot error: ' + String((e && e.message) || e));
      return '';
    }
  }

  async function handleInternalPull(pullReq, rawSig, fromManualPassive) {
    if (busy) return;
    if (rawSig === lastPullSig && lastPullAt && (Date.now() - lastPullAt) < SAME_PULL_WINDOW_MS) return;
    busy = true;
    try {
      if (fromManualPassive && lastPullAt && (Date.now() - lastPullAt > 90000)) {
        pullHopCount = 0;
      }
      pullHopCount++;
      var repo = activeRepo;
      if (pullHopCount > MAX_PULL_HOPS) {
        addLog('WARN', 'Pull hop cap (' + MAX_PULL_HOPS + ') reached — requesting final patch');
        var capMsg = '[EXTOS INTERNAL SLICE CAP] Maximum pull hops (' + MAX_PULL_HOPS + ') reached for this task. Produce the final patch now using the code already in chat (==== ' + 'FILE: <path> ====, OLD, ' + TOK_SPLIT + ', NEW, ' + TOK_END_PATCH + ').';
        lastProcessedSig = '';
        if (postToGemini({ sendToAI: capMsg, nuts: false, hubWatch: true, modelTier: lastRoute.tier, preferredModel: lastRoute.model })) {
          lastPullSig = rawSig;
          lastPullAt = Date.now();
        } else if (!fromManualPassive) {
          halt('AI pane unreachable');
        }
        return;
      }

      var pullPct = Math.min(58, Math.max(progressPct || 0, 28 + pullHopCount * 6));
      setState('WEB_THINKING', 'Pull hop ' + pullHopCount + '/' + MAX_PULL_HOPS, pullPct);
      var p = await pullRepo(repo);
      var ws = Object.assign({}, p.ws || {});

      /* Live DEV_HUB fallback for any file not yet present in local L1 cache */
      if (window.DevHubClient && typeof window.DevHubClient.readFileLive === 'function') {
        for (var i = 0; i < pullReq.specs.length; i++) {
          var sp = pullReq.specs[i];
          if (sp.path && (!(sp.path in ws) || !ws[sp.path])) {
            try {
              var live = await window.DevHubClient.readFileLive(repo, sp.path);
              if (live && live.ok && live.exists) ws[sp.path] = live.content;
            } catch (eLive) {}
          }
        }
      }

      pullTurnCounter++;
      var fileSpecs = pullReq.specs.filter(function (s) { return s.kind !== 'hub'; });
      var hubSpecs = pullReq.specs.filter(function (s) { return s.kind === 'hub'; });
      var res = resolveSliceSpecs(repo, ws, fileSpecs, sentSlices, 'pull#' + pullTurnCounter);
      for (var hi = 0; hi < hubSpecs.length; hi++) {
        var hubBlock = await fetchHubBlock(hubSpecs[hi]);
        res.text = (res.text ? res.text + '\n\n' : '') + hubBlock;
        res.resolvedCount++;
        res.totalChars += hubBlock.length;
      }
      addLog('OK', 'INTERNAL PULL #' + pullHopCount + ' (' + repo + '): ' + res.resolvedCount + ' slice(s), ' + res.dedupCount + ' dedup, ' + res.totalChars + 'c');

      var replyMsg = [
        '[EXTOS INTERNAL SLICE #' + pullHopCount + '/' + MAX_PULL_HOPS + ' — ' + repo + ']',
        res.text,
        '',
        'If you need another slice, emit ' + TOK_PULL + ' ... ' + TOK_END_PULL + ' in a fenced code block. Otherwise emit ONE fenced patch block (==== ' + 'FILE: <path> ====, unique OLD, ' + TOK_SPLIT + ', NEW) + ' + TOK_END_PATCH + '.'
      ].join('\n');

      lastProcessedSig = '';
      beginStreamSession(repo, runId);
      if (postToGemini({ sendToAI: replyMsg, nuts: false, hubWatch: true, modelTier: lastRoute.tier, preferredModel: lastRoute.model })) {
        lastPullSig = rawSig;
        lastPullAt = Date.now();
      } else {
        addLog('WARN', 'Internal pull reply skipped: AI pane unreachable');
        if (!fromManualPassive) halt('AI pane unreachable');
      }
    } catch (err) {
      addLog('ERR', 'Internal pull failed: ' + String((err && err.message) || err));
      if (!fromManualPassive) halt('PULL_BROKER: ' + String((err && err.message) || err));
    } finally {
      busy = false;
    }
  }

  async function processWebResponse(responseText) {
    if (busy) return;
    var text = String(responseText || '');
    var sig = text.length + ':' + text.slice(0, 80) + ':' + text.slice(-80);
    if (sig === lastProcessedSig) return;
    lastProcessedSig = sig;

    if (state === 'PRIMING') {
      if (!primeSent) return;
      inputMode = 'write';
      pulledRepo = activeRepo;
      addLog('OK', activeRepo + ' confirmed by AI');
      setState('IDLE', 'Pulled', 100);
      return;
    }

    busy = true;
    try {
      var needUserRe = new RegExp('^[ \\t]*' + TOK_NEED_USER + '[ \\t]*$', 'm');
      if (needUserRe.test(text) && !parseStrictPatch(text).ok) {
        showReask = true;
        addLog('INFO', 'AI requested user input (' + TOK_NEED_USER + ') — paused without retry');
        setState('IDLE', 'Needs user input', 0);
        return;
      }
      setState('PATCHING', 'Validating patch', 65);
      var parsed = parseStrictPatch(text);
      if (!parsed.ok) {
        sendRepairPrompt(parsed.errorCode === 'PARSE_NO_PATCH_FOUND' ? 'NO_PATCH' : parsed.errorCode, parsed.failingPath, parsed.failingBlockIndex, parsed.error);
        return;
      }
      addLog('INFO', 'CHECK ' + parsed.files.length + ' file(s), ' + parsed.totalBlocks + ' block(s)');
      var hub = window.DevHubClient, repo = activeRepo;
      /* show what the AI sent as OLD; invisible and non-ASCII characters appear as \uXXXX */
      var logOld = function (bad) {
        var file = parsed.files.filter(function (x) { return x.path === bad.path; })[0];
        var block = file && file.blocks[(bad.blockIndex || 1) - 1];
        if (!block) return;
        var shown = block.oldStr.slice(0, 600).replace(/[^\x20-\x7e\n]/g, function (c) {
          return '\\u' + ('000' + c.charCodeAt(0).toString(16)).slice(-4);
        });
        addLog('WARN', 'AI sent these OLD lines for ' + bad.path + ':\n' + shown);
      };
      var onCommit = function () { setState('PATCHING', 'COMMIT', 75); };
      /* BARE_METAL_STREAM_FASTPATH_V1: 0ms post-stream dispatch when mid-stream L1 preflight validated 100% of files */
      if (streamSession && streamSession.repo === repo) {
        try {
          streamSession.parser.feedSnapshot(text);
          streamSession.parser.finish();
        } catch (spErr) {}
      }
      var fastCommitted = null;
      var fastRec = (window.UniversalRepo && typeof window.UniversalRepo.resolveTarget === 'function') ? window.UniversalRepo.resolveTarget(repo) : null;
      var fastTok = getStoredGhToken();
      if (
        fastRec && fastTok &&
        window.HotCache && typeof window.HotCache.commitStagedGraphQL === 'function' &&
        streamSession && streamSession.repo === repo && !streamSession.skipped && !streamSession.errors.length
      ) {
        var allReady = parsed.files.length > 0 && parsed.files.every(function (f) {
          var st = streamSession.staged[f.path];
          return !!(st && st.valid && st.blocks === f.blocks.length);
        });
        if (allReady) {
          var changedPaths = [];
          var stagedMap = {};
          var b64Map = {};
          var upserts = {};
          var deletes = [];
          for (var fi = 0; fi < parsed.files.length; fi++) {
            var pth = parsed.files[fi].path;
            var entry = streamSession.staged[pth];
            if (entry.afterText === entry.beforeText) continue;
            changedPaths.push(pth);
            stagedMap[pth] = entry.isDelete ? null : entry.afterText;
            if (!entry.isDelete) {
              b64Map[pth] = entry.base64;
              upserts[pth] = entry.afterText;
            } else {
              deletes.push(pth);
            }
          }
          if (changedPaths.length) {
            try {
              Object.defineProperty(stagedMap, '__preEncodedBase64', { value: b64Map, enumerable: false });
              onCommit();
              var fastMsg = 'EXTOS Stream Patch (' + fastRec.name + '): ' + changedPaths.slice(0, 5).join(', ') +
                (changedPaths.length > 5 ? ' +' + (changedPaths.length - 5) + ' more' : '');
              var tFast0 = perfNow();
              fastCommitted = await window.HotCache.commitStagedGraphQL(fastRec, changedPaths, stagedMap, fastMsg, fastTok);
              if (fastCommitted && fastCommitted.sha) {
                var fastMs = perfNow() - tFast0;
                if (typeof window.UniversalRepo.applyHotDelta === 'function') {
                  window.UniversalRepo.applyHotDelta(fastRec.id, upserts, deletes);
                }
                invalidateSentSlicesForPaths(changedPaths);
                pullHopCount = 0;
                addLog('OK', 'STREAM-FASTPATH ' + changedPaths.length + ' file(s) @ ' + String(fastCommitted.sha).slice(0, 7) +
                  ' | preflight=' + streamSession.totalPreflightMs.toFixed(1) + 'ms gql=' + fastMs.toFixed(0) + 'ms');
                changedPaths.forEach(function (cp) {
                  appliedCommits.push({
                    cmd_id: 'stream-' + Date.now(),
                    repo: fastRec.id,
                    shortRepo: repo,
                    path: cp,
                    prev_blob_sha: (fastCommitted.prevShas && fastCommitted.prevShas[cp]) || '',
                    commit_sha: fastCommitted.sha,
                    ts: istNow()
                  });
                });
                saveRollbackStack();
                showReask = false;
                streamSession = null;
                watchDeploy(repo, fastCommitted.sha, changedPaths).catch(function (err) { halt('BUILD_WATCH: ' + String((err && err.message) || err)); });
                return;
              }
            } catch (fastErr) {
              addLog('WARN', 'Stream fast-path fallback -> dispatchBatch: ' + String((fastErr && fastErr.message) || fastErr).slice(0, 80));
            }
          }
        }
      }
      var batch = await hub.dispatchBatch(repo, parsed.files, onCommit);
      if (batch && !batch.ok && batch.error_code === 'GITHUB_409_CONFLICT') {
        addLog('WARN', '409 -> re-read and retry');
        batch = await hub.dispatchBatch(repo, parsed.files, onCommit);
      }
      var results = [];
      if (batch) {
        if (!batch.ok) {
          var first = batch.errors && batch.errors[0];
          if (first) logOld(first);
          if (first) return sendRepairPrompt(first.error_code, first.path, first.blockIndex, batch.error, first.actual);
          return halt((batch.error_code || 'GITHUB_ERROR') + ': ' + batch.error);
        }
        results = batch.results;
      } else {
        var pre = await hub.preflightValidate(repo, parsed.files);
        if (!pre.ok) {
          var bad = pre.errors[0];
          logOld(bad);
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
      var committedPaths = [];
      results.forEach(function (r) {
        var vd = r.execution.verified_diff || {};
        sha = vd.commit_sha || sha;
        if (vd.path) committedPaths.push(vd.path);
        if (vd.prev_blob_sha) appliedCommits.push({ cmd_id: r.cmd_id || '', repo: vd.repo || ('888znq/' + repo), shortRepo: repo, path: vd.path, prev_blob_sha: vd.prev_blob_sha, commit_sha: vd.commit_sha || '', ts: istNow() });
        addLog('OK', 'COMMIT ' + vd.path + ' @ ' + String(vd.commit_sha || '').slice(0, 7));
      });
      invalidateSentSlicesForPaths(committedPaths);
      pullHopCount = 0;
      saveRollbackStack();
      showReask = false;
      if (!sha) return halt('NO_COMMIT_SHA: deploy cannot be confirmed');
      watchDeploy(repo, sha, parsed.files.map(function (f) { return f.path; })).catch(function (err) { halt('BUILD_WATCH: ' + String((err && err.message) || err)); });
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

    var isManualPassive = !window.__hubLoopActive;
    if (isManualPassive) {
      if (d.aiStreaming === true) {
        clearTimeout(endTimer);
        if (state !== 'BUILDING' && state !== 'PATCHING' && state !== 'PRIMING') {
          try { window.dispatchEvent(new CustomEvent('extos-cmd-manual-stream', { detail: { streaming: true } })); } catch (eMs) {}
        }
        return;
      }
      if (busy || typeof d.aiReply !== 'string' || d.aiFinal !== true) return;
      if (state === 'BUILDING' || state === 'PATCHING' || state === 'PRIMING') return;

      var clearManualBar = function () {
        try { window.dispatchEvent(new CustomEvent('extos-cmd-manual-stream', { detail: { streaming: false } })); } catch (eMc) {}
      };

      /* Passive internal ===PULL=== interceptor (works when typing directly into Claude/ChatGPT/Gemini chat) */
      var passivePull = parsePullRequest(d.aiReply);
      if (passivePull.ok && passivePull.hasExplicitEnd && !parseStrictPatch(d.aiReply).ok) {
        var pSig = d.aiReply.length + ':' + d.aiReply.slice(0, 80) + ':' + d.aiReply.slice(-80);
        if (pSig !== lastPullSig || !lastPullAt || (Date.now() - lastPullAt) >= SAME_PULL_WINDOW_MS) {
          clearTimeout(endTimer);
          handleInternalPull(passivePull, pSig, true);
          return;
        }
      }

      var mCodes = Array.isArray(d.aiCode) ? d.aiCode.filter(function (c) {
        return c && (c.indexOf(TOK_SPLIT) >= 0 || /^[ \t]*={2,}\s*FILE:/im.test(c) || c.indexOf(TOK_DELETE) >= 0);
      }) : [];
      var mFull = mCodes.length ? mCodes.join('\n' + TOK_BLOCK + '\n') : d.aiReply;
      if (!mFull || mFull.indexOf('DIRECT MODULAR FILE MODE') >= 0 || mFull.indexOf('REVERSE PATCH ERROR') >= 0 || mFull.indexOf('PATCHING SESSION INIT') >= 0) { clearManualBar(); return; }
      var mSig = mFull.length + ':' + mFull.slice(0, 80) + ':' + mFull.slice(-80);
      if (mSig === lastProcessedSig) { clearManualBar(); return; }
      if (!parseStrictPatch(mFull).ok) { clearManualBar(); return; }
      clearTimeout(endTimer);
      var runManualPatch = function () {
        if (busy || window.__hubLoopActive) return;
        if (mSig === lastProcessedSig) return;
        retryCount = 0;
        lastErrSig = '';
        showReask = false;
        runId++;
        streamSession = null;
        addLog('INFO', 'Manual chat patch detected -> ' + activeRepo);
        setState('PATCHING', 'Manual patch -> ' + activeRepo, 55);
        processWebResponse(mFull);
      };
      if (d.aiEnd === true) runManualPatch();
      else endTimer = setTimeout(runManualPatch, 1500);
      return;
    }

    if (typeof d.aiError === 'string' && d.aiError) {
      halt('AI: ' + d.aiError);
      return;
    }

    if (d.usageMetadata && typeof d.usageMetadata === 'object' && window.UniversalRepo && typeof window.UniversalRepo.recordCacheUsage === 'function') {
      window.UniversalRepo.recordCacheUsage(activeRepo, d.usageMetadata);
    }

    if (d.aiStreaming === true) {
      clearTimeout(endTimer);
      if (state === 'WEB_THINKING' || state === 'RETRYING') {
        if (!streamSession || streamSession.repo !== activeRepo) beginStreamSession(activeRepo, runId);
        if (typeof d.aiChunk === 'string' && d.aiChunk) {
          streamSession.parser.feedChunk(d.aiChunk);
        } else {
          var sCodes = Array.isArray(d.aiCode) ? d.aiCode.filter(function (c) {
            return c && (c.indexOf(TOK_SPLIT) >= 0 || /^[ \t]*={2,}\s*FILE:/im.test(c) || c.indexOf(TOK_DELETE) >= 0);
          }) : [];
          var sText = sCodes.length ? sCodes.join('\n' + TOK_BLOCK + '\n') : (typeof d.aiReply === 'string' ? d.aiReply : '');
          if (sText) streamSession.parser.feedSnapshot(sText);
        }
      }
      if (state === 'WEB_THINKING' || state === 'RETRYING') {
        var nextPct = Math.min(60, Math.max(progressPct || 22, 22) + 2);
        setState(state, undefined, nextPct);
      } else if (state === 'PRIMING') {
        setState(state);
      }
      return;
    }

    if (typeof d.aiReply === 'string' && d.aiFinal === true) {
      /* Active loop ===PULL=== interceptor before patch parser */
      if (state === 'WEB_THINKING' || state === 'RETRYING') {
        var activePull = parsePullRequest(d.aiReply);
        if (activePull.ok && !parseStrictPatch(d.aiReply).ok) {
          clearTimeout(endTimer);
          var aSig = d.aiReply.length + ':' + d.aiReply.slice(0, 80) + ':' + d.aiReply.slice(-80);
          handleInternalPull(activePull, aSig, false);
          return;
        }
      }

      var codes = Array.isArray(d.aiCode) ? d.aiCode.filter(function (c) {
        return c && (c.indexOf(TOK_SPLIT) >= 0 || /^[ \t]*={2,}\s*FILE:/im.test(c) || c.indexOf(TOK_DELETE) >= 0);
      }) : [];
      var full = codes.length ? codes.join('\n' + TOK_BLOCK + '\n') : d.aiReply;
      clearTimeout(endTimer);
      if (d.aiEnd === false && state !== 'PRIMING') {
        endTimer = setTimeout(function () {
          if (parseStrictPatch(full).ok) sendRepairPrompt('CUT_OFF_REPLY', '', 0, 'Missing ' + TOK_END_PATCH);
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
      sendToAI: 'Convert your previous answer for ' + activeRepo + ' into strictly formatted delta patch blocks inside ONE fenced code block using ==== ' + 'FILE: <path> ====, non-empty OLD anchor, ' + TOK_SPLIT + ', NEW, ' + TOK_BLOCK + ', followed by ' + TOK_END_PATCH + '.',
      nuts: false,
      hubWatch: true
    });
  }

  function retryNow() {
    if (!lastPrompt) { addLog('WARN', 'No previous prompt stored.'); return; }
    retryCount = 0;
    pullHopCount = 0;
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
      invalidateSentSlicesForPaths([item.path]);
      addLog('OK', 'ROLLED BACK ' + item.path);
      setState('VERIFIED', '', 100);
      outcome = 'ROLLED BACK';
      stage = '';
      emit();
      schedulePreviewRefresh(item.shortRepo || activeRepo);
      return true;
    }
    inputMode = 'write';
    addLog('ERR', 'Rollback failed: ' + (ex.error || 'Unknown'));
    setState('HALTED_NEEDS_USER', 'Rollback failed', 100);
    return false;
  }

  function clearLogs() { logs = []; try { localStorage.removeItem(LS_LOG); } catch (e) {} emit(); }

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
    getInputMode: function () { return inputMode; },
    getLastRoute: function () { return lastRoute; },
    classifyTier: classifyPatchTier,
    createStreamingPatchParser: createStreamingPatchParser,
    feedStreamChunk: feedStreamChunk,
    resetSessionSlices: resetSessionSlices,
    buildRepoMap: buildRepoMap
  };
})();
