/* AI-NOTES
What this is: EXT OS modular extension page split cleanly into css/*.css and js/*.js (no bundler, classic ordered scripts).
Modules:
- js/core-log.js: event log viewer, fetch/click instrumentation, diagnostics relay.
- js/layout-tiling.js: 6-pane slots, layout tree, Vivaldi tiling, drag/drop, orientation, fullscreen, site history.
- js/site-manager.js: pane helpers, site popup (#mgr), square/hex grid, icon cache, AI/Bot loop bridges, frame rules.
- js/browser-bars.js: tab bar, address bar, bookmarks + Firebase sync, tab sessions/groups, split button, suggestions.
- js/user-switcher.js: GitHub Pages auto-sync, multi-user encrypted cookie jars, and init().
- js/dev-engine.js: folder link, Direct Modular File Mode payload builder (no INDEX MODE / @partN), syntax/ref guards, undo/redo, patch apply.
- js/dev-ui.js: AI loop, clipboard/runtime watch, @filepath file map, subfolder-safe GitHub push, dev buttons (including 🔑), voice-to-prompt, screenshot facts.
Reload: a saved patch reloads the page, or the whole extension for background.js, manifest.json, rules.json and content-*.js. Undo and redo survive reload (IndexedDB DevHistDB).
Traps: DevWorkspaceDB is shared with cloud-sync.js, never change its version or stores. Every localStorage key starts with split-view:.
*/
'use strict';

  // ════════ EVENT LOG (viewer + copy) ════════
  const LOG_KEY = 'split-view:log:v1';
  const LOG_MAX = 500;
  const evLog = [];
  try {
    const oldLog = JSON.parse(localStorage.getItem(LOG_KEY) || '[]');
    if (Array.isArray(oldLog)) {
      oldLog.slice(-LOG_MAX).forEach(function (l) {
        if (l && l.t && l.m) evLog.push(l);
      });
    }
  } catch (e) {}
  let logSaveTimer = 0;
  let logPanel = null;
  let logArea = null;
  const logBtn = document.getElementById('dev-btn-log');

  function logStr(v) {
    if (typeof v === 'string') return v;
    if (v instanceof Error) return v.stack || v.message;
    try {
      return JSON.stringify(v);
    } catch (e) {
      return String(v);
    }
  }
  function logStamp(t) {
    const d = new Date(t);
    const p = function (n, l) {
      return String(n).padStart(l || 2, '0');
    };
    return p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds()) + '.' + p(d.getMilliseconds(), 3);
  }
  function logLine(l) {
    return '[' + logStamp(l.t) + '] ' + l.k + ' | ' + l.m;
  }
  function renderLog() {
    if (!logArea) return;
    const atBottom = logArea.scrollTop + logArea.clientHeight >= logArea.scrollHeight - 30;
    logArea.value = evLog.map(logLine).join('\n');
    if (atBottom) logArea.scrollTop = logArea.scrollHeight;
  }
    function devLog(kind, msg) {
    const entry = { t: Date.now(), k: String(kind), m: String(logStr(msg)).slice(0, 1500) };
    if (window.extosLog && !/^(Uncaught|Unhandled)/.test(entry.m)) window.extosLog(entry.k, entry.m);
    evLog.push(entry);
    if (evLog.length > LOG_MAX) evLog.splice(0, evLog.length - LOG_MAX);
    if (!logSaveTimer) {
      logSaveTimer = setTimeout(function () {
        logSaveTimer = 0;
        try {
          localStorage.setItem(LOG_KEY, JSON.stringify(evLog));
        } catch (e) {}
      }, 4000);
    }
    if (logPanel && !logPanel.hidden) renderLog();
    else if (entry.k === 'ERROR' && logBtn) logBtn.style.color = '#ff6b6b';
  }
  function logHeader() {
    let v = '?';
    try {
      v = chrome.runtime.getManifest().version;
    } catch (e) {}
    let s = '';
    try {
      s =
        'layout=' + detectPreset(state.layout) + ' panes=' + visibleKeys().length +
        ' sites=' + state.sites.length + ' ' +
        visibleKeys().map(function (k) {
          return k + '=' + state.panes[k].active + '@' + state.panes[k].zoom;
        }).join(' ');
    } catch (e) {}
    return (
      '=== SPLIT VIEW LOG ===\n' +
      'Ext version: ' + v + '\n' +
      'Time: ' + new Date().toString() + '\n' +
      'UA: ' + navigator.userAgent + '\n' +
      'Window: ' + window.innerWidth + 'x' + window.innerHeight + '\n' +
      'State: ' + s + '\n' +
      'Entries: ' + evLog.length + '\n' +
      '======================\n'
    );
  }
  function logFallbackCopy(text) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      const r = document.execCommand('copy');
      document.body.removeChild(ta);
      return r;
    } catch (e) {
      return false;
    }
  }
  function copyLog() {
    const text = logHeader() + evLog.map(logLine).join('\n');
    const btn = document.getElementById('lp-copy');
    const done = function (ok) {
      devLog('LOG', ok ? 'Log copied to clipboard (' + text.length + ' chars)' : 'Log copy FAILED');
      if (btn) {
        btn.textContent = ok ? 'Copied ✓' : 'Failed ✕';
        setTimeout(function () {
          btn.textContent = 'Copy';
        }, 1500);
      }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        function () {
          done(true);
        },
        function () {
          done(logFallbackCopy(text));
        }
      );
    } else done(logFallbackCopy(text));
  }
  function buildLogPanel() {
    if (logPanel) return;
    const st = document.createElement('style');
    st.textContent =
      '#dev-log-panel{position:fixed;left:0;right:0;top:0;bottom:0;z-index:6000;display:flex;flex-direction:column;background:#000432;color:#fff;font:12px monospace}' +
      '#dev-log-panel[hidden]{display:none}' +
      '#dev-log-panel .lp-head{flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;padding:8px 10px;border-bottom:1px solid #fff;font-weight:bold}' +
      '#dev-log-panel .lp-btns{display:flex;gap:8px}' +
      '#dev-log-panel button{background:transparent;color:#fff;border:1px solid #fff;border-radius:999px;padding:5px 14px;font:bold 12px monospace;cursor:pointer}' +
      '#dev-log-panel button:active{background:rgba(255,255,255,0.25)}' +
      '#dev-log-panel textarea{flex:1 1 auto;min-height:0;width:100%;resize:none;border:none;outline:none;background:transparent;color:#fff;font:11px/1.45 monospace;padding:8px 10px;white-space:pre;overflow:auto}';
    document.head.appendChild(st);
    logPanel = document.createElement('div');
    logPanel.id = 'dev-log-panel';
    logPanel.hidden = true;
    logPanel.innerHTML =
      '<div class="lp-head"><span>Event Log</span><span class="lp-btns">' +
      '<button type="button" id="lp-copy">Copy</button>' +
      '<button type="button" id="lp-clear">Clear</button>' +
      '<button type="button" id="lp-close">✕</button></span></div>' +
      '<textarea id="lp-text" readonly spellcheck="false"></textarea>';
    document.body.appendChild(logPanel);
    logArea = document.getElementById('lp-text');
    document.getElementById('lp-copy').addEventListener('click', copyLog);
    document.getElementById('lp-clear').addEventListener('click', function () {
      evLog.length = 0;
      try {
        localStorage.removeItem(LOG_KEY);
      } catch (e) {}
      devLog('LOG', 'Log cleared');
      renderLog();
    });
    document.getElementById('lp-close').addEventListener('click', function () {
      logPanel.hidden = true;
    });
  }
  function toggleLogPanel() {
    buildLogPanel();
    logPanel.hidden = !logPanel.hidden;
    if (!logPanel.hidden) {
      if (logBtn) logBtn.style.color = '';
      renderLog();
      logArea.scrollTop = logArea.scrollHeight;
    }
  }
  if (logBtn) logBtn.addEventListener('click', toggleLogPanel);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && logPanel && !logPanel.hidden) logPanel.hidden = true;
  });

  function logDescribe(n) {
    if (!n || !n.tagName) return String(n);
    let s = n.tagName.toLowerCase();
    if (n.id) s += '#' + n.id;
    if (typeof n.className === 'string' && n.className.trim()) s += '.' + n.className.trim().split(/\s+/)[0];
    const label = n.getAttribute('aria-label') || n.getAttribute('title') || (n.textContent || '').trim();
    if (label) s += ' "' + label.replace(/\s+/g, ' ').slice(0, 40) + '"';
    return s;
  }

  // Errors
  window.addEventListener('error', function (e) {
    devLog('ERROR', 'Uncaught: ' + e.message + ' @ ' + (e.filename || '') + ':' + e.lineno + ':' + e.colno + (e.error && e.error.stack ? '\n' + e.error.stack : ''));
  });
  window.addEventListener('unhandledrejection', function (e) {
    const r = e.reason;
    devLog('ERROR', 'Unhandled promise rejection: ' + (r && (r.stack || r.message) ? r.stack || r.message : logStr(r)));
  });
  ['error', 'warn'].forEach(function (fn) {
    const orig = console[fn];
    console[fn] = function () {
      try {
        devLog(fn === 'error' ? 'ERROR' : 'WARN', Array.prototype.map.call(arguments, logStr).join(' '));
      } catch (e) {}
      return orig.apply(console, arguments);
    };
  });

    // Network (log failures and non-polling requests only, avoiding log churn)
  const origFetch = window.fetch;
  window.fetch = function (input, init) {
    const u = typeof input === 'string' ? input : (input && input.url) || '';
    const method = (init && init.method) || (input && input.method) || 'GET';
    const quiet = /firebasedatabase\.app\/extSync\//i.test(u);
    const t0 = Date.now();
    return origFetch.apply(this, arguments).then(
      function (r) {
        if (!r.ok || !quiet) devLog(r.ok ? 'NET' : 'NET-ERR', method + ' ' + u.slice(0, 200) + ' -> ' + r.status + ' (' + (Date.now() - t0) + 'ms)');
        return r;
      },
      function (err) {
        devLog('NET-ERR', method + ' ' + u.slice(0, 200) + ' FAILED: ' + (err && err.message ? err.message : err) + ' (' + (Date.now() - t0) + 'ms)');
        throw err;
      }
    );
  };

  // User clicks
  document.addEventListener(
    'click',
    function (e) {
      const t = e.target;
      if (!t || !t.closest) return;
      if (logPanel && logPanel.contains(t)) return;
      devLog('CLICK', logDescribe(t.closest('button,[role="button"],.mgr-tile,.divider,input,a') || t));
    },
    true
  );

        var diagOn = false, diagBox = null, diagLines = [], diagAll = [], diagTxt = null;
      function diagCopyText(t, btn) {
        var done = function (ok) {
          btn.textContent = ok ? 'COPIED' : 'COPY FAILED';
          setTimeout(function () {
            btn.textContent = 'COPY LOG';
          }, 1500);
        };
        var fb = function () {
          var ok = false;
          try {
            var ta = document.createElement('textarea');
            ta.value = t;
            ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
            document.body.appendChild(ta);
            ta.select();
            ok = document.execCommand('copy');
            ta.remove();
          } catch (e) {}
          done(ok);
        };
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(t).then(function () {
              done(true);
            }, fb);
            return;
          }
        } catch (e0) {}
        fb();
      }
            function diagShow(line) {
        try {
          if (!diagOn) return;
          if (!diagBox) {
            diagBox = document.createElement('div');
            diagBox.id = 'trinityDiag';
            diagBox.style.cssText = 'position:fixed;left:6px;top:122px;width:360px;max-height:30vh;overflow:hidden;background:rgba(0,0,0,.85);color:#0f0;font:10px/1.3 monospace;padding:4px 6px;z-index:2147483647;pointer-events:none;white-space:pre-wrap;word-break:break-all;border:1px solid #0f0;';
            document.body.appendChild(diagBox);
          }
          var diagStamp = new Date().toLocaleTimeString() + ' ' + line;
                diagLines.push(diagStamp);
                diagAll.push(diagStamp);
                if (diagAll.length > 500) diagAll.shift();
          if (diagLines.length > 6) diagLines.shift();
          if (!diagTxt) {
                  var diagBtn = document.createElement('button');
                  diagBtn.textContent = 'COPY LOG';
                  diagBtn.style.cssText = 'pointer-events:auto;cursor:pointer;display:block;margin:0 0 3px 0;background:#0f0;color:#000;border:0;font:bold 10px monospace;padding:2px 8px;';
                  diagBtn.addEventListener('click', function (e) {
                    e.stopPropagation();
                    diagCopyText('EXT PAGE (relay monitor)\n' + diagAll.join('\n'), diagBtn);
                  });
                  diagTxt = document.createElement('div');
                  diagBox.appendChild(diagBtn);
                  diagBox.appendChild(diagTxt);
                }
                diagTxt.textContent = 'EXT PAGE (relay monitor)\n' + diagLines.join('\n');
        } catch (e) {}
      }
      window.addEventListener(
        'message',
        function (ev) {
          try {
            var d = ev.data;
            if (!d || typeof d !== 'object') return;
            var ks = Object.keys(d).join(',');
            if (!/trinity|pair|trade/i.test(ks)) return;
            var pn = null;
            try {
              pn = paneFromSource(ev.source);
            } catch (x1) {}
            var tg = [];
            try {
              visibleKeys().forEach(function (k) {
                var o = panes[k];
                if (!o || o === pn) return;
                var h = '?';
                try {
                  h = new URL(o.view.src).hostname;
                } catch (x2) {}
                tg.push(k + ':' + h + (o.view.contentWindow ? '' : '(nowin)'));
              });
            } catch (x3) {}
            var s = '';
            try {
              s = JSON.stringify(d);
            } catch (x4) {
              s = '?';
            }
            diagShow('IN from ' + (pn ? pn.key : 'NOT-A-PANE') + ' origin=' + ev.origin + ' ' + s.slice(0, 110) + ' -> relay targets: ' + (tg.join(' ') || 'NONE'));
          } catch (e0) {}
        },
        true
      );
        // Messages from the framed pages (only our own message types; everything else is skipped)
      window.addEventListener(
        'message',
        function (e) {
          const d = e.data;
          if (!d || typeof d !== 'object' || d.splitViewTap === true) return;
          if (!(d.splitViewReady || d.splitViewMenu || d.trinityOS_pair || d.trinityOS_dir || d.forecast || d.trinityOS_trade || d.pair)) return;
          devLog('MSG', 'from ' + (e.origin || '?') + ' ' + JSON.stringify(d).slice(0, 200));
        },
        true
      );

