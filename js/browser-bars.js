// Browser bars: tab bar, address bar, bookmarks + Firebase sync, sessions, split button, and suggestions.
'use strict';

        // ════════ BROWSER BARS: tab bar, address bar, bookmark bar ════════
    (function initBrowserBars() {
      const tabBar = $('tabBar');
            const navUrl = $('navUrl');
      const navPane = $('navPane');
      const navReload = $('navReload');
      const navStar = $('navStar');
      const navDownloads = $('navDownloads');
            var dlOmni = navDownloads ? navDownloads.parentNode : null;
            if (dlOmni && dlOmni.classList && dlOmni.classList.contains('bb-omni') && dlOmni.parentNode) {
              dlOmni.parentNode.insertBefore(navDownloads, dlOmni.nextSibling);
            }
      const bmBar = $('bmBar');
      if (!tabBar || !navUrl || !bmBar || !navPane || !navReload || !navStar) return;

      const PANE_ORDER = PANE_KEYS;
      function paneTag(k) {
        return String(visibleKeys().indexOf(k) + 1);
      }
      const LS_BM = 'split-view:bookmarks';

            // ── Chrome-style puzzle button: all the old controls live in its pop-up ──
            (function () {
              const cxBtn = $('cxBtn');
              const cxPanel = $('cxPanel');
              if (!cxBtn || !cxPanel) return;
                            const devBar = $('dev-bar');
              const tbRight = document.querySelector('#taskbarMain .taskbar-right');
              // Patch bar lives in its own bar at the very bottom of the extension (always visible)
              const frameEl = $('frame');
              if (devBar && frameEl) {
                const bottomBar = document.createElement('div');
                bottomBar.id = 'devBottomBar';
                bottomBar.className = 'taskbar';
                bottomBar.appendChild(devBar);
                frameEl.appendChild(bottomBar);
              } else if (devBar) {
                cxPanel.appendChild(devBar);
              }
              if (tbRight) cxPanel.appendChild(tbRight);
              function cxSet(open) {
                cxPanel.hidden = !open;
                cxBtn.classList.toggle('open', open);
                cxBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
              }
              cxBtn.addEventListener('click', function (e) {
                e.stopPropagation();
                cxSet(cxPanel.hidden);
              });
              document.addEventListener('pointerdown', function (e) {
                if (cxPanel.hidden) return;
                const t = e.target;
                if (cxPanel.contains(t) || cxBtn.contains(t)) return;
                if (t && t.closest && t.closest('.tile-menu, .mgr')) return;
                cxSet(false);
              }, true);
              document.addEventListener('keydown', function (e) {
                if (e.key === 'Escape' && !cxPanel.hidden) cxSet(false);
              });
            })();
            let target = focusKey;
      const paneTabs = {}; // every pane keeps its own tabs
      resetPaneTabs = function (k) { delete paneTabs[k]; };
      let tabs = [];
      let activeId = null;
      let seq = 0;
      let bookmarks = [];

      function readLS(k, d) {
        try {
          const v = JSON.parse(localStorage.getItem(k));
          return v == null ? d : v;
        } catch (e) { return d; }
      }
      function writeLS(k, v) {
        try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {}
      }
            function mk(tag, cls, text) {
              const e = document.createElement(tag);
              if (cls) e.className = cls;
              if (text != null) e.textContent = text;
              return e;
            }

            // ════════ Chrome-style bookmarks: star bubble + bookmark manager ════════
            const BM_BAR = 'bar';
            const BM_OTHER = 'other';
            const BM_FOLDERS = [[BM_BAR, 'Bookmarks bar'], [BM_OTHER, 'Other bookmarks']];
            let bmBub = null;        // the open star bubble: { el, apply }
            let bmMgr = null;        // the open manager: { root, side, list, input }
            let bmMenuEl = null;     // the open ⋮ menu inside the manager
            let bmFolderSel = BM_BAR;
            let bmQuery = '';

            function bmFolderIco() {
              return '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" style="display:block;flex:0 0 auto"><path d="M10 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z"/></svg>';
            }
                        function bmFolderById(id) {
              if (!id) return null;
              for (let i = 0; i < bookmarks.length; i++) {
                const x = bookmarks[i];
                if (x && x.folder && x.id === id) return x;
              }
              return null;
            }
            // Root a bookmark / folder lives under ('bar' or 'other'); items inside a folder follow that folder
            function bmFolderOf(b) {
              if (b && b.p) {
                const fo = bmFolderById(b.p);
                if (fo) return fo.f === BM_OTHER ? BM_OTHER : BM_BAR;
              }
              return b && b.f === BM_OTHER ? BM_OTHER : BM_BAR;
            }
            // Id of the folder an item sits in, or '' when it sits directly on the bar / in Other bookmarks
            function bmParentOf(b) {
              return b && b.p && bmFolderById(b.p) ? b.p : '';
            }
            function bmNewId() {
              return 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
            }
            // Put an item at a root ('bar' / 'other') or inside a folder (folder id). Folders only live at the top level.
            function bmPlace(b, val) {
              let fo = (val === BM_BAR || val === BM_OTHER) ? null : bmFolderById(val);
              if (fo && b.folder) { val = bmFolderOf(fo); fo = null; }
              if (fo) { b.p = fo.id; b.f = bmFolderOf(fo); }
              else { delete b.p; b.f = val === BM_OTHER ? BM_OTHER : BM_BAR; }
            }
            // Every place an item can go: [value, indented label, depth, plain title]
            function bmChoices() {
              const out = [];
              BM_FOLDERS.forEach(function (f) {
                out.push([f[0], f[1], 0, f[1]]);
                bookmarks.forEach(function (b) {
                  if (b && b.folder && !b.p && bmFolderOf(b) === f[0]) {
                    const t = b.title || 'New folder';
                    out.push([b.id, '\u00a0\u00a0\u00a0\u00a0' + t, 1, t]);
                  }
                });
              });
              return out;
            }
            function bmLocName(id) {
              const all = bmChoices();
              const c = all.find(function (x) { return x[0] === id; }) || all[0];
              return c[3];
            }
            function bmNorm(u) {
              u = String(u || '').trim();
              if (!u) return '';
              return /^[a-z][a-z0-9+.-]*:/i.test(u) ? u : 'https://' + u;
            }
                        // ════════ Firebase sync for bookmarks + folders (whole list, newest change wins) ════════
            const LS_BM_TS = 'split-view:bookmarks:ts';
            const LS_BM_DIRTY = 'split-view:bookmarks:dirty';
            let bmTs = Number(readLS(LS_BM_TS, 0)) || 0;   // time of the last local change or applied online copy
            let bmPushing = false;
            let bmPushAgain = false;

            function bmIsDirty() { return readLS(LS_BM_DIRTY, 0) === 1; }
            function bmSetDirty(on) {
              try {
                if (on) writeLS(LS_BM_DIRTY, 1);
                else localStorage.removeItem(LS_BM_DIRTY);
              } catch (e) {}
            }
            function bmSetTs(t) {
              bmTs = t;
              writeLS(LS_BM_TS, t);
            }
            // Plain copy of one bookmark / folder with only the fields we store online
            function bmCleanItem(b) {
              if (!b || typeof b !== 'object') return null;
              const o = {};
              if (b.folder) {
                o.folder = true;
                o.id = String(b.id || bmNewId());
              } else {
                const u = String(b.url || '').trim();
                if (!u) return null;
                o.url = u;
                if (b.id) o.id = String(b.id);
              }
              o.title = String(b.title || '');
              o.f = b.f === BM_OTHER ? BM_OTHER : BM_BAR;
              if (b.p) o.p = String(b.p);
              return o;
            }
            // Firebase may hand a list back as an array or as an object with numeric keys
            function bmNormList(raw) {
              let arr = raw;
              if (raw && !Array.isArray(raw) && typeof raw === 'object') {
                const obj = raw;
                arr = Object.keys(obj).sort(function (a, b) { return Number(a) - Number(b); }).map(function (k) { return obj[k]; });
              }
              if (!Array.isArray(arr)) return [];
              const out = [];
              arr.forEach(function (x) {
                const c = bmCleanItem(x);
                if (c) out.push(c);
              });
              return out;
            }
            // First sync on a device: keep what is online AND what is already here, without duplicates
            function bmUnion(remoteList, localList) {
              const out = remoteList.slice();
              const idMap = {};
              localList.forEach(function (b) {
                if (!b || !b.folder) return;
                const hit = out.find(function (x) {
                  return x.folder && (x.id === b.id || ((x.f || BM_BAR) === (b.f || BM_BAR) && x.title === b.title));
                });
                if (hit) idMap[b.id] = hit.id;
                else { out.push(b); idMap[b.id] = b.id; }
              });
              localList.forEach(function (b) {
                if (!b || b.folder) return;
                const p = b.p ? (idMap[b.p] || b.p) : '';
                const dup = out.some(function (x) {
                  return !x.folder && x.url === b.url && (x.p || '') === p && (x.f || BM_BAR) === (b.f || BM_BAR);
                });
                if (dup) return;
                const c = Object.assign({}, b);
                if (p) c.p = p; else delete c.p;
                out.push(c);
              });
              return out;
            }
            function bmApplyList(list, ts) {
              if (bmBub) bmCloseBubble(false);
              bookmarks.length = 0;
              list.forEach(function (x) { bookmarks.push(x); });
              if (bmClip && bookmarks.indexOf(bmClip) < 0) bmClip = null;
              writeLS(LS_BM, bookmarks);
              bmSetTs(ts);
              bmSetDirty(false);
              render();
              if (bmMgr) bmRefresh();
            }
            function bmPush() {
              const S = window.SplitSync;
              if (!S || !S.saveBookmarks) return;
              if (bmPushing) { bmPushAgain = true; return; }
              bmPushing = true;
              const ts = bmTs;
              S.saveBookmarks({ v: 1, ts: ts, items: bmNormList(bookmarks) }).then(function (ok) {
                bmPushing = false;
                if (ok && bmTs === ts) bmSetDirty(false);
                if (bmPushAgain) { bmPushAgain = false; bmPush(); }
              });
            }
            // Compare the online copy with this device and decide: push ours, take theirs, or merge (first sync)
            function bmReconcile(remote) {
              if (remote === undefined) return;
              const dirty = bmIsDirty();
              if (!remote || typeof remote !== 'object') {
                // nothing stored online yet
                if (bookmarks.length || dirty) {
                  if (!bmTs) bmSetTs(Date.now());
                  bmPush();
                }
                return;
              }
              const rts = Number(remote.ts) || 0;
              // same version as ours (for example our own push coming back): nothing to do
              if (bmTs && rts === bmTs) {
                if (dirty) bmSetDirty(false);
                return;
              }
              const list = bmNormList(remote.items);
              if (!bmTs && bookmarks.length && !dirty) {
                bmApplyList(bmUnion(list, bmNormList(bookmarks)), rts);
                bmSetTs(Math.max(Date.now(), rts + 1));
                bmSetDirty(true);
                bmPush();
                return;
              }
              if (dirty || bmTs > rts) { bmPush(); return; }
              bmApplyList(list, rts);
            }
            function bmPull() {
              const S = window.SplitSync;
              if (!S || !S.loadBookmarks) return;
              S.loadBookmarks(6000).then(bmReconcile);
            }
            function bmSyncStart(tries) {
              const S = window.SplitSync;
              if (!S || !S.loadBookmarks || !S.subscribeBookmarks) {
                const n = tries || 0;
                if (n < 10) setTimeout(function () { bmSyncStart(n + 1); }, 500);
                return;
              }
              bmPull();
              S.subscribeBookmarks(bmReconcile);
              document.addEventListener('visibilitychange', function () {
                if (!document.hidden) bmPull();
              });
              window.addEventListener('focus', bmPull);
            }
            setTimeout(bmSyncStart, 0);

            // Every change (add, delete, rename, move, folder, sort, ...) goes through here
            function bmSave() {
              bmSetTs(Math.max(Date.now(), bmTs + 1));
              bmSetDirty(true);
              writeLS(LS_BM, bookmarks);
              render();
              if (bmMgr) bmRefresh();
              bmPush();
            }

            (function bmStyleInit() {
              if (document.getElementById('bm-style')) return;
              const st = document.createElement('style');
              st.id = 'bm-style';
              st.textContent = `
      #frame #bmBar .bb-allmarks { display: inline-flex; align-items: center; gap: 6px; flex: 0 0 auto; cursor: pointer; }
            #frame #bmBar .bb-allmarks svg, #frame #bmBar .bb-foldmark svg { color: #5f6368; }
            #frame #bmBar .bb-foldmark { display: inline-flex; align-items: center; gap: 6px; flex: 0 0 auto; cursor: pointer; }
      @media (max-width: 900px) {
        #frame #bmBar { gap: 0 !important; overflow-x: hidden !important; }
        #frame #bmBar .bb-foldmark { padding: 0 !important; gap: 0 !important; min-width: 0 !important; overflow: hidden; }
        #frame #bmBar .bb-foldmark .bb-mark-title { font-size: clamp(8px, calc(100vw / 40), 13px) !important; padding: 0 !important; max-width: none !important; }
      }
      .bm-bubble { position: fixed; z-index: 2147483200; width: 320px; box-sizing: border-box; padding: 16px; background: #ffffff; color: #1f1f1f; border-radius: 12px; box-shadow: 0 2px 6px rgba(0,0,0,0.2), 0 8px 24px rgba(0,0,0,0.25); font: 13px "Segoe UI", system-ui, -apple-system, sans-serif; }
      .bm-bub-title { font-size: 15px; font-weight: 500; margin-bottom: 14px; }
      .bm-row { display: flex; align-items: center; gap: 12px; margin-bottom: 10px; }
      .bm-lbl { flex: 0 0 48px; color: #5f6368; }
      .bm-in, .bm-sel { flex: 1 1 auto; min-width: 0; height: 32px; box-sizing: border-box; padding: 0 8px; border: 1px solid #747775; border-radius: 4px; background: #ffffff; color: #1f1f1f; font: inherit; }
      .bm-in:focus, .bm-sel:focus { outline: 2px solid #0b57d0; outline-offset: -1px; border-color: #0b57d0; }
      .bm-btns { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px; }
      .bm-btn { height: 32px; padding: 0 16px; border: 1px solid #c4c7c5; border-radius: 16px; background: #ffffff; color: #0b57d0; font: 500 13px "Segoe UI", system-ui, sans-serif; cursor: pointer; }
      .bm-btn:hover { background: #eaf1fb; }
      .bm-btn.primary { background: #0b57d0; border-color: #0b57d0; color: #ffffff; }
      .bm-btn.primary:hover { background: #0a4cb8; }
      .bm-mgr { position: fixed; inset: 0; z-index: 2147483100; display: flex; flex-direction: column; background: #ffffff; color: #1f1f1f; font: 13px "Segoe UI", system-ui, -apple-system, sans-serif; }
      .bm-top { flex: 0 0 56px; display: flex; align-items: center; gap: 16px; padding: 0 16px; background: #f8fafd; border-bottom: 1px solid #dadce0; }
      .bm-top-title { flex: 0 0 auto; font-size: 18px; font-weight: 500; min-width: 120px; }
      .bm-search { flex: 1 1 auto; max-width: 680px; margin: 0 auto; height: 40px; display: flex; align-items: center; gap: 8px; padding: 0 14px; box-sizing: border-box; border-radius: 20px; background: #e9eef6; color: #444746; }
      .bm-search:focus-within { background: #ffffff; box-shadow: 0 0 0 2px #0b57d0; }
      .bm-search-in { flex: 1 1 auto; min-width: 0; border: 0; outline: 0; background: transparent; color: #1f1f1f; font: 14px "Segoe UI", system-ui, sans-serif; }
      .bm-top-btn, .bm-item-more { flex: 0 0 auto; width: 32px; height: 32px; padding: 0; border: 0; border-radius: 50%; background: transparent; color: #444746; font-size: 20px; line-height: 1; cursor: pointer; }
      .bm-top-btn:hover, .bm-item-more:hover { background: rgba(31,31,31,0.1); }
      .bm-body { flex: 1 1 auto; min-height: 0; display: flex; }
      .bm-side { flex: 0 0 256px; box-sizing: border-box; padding: 8px 8px 8px 0; overflow: auto; }
      .bm-side-item { width: 100%; height: 32px; display: flex; align-items: center; gap: 12px; padding: 0 16px; border: 0; border-radius: 0 16px 16px 0; background: transparent; color: #1f1f1f; font: inherit; text-align: left; cursor: pointer; }
      .bm-side-item:hover { background: #f1f3f4; }
      .bm-side-item.sel { background: #d3e3fd; color: #041e49; }
      .bm-list { flex: 1 1 auto; min-width: 0; overflow: auto; padding: 8px 24px; }
      .bm-list-head { max-width: 960px; margin: 0 auto; padding: 8px 16px; font-size: 14px; font-weight: 500; color: #444746; }
      .bm-item { max-width: 960px; margin: 0 auto; display: flex; align-items: center; gap: 16px; padding: 6px 8px 6px 16px; border-radius: 8px; cursor: pointer; }
      .bm-item:hover, .bm-item:focus { background: #f1f3f4; outline: 0; }
      .bm-item-ico { flex: 0 0 24px; width: 24px; height: 24px; display: flex; align-items: center; justify-content: center; border-radius: 50%; background: #dadce0; color: #3c4043; font: 700 12px/1 "Segoe UI", system-ui, sans-serif; }
      .bm-item-txt { flex: 1 1 auto; min-width: 0; }
      .bm-item-title, .bm-item-url { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .bm-item-url { font-size: 12px; color: #5f6368; }
      .bm-empty { max-width: 960px; margin: 40px auto; text-align: center; color: #5f6368; font-size: 14px; }
      .bm-menu { position: fixed; z-index: 2147483300; min-width: 200px; padding: 8px 0; background: #ffffff; color: #1f1f1f; border-radius: 8px; box-shadow: 0 2px 6px rgba(0,0,0,0.2), 0 8px 24px rgba(0,0,0,0.25); }
      .bm-menu-item { display: block; width: 100%; height: 32px; padding: 0 16px; border: 0; background: transparent; color: #1f1f1f; font: 13px "Segoe UI", system-ui, sans-serif; text-align: left; cursor: pointer; }
      .bm-menu-item:hover { background: #eaf1fb; }
            .bm-dlg-back { position: fixed; inset: 0; z-index: 2147483250; display: flex; align-items: center; justify-content: center; background: rgba(0,0,0,0.32); }
      .bm-dlg { width: 400px; max-width: calc(100vw - 32px); box-sizing: border-box; padding: 24px; background: #ffffff; border-radius: 12px; box-shadow: 0 8px 24px rgba(0,0,0,0.35); }
            .bm-dlg-title { font-size: 18px; font-weight: 500; margin-bottom: 16px; }
      .bm-menu { max-width: 320px; }
      .bm-menu-item { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .bm-menu-item:disabled { color: #9aa0a6; cursor: default; }
      .bm-menu-item:disabled:hover { background: transparent; }
      .bm-menu-sep { height: 1px; margin: 4px 0; background: #dadce0; }
      `;
              document.head.appendChild(st);
            })();

            // ── Star bubble ("Bookmark added" / "Edit bookmark") ──
            function bmCloseBubble(apply) {
              const b = bmBub;
              if (!b) return;
              bmBub = null;
              if (apply) b.apply();
              b.el.remove();
            }
            function bmOpenBubble(url, added) {
              bmCloseBubble(true);
              const bm = bookmarks.find(function (x) { return x && x.url === url; });
              if (!bm) return;
              const el = mk('div', 'bm-bubble');
              el.setAttribute('role', 'dialog');
              el.appendChild(mk('div', 'bm-bub-title', added ? 'Bookmark added' : 'Edit bookmark'));

              const r1 = mk('label', 'bm-row');
              r1.appendChild(mk('span', 'bm-lbl', 'Name'));
              const name = mk('input', 'bm-in');
              name.type = 'text';
              name.value = bm.title || hostOf(url);
              r1.appendChild(name);

              const r2 = mk('label', 'bm-row');
              r2.appendChild(mk('span', 'bm-lbl', 'Folder'));
              const sel = mk('select', 'bm-sel');
                            bmChoices().forEach(function (f) {
                const o = mk('option', '', f[1]);
                o.value = f[0];
                sel.appendChild(o);
              });
              sel.value = bmParentOf(bm) || bmFolderOf(bm);
              r2.appendChild(sel);

              const btns = mk('div', 'bm-btns');
              const rm = mk('button', 'bm-btn', 'Remove');
              rm.type = 'button';
              const done = mk('button', 'bm-btn primary', 'Done');
              done.type = 'button';
              btns.appendChild(rm);
              btns.appendChild(done);

              el.appendChild(r1);
              el.appendChild(r2);
              el.appendChild(btns);

              rm.addEventListener('click', function () {
                const i = bookmarks.indexOf(bm);
                if (i >= 0) bookmarks.splice(i, 1);
                bmBub = null;
                el.remove();
                bmSave();
              });
              done.addEventListener('click', function () { bmCloseBubble(true); });
              name.addEventListener('keydown', function (e) {
                if (e.key === 'Enter') { e.preventDefault(); bmCloseBubble(true); }
              });

              bmBub = {
                el: el,
                apply: function () {
                  bm.title = name.value.trim() || hostOf(url);
                                    bmPlace(bm, sel.value);
                  bmSave();
                }
              };
              document.body.appendChild(el);
              const r = navStar.getBoundingClientRect();
              const w = el.offsetWidth;
              el.style.top = (r.bottom + 8) + 'px';
              el.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w + 12)) + 'px';
              name.focus();
              name.select();
            }

            // The star: first click bookmarks the page and shows the bubble; later clicks edit it.
            navStar.addEventListener('click', function (e) {
              e.preventDefault();
              e.stopImmediatePropagation();
              if (bmBub) { bmCloseBubble(true); return; }
              const t = activeTab();
              if (!t || !t.url) return;
              if (isBookmarked(t.url)) { bmOpenBubble(t.url, false); return; }
              bmEnsureAZ();
                            const nb = { url: t.url, title: hostOf(t.url), f: BM_BAR };
                            const ch = (hostOf(t.url).replace(/^www\./, '').charAt(0) || '').toUpperCase();
                            if (/^[0-9A-Z]$/.test(ch)) bmPlace(nb, 'az_' + ch);   // default folder = first letter/digit; change it in the bubble
                            bookmarks.push(nb);
              bmSave();
              bmOpenBubble(t.url, true);
            }, true);
            document.addEventListener('pointerdown', function (e) {
              if (!bmBub) return;
              const t = e.target;
              if (bmBub.el.contains(t) || navStar.contains(t)) return;
              bmCloseBubble(true);
            }, true);
            // Taps inside a pane's page arrive as a message (see content-swipe.js)
            window.addEventListener('message', function (e) {
              const d = e.data;
                            if (d && d.splitViewTap) {
                if (bmBub) bmCloseBubble(true);
                bmCloseMenu();
              }
            });

            // ── Bookmark manager (chrome://bookmarks look-alike) ──
            function bmCloseMenu() {
              if (bmMenuEl) { bmMenuEl.remove(); bmMenuEl = null; }
            }
            function bmCloseMgr() {
              bmCloseMenu();
              if (!bmMgr) return;
              bmMgr.root.remove();
              bmMgr = null;
              bmQuery = '';
            }
            function bmPopMenu(anchor, entries) {
              bmCloseMenu();
              if (!bmMgr) return;
              const m = mk('div', 'bm-menu');
              entries.forEach(function (en) {
                const it = mk('button', 'bm-menu-item', en[0]);
                it.type = 'button';
                it.addEventListener('click', function (e) {
                  e.stopPropagation();
                  bmCloseMenu();
                  en[1]();
                });
                m.appendChild(it);
              });
              bmMgr.root.appendChild(m);
              const r = anchor.getBoundingClientRect();
              const w = m.offsetWidth;
              const h = m.offsetHeight;
              m.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w)) + 'px';
              m.style.top = Math.max(8, Math.min(window.innerHeight - h - 8, r.bottom + 4)) + 'px';
              bmMenuEl = m;
            }
                        function bmEdit(b) {
              const back = mk('div', 'bm-dlg-back');
              const dlg = mk('div', 'bm-dlg');
              dlg.appendChild(mk('div', 'bm-dlg-title', 'Edit bookmark'));
              const r1 = mk('label', 'bm-row');
              r1.appendChild(mk('span', 'bm-lbl', 'Name'));
              const n = mk('input', 'bm-in');
              n.type = 'text';
              n.value = b.title || '';
              r1.appendChild(n);
              const r2 = mk('label', 'bm-row');
              r2.appendChild(mk('span', 'bm-lbl', 'URL'));
              const u = mk('input', 'bm-in');
              u.type = 'text';
              u.value = b.url || '';
              u.setAttribute('autocapitalize', 'off');
              u.spellcheck = false;
              r2.appendChild(u);
              const btns = mk('div', 'bm-btns');
              const cancel = mk('button', 'bm-btn', 'Cancel');
              cancel.type = 'button';
              const save = mk('button', 'bm-btn primary', 'Save');
              save.type = 'button';
              btns.appendChild(cancel);
              btns.appendChild(save);
              dlg.appendChild(r1);
              dlg.appendChild(r2);
              dlg.appendChild(btns);
              back.appendChild(dlg);
              function doSave() {
                const nu = bmNorm(u.value);
                if (!nu) { u.focus(); return; }
                b.url = nu;
                b.title = n.value.trim() || hostOf(nu);
                back.remove();
                bmSave();
              }
              cancel.addEventListener('click', function () { back.remove(); });
              save.addEventListener('click', doSave);
              back.addEventListener('pointerdown', function (e) { if (e.target === back) back.remove(); });
              [n, u].forEach(function (inp) {
                inp.addEventListener('keydown', function (e) {
                  if (e.key === 'Enter') { e.preventDefault(); doSave(); }
                });
              });
                            document.body.appendChild(back);
              n.focus();
              n.select();
            }
            function bmExport() {
              const esc = function (s) {
                return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
              };
              let h = '<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n<TITLE>Bookmarks</TITLE>\n<H1>Bookmarks</H1>\n<DL><p>\n';
              BM_FOLDERS.forEach(function (f) {
                h += '    <DT><H3>' + esc(f[1]) + '</H3>\n    <DL><p>\n';
                                const link = function (c, ind) {
                  return ind + '<DT><A HREF="' + esc(c.url) + '">' + esc(c.title || c.url) + '</A>\n';
                };
                bookmarks.forEach(function (b) {
                  if (!b || bmParentOf(b) || bmFolderOf(b) !== f[0]) return;
                  if (b.folder) {
                    h += '        <DT><H3>' + esc(b.title || 'New folder') + '</H3>\n        <DL><p>\n';
                    bookmarks.forEach(function (c) {
                      if (c && c.url && c.p === b.id) h += link(c, '            ');
                    });
                    h += '        </DL><p>\n';
                  } else if (b.url) {
                    h += link(b, '        ');
                  }
                });
                h += '    </DL><p>\n';
              });
              h += '</DL><p>\n';
              const a = document.createElement('a');
              a.href = URL.createObjectURL(new Blob([h], { type: 'text/html' }));
              a.download = 'bookmarks.html';
              document.body.appendChild(a);
              a.click();
              a.remove();
              setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
            }
            function bmRefresh() {
              if (!bmMgr) return;
              bmCloseMenu();
              const q = bmQuery.trim().toLowerCase();

                            // Sidebar: the two roots with their folders underneath
              const choices = bmChoices();
              if (!choices.some(function (c) { return c[0] === bmFolderSel; })) bmFolderSel = BM_BAR;
              bmMgr.side.textContent = '';
              choices.forEach(function (f) {
                const it = mk('button', 'bm-side-item' + (!q && bmFolderSel === f[0] ? ' sel' : ''));
                it.type = 'button';
                it.style.paddingLeft = (16 + f[2] * 20) + 'px';
                it.innerHTML = bmFolderIco();
                it.appendChild(mk('span', '', f[3]));
                it.addEventListener('click', function () {
                  bmFolderSel = f[0];
                  bmQuery = '';
                  bmMgr.input.value = '';
                  bmRefresh();
                });
                it.addEventListener('contextmenu', function (e) {
                  bmCtxMenu(e, bmFolderById(f[0]), f[0]);
                });
                bmMgr.side.appendChild(it);
              });

              // List
              const list = bmMgr.list;
              list.textContent = '';
                            const folderName = bmLocName(bmFolderSel);
              list.appendChild(mk('div', 'bm-list-head', q ? 'Search results' : folderName));
              let shown = 0;
              bookmarks.forEach(function (b) {
                                if (!b || (!b.url && !b.folder)) return;
                if (q) {
                  if (!b.url) return;
                  if ((b.title || '').toLowerCase().indexOf(q) < 0 && b.url.toLowerCase().indexOf(q) < 0) return;
                } else if ((bmParentOf(b) || bmFolderOf(b)) !== bmFolderSel) {
                  return;
                }
                shown++;
                if (b.folder) { list.appendChild(bmFolderRow(b)); return; }
                const row = mk('div', 'bm-item');
                row.tabIndex = 0;
                row.appendChild(mk('span', 'bm-item-ico', (hostOf(b.url).replace(/^www\./, '').charAt(0) || '?').toUpperCase()));
                const txt = mk('div', 'bm-item-txt');
                txt.appendChild(mk('div', 'bm-item-title', b.title || hostOf(b.url)));
                txt.appendChild(mk('div', 'bm-item-url', b.url));
                row.appendChild(txt);
                const dots = mk('button', 'bm-item-more', '\u22EE');
                dots.type = 'button';
                dots.title = 'More actions';
                dots.setAttribute('aria-label', 'More actions');
                row.appendChild(dots);
                row.addEventListener('click', function () { bmCloseMgr(); go(b.url); });
                row.addEventListener('keydown', function (e) {
                  if (e.key === 'Enter') { bmCloseMgr(); go(b.url); }
                });
                                dots.addEventListener('click', function (e) {
                  e.stopPropagation();
                  const r = dots.getBoundingClientRect();
                  bmShowMenu(r.right, r.bottom + 4, bmItemEntries(b, bmParentOf(b) || bmFolderOf(b)), true);
                });
                row.addEventListener('contextmenu', function (e) {
                  bmCtxMenu(e, b, bmParentOf(b) || bmFolderOf(b));
                });
                list.appendChild(row);
              });
              if (!shown) list.appendChild(mk('div', 'bm-empty', q ? 'No search results found' : 'No bookmarks'));
            }
            function bmOpenManager() {
              bmCloseBubble(true);
              if (bmMgr) { bmMgr.input.focus(); return; }
              const root = mk('div', 'bm-mgr');
              root.setAttribute('role', 'dialog');
              root.setAttribute('aria-label', 'Bookmarks');

              const top = mk('div', 'bm-top');
              top.appendChild(mk('div', 'bm-top-title', 'Bookmarks'));
              const sw = mk('div', 'bm-search');
              sw.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" style="display:block;flex:0 0 auto"><path d="M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/></svg>';
              const si = mk('input', 'bm-search-in');
              si.type = 'text';
              si.placeholder = 'Search bookmarks';
              si.setAttribute('aria-label', 'Search bookmarks');
              si.setAttribute('autocomplete', 'off');
              si.spellcheck = false;
              sw.appendChild(si);
              top.appendChild(sw);
              const more = mk('button', 'bm-top-btn', '\u22EE');
              more.type = 'button';
              more.title = 'Organize';
              more.setAttribute('aria-label', 'Organize');
              const close = mk('button', 'bm-top-btn', '\u00d7');
              close.type = 'button';
              close.title = 'Close';
              close.setAttribute('aria-label', 'Close');
              top.appendChild(more);
              top.appendChild(close);

              const body = mk('div', 'bm-body');
              const side = mk('div', 'bm-side');
              const list = mk('div', 'bm-list');
              body.appendChild(side);
              body.appendChild(list);
              root.appendChild(top);
              root.appendChild(body);
              document.body.appendChild(root);
                            bmMgr = { root: root, side: side, list: list, input: si };
              list.addEventListener('contextmenu', function (e) {
                if (e.target.closest && e.target.closest('.bm-item')) return;
                bmCtxMenu(e, null, bmFolderSel);
              });

              si.addEventListener('input', function () { bmQuery = si.value; bmRefresh(); });
              close.addEventListener('click', bmCloseMgr);
              more.addEventListener('click', function (e) {
                e.stopPropagation();
                                bmPopMenu(more, [
                  ['Add new bookmark', function () { bmAddPage(bmFolderSel); }],
                  ['Add new folder', function () { bmAddFolder(bmFolderSel); }],
                  ['Sort by name', function () {
                    bookmarks.sort(function (a, b) {
                      return String((a && a.title) || '').localeCompare(String((b && b.title) || ''));
                    });
                    bmSave();
                  }],
                  ['Export bookmarks', bmExport]
                ]);
              });
              root.addEventListener('pointerdown', function (e) {
                if (bmMenuEl && !bmMenuEl.contains(e.target)) bmCloseMenu();
              }, true);

              bmRefresh();
              si.focus();
            }
            document.addEventListener('keydown', function (e) {
              if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'O' || e.key === 'o')) {
                e.preventDefault();
                if (bmMgr) bmCloseMgr(); else bmOpenManager();
                return;
              }
              if (e.key !== 'Escape') return;
              if (bmMenuEl) { bmCloseMenu(); return; }
              const dlg = document.querySelector('.bm-dlg-back');
              if (dlg) { dlg.remove(); return; }
                            if (bmMgr) { bmCloseMgr(); return; }
                if (bmBub) bmCloseBubble(true);
              });

              // ── Folders: right-click menus, add page / add folder, cut & paste ──
              let bmClip = null;       // item chosen with "Cut", waiting for "Paste"
              let bmClosedFor = '';    // folder dropdown that the last outside click just closed
              let bmClosedAt = 0;

              // A floating menu at x,y. Entries: [label, fn, { disabled, ctx }] or null for a separator.
              function bmShowMenu(x, y, entries, alignRight) {
                bmCloseMenu();
                const m = mk('div', 'bm-menu');
                entries.forEach(function (en) {
                  if (!en) { m.appendChild(mk('div', 'bm-menu-sep')); return; }
                  const opt = en[2] || {};
                  const it = mk('button', 'bm-menu-item', en[0]);
                  it.type = 'button';
                  if (opt.disabled) it.disabled = true;
                  it.addEventListener('click', function (ev) {
                    ev.stopPropagation();
                    bmCloseMenu();
                    en[1]();
                  });
                  if (opt.ctx) it.addEventListener('contextmenu', opt.ctx);
                  m.appendChild(it);
                });
                document.body.appendChild(m);
                const w = m.offsetWidth;
                const h = m.offsetHeight;
                const left = alignRight ? x - w : x;
                m.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, left)) + 'px';
                m.style.top = Math.max(8, Math.min(window.innerHeight - h - 8, y)) + 'px';
                bmMenuEl = m;
                return m;
              }
              // Click anywhere outside an open menu closes it (works on the bar and inside the manager)
              document.addEventListener('pointerdown', function (e) {
                if (!bmMenuEl || bmMenuEl.contains(e.target)) return;
                bmClosedFor = bmMenuEl.dataset.for || '';
                bmClosedAt = Date.now();
                bmCloseMenu();
              }, true);

              // Small dialog with text boxes (works anywhere, not only inside the manager)
              function bmDialog(title, fields, okLabel, onOk) {
                const back = mk('div', 'bm-dlg-back');
                const dlg = mk('div', 'bm-dlg');
                dlg.appendChild(mk('div', 'bm-dlg-title', title));
                const ins = fields.map(function (f) {
                  const r = mk('label', 'bm-row');
                  r.appendChild(mk('span', 'bm-lbl', f.label));
                  const inp = mk('input', 'bm-in');
                  inp.type = 'text';
                  inp.value = f.value || '';
                  inp.setAttribute('autocapitalize', 'off');
                  inp.setAttribute('autocomplete', 'off');
                  inp.spellcheck = false;
                  r.appendChild(inp);
                  dlg.appendChild(r);
                  return inp;
                });
                const btns = mk('div', 'bm-btns');
                const cancel = mk('button', 'bm-btn', 'Cancel');
                cancel.type = 'button';
                const ok = mk('button', 'bm-btn primary', okLabel || 'Save');
                ok.type = 'button';
                btns.appendChild(cancel);
                btns.appendChild(ok);
                dlg.appendChild(btns);
                back.appendChild(dlg);
                function submit() {
                  const vals = ins.map(function (i) { return i.value; });
                  if (onOk(vals) === false) return;
                  back.remove();
                }
                cancel.addEventListener('click', function () { back.remove(); });
                ok.addEventListener('click', submit);
                back.addEventListener('pointerdown', function (e) { if (e.target === back) back.remove(); });
                ins.forEach(function (inp) {
                  inp.addEventListener('keydown', function (e) {
                    if (e.key === 'Enter') { e.preventDefault(); submit(); }
                  });
                });
                document.body.appendChild(back);
                ins[0].focus();
                ins[0].select();
              }
              function bmAddPage(where) {
                bmDialog('Add page', [{ label: 'Name', value: '' }, { label: 'URL', value: '' }], 'Save', function (v) {
                  const u = bmNorm(v[1]);
                  if (!u) return false;
                  const b = { url: u, title: v[0].trim() || hostOf(u) };
                  bmPlace(b, where || BM_BAR);
                  bookmarks.push(b);
                  bmSave();
                });
              }
              function bmAddFolder(where) {
                bmDialog('New folder', [{ label: 'Name', value: 'New folder' }], 'Save', function (v) {
                  const f = { id: bmNewId(), folder: true, title: v[0].trim() || 'New folder' };
                  bmPlace(f, where || BM_BAR);
                  bookmarks.push(f);
                  bmSave();
                });
              }
              function bmEditAny(b) {
                if (bmIsAZ(b)) return;
                                if (!b.folder) { bmEdit(b); return; }
                bmDialog('Rename folder', [{ label: 'Name', value: b.title || '' }], 'Save', function (v) {
                  b.title = v[0].trim() || 'New folder';
                  bmSave();
                });
              }
              // Deleting a folder also deletes what is inside it, like Chrome
              function bmRemove(b) {
                              if (bmIsAZ(b)) return;
                for (let i = bookmarks.length - 1; i >= 0; i--) {
                  const x = bookmarks[i];
                  if (x === b || (b.folder && x && x.p === b.id)) bookmarks.splice(i, 1);
                }
                if (bmClip === b) bmClip = null;
                bmSave();
              }
              function bmPaste(where) {
                const it = bmClip;
                if (!it) return;
                bmClip = null;
                const i = bookmarks.indexOf(it);
                if (i < 0) return;
                bookmarks.splice(i, 1);
                bmPlace(it, where || BM_BAR);
                bookmarks.push(it);
                bmSave();
              }
              // Menu for a bookmark or folder. "where" = the bar / Other bookmarks / folder id new things are added to.
              function bmItemEntries(b, where) {
                              if (bmIsAZ(b)) {
                                return [
                                  ['Add page\u2026', function () { bmAddPage(b.id); }],
                                  ['Paste', function () { bmPaste(b.id); }, { disabled: !bmClip }]
                                ];
                              }
                const en = [];
                if (b.url) {
                  en.push(['Open', function () { bmCloseMgr(); go(b.url); }]);
                  en.push(null);
                }
                en.push([b.folder ? 'Rename\u2026' : 'Edit\u2026', function () { bmEditAny(b); }]);
                en.push(['Cut', function () { bmClip = b; }]);
                en.push(['Paste', function () { bmPaste(where); }, { disabled: !bmClip }]);
                en.push(['Delete', function () { bmRemove(b); }]);
                en.push(null);
                en.push(['Add page\u2026', function () { bmAddPage(where); }]);
                en.push(['Add folder\u2026', function () { bmAddFolder(where); }]);
                if (!bmMgr) {
                  en.push(null);
                  en.push(['Bookmark manager', bmOpenManager]);
                }
                return en;
              }
              // Menu for empty space (bar, manager list)
              function bmAreaEntries(where) {
                const en = [
                  ['Add page\u2026', function () { bmAddPage(where); }],
                  ['Add folder\u2026', function () { bmAddFolder(where); }],
                  null,
                  ['Paste', function () { bmPaste(where); }, { disabled: !bmClip }]
                ];
                if (!bmMgr) {
                  en.push(null);
                  en.push(['Bookmark manager', bmOpenManager]);
                }
                return en;
              }
              function bmCtxMenu(e, item, where) {
                e.preventDefault();
                e.stopPropagation();
                bmCloseBubble(true);
                bmShowMenu(e.clientX, e.clientY, item ? bmItemEntries(item, where) : bmAreaEntries(where), false);
              }
              // Drop-down list of a folder's bookmarks (opens from the bar chip)
              function bmFolderDropdown(anchor, folder) {
                const entries = bookmarks.filter(function (c) {
                  return c && c.url && c.p === folder.id;
                }).map(function (c) {
                  return [c.title || hostOf(c.url), function () { go(c.url); }, {
                    ctx: function (ev) { bmCtxMenu(ev, c, folder.id); }
                  }];
                });
                if (!entries.length) entries.push(['(empty)', function () {}, { disabled: true }]);
                const r = anchor.getBoundingClientRect();
                const m = bmShowMenu(r.left, r.bottom + 2, entries, false);
                m.dataset.for = folder.id;
              }
              function bmBarFolderChip(b) {
                const m = mk('div', 'bb-mark bb-foldmark');
                m.title = b.title || 'New folder';
                m.innerHTML = bmFolderIco();
                m.appendChild(mk('span', 'bb-mark-title', b.title || 'New folder'));
                m.addEventListener('click', function () {
                  // a click that just closed this same dropdown acts as a toggle
                  if (bmClosedFor === b.id && Date.now() - bmClosedAt < 400) { bmClosedFor = ''; return; }
                  bmFolderDropdown(m, b);
                });
                m.addEventListener('contextmenu', function (e) { bmCtxMenu(e, b, BM_BAR); });
                return m;
              }
              // A folder as a row in the manager list: click to open it
              function bmFolderRow(b) {
                const loc = bmParentOf(b) || bmFolderOf(b);
                const row = mk('div', 'bm-item');
                row.tabIndex = 0;
                const ico = mk('span', 'bm-item-ico');
                ico.innerHTML = bmFolderIco();
                row.appendChild(ico);
                const txt = mk('div', 'bm-item-txt');
                txt.appendChild(mk('div', 'bm-item-title', b.title || 'New folder'));
                const n = bookmarks.filter(function (c) { return c && c.p === b.id; }).length;
                txt.appendChild(mk('div', 'bm-item-url', n + (n === 1 ? ' item' : ' items')));
                row.appendChild(txt);
                const dots = mk('button', 'bm-item-more', '\u22EE');
                dots.type = 'button';
                dots.title = 'More actions';
                dots.setAttribute('aria-label', 'More actions');
                row.appendChild(dots);
                function openIt() {
                  bmFolderSel = b.id;
                  bmQuery = '';
                  if (bmMgr) bmMgr.input.value = '';
                  bmRefresh();
                }
                row.addEventListener('click', openIt);
                row.addEventListener('keydown', function (e) {
                  if (e.key === 'Enter') openIt();
                });
                dots.addEventListener('click', function (e) {
                  e.stopPropagation();
                  const r = dots.getBoundingClientRect();
                  bmShowMenu(r.right, r.bottom + 4, bmItemEntries(b, loc), true);
                });
                row.addEventListener('contextmenu', function (e) { bmCtxMenu(e, b, loc); });
                return row;
              }
              // Right-click on empty space of the bookmarks bar (chips handle their own right-click)
              bmBar.addEventListener('contextmenu', function (e) {
                if (e.target.closest && e.target.closest('.bb-mark') && !e.target.closest('.bb-allmarks')) return;
                                bmCtxMenu(e, null, BM_BAR);
                        });
                function hostOf(u) {
        try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return u; }
      }
      function toUrl(raw) {
        const s = String(raw || '').trim();
        if (!s) return '';
        if (/^(https?:|about:)/i.test(s)) return s;
        if (/^localhost(:\d+)?(\/|$)/i.test(s) || /^[^\s\/]+\.[^\s\/]{2,}(\/\S*)?$/.test(s)) return 'https://' + s;
        return 'https://www.google.com/search?q=' + encodeURIComponent(s);
      }
      function curView() { return panes[target].view; }
            function paneUrlOf(k) {
        let u = '';
                try { u = panes[k].view.getAttribute('src') || ''; } catch (e) {}
          return /^about:blank$/i.test(u) || u === HOME_URL ? '' : u;
        }
        function paneUrl() { return paneUrlOf(target); }
        // One way to open a page in a pane: clears stale fallback state and any leftover sandbox.
        function setPaneUrl(p, url) {
          markReady(p);
          var dest = url && !/^about:blank$/i.test(url) ? url : HOME_URL;
          if (isBreakout(dest)) p.view.setAttribute('sandbox', SANDBOX_FLAGS);
          else p.view.removeAttribute('sandbox');
          p.view.src = dest;
        }
      // Workspace tabs: a tab is either one page, or a whole split (its layout + the page in every pane).
      function snapNow() {
        var vis = visibleKeys();
        var pm = {};
        vis.forEach(function (k) {
          pm[k] = { u: paneUrlOf(k), z: state.panes[k].zoom };
        });
        return { l: JSON.parse(JSON.stringify(state.layout)), p: pm, f: vis.indexOf(target) >= 0 ? target : vis[0] };
      }
      // Copies what is on screen into a tab (a split stays a split, a single pane becomes a plain page).
      function capTab(t) {
        if (!t) return;
        var vis = visibleKeys();
        if (vis.length > 1) {
          t.snap = snapNow();
          t.url = t.snap.p[t.snap.f].u;
        } else {
          t.snap = null;
          t.url = paneUrlOf(vis[0]);
        }
      }
      // Opens a page in a pane only when it is not already showing it ('' = the home page).
      function showUrl(k, u) {
        var cur = panes[k].view.getAttribute('src') || '';
        if (u) {
          if (cur !== u) setPaneUrl(panes[k], u);
        } else if (cur !== HOME_URL) {
          setPaneUrl(panes[k], '');
        }
      }
      // Puts a tab on screen: its whole split (or its single page) replaces what the panes show now.
      function applyTab(t) {
        var snap = t && t.snap && t.snap.l ? t.snap : null;
        var old = visibleKeys();
        var lay;
        var want;
        if (snap) {
          lay = JSON.parse(JSON.stringify(snap.l));
          want = leavesOf(lay);
                } else {
          // Single-page tab: reuse the pane that already holds this tab's page (so it is not
          // reloaded), otherwise use a spare pane so the page of the tab we leave keeps running.
          var pick = old.indexOf(target) >= 0 ? target : old[0];
          var wantUrl = (t && t.url) || '';
          var hold = null;
          var spare = null;
          PANE_KEYS.forEach(function (k) {
            if (wantUrl && !hold && paneUrlOf(k) === wantUrl) hold = k;
            if (!spare && old.indexOf(k) < 0 && !paneUrlOf(k)) spare = k;
          });
          want = [paneUrlOf(pick) === wantUrl ? pick : hold || spare || pick];
          lay = leafNode(want[0]);
        }
        if (mgrIsOpen()) closeManager();
        old.forEach(function (k) {
          if (want.indexOf(k) < 0) retirePane(k, true);
        });
        state.layout = lay;
        want.forEach(function (k) {
          var info = snap && snap.p ? snap.p[k] : null;
          if (info && info.z) state.panes[k].zoom = applyZoom(panes[k].view, info.z);
          showUrl(k, snap ? (info && info.u) || '' : (t && t.url) || '');
        });
        renderLayout();
        persist();
        setFocus(snap && snap.f && want.indexOf(snap.f) >= 0 ? snap.f : want[0]);
      }
      function initTabs() {
        var first = { id: ++seq, url: '', snap: null };
        tabs = [first];
        activeId = first.id;
        selSet = {};
        capTab(first);
        showUrl(target, '');
      }
      // Tell the active tab which page the target pane now shows.
      function noteUrl(k, u) {
        if (k !== target) return;
        var cur = activeTab();
        if (cur) cur.url = u;
      }
      // Icon, title and tooltip of a tab (a split shows its pane count and every site in it).
            function tabNamesRead() {
        try { return JSON.parse(localStorage.getItem('split-view:tab-names') || '{}') || {}; } catch (e) { return {}; }
      }
      function tabNameGet(tip) {
        return tip && tip !== 'New Tab' ? tabNamesRead()[tip] || '' : '';
      }
      function tabNameSet(t, tip, name) {
        t.name = name;
        if (!tip || tip === 'New Tab') return;
        var m = tabNamesRead();
        if (name) m[tip] = name;
        else delete m[tip];
        try { localStorage.setItem('split-view:tab-names', JSON.stringify(m)); } catch (e) {}
      }
      function tabInfo(t) {
        var inf = tabInfoBase(t);
        var nm = t.name || tabNameGet(inf.tip);
        if (nm) inf.title = nm;
        return inf;
      }
      function tabInfoBase(t) {
        var urls = [];
        if (t.id === activeId) {
          visibleKeys().forEach(function (k) { urls.push(paneUrlOf(k)); });
        } else if (t.snap && t.snap.l) {
          leavesOf(t.snap.l).forEach(function (k) {
            urls.push((t.snap.p && t.snap.p[k] && t.snap.p[k].u) || '');
          });
        } else {
          urls.push(t.url || '');
        }
        if (urls.length < 2) {
          var one = urls[0] || '';
          return {
            ico: one ? (hostOf(one).replace(/^www\./, '').charAt(0) || '?').toUpperCase() : '',
            title: one ? hostOf(one) : 'New Tab',
            blank: !one,
            tip: one || 'New Tab'
          };
        }
        var names = urls.map(function (x) { return x ? hostOf(x).replace(/^www\./, '') : 'blank'; });
        return {
          ico: String(urls.length),
          title: names.join(' + '),
          blank: false,
          tip: urls.map(function (x) { return x || 'blank'; }).join('\n')
        };
      }

      // ── Session: remembers every tab (single pages AND whole splits) and the page in each pane ──
      var LS_SESS = 'split-view:session:v1';
      var sessMute = true;      // true until the first restore is done, and while a restore runs
      var sessTouched = false;  // you changed something before the online copy arrived
      var sessSig = '';
      var sessTimer = 0;
      var sessTs = 0;
      function sessClean(u) {
        var s = String(u || '');
        return /^https?:\/\//i.test(s) ? s : '';
      }
      function sessData() {
        capTab(activeTab());
        var idx = 0;
        var list = tabs.map(function (t, i) {
          if (t.id === activeId) idx = i;
          if (t.snap && t.snap.l) return { s: { l: t.snap.l, p: t.snap.p, f: t.snap.f } };
          return { u: t.url || '' };
        });
        return { v: 1, a: idx, t: list };
      }
      function sessSaveNow() {
        sessTimer = 0;
        if (sessMute) return;
        var d = sessData();
        sessSig = JSON.stringify(d);
        d.ts = Date.now();
        sessTs = d.ts;
        try { localStorage.setItem(LS_SESS, JSON.stringify(d)); } catch (e) {}
        var S = window.SplitSync;
        if (S && S.saveSession) S.saveSession(d);
      }
      // Called after every tab / pane / layout change; saves only when something really changed.
      function sessNote() {
        if (sessMute) return;
        var sig = JSON.stringify(sessData());
        if (sig === sessSig) return;
        sessSig = sig;
        sessTouched = true;
        clearTimeout(sessTimer);
        sessTimer = setTimeout(sessSaveNow, 1500);
      }
      sessPing = sessNote;
      function sessFlush() {
        if (document.hidden && sessTimer) {
          clearTimeout(sessTimer);
          sessSaveNow();
        }
      }
      document.addEventListener('visibilitychange', sessFlush);
      window.addEventListener('pagehide', function () {
        if (sessTimer) {
          clearTimeout(sessTimer);
          sessSaveNow();
        }
      });
      // Rebuilds the tabs from a saved session and shows the active one.
      function sessApply(d) {
        var out = [];
        toArray(d && d.t).forEach(function (x) {
          if (!x || typeof x !== 'object') return;
          var t = { id: ++seq, url: sessClean(x.u), snap: null };
          var s = x.s;
          if (s && typeof s === 'object') {
            var lay = cleanLayout(s.l, {});
            if (lay) lay = simplify(lay);
            if (lay && !isLeaf(lay)) {
              var pm = {};
              var keys = leavesOf(lay);
              keys.forEach(function (k) {
                var pp = s.p && s.p[k];
                pm[k] = { u: sessClean(pp && pp.u), z: numIn(pp && pp.z, ZOOM_MIN, ZOOM_MAX, 1) };
              });
              var fk = typeof s.f === 'string' && pm[s.f] ? s.f : keys[0];
              t.snap = { l: lay, p: pm, f: fk };
              t.url = pm[fk].u;
            }
          }
          out.push(t);
        });
        if (!out.length) return false;
        var ai = Math.floor(Number(d.a));
        if (!(ai >= 0 && ai < out.length)) ai = 0;
        var was = sessMute;
        sessMute = true;
        try {
          tabs = out;
          activeId = out[ai].id;
          selSet = {};
          applyTab(out[ai]);
          navUrl.value = paneUrl();
          render();
        } catch (e) {
          devLog('ERROR', 'session restore failed: ' + (e && e.message ? e.message : e));
        }
        sessMute = was;
        return true;
      }
      function sessBoot() {
        function go() {
          var local = null;
          try { local = JSON.parse(localStorage.getItem(LS_SESS) || 'null'); } catch (e) { local = null; }
          if (local && typeof local === 'object' && sessApply(local)) sessTs = Number(local.ts) || 0;
          sessSig = JSON.stringify(sessData());
          sessTouched = false;
          sessMute = false;
          var S = window.SplitSync;
          if (!S || !S.loadSession) return;
          S.loadSession(5000).then(function (remote) {
            if (remote === undefined) return;
            var rts = remote && typeof remote === 'object' ? Number(remote.ts) || 0 : 0;
            if (rts > sessTs) {
              if (sessTouched) return;
              if (sessApply(remote)) {
                sessTs = rts;
                var d2 = sessData();
                sessSig = JSON.stringify(d2);
                d2.ts = rts;
                try { localStorage.setItem(LS_SESS, JSON.stringify(d2)); } catch (e) {}
              }
              return;
            }
            if (rts < sessTs && local && !sessTouched) S.saveSession(local);
          });
        }
        installFrameRule().then(go, go);
      }
      var selSet = {};
            var LS_GRP = 'bb:tabGroups';
                        function loadGroups() {
              try {
                var a = JSON.parse(localStorage.getItem(LS_GRP) || '[]');
                return Array.isArray(a) ? a : [];
              } catch (e) {
                return [];
              }
            }
            var groups = loadGroups();
            // RULE: groups you add are the ONLY thing synced to Firebase from the tab bar.
            var LS_GRP_DIRTY = 'bb:tabGroups:dirty';
            function pushGroups() {
              var S = window.SplitSync;
              if (!S || !S.saveGroups) return;
              try { localStorage.setItem(LS_GRP_DIRTY, '1'); } catch (e) {}
              S.saveGroups({ v: 1, ts: Date.now(), groups: groups }).then(function (ok) {
                if (ok) {
                  try { localStorage.removeItem(LS_GRP_DIRTY); } catch (e) {}
                }
              });
            }
            function pullGroups() {
              var S = window.SplitSync;
              if (!S || !S.loadGroups) return;
              S.loadGroups(6000).then(function (remote) {
                if (remote === undefined) return;
                var pending = false;
                try { pending = localStorage.getItem(LS_GRP_DIRTY) === '1'; } catch (e) {}
                if (pending || remote === null) {
                  if (groups.length) pushGroups();
                  return;
                }
                var list = remote.groups;
                if (list && !Array.isArray(list)) {
                  list = Object.keys(list).map(function (k) { return list[k]; });
                }
                groups = (list || []).filter(function (g) {
                  return g && Array.isArray(g.urls) && g.urls.length;
                });
                try { localStorage.setItem(LS_GRP, JSON.stringify(groups)); } catch (e) {}
                render();
              });
            }
            function saveGroups() {
              try {
                localStorage.setItem(LS_GRP, JSON.stringify(groups));
              } catch (e) {}
                            // LOCAL ONLY: groups stay on this device, nothing goes to Firebase.
              }
            function selCount() {
              var n = 0;
              var k;
              for (k in selSet) {
                if (selSet[k]) n++;
              }
              return n;
            }
            function clearSel() {
              selSet = {};
              render();
            }
                        function toggleSel(id) {
              var tg = tabs.find(function (x) { return x.id === id; });
              if (id === activeId || visibleKeys().length > 1 || (tg && tg.snap)) return;
              selSet[activeId] = true;
              if (selSet[id]) delete selSet[id];
              else selSet[id] = true;
              if (selCount() < 2) selSet = {};
              render();
            }
            function selectedPlan() {
              var act = activeTab();
              var urls = [];
              var keep = false;
              if (act && act.url) {
                urls.push(act.url);
                keep = true;
              }
              tabs.forEach(function (tb) {
                if (selSet[tb.id] && tb.url && (!act || tb.id !== act.id)) urls.push(tb.url);
              });
              return { urls: urls, keepFirst: keep };
            }
            function tileUrls(urls, reuse, keepFirst) {
              var origin = target;
              var slots = [origin];
              if (reuse) {
                visibleKeys().forEach(function (vk) {
                  if (vk !== origin) slots.push(vk);
                });
              }
              var ref = origin;
              var key = origin;
              var before = null;
              var np = null;
              var done = 0;
              var i = 0;
                            var added = 0;
              for (i = 0; i < urls.length; i++) {
                if (i < slots.length) {
                  key = slots[i];
                  if (!(i === 0 && keepFirst)) {
                    setPaneUrl(panes[key], urls[i]);
                    noteUrl(key, urls[i]);
                  }
                } else {
                  before = visibleKeys();
                  np = addPane(ref, true);
                  if (!np) break;
                  key = visibleKeys().filter(function (nk) {
                    return before.indexOf(nk) < 0;
                  })[0];
                  if (!key) break;
                  setPaneUrl(np, urls[i]);
                  noteUrl(key, urls[i]);
                  added++;
                }
                ref = key;
                done++;
              }
              // new panes get an even layout instead of ever-smaller halves
              if (added > 0) {
                var cnt = visibleKeys().length;
                state.layout = presetLayout(cnt >= 4 ? 'grid' : 'cols', visibleKeys());
                renderLayout();
                persist();
              }
              setFocus(origin);
              var at0 = activeTab();
              if (at0 && document.activeElement !== navUrl) navUrl.value = at0.url || '';
              render();
              return done;
            }
            function splitSelected() {
              var plan = selectedPlan();
              if (plan.urls.length < 2) {
                showToast('Ctrl+click 2 or more tabs that have a page open');
                return;
              }
                            var moving = {};
              tabs.forEach(function (tb) {
                if (selSet[tb.id] && tb.id !== activeId) moving[tb.id] = true;
              });
              var n = tileUrls(plan.urls, false, plan.keepFirst);
              if (n < plan.urls.length) showToast('Only ' + n + ' panes fit');
              else tabs = tabs.filter(function (tb) { return !moving[tb.id]; });
              selSet = {};
              render();
            }
            function groupSelected() {
              var plan = selectedPlan();
              if (plan.urls.length < 2) {
                showToast('Ctrl+click 2 or more tabs that have a page open');
                return;
              }
                      var gid = Date.now();
                            // Naming happens here, when the group is added. Cancel = no group; empty = default name.
              var gname = window.prompt('Name this group:', 'Group ' + (groups.length + 1));
              if (gname === null) return;
              gname = gname.trim().slice(0, 40) || 'Group ' + (groups.length + 1);
              groups.push({ id: gid, name: gname, urls: plan.urls.slice() });
              saveGroups();
                            splitSelected();
            }
                        function openGroup(g) {
              if (visibleKeys().length > 1) newTab();
              var n = tileUrls(g.urls, true, false);
              if (n < g.urls.length) showToast('Only ' + n + ' panes fit');
            }
            // ════════ Split button (before the puzzle icon): pick how open tabs / panes get tiled ════════
                        var spOrient = readLS('split-view:split-orient', 'v') === 'h' ? 'h' : 'v';
                        var spPop = null;

                        // Every way to cut n panes into consecutive groups, e.g. 4 -> [2,2] [1,3] [1,1,2] [1,1,1,1] ...
                        function spCompositions(n) {
                          var out = [];
                          (function rec(left, cur) {
                            if (!left) { out.push(cur.slice()); return; }
                            for (var i = 1; i <= left; i++) { cur.push(i); rec(left - i, cur); cur.pop(); }
                          })(n, []);
                          return out;
                        }
                        function spAllOnes(c) {
                          return c.every(function (x) { return x === 1; });
                        }
                        function spOptions(n) {
                          var all = spCompositions(n).filter(function (c) {
                            if (c.length < 2) return false;
                            return c.length <= 3 || spAllOnes(c);
                          });
                          function score(c) {
                            var m = n / c.length;
                            var v = 0;
                            c.forEach(function (x) { v += (x - m) * (x - m); });
                            return v;
                          }
                          all.sort(function (a, b) {
                            var ao = spAllOnes(a) ? 0 : 1;
                            var bo = spAllOnes(b) ? 0 : 1;
                            if (ao !== bo) return ao - bo;
                            var d = score(a) - score(b);
                            if (d) return d;
                            return a.join(',') < b.join(',') ? -1 : 1;
                          });
                          return all;
                        }
                        // 'v' = vertical dividers (groups side by side, panes inside a group stacked)
                        // 'h' = horizontal dividers (groups stacked, panes inside a group side by side)
                        function spBuild(comp, keys, orient) {
                          var inner = orient === 'v' ? 'c' : 'r';
                          var outer = orient === 'v' ? 'r' : 'c';
                          var i = 0;
                          var groups = comp.map(function (cnt) {
                            var leaves = [];
                            for (var j = 0; j < cnt; j++) leaves.push(leafNode(keys[i++]));
                            return leaves.length === 1 ? leaves[0] : makeSplit(inner, leaves);
                          });
                          return makeSplit(outer, groups);
                        }
                        function spPreview(node) {
                          var el = document.createElement('div');
                          el.style.flex = '1 1 0';
                          el.style.minWidth = '0';
                          el.style.minHeight = '0';
                          if (isLeaf(node)) {
                            el.className = 'sp-leaf';
                            el.textContent = String(Number(node.p) + 1);
                            return el;
                          }
                          el.style.display = 'flex';
                          el.style.gap = '2px';
                          el.style.flexDirection = node.d === 'r' ? 'row' : 'column';
                          node.k.forEach(function (c) { el.appendChild(spPreview(c)); });
                          return el;
                        }
                        // What can be tiled right now: panes already open + the other tabs of this tab bar (blank ones too)
                        function spPlan() {
                          var vis = visibleKeys();
                          var act = activeTab();
                          var items = tabs.filter(function (t) { return !t.g || t.id === activeId; });
                                                    var rest = items.filter(function (t) { return (!act || t.id !== act.id) && !t.snap; });
                          var room = Math.max(0, MAX_PANES - vis.length);
                          var extra = rest.slice(0, room);
                          return { vis: vis, extra: extra, total: vis.length + extra.length, cut: rest.length > extra.length };
                        }
                        function spApply(comp, orient) {
                          var plan = spPlan();
                          var vis0 = visibleKeys();
                          var origin = vis0.indexOf(target) >= 0 ? target : vis0[0];
                          var order = leavesOf(state.layout).slice();
                          var ref = origin;
                          var moved = {};
                          plan.extra.forEach(function (tb) {
                            var before = visibleKeys();
                            var np = addPane(ref, true);
                            if (!np) return;
                            var key = visibleKeys().filter(function (nk) { return before.indexOf(nk) < 0; })[0];
                            if (!key) return;
                            if (tb.url) {
                              setPaneUrl(np, tb.url);
                              noteUrl(key, tb.url);
                            }
                            moved[tb.id] = true;
                            order.push(key);
                            ref = key;
                          });
                          var vis = visibleKeys();
                          var keys = order.filter(function (k) { return vis.indexOf(k) >= 0; });
                          vis.forEach(function (k) { if (keys.indexOf(k) < 0) keys.push(k); });
                          var sum = comp.reduce(function (a, b) { return a + b; }, 0);
                          state.layout = keys.length === sum
                            ? spBuild(comp, keys, orient)
                            : presetLayout(orient === 'v' ? 'cols' : 'rows', keys);
                          renderLayout();
                          persist();
                          setFocus(origin);
                          tabs = tabs.filter(function (tb) { return !moved[tb.id]; });
                          selSet = {};
                          var at0 = activeTab();
                          if (at0 && document.activeElement !== navUrl) navUrl.value = at0.url || '';
                          render();
                          showToast('Split into ' + keys.length + ' panes');
                        }
                        function spClose() {
                          if (spPop) {
                            spPop.remove();
                            spPop = null;
                          }
                        }
                        function spOpen(btn) {
                          if (spPop) { spClose(); return; }
                          var plan = spPlan();
                          if (plan.total < 2) {
                            showToast('Open 2 or more tabs first, then tap Split');
                            return;
                          }
                          if (plan.cut) showToast('Only ' + MAX_PANES + ' panes fit');
                          var pop = mk('div', 'sp-pop');
                          pop.appendChild(mk('div', 'sp-title', 'Split ' + plan.total + ' panes'));
                          pop.appendChild(mk('div', 'sp-sub', plan.vis.length + ' open now' + (plan.extra.length ? ' + ' + plan.extra.length + ' from your tabs' : '')));
                          var seg = mk('div', 'sp-seg');
                          var bv = mk('button', '', 'Vertical');
                          bv.type = 'button';
                          bv.title = 'Vertical dividers: panes side by side';
                          var bh = mk('button', '', 'Horizontal');
                          bh.type = 'button';
                          bh.title = 'Horizontal dividers: panes stacked';
                          seg.appendChild(bv);
                          seg.appendChild(bh);
                          pop.appendChild(seg);
                          var grid = mk('div', 'sp-grid');
                          pop.appendChild(grid);
                          pop.appendChild(mk('div', 'sp-hint', 'Vertical = side by side \u2022 Horizontal = stacked'));
                          function paint() {
                            bv.className = spOrient === 'v' ? 'on' : '';
                            bh.className = spOrient === 'h' ? 'on' : '';
                            grid.textContent = '';
                            spOptions(plan.total).forEach(function (comp) {
                              var o = mk('button', 'sp-opt');
                              o.type = 'button';
                              o.title = comp.join(' + ');
                              var keys = [];
                              for (var i = 0; i < plan.total; i++) keys.push(String(i));
                              o.appendChild(spPreview(spBuild(comp, keys, spOrient)));
                              o.addEventListener('click', function (e) {
                                e.stopPropagation();
                                spClose();
                                spApply(comp, spOrient);
                              });
                              grid.appendChild(o);
                            });
                          }
                          bv.addEventListener('click', function () { spOrient = 'v'; writeLS('split-view:split-orient', 'v'); paint(); });
                          bh.addEventListener('click', function () { spOrient = 'h'; writeLS('split-view:split-orient', 'h'); paint(); });
                          paint();
                          document.body.appendChild(pop);
                          var r = btn.getBoundingClientRect();
                          var w = pop.offsetWidth;
                          pop.style.top = (r.bottom + 6) + 'px';
                          pop.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w)) + 'px';
                          spPop = pop;
                        }
                        (function spInit() {
                          if (!document.getElementById('sp-style')) {
                            var st = document.createElement('style');
                            st.id = 'sp-style';
                            st.textContent =
                              '.sp-pop{position:fixed;z-index:2147483150;width:280px;max-width:calc(100vw - 16px);max-height:calc(100vh - 80px);overflow:auto;box-sizing:border-box;padding:12px;background:#000432;color:#fff;border:1px solid rgba(255,255,255,0.4);border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,0.45);font:13px "Segoe UI",system-ui,sans-serif;}' +
                              '.sp-title{font-weight:600;font-size:14px;}' +
                              '.sp-sub{font-size:12px;opacity:0.75;margin:2px 0 10px;}' +
                              '.sp-seg{display:flex;gap:6px;margin-bottom:10px;}' +
                              '.sp-seg button{flex:1 1 0;height:30px;border:1px solid rgba(255,255,255,0.4);border-radius:6px;background:transparent;color:#fff;cursor:pointer;font:inherit;}' +
                              '.sp-seg button.on{background:#fff;color:#000432;font-weight:600;}' +
                              '.sp-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;}' +
                              '.sp-opt{display:flex;height:64px;padding:4px;box-sizing:border-box;border:1px solid rgba(255,255,255,0.4);border-radius:6px;background:rgba(255,255,255,0.06);cursor:pointer;}' +
                              '.sp-opt:hover{background:rgba(255,255,255,0.2);border-color:#fff;}' +
                              '.sp-leaf{display:flex;align-items:center;justify-content:center;background:#fff;color:#000432;font:600 11px "Segoe UI",system-ui,sans-serif;border-radius:2px;}' +
                              '.sp-hint{margin-top:10px;font-size:11px;opacity:0.65;}';
                            document.head.appendChild(st);
                          }
                          var cxEl = document.getElementById('cxBtn');
                          if (!cxEl || !cxEl.parentNode || document.getElementById('splitBtn')) return;
                          var sb = document.createElement('button');
                          sb.className = 'cx-btn';
                          sb.id = 'splitBtn';
                          sb.type = 'button';
                          sb.title = 'Split tabs into panes';
                          sb.setAttribute('aria-label', 'Split tabs into panes');
                          sb.innerHTML = '<svg viewBox="0 0 16 16" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="display:block"><rect x="2" y="2.5" width="12" height="11" rx="1.5"/><path d="M8 2.5v11M8 8h6"/></svg>';
                                                    cxEl.parentNode.insertBefore(sb, cxEl);
                          var fsb = document.querySelector('.fs-btn');
                          if (fsb) {
                            fsb.classList.add('cx-btn');
                            fsb.style.fontSize = '20px';
                            fsb.style.opacity = '1';
                            cxEl.parentNode.insertBefore(fsb, cxEl);
                          }
                          sb.addEventListener('click', function (e) {
                            e.stopPropagation();
                            spOpen(sb);
                          });
                          document.addEventListener('pointerdown', function (e) {
                            if (!spPop) return;
                            if (spPop.contains(e.target) || sb.contains(e.target)) return;
                            spClose();
                          }, true);
                          document.addEventListener('keydown', function (e) {
                            if (e.key === 'Escape' && spPop) spClose();
                          });
                          window.addEventListener('message', function (e) {
                            if (e.data && e.data.splitViewTap && spPop) spClose();
                          });
                        })();

                        function selBtn(label, tip, fn) {
              var b = mk('button', 'bb-selbtn', label);
              b.type = 'button';
              b.title = tip;
              b.addEventListener('click', function (e) {
                e.stopPropagation();
                fn();
              });
              return b;
            }
            function renderExtras() {
              groups.forEach(function (g, gi) {
                if (!g || !Array.isArray(g.urls)) return;
                var chip = mk('div', 'bb-group');
                                chip.title = 'Open group: ' + g.urls.map(function (u) { return hostOf(u); }).join(' + ');
                                // Name only, no count and no rename button. The name is chosen when the group is added.
                chip.appendChild(mk('span', 'bb-group-title', '\u25A6 ' + g.name));
                var gx = mk('button', 'bb-tab-x', '\u00d7');
                gx.type = 'button';
                gx.setAttribute('aria-label', 'Delete group');
                gx.addEventListener('click', function (e) {
                  e.stopPropagation();
                              var gone = groups.splice(gi, 1)[0];
                  tabs.forEach(function (tb) {
                    if (gone && tb.g === gone.id) delete tb.g;
                  });
                  saveGroups();
                  render();
                });
                chip.appendChild(gx);
                chip.addEventListener('click', function () { openGroup(g); });
                tabBar.appendChild(chip);
              });
              if (selCount() >= 2) {
                tabBar.appendChild(selBtn('Split', 'Split the selected tabs into panes', splitSelected));
                tabBar.appendChild(selBtn('Group', 'Save the selected tabs as a group and split them', groupSelected));
                tabBar.appendChild(selBtn('\u00d7', 'Clear selection', clearSel));
              }
            }
            function activeTab() {
        return tabs.find(function (t) { return t.id === activeId; });
      }
      function isBookmarked(u) {
        return !!u && bookmarks.some(function (b) { return b.url === u; });
      }

            // Drag a tab sideways to reorder it, like Chrome. With a mouse, click and drag.
      // On touch, hold the tab for a moment, then drag. Tabs inside a group stay where they are.
      function attachTabDrag(tab, t) {
        tab.setAttribute('data-tid', String(t.id));
        var st = null;
        var holdTimer = 0;
        function begin() {
          if (!st || st.on) return;
          st.on = true;
          try { tab.setPointerCapture(st.id); } catch (e) {}
          tab.style.position = 'relative';
          tab.style.zIndex = '20';
          tab.style.transition = 'none';
          tab.style.opacity = '0.85';
          tab.style.cursor = 'grabbing';
          tab.style.userSelect = 'none';
        }
        function moveTo(x) {
          var others = Array.prototype.filter.call(tabBar.querySelectorAll('.bb-tab'), function (el) { return el !== tab; });
          var center = x - st.grab + tab.offsetWidth / 2;
          var before = null;
          for (var i = 0; i < others.length; i++) {
            var r = others[i].getBoundingClientRect();
            if (center < r.left + r.width / 2) { before = others[i]; break; }
          }
          if (before) {
            if (tab.nextSibling !== before) tabBar.insertBefore(tab, before);
          } else if (others.length) {
            var last = others[others.length - 1];
            if (tab.previousSibling !== last) tabBar.insertBefore(tab, last.nextSibling);
          }
          tab.style.transform = '';
          var left = tab.getBoundingClientRect().left;
          tab.style.transform = 'translateX(' + (x - st.grab - left) + 'px)';
        }
        function finish() {
          clearTimeout(holdTimer);
          var s = st;
          st = null;
          if (!s || !s.on) return;
          try { tab.releasePointerCapture(s.id); } catch (e) {}
          tab._dragAt = Date.now();
          var order = Array.prototype.map.call(tabBar.querySelectorAll('.bb-tab'), function (el) { return el.getAttribute('data-tid'); });
          var byId = {};
          tabs.forEach(function (x) { byId[String(x.id)] = x; });
          var sorted = order.map(function (i) { return byId[i]; }).filter(Boolean);
          var n = 0;
          tabs = tabs.map(function (x) { return x.g ? x : (sorted[n++] || x); });
          render();
        }
        tab.addEventListener('pointerdown', function (e) {
          if (e.button !== 0 || e.ctrlKey || e.metaKey) return;
          if (e.target && e.target.closest && e.target.closest('.bb-tab-x')) return;
          var r = tab.getBoundingClientRect();
          st = { id: e.pointerId, x0: e.clientX, grab: e.clientX - r.left, on: false, touch: e.pointerType !== 'mouse' };
          clearTimeout(holdTimer);
          if (st.touch) holdTimer = setTimeout(begin, 250);
        });
        tab.addEventListener('pointermove', function (e) {
          if (!st || e.pointerId !== st.id) return;
          if (!st.on) {
            var d = Math.abs(e.clientX - st.x0);
            if (st.touch) {
              if (d > 8) { clearTimeout(holdTimer); st = null; }
              return;
            }
            if (d <= 5) return;
            begin();
          }
          moveTo(e.clientX);
          e.preventDefault();
        });
        tab.addEventListener('touchmove', function (e) {
          if (st && st.on && e.cancelable) e.preventDefault();
        }, { passive: false });
        tab.addEventListener('pointerup', finish);
        tab.addEventListener('pointercancel', finish);
        // The click that follows a drag must not activate the tab.
        tab.addEventListener('click', function (e) {
          if (tab._dragAt && Date.now() - tab._dragAt < 300) {
            e.stopImmediatePropagation();
            e.preventDefault();
          }
        }, true);
      }

      // ── Fixed 0-9 / A-Z folders: always exist, can't be renamed, cut or deleted ──
            function bmIsAZ(b) {
              return !!(b && b.folder && typeof b.id === 'string' && /^az_[0-9A-Z]$/.test(b.id));
            }
            function bmEnsureAZ() {
              '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').forEach(function (ch) {
                const id = 'az_' + ch;
                const ex = bookmarks.find(function (x) { return x && x.folder && x.id === id; });
                if (ex) { ex.title = ch; ex.f = BM_BAR; delete ex.p; }
                else bookmarks.push({ id: id, folder: true, title: ch, f: BM_BAR });
              });
            }
                        function render() {
                                sessNote();
                                tabBar.textContent = '';
                      tabs.forEach(function (t) {
                                    // Every tab shows, blank ones too, so + always gives a visible new tab.
                                if (t.g && t.id !== activeId) return;
                var tab = mk('div', 'bb-tab' + (t.id === activeId ? ' active' : '') + (selSet[t.id] ? ' sel' : ''));
                tab.setAttribute('role', 'tab');
                                var ti = tabInfo(t);
                tab.title = ti.tip;
                tab.appendChild(mk('span', 'bb-tab-ico' + (ti.blank ? ' blank' : ''), ti.ico));
                tab.appendChild(mk('span', 'bb-tab-title', ti.title));
          const x = mk('button', 'bb-tab-x', '\u00d7');
          x.type = 'button';
          x.setAttribute('aria-label', 'Close tab');
                    x.addEventListener('click', function (e) { e.stopPropagation(); closeTab(t.id); });
          tab.appendChild(x);
          const renameTab = function (e) {
            if (e.target && e.target.closest && e.target.closest('.bb-tab-x')) return;
            e.preventDefault();
            e.stopPropagation();
            const inf = tabInfoBase(t);
            const cur = t.name || tabNameGet(inf.tip) || inf.title;
            let nv = null;
            try {
              nv = window.prompt('Rename tab (leave empty to reset):', cur);
            } catch (err) {}
            if (nv === null) return;
            tabNameSet(t, inf.tip, nv.trim());
            render();
          };
          tab.addEventListener('dblclick', renameTab);
          tab.addEventListener('contextmenu', renameTab);
          tab.addEventListener('click', function (e) {
                      if (e.ctrlKey || e.metaKey) {
                        toggleSel(t.id);
                        return;
                      }
                      activate(t.id);
                    });
                    attachTabDrag(tab, t);
          tabBar.appendChild(tab);
        });
        renderExtras();
                var plus = mk('button', 'bb-tab-new', '+');
        plus.type = 'button';
        plus.title = 'New tab';
        plus.setAttribute('aria-label', 'New tab');
        plus.addEventListener('click', newTab);
        tabBar.appendChild(plus);

                const t = activeTab();
        const on = isBookmarked(t && t.url);
        // Chrome-style bookmark star: always visible in the address bar, outlined when off, filled blue when on
        navStar.innerHTML = on
          ? '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" style="display:block"><path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.62L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>'
          : '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" style="display:block"><path d="M22 9.24l-7.19-.62L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21 12 17.27 18.18 21l-1.63-7.03L22 9.24zM12 15.4l-3.76 2.27 1-4.28-3.32-2.88 4.38-.38L12 6.1l1.71 4.04 4.38.38-3.32 2.88 1 4.28L12 15.4z"/></svg>';
        navStar.style.color = on ? '#0b57d0' : '';
        navStar.title = on ? 'Remove bookmark' : 'Bookmark this page';
        navStar.style.display = '';

                bmBar.textContent = '';
        // The bookmark bar shows ONLY the 36 fixed folders: 0 1 2 ... 9 A B ... Z
        bmEnsureAZ();
        bmBar.style.display = 'none';
        bmBar.style.overflowX = 'hidden';
                bmBar.style.scrollbarWidth = 'none';
                '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').forEach(function (ch) {
                  const f = bookmarks.find(function (x) { return x && x.folder && x.id === 'az_' + ch; });
                  if (!f) return;
                  const n = bookmarks.filter(function (c) { return c && c.url && c.p === f.id; }).length;
                  const chip = bmBarFolderChip(f);
                  chip.innerHTML = '';
                  chip.appendChild(mk('span', 'bb-mark-title', ch));
                  chip.title = ch + ' \u2022 ' + n + (n === 1 ? ' bookmark' : ' bookmarks');
                                    chip.style.flex = '1 1 0';
                  chip.style.minWidth = '0';
                  chip.style.justifyContent = 'center';
                  chip.style.fontWeight = '600';
                  chip.style.opacity = n ? '1' : '0.6';
                  bmBar.appendChild(chip);
                });
        if (!bookmarks.length) {
          bmBar.appendChild(mk('span', 'bb-hint', 'Tap \u2606 to bookmark a page'));
        }
                bookmarks.forEach(function (b, i) {
                    return; // old bar items are no longer drawn on the bar (they stay in the manager)
          if (b.folder) { bmBar.appendChild(bmBarFolderChip(b)); return; }
          if (!b.url) return;
          const m = mk('div', 'bb-mark');
          m.title = b.url;
          m.addEventListener('contextmenu', function (e) { bmCtxMenu(e, b, BM_BAR); });
          m.appendChild(mk('span', 'bb-mark-title', b.title || hostOf(b.url)));
          const x = mk('button', 'bb-tab-x bb-mark-x', '\u00d7');
          x.type = 'button';
          x.setAttribute('aria-label', 'Remove bookmark');
          x.addEventListener('click', function (e) {
            e.stopPropagation();
                        bookmarks.splice(i, 1);
            bmSave();
          });
          m.appendChild(x);
                    m.addEventListener('click', function () { go(b.url); });
              bmBar.appendChild(m);
            });
            // Chrome's "All Bookmarks" entry at the end of the bar opens the bookmark manager
            const allMarks = mk('div', 'bb-mark bb-allmarks');
            allMarks.title = 'Bookmark manager (Ctrl+Shift+O)';
            allMarks.innerHTML = bmFolderIco() + '<span class="bb-mark-title">All Bookmarks</span>';
            allMarks.addEventListener('click', function () { bmOpenManager(); });
            // "All Bookmarks" chip removed from the bar (manager: Ctrl+Shift+O or right-click menu)
          }

      function go(raw) {
        const u = toUrl(raw);
        const t = activeTab();
        if (!u || !t) return;
                siteHistory.record(u);
                t.url = u;
        setPaneUrl(panes[target], u);
        navUrl.value = u;
        render();
      }
            function activate(id) {
        var next = tabs.find(function (x) { return x.id === id; });
        selSet = {};
        if (!next) return;
        if (id !== activeId) {
          capTab(activeTab());
          activeId = id;
          applyTab(next);
        }
        navUrl.value = paneUrl();
        render();
      }
                        function newTab() {
                var t = { id: ++seq, url: '' };
                var gi = tabs.length;
                while (gi--) {
          if (tabs[gi].g) tabs.splice(gi, 1);
        }
        tabs.push(t);
        activate(t.id);
        try { navUrl.focus(); } catch (e) {}
      }
      function closeTab(id) {
        const i = tabs.findIndex(function (t) { return t.id === id; });
        if (i < 0) return;
        tabs.splice(i, 1);
                selSet = {};
        if (!tabs.length) tabs.push({ id: ++seq, url: '' });
                if (activeId === id) activate(tabs[Math.max(0, i - 1)].id);
          else render();
          purgeHiddenPanes();
        }
        // Stops background pages that no open tab owns any more (e.g. after a tab is closed).
        function purgeHiddenPanes() {
          var vis = visibleKeys();
          PANE_KEYS.forEach(function (k) {
            if (vis.indexOf(k) >= 0) return;
            var u = paneUrlOf(k);
            if (!u) return;
            var used = tabs.some(function (t) {
              if (t.url === u) return true;
              return !!(t.snap && t.snap.p && Object.keys(t.snap.p).some(function (pk) {
                return t.snap.p[pk] && t.snap.p[pk].u === u;
              }));
            });
            if (!used) {
              try { panes[k].view.src = 'about:blank'; } catch (e) {}
            }
          });
        }
      function syncFromPane() {
        const t = activeTab();
        const u = paneUrl();
        if (t) t.url = u;
        if (document.activeElement !== navUrl) navUrl.value = u;
        render();
      }

      navUrl.addEventListener('focus', function () { try { navUrl.select(); } catch (e) {} });
      navUrl.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          goTyped();
          navUrl.blur();
          e.preventDefault();
        } else if (e.key === 'Escape') {
          navUrl.value = (activeTab() && activeTab().url) || '';
          navUrl.blur();
        }
      });
      function paneGo(dir) {
              try {
                curView().contentWindow.postMessage({ splitViewNav: dir }, '*');
              } catch (e) {}
            }
                                    var navBackBtn = $('navBack');
                        var navFwdBtn = $('navFwd');
                        if (navBackBtn) navBackBtn.addEventListener('click', function () { paneGo('back'); });
                        if (navFwdBtn) navFwdBtn.addEventListener('click', function () { paneGo('forward'); });
                        var paneDlBtn = $('paneDlBtn');
                        if (paneDlBtn) paneDlBtn.addEventListener('click', function () { setPaneUrl('chrome://downloads/'); });
                        navReload.addEventListener('click', function () {
              const u = paneUrl();
              if (u) curView().src = u;
            });
            if (navDownloads) navDownloads.addEventListener('click', function () {
              chrome.tabs.create({ url: 'chrome://downloads/' });
            });
            navPane.addEventListener('click', function () {
        const vis = visibleKeys();
        setFocus(vis[(vis.indexOf(target) + 1) % vis.length]);
      });

      // Keep the address bar / tab in step with whatever the target pane loads
      // (site grid, restored state, links inside the page).
          PANE_ORDER.forEach(function (k) {
        const v = panes[k] && panes[k].view;
        if (v) v.addEventListener('load', function () {
                                                                        try { if (v.getAttribute('src') !== HOME_URL) siteHistory.record(v.getAttribute('src')); } catch (e) {}
                                    if (k === target) syncFromPane();
                  else noteUrl(k, paneUrlOf(k));
                });
      });

      // Tapping inside a pane (or on its title strip) makes the bars follow that pane.
            focusListeners.push(function (k) {
                target = k;
          navPane.textContent = paneTag(k);
          navPane.title = 'Target pane: ' + panes[k].name;
          syncFromPane();
        });

        // Double tap / double click on a blank pane: switch the start page to the next one.
                window.addEventListener('message', function (e) {
                  const d = e.data;
                  if (!d || typeof d !== 'object' || d.splitViewHomeNext !== true) return;
                  const now = Date.now();
                  if (window.__homeNextAt && now - window.__homeNextAt < 700) return;
                  for (let i = 0; i < PANE_KEYS.length; i++) {
                    const k = PANE_KEYS[i];
                    if (panes[k].view.contentWindow !== e.source) continue;
                    if (paneUrlOf(k)) break;
                    window.__homeNextAt = now;
                    const old = HOME_URL;
                    HOME_URL = HOME_URLS[(HOME_URLS.indexOf(old) + 1) % HOME_URLS.length];
                    try {
                      localStorage.setItem('split-view:home-idx', String((HOME_URLS.indexOf(HOME_URL) + 1) % HOME_URLS.length));
                    } catch (err) {}
                    PANE_KEYS.forEach(function (pk) {
                      try {
                        if (panes[pk].view.getAttribute('src') === old) panes[pk].view.src = HOME_URL;
                      } catch (err2) {}
                    });
                    break;
                  }
                });

                // Tapping a blank pane (the home background) puts the cursor in the address bar,
        // so you can type a site straight away and it opens in the pane you tapped.
        window.addEventListener('message', function (e) {
          const d = e.data;
          if (!d || typeof d !== 'object' || d.splitViewTap !== true) return;
          for (let i = 0; i < PANE_KEYS.length; i++) {
            const k = PANE_KEYS[i];
            if (panes[k].view.contentWindow !== e.source) continue;
            setTimeout(function () {
              if (k === target && !paneUrlOf(k)) {
                try { navUrl.focus(); } catch (err) {}
              }
            }, 0);
            break;
          }
        });

      // ── Address-bar suggestions: your apps, visited sites, popular sites, then Google search ──
            const POPULAR = [
              'youtube.com', 'google.com', 'mail.google.com', 'drive.google.com', 'maps.google.com',
              'translate.google.com', 'docs.google.com', 'gemini.google.com', 'facebook.com', 'instagram.com',
              'x.com', 'twitter.com', 'reddit.com', 'github.com', 'wikipedia.org', 'amazon.com', 'amazon.in',
              'flipkart.com', 'netflix.com', 'linkedin.com', 'web.whatsapp.com', 'web.telegram.org',
              'chatgpt.com', 'claude.ai', 'tradingview.com', 'binance.com', 'coinmarketcap.com',
              'olymptrade.com', 'pocketoption.com', 'quotex.io', 'stackoverflow.com', 'spotify.com',
              'twitch.tv', 'pinterest.com', 'yahoo.com', 'bing.com', 'duckduckgo.com', 'outlook.com',
              'microsoft.com', 'apple.com', 'discord.com', 'notion.so', 'figma.com', 'bbc.com', 'hotstar.com'
            ];
            const SEARCH_SVG = '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true" style="display:block"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5L14 14"/></svg>';
            const sugg = mk('div', 'bb-sugg');
            sugg.hidden = true;
            sugg.setAttribute('role', 'listbox');
            let rows = [];
            let sel = -1;
            (function () {
              const half = navUrl.closest('.bb-half');
              if (!half) return;
              half.style.position = 'relative';
              half.appendChild(sugg);
            })();

            function normQ(s) {
              return String(s).trim().toLowerCase().replace(/^[a-z][a-z0-9+.-]*:\/\//, '').replace(/^www\./, '');
            }
            function matchScore(host, label, q) {
              if (host.indexOf(q) === 0) return 300;
              if (label && label.indexOf(q) === 0) return 280;
              const segs = host.split('.');
              for (let i = 1; i < segs.length - 1; i++) {
                if (segs[i].indexOf(q) === 0) return 200;
              }
              if (label && label.indexOf(q) >= 0) return 120;
              if (host.indexOf(q) >= 0) return 100;
              return 0;
            }
            function findSites(raw) {
              const q = normQ(raw);
              if (!q || /[\s\/]/.test(q)) return [];
              const minScore = q.length < 3 ? 200 : 1;
              const best = {};
              const appHosts = {};
              const now = Date.now();
              function consider(key, host, url, main, sub, label, base) {
                const m = matchScore(host, label, q);
                if (m < minScore) return;
                const sc = m + base;
                if (best[key] && best[key].score >= sc) return;
                best[key] = { kind: 'site', score: sc, prefix: m >= 280, url: url, main: main, sub: sub };
              }
              (state.sites || []).forEach(function (s) {
                const p = siteHistory.parse(s.url);
                if (!p) return;
                appHosts[p.host] = true;
                const name = String(s.name || p.host);
                consider('a:' + s.url, p.host, s.url, name, name.toLowerCase() === p.host ? '' : p.host, name.toLowerCase(), 160);
              });
              siteHistory.all().forEach(function (e) {
                if (appHosts[e.h]) return;
                const age = now - (e.ts || 0);
                const bonus = Math.min(e.n || 0, 30) * 4 + (age < 864e5 ? 25 : age < 6048e5 ? 12 : 0);
                consider('h:' + e.h, e.h, e.u || 'https://' + e.h + '/', e.h, '', '', 100 + bonus);
              });
              POPULAR.forEach(function (h) {
                if (appHosts[h]) return;
                consider('h:' + h, h, 'https://' + h + '/', h, '', '', 0);
              });
              return Object.keys(best).map(function (k) { return best[k]; }).sort(function (a, b) {
                return b.score - a.score || a.main.length - b.main.length;
              }).slice(0, 6);
            }
                        // Suggest domain endings while typing: "wiki" -> wiki.com / wiki.in / wiki.org ...
            //                                       "foo.c" -> foo.com / foo.co / foo.co.in
            const TLD_LIST = ['com', 'in', 'org', 'net', 'io', 'co.in', 'co', 'ai', 'dev', 'app', 'info', 'me'];
            function guessTlds(raw) {
              const q = normQ(raw).replace(/\/+$/, '');
              if (!q || q.length < 2 || /[\s\/:?#@]/.test(q)) return [];
              if (/^localhost/.test(q) || /^[\d.]+$/.test(q)) return [];
              let base = q;
              let partial = '';
              const dot = q.lastIndexOf('.');
              if (dot >= 0) {
                base = q.slice(0, dot);
                partial = q.slice(dot + 1);
              }
              if (!base || !/^[a-z0-9-]+(\.[a-z0-9-]+)*$/.test(base)) return [];
              if (partial && !/^[a-z.]*$/.test(partial)) return [];
              const hosts = [];
              TLD_LIST.forEach(function (t) {
                if (t.indexOf(partial) === 0) hosts.push(base + '.' + t);
              });
              return hosts;
            }
            function buildRows(raw) {
              const out = findSites(raw);
              const u = toUrl(raw);
              const isUrl = !!u && u.indexOf('https://www.google.com/search?q=') !== 0;
              if (isUrl) {
                const qn = normQ(raw).replace(/\/+$/, '');
                const dup = out.some(function (r) { return normQ(r.url).replace(/\/+$/, '') === qn; });
                if (!dup) out.unshift({ kind: 'url', url: u, main: raw, sub: 'Open' });
              }
              // Add domain-ending guesses (.com, .in, ...) that are not already listed
              const seen = {};
              out.forEach(function (r) { seen[normQ(r.url).replace(/\/.*$/, '')] = true; });
              let added = 0;
              guessTlds(raw).forEach(function (h) {
                if (added >= 4 || seen[h]) return;
                seen[h] = true;
                added++;
                out.push({ kind: 'site', score: 0, prefix: false, url: 'https://' + h + '/', main: h, sub: '' });
              });
              out.push({ kind: 'search', url: 'https://www.google.com/search?q=' + encodeURIComponent(raw), main: raw, sub: 'Google Search' });
              return out;
            }
            function paint() {
              sugg.textContent = '';
              rows.forEach(function (r, i) {
                const row = mk('div', 'bb-sg' + (i === sel ? ' sel' : ''));
                row.setAttribute('role', 'option');
                const ico = mk('span', 'bb-sg-ico');
                if (r.kind === 'search') ico.innerHTML = SEARCH_SVG;
                else ico.textContent = (r.main.charAt(0) || '?').toUpperCase();
                row.appendChild(ico);
                row.appendChild(mk('span', 'bb-sg-main', r.main));
                if (r.sub) row.appendChild(mk('span', 'bb-sg-sub', r.sub));
                row.addEventListener('click', function () { pick(i); });
                sugg.appendChild(row);
              });
              sugg.hidden = !rows.length;
                            placePopups();
            }
            function hideSugg() {
              sugg.hidden = true;
              rows = [];
              sel = -1;
            }
            function updateSugg() {
              const raw = navUrl.value.trim();
              if (!raw) { hideSugg(); return; }
              rows = buildRows(raw);
              const first = rows[0];
              sel = first && (first.kind === 'url' || (first.kind === 'site' && first.prefix)) ? 0 : -1;
              paint();
            }
            function pick(i) {
              const r = rows[i];
              hideSugg();
              if (!r) return;
              go(r.url);
              try { navUrl.blur(); } catch (e) {}
            }
            // Enter: use the highlighted suggestion if there is one, otherwise what was typed.
            function goTyped() {
              const r = !sugg.hidden && sel >= 0 ? rows[sel] : null;
              hideSugg();
              go(r ? r.url : navUrl.value);
            }

            navUrl.addEventListener('input', updateSugg);
            navUrl.addEventListener('blur', hideSugg);

                        // ── Temp popup: shows what is being typed in the URL / prompt boxes ──
                        const peek = mk('div', 'type-peek');
                        peek.id = 'typePeek';
                        peek.hidden = true;
                        document.body.appendChild(peek);
                        let peekInput = null;
                        function placePopups() {
                          const vh = window.innerHeight, vw = window.innerWidth;
                          let floor = null;
                          if (peekInput && !peek.hidden) {
                            const r = peekInput.getBoundingClientRect();
                            const w = Math.min(vw - 16, Math.max(r.width, 260));
                            peek.style.width = w + 'px';
                            peek.style.left = Math.max(8, Math.min(r.left, vw - w - 8)) + 'px';
                            peek.style.top = (r.bottom + 6) + 'px';
                            peek.style.bottom = 'auto';
                            floor = peek.getBoundingClientRect().bottom;
                          }
                          if (!sugg.hidden) {
                            const om = navUrl.closest('.bb-omni') || navUrl;
                            const r = om.getBoundingClientRect();
                            const w = Math.min(vw - 16, Math.max(r.width, 260));
                            sugg.style.width = w + 'px';
                            sugg.style.left = Math.max(8, Math.min(r.left, vw - w - 8)) + 'px';
                            sugg.style.top = (r.bottom + 4) + 'px';
                            sugg.style.bottom = 'auto';
                            sugg.style.maxHeight = Math.max(80, vh - r.bottom - 16) + 'px';
                          }
                        }
                        function showPeek(inp) {
                          peekInput = inp;
                          peek.textContent = inp.value;
                          peek.hidden = !inp.value;
                          placePopups();
                        }
                        function hidePeek() {
                          peek.hidden = true;
                          peekInput = null;
                        }
                        [$('dev-instruction')].forEach(function (inp) {
                          if (!inp) return;
                          inp.addEventListener('input', function () { showPeek(inp); });
                          inp.addEventListener('focus', function () { showPeek(inp); });
                          inp.addEventListener('blur', hidePeek);
                        });
                        window.addEventListener('resize', placePopups);
            navUrl.addEventListener('keydown', function (e) {
              if (sugg.hidden || !rows.length) return;
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                sel += e.key === 'ArrowDown' ? 1 : -1;
                if (sel >= rows.length) sel = -1;
                else if (sel < -1) sel = rows.length - 1;
                paint();
                e.preventDefault();
              }
            });
            // Keep the input focused while a suggestion is being tapped
            sugg.addEventListener('mousedown', function (e) { e.preventDefault(); });

            // Remember every app you already have (saved to Firebase with the rest of the history)
            (state.sites || []).forEach(function (s) { siteHistory.record(s.url, true); });

      const saved = readLS(LS_BM, []);
      bookmarks = Array.isArray(saved) ? saved : [];
                        initTabs();
            navUrl.value = (activeTab() && activeTab().url) || '';
            render();
            setTimeout(sessBoot, 0);
    })();
