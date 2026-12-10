// GitHub Pages auto-sync, multi-user encrypted cookie jars, and main init().
'use strict';

    // ════════ GitHub auto-sync ════════
    // Every GitHub Pages repo of GH_USER is an app. They are locked: no delete / edit here.
    // They disappear only when the repo (or its Pages site) is removed on GitHub.
    const GH_USER = '888znq';
    const GH_HOST = GH_USER.toLowerCase() + '.github.io';
    const GH_SYNC_MS = 10 * 60 * 1000;
    const GH_MIN_GAP_MS = 3 * 60 * 1000;
    const GH_INIT_KEY = 'split-view:gh-init:v1';
    let ghBusy = false;
    let ghLast = 0;
    function ghUrl(name) {
      if (name.toLowerCase() === GH_HOST) return 'https://' + GH_HOST + '/';
      return 'https://' + GH_HOST + '/' + encodeURIComponent(name) + '/';
    }
    function ghIsUrl(url) {
      try {
        return new URL(url).hostname.toLowerCase() === GH_HOST;
      } catch (e) {
        return false;
      }
    }
    function ghKey(url) {
      try {
        const u = new URL(url);
        return u.hostname.toLowerCase() + u.pathname.replace(/\/+$/, '').toLowerCase();
      } catch (e) {
        return String(url || '').toLowerCase();
      }
    }
    async function ghFetchRepos() {
      let all = [];
      let tok = '';
      try { tok = (localStorage.getItem('split-view:bot-gh-token') || localStorage.getItem('split-view:gh-token') || '').trim(); } catch (e) {}
      for (let page = 1; page <= 10; page++) {
        const hdr = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
        let url = 'https://api.github.com/users/' + GH_USER + '/repos?per_page=100&sort=updated&page=' + page;
        if (tok) {
          hdr.Authorization = 'Bearer ' + tok;
          url = 'https://api.github.com/user/repos?per_page=100&affiliation=owner,collaborator,organization_member&sort=updated&page=' + page;
        }
        let res = await fetch(url, { headers: hdr, cache: 'no-store' });
        if (!res.ok && tok && (res.status === 401 || res.status === 403)) {
          tok = '';
          res = await fetch('https://api.github.com/users/' + GH_USER + '/repos?per_page=100&sort=updated&page=' + page, { cache: 'no-store' });
        }
        if (!res.ok) throw new Error('GitHub ' + res.status);
        const list = await res.json();
        if (!Array.isArray(list)) throw new Error('GitHub: bad response');
        all = all.concat(list);
        if (list.length < 100) break;
      }
      if (window.UniversalRepo && typeof window.UniversalRepo.ingestGithubRepos === 'function') {
        window.UniversalRepo.ingestGithubRepos(all, !!tok);
      }
      // Only repos with GitHub Pages enabled
      return all.filter(function (r) {
        return r && r.name && r.has_pages;
      });
    }
    function ghSlug(name, used) {
      const base = 'gh_' + name.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 34);
      let id = base;
      let n = 2;
      while (used[id]) id = base + '_' + n++;
      used[id] = true;
      return id;
    }
    function ghSig() {
      return state.sites
        .map(function (s) {
          return s.id + '|' + (s.gh ? 1 : 0) + '|' + s.name + '|' + s.url;
        })
        .join('\n');
    }
    async function ghSync(force) {
      if (ghBusy || (!force && Date.now() - ghLast < GH_MIN_GAP_MS)) return;
      ghBusy = true;
      try {
        const repos = await ghFetchRepos();
        if (mgr.drag || gridDrag) return; // busy dragging: try again on the next tick
        const want = {};
        const order = [];
        repos.forEach(function (r) {
          const url = ghUrl(r.name);
          const k = ghKey(url);
          if (!want[k]) {
            want[k] = { name: r.name, url: url };
            order.push(k);
          }
        });
        const before = ghSig();
        const seen = {};
        const removed = [];
        let kept = [];
        state.sites.forEach(function (s) {
          if (!(s.gh || ghIsUrl(s.url))) {
            kept.push(s);
            return;
          }
          const k = ghKey(s.url);
          if (want[k] && !seen[k]) {
            seen[k] = true;
            s.gh = true;
            s.name = want[k].name;
            s.url = want[k].url;
            kept.push(s);
          } else removed.push(s); // repo deleted / Pages turned off on GitHub
        });
        const used = {};
        kept.forEach(function (s) {
          used[s.id] = true;
        });
        let at = -1;
        kept.forEach(function (s, i) {
          if (s.gh) at = i;
        });
        order.forEach(function (k) {
          if (seen[k]) return;
          at++;
          kept.splice(at, 0, { id: ghSlug(want[k].name, used), name: want[k].name, url: want[k].url, gh: true });
        });
        // One time: GitHub apps go first = bottom rows of the grid
        if (!safeGet(GH_INIT_KEY)) {
          kept = kept
            .filter(function (s) {
              return s.gh;
            })
            .concat(
              kept.filter(function (s) {
                return !s.gh;
              })
            );
          safeSet(GH_INIT_KEY, '1');
        }
        if (!kept.length) return;
        state.sites = kept;
        ghLast = Date.now();
        if (ghSig() !== before) {
          removed.forEach(function (s) {
            reloadPanesShowing(s, kept[0]);
          });
          persist();
                    if (mgrIsOpen() && !mgr.drag && !gridDrag) renderMgr();
            }
          } catch (e) {
            // offline / rate limited: keep the current list untouched
            devLog('ERROR', 'GitHub sync failed: ' + (e && e.message ? e.message : e));
          } finally {
            ghBusy = false;
          }
    }
    // ════════ USER SWITCHER (like Chrome profiles): every user has its own cookies for every site ════════
        var USR_KEY = 'split-view:users:v1';
        var USR_JAR = 'split-view:jar:';
        var USR_DOM_KEY = 'split-view:udomains:v1';
        var USR_PP = 'split-view:usrpp';
        var USR_PP_SKIP = 'split-view:usrpp-skip';
        var USR_MAX = 20;
        var USR_SESSION_DAYS = 180;
        var usrBusy = false;
        var usrKey = null;
        var usrReady = false;
        var usrEditEl = null;
        var usrHeld = false;
        var usrSaveTimer = 0;

        function usrDefaultUser() {
          return { id: 'default', name: 'Default', color: 'hsl(220 65% 45%)' };
        }
        // The default user is always first and always exists.
        function usrFixList(list) {
          var seen = {};
          var out = [];
          (Array.isArray(list) ? list : []).forEach(function (u) {
            if (!u || typeof u.id !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(u.id) || seen[u.id]) return;
            seen[u.id] = true;
            out.push({
              id: u.id,
              name: String(u.name || 'User').slice(0, 40),
              color: typeof u.color === 'string' && /^[#\w(),.% -]{3,40}$/.test(u.color) ? u.color : 'hsl(220 65% 45%)'
            });
          });
          var di = out.findIndex(function (u) { return u.id === 'default'; });
          var def = di >= 0 ? out.splice(di, 1)[0] : usrDefaultUser();
          out.unshift(def);
          return out.slice(0, USR_MAX);
        }
        function usrLoad() {
          var o = null;
          try { o = JSON.parse(safeGet(USR_KEY) || 'null'); } catch (e) {}
          var u = { v: 1, ts: Number(o && o.ts) || 0, active: o && typeof o.active === 'string' ? o.active : 'default', list: usrFixList(o && o.list) };
          if (!u.list.some(function (x) { return x.id === u.active; })) u.active = 'default';
          return u;
        }
        var usr = usrLoad();
        function usrSave() {
          safeSet(USR_KEY, JSON.stringify(usr));
        }
        function usrFind(id) {
          for (var i = 0; i < usr.list.length; i++) if (usr.list[i].id === id) return usr.list[i];
          return null;
        }
        function usrLoadJar(id) {
          try {
            var j = JSON.parse(safeGet(USR_JAR + id) || 'null');
            if (j && Array.isArray(j.c)) return { ts: Number(j.ts) || 0, c: j.c };
          } catch (e) {}
          return { ts: 0, c: [] };
        }
        function usrStoreJar(id, jar) {
          safeSet(USR_JAR + id, JSON.stringify(jar));
        }

        // ── which sites to manage: your apps, every page a pane has loaded, and anything already in a saved jar ──
        function usrReg(h) {
          if (/\.github\.io$/.test(h)) return h;
          var p = h.split('.');
          var n = p.length;
          if (n <= 2) return h;
          var cut = p[n - 1].length === 2 && /^(co|com|org|net|gov|edu|ac)$/.test(p[n - 2]) ? 3 : 2;
          return p.slice(n - cut).join('.');
        }
        function usrDomOf(url) {
          try {
            var h = new URL(String(url)).hostname.toLowerCase();
            if (!h || h.indexOf('.') < 0 || h.indexOf(':') >= 0 || /^[\d.]+$/.test(h)) return '';
            return usrReg(h);
          } catch (e) {
            return '';
          }
        }
        var usrDomains = (function () {
          try {
            var a = JSON.parse(safeGet(USR_DOM_KEY) || '[]');
            return Array.isArray(a) ? a : [];
          } catch (e) {
            return [];
          }
        })();
        function usrNoteHost(url) {
          var d = usrDomOf(url);
          if (d && usrDomains.indexOf(d) < 0) {
            usrDomains.push(d);
            safeSet(USR_DOM_KEY, JSON.stringify(usrDomains.slice(-300)));
          }
        }
        function usrJarDomains(jar) {
          var out = [];
          (jar.c || []).forEach(function (r) {
            var d = usrReg(String(r.d || '').replace(/^\./, '').toLowerCase());
            if (d && d.indexOf('.') > 0 && out.indexOf(d) < 0) out.push(d);
          });
          return out;
        }
        function usrHostsNow(extra) {
          var out = [];
          function add(d) {
            if (d && out.indexOf(d) < 0) out.push(d);
          }
          usrDomains.forEach(add);
          (state.sites || []).forEach(function (s) { add(usrDomOf(s.url)); });
          PANE_KEYS.forEach(function (k) {
            try { add(usrDomOf(panes[k].view.getAttribute('src') || '')); } catch (e) {}
          });
          (extra || []).forEach(add);
          return out;
        }

        // ── cookies ──
        async function usrRead(domains) {
          var seen = {};
          var out = [];
          for (var i = 0; i < domains.length; i++) {
            var list = [];
            try { list = await chrome.cookies.getAll({ domain: domains[i] }); } catch (e) {}
            list.forEach(function (c) {
              if (c.partitionKey) return;
              var k = c.name + '|' + c.domain + '|' + c.path;
              if (seen[k]) return;
              seen[k] = 1;
              out.push(c);
            });
          }
          return out;
        }
        function usrPicks(raw) {
          return raw
            .map(function (c) {
              return { n: c.name, v: c.value, d: c.domain, p: c.path, s: c.secure ? 1 : 0, h: c.httpOnly ? 1 : 0, o: c.hostOnly ? 1 : 0, ss: c.sameSite || '', e: c.session ? 0 : c.expirationDate || 0 };
            })
            .sort(function (a, b) {
              var x = a.d + '|' + a.p + '|' + a.n;
              var y = b.d + '|' + b.p + '|' + b.n;
              return x < y ? -1 : x > y ? 1 : 0;
            });
        }
        function usrRemoveAll(raw) {
          return Promise.all(
            raw.map(function (c) {
              var url = (c.secure ? 'https' : 'http') + '://' + String(c.domain).replace(/^\./, '') + (c.path || '/');
              return chrome.cookies.remove({ url: url, name: c.name }).catch(function () { return null; });
            })
          );
        }
        function usrSetOne(r, now) {
          var host = String(r.d || '').replace(/^\./, '');
          if (!host || !r.n) return Promise.resolve(null);
          var det = { url: (r.s ? 'https' : 'http') + '://' + host + (r.p || '/'), name: r.n, value: r.v || '', path: r.p || '/', secure: !!r.s, httpOnly: !!r.h };
          if (!r.o) det.domain = r.d;
          var ss = r.ss;
          if (ss === 'no_restriction' && !r.s) ss = 'unspecified';
          if (ss) det.sameSite = ss;
          det.expirationDate = r.e && r.e > now ? r.e : now + USR_SESSION_DAYS * 86400; // logins last: session cookies become long-lived
          return chrome.cookies.set(det).catch(function () { return null; });
        }
        async function usrInstall(jar) {
          var now = Date.now() / 1000;
          await Promise.all(
            (jar.c || []).filter(function (r) { return !(r.e && r.e <= now); }).map(function (r) { return usrSetOne(r, now); })
          );
        }
        async function usrReplaceWith(jar) {
          var raw = await usrRead(usrHostsNow(usrJarDomains(jar)));
          await usrRemoveAll(raw);
          await usrInstall(jar);
        }
        function usrReloadPanes() {
          visibleKeys().forEach(function (k) {
            var p = panes[k];
            var s = p.view.getAttribute('src');
            if (s && s !== 'about:blank') p.view.src = s;
          });
        }

        // ── saving the active user's cookies on this device (and to Firebase, encrypted) ──
        async function usrSaveActive(force) {
          if (usrBusy || typeof chrome === 'undefined' || !chrome.cookies) return;
          var id = usr.active;
          if (!usrFind(id)) return;
          var old = usrLoadJar(id);
          var raw = await usrRead(usrHostsNow(usrJarDomains(old)));
          var picks = usrPicks(raw);
          if (!force && JSON.stringify(picks) === JSON.stringify(old.c)) return;
          var jar = { ts: Date.now(), c: picks };
          usrStoreJar(id, jar);
          usrPushJar(id, jar);
        }

        // ── encryption: AES-256-GCM, key from your passphrase (PBKDF2) ──
        function usrB64(buf) {
          var b = new Uint8Array(buf);
          var s = '';
          for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
          return btoa(s);
        }
        function usrUnb64(s) {
          var b = atob(s);
          var u = new Uint8Array(b.length);
          for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
          return u;
        }
        async function usrDeriveKey(pass, saltB64) {
          var base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
          return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: usrUnb64(saltB64), iterations: 310000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
        }
        async function usrEnc(key, obj) {
          var iv = crypto.getRandomValues(new Uint8Array(12));
          var ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, new TextEncoder().encode(JSON.stringify(obj)));
          return { iv: usrB64(iv), ct: usrB64(ct) };
        }
        async function usrDec(key, blob) {
          var pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: usrUnb64(blob.iv) }, key, usrUnb64(blob.ct));
          return JSON.parse(new TextDecoder().decode(pt));
        }

        // ── Firebase: encrypted jars, encrypted user list ──
        async function usrPushJar(id, jar) {
          var S = window.SplitSync;
          if (!usrKey || !S || !S.usrPut) return;
          try {
            var blob = await usrEnc(usrKey, jar);
            blob.ts = jar.ts;
            await S.usrPut('-jars/' + id, blob);
          } catch (e) {
            devLog('ERROR', 'user jar upload failed: ' + (e && e.message ? e.message : e));
          }
        }
        // true when a newer copy from another device replaced the local one
        async function usrPullJar(id) {
          var S = window.SplitSync;
          if (!usrKey || !S || !S.usrGet) return false;
          var remote = await S.usrGet('-jars/' + id, 6000);
          if (!remote || !remote.ct) return false;
          var local = usrLoadJar(id);
          if ((remote.ts || 0) <= local.ts) return false;
          try {
            var jar = await usrDec(usrKey, remote);
            if (!jar || !Array.isArray(jar.c)) return false;
            jar.ts = remote.ts;
            usrStoreJar(id, jar);
            return true;
          } catch (e) {
            devLog('ERROR', 'user jar decrypt failed: ' + (e && e.message ? e.message : e));
            return false;
          }
        }
        async function usrPushList() {
          var S = window.SplitSync;
          if (!usrKey || !S || !S.usrPut) return;
          try {
            var blob = await usrEnc(usrKey, { list: usr.list });
            blob.ts = usr.ts;
            await S.usrPut('-users', blob);
          } catch (e) {}
        }
        async function usrPullList() {
          var S = window.SplitSync;
          if (!usrKey || !S || !S.usrGet) return;
          var r = await S.usrGet('-users', 6000);
          if (r === undefined) return;
          if (!r || !r.ct) {
            await usrPushList();
            return;
          }
          if ((r.ts || 0) <= usr.ts) {
            if ((r.ts || 0) < usr.ts) await usrPushList();
            return;
          }
          var d = await usrDec(usrKey, r);
          var list = usrFixList(d && d.list);
          var gone = usr.list.filter(function (u) {
            return !list.some(function (x) { return x.id === u.id; });
          });
          usr.list = list;
          usr.ts = r.ts;
          gone.forEach(function (u) {
            try { localStorage.removeItem(USR_JAR + u.id); } catch (e) {}
          });
          usrSave();
          usrPaint();
          if (!usrFind(usr.active)) await usrSwitchTo('default');
        }
        async function usrPushOthers() {
          var S = window.SplitSync;
          if (!usrKey || !S || !S.usrGet) return;
          for (var i = 0; i < usr.list.length; i++) {
            var u = usr.list[i];
            if (u.id === usr.active) continue;
            var jar = usrLoadJar(u.id);
            if (!jar.ts) continue;
            var rem = await S.usrGet('-jars/' + u.id, 6000);
            if (rem === undefined) return;
            if (!rem || (rem.ts || 0) < jar.ts) await usrPushJar(u.id, jar);
          }
        }
        async function usrAskPass(force) {
          var pp = safeGet(USR_PP) || '';
          if (pp && !force) return pp;
          if (!force && safeGet(USR_PP_SKIP) === '1') return '';
          var v = window.prompt('Passphrase to encrypt your logins and sync them to Firebase.\nUse 4 or more random words. Type the same one on every device:', '');
          if (v === null) {
            safeSet(USR_PP_SKIP, '1');
            return '';
          }
          v = v.trim();
          if (v.length < 8) {
            showToast('Passphrase needs at least 8 characters');
            return '';
          }
          safeSet(USR_PP, v);
          try { localStorage.removeItem(USR_PP_SKIP); } catch (e) {}
          return v;
        }
        async function usrSyncStart(force) {
          var S = window.SplitSync;
          if (!S || !S.usrGet || !window.crypto || !crypto.subtle) return false;
          var pp = await usrAskPass(force);
          if (!pp) return false;
          var meta = await S.usrGet('-jars-meta', 6000);
          if (meta === undefined) {
            showToast('Sync offline: logins are saved on this device');
            return false;
          }
          var key;
          if (meta && meta.salt && meta.check) {
            key = await usrDeriveKey(pp, meta.salt);
            try {
              var ok = await usrDec(key, meta.check);
              if (!ok || ok.ok !== 1) throw new Error('bad');
            } catch (e) {
              showToast('Wrong sync passphrase. Hold the user button and tap the key to enter it again');
              try { localStorage.removeItem(USR_PP); } catch (e2) {}
              return false;
            }
          } else {
            var salt = usrB64(crypto.getRandomValues(new Uint8Array(16)));
            key = await usrDeriveKey(pp, salt);
            var chk = await usrEnc(key, { ok: 1 });
            await S.usrPut('-jars-meta', { salt: salt, check: chk });
          }
          usrKey = key;
          return true;
        }
        async function usrBoot(force) {
          try {
            if (typeof chrome === 'undefined' || !chrome.cookies) return;
            if (await usrSyncStart(force)) {
              await usrPullList();
              if (await usrPullJar(usr.active)) await usrReplaceWith(usrLoadJar(usr.active));
              await usrPushOthers();
              usrPaint();
              if (force) showToast('User sync is on');
            }
          } catch (e) {
            devLog('ERROR', 'user sync failed: ' + (e && e.message ? e.message : e));
          }
          usrReady = true;
          usrSaveActive(false);
        }

        // ── switching ──
        async function usrSwitchTo(id) {
          if (usrBusy || id === usr.active || !usrFind(id)) return;
          if (typeof chrome === 'undefined' || !chrome.cookies) {
            showToast('Users need the cookies permission: reload the extension');
            return;
          }
          usrBusy = true;
          try {
            var from = usr.active;
            await usrPullJar(id); // newest copy from your other devices
            var toJar = usrLoadJar(id);
            var raw = await usrRead(usrHostsNow(usrJarDomains(toJar).concat(usrJarDomains(usrLoadJar(from)))));
            if (usrFind(from)) {
              var jar = { ts: Date.now(), c: usrPicks(raw) };
              usrStoreJar(from, jar);
              usrPushJar(from, jar);
            }
            await usrRemoveAll(raw);
            await usrInstall(toJar);
            usr.active = id;
            usrSave();
            usrPaint();
            usrReloadPanes();
            showToast('User: ' + usrFind(id).name);
          } catch (e) {
            devLog('ERROR', 'user switch failed: ' + (e && e.message ? e.message : e));
            showToast('Could not switch user');
          } finally {
            usrBusy = false;
          }
        }
        async function usrAdd() {
          usrCloseEditor(true);
          if (usrBusy) return;
          if (usr.list.length >= USR_MAX) {
            showToast('Limit of ' + USR_MAX + ' users');
            return;
          }
          var id = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
          var hue = (usr.list.length * 67 + 200) % 360;
          usr.list.push({ id: id, name: 'User ' + usr.list.length, color: 'hsl(' + hue + ' 65% 42%)' });
          usr.ts = Date.now();
          usrSave();
          usrPushList();
          await usrSwitchTo(id);
          if (usr.active === id) usrOpenEditor();
        }
        async function usrRemove(id) {
          if (id === 'default' || !usrFind(id)) return;
          if (usr.active === id) await usrSwitchTo('default');
          if (usr.active === id) return;
          usr.list = usr.list.filter(function (u) { return u.id !== id; });
          usr.ts = Date.now();
          usrSave();
          try { localStorage.removeItem(USR_JAR + id); } catch (e) {}
          var S = window.SplitSync;
          if (S && S.usrPut) S.usrPut('-jars/' + id, null);
          usrPushList();
          usrPaint();
          showToast('User removed');
        }

        // ── taskbar button + hold-to-edit box ──
        function usrPaint() {
          var u = usrFind(usr.active) || usr.list[0];
          var dot = $('usrDot');
          var btn = $('usrBtn');
          if (!dot || !btn || !u) return;
          dot.textContent = (u.name.trim().charAt(0) || '?').toUpperCase();
          dot.style.background = u.color;
          btn.title = 'User: ' + u.name + ' \u00b7 click = next user \u00b7 hold = rename / remove';
          btn.setAttribute('aria-label', 'User: ' + u.name);
        }
        function usrCloseEditor(commit) {
          if (!usrEditEl) return;
          var box = usrEditEl;
          usrEditEl = null;
          if (commit) {
            var inp = box.querySelector('input');
            var u = usrFind(box.getAttribute('data-id'));
            var v = inp ? inp.value.trim().slice(0, 40) : '';
            if (u && v && v !== u.name) {
              u.name = v;
              usr.ts = Date.now();
              usrSave();
              usrPushList();
              usrPaint();
            }
          }
          box.remove();
        }
        function usrOpenEditor() {
          usrCloseEditor(true);
          var u = usrFind(usr.active);
          if (!u) return;
          var box = document.createElement('div');
          box.className = 'usr-edit';
          box.setAttribute('data-id', u.id);
          var inp = document.createElement('input');
          inp.type = 'text';
          inp.maxLength = 40;
          inp.value = u.name;
          inp.spellcheck = false;
          inp.setAttribute('aria-label', 'User name');
          inp.addEventListener('keydown', function (e) {
            e.stopPropagation();
            if (e.key === 'Enter') {
              usrCloseEditor(true);
              e.preventDefault();
            } else if (e.key === 'Escape') usrCloseEditor(false);
          });
          box.appendChild(inp);
          var keyBtn = document.createElement('button');
          keyBtn.type = 'button';
          keyBtn.textContent = '\uD83D\uDD11';
          keyBtn.title = 'Sync passphrase';
          keyBtn.addEventListener('click', function () {
            usrCloseEditor(true);
            usrBoot(true);
          });
          box.appendChild(keyBtn);
          if (u.id !== 'default') {
            var del = document.createElement('button');
            var armed = false;
            del.type = 'button';
            del.textContent = '\u00d7';
            del.title = 'Remove this user';
            del.addEventListener('click', function () {
              if (!armed) {
                armed = true;
                del.textContent = 'Sure?';
                setTimeout(function () {
                  armed = false;
                  del.textContent = '\u00d7';
                }, 3000);
                return;
              }
              usrCloseEditor(false);
              usrRemove(u.id);
            });
            box.appendChild(del);
          }
          document.body.appendChild(box);
          usrEditEl = box;
          inp.focus();
          inp.select();
        }
        function userSwitcherInit() {
          var btn = $('usrBtn');
          var add = $('usrAdd');
          if (!btn || !add) return;
          usrPaint();
          attachLongPress(btn, function () {
            usrHeld = true;
            setTimeout(function () { usrHeld = false; }, 1500);
            usrOpenEditor();
          });
          function clickUser() {
            if (usrHeld) {
              usrHeld = false;
              return;
            }
            usrCloseEditor(true);
            if (usr.list.length < 2) {
              showToast('Tap + to add another user');
              return;
            }
            var i = usr.list.findIndex(function (u) { return u.id === usr.active; });
            usrSwitchTo(usr.list[(i + 1) % usr.list.length].id);
          }
          btn.addEventListener('click', clickUser);
          add.addEventListener('click', usrAdd);
          [btn, add].forEach(function (b) {
            b.addEventListener('keydown', function (e) {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                b.click();
              }
            });
          });
          document.addEventListener(
            'pointerdown',
            function (e) {
              if (usrEditEl && !usrEditEl.contains(e.target) && !btn.contains(e.target)) usrCloseEditor(true);
            },
            true
          );
          PANE_KEYS.forEach(function (k) {
            panes[k].view.addEventListener('load', function () {
              usrNoteHost(panes[k].view.getAttribute('src') || '');
              clearTimeout(usrSaveTimer);
              usrSaveTimer = setTimeout(function () {
                if (usrReady) usrSaveActive(false);
              }, 20000);
            });
          });
          document.addEventListener('visibilitychange', function () {
            if (document.hidden && usrReady) usrSaveActive(false);
          });
          setInterval(function () {
            if (usrReady) usrSaveActive(false);
          }, 4 * 60 * 1000);
          usrBoot(false);
        }
        function startGithubSync() {
      ghSync(true);
      setInterval(function () {
        ghSync(false);
      }, GH_SYNC_MS);
      document.addEventListener('visibilitychange', function () {
        if (!document.hidden) ghSync(false);
      });
    }
        async function init() {
      uiReady = true;
      // LOCAL ONLY: no Firebase load and no live subscription. State was read from localStorage at startup.
            await installFrameRule();
      followOrientation(true);
      renderLayout();
      ensureLoaded();
      visibleKeys().forEach(function (vk) {
              var vs = panes[vk].view.getAttribute('src') || '';
              if (!vs || /^about:blank$/i.test(vs)) panes[vk].view.src = HOME_URL;
            });
            startGithubSync();
            userSwitcherInit();
    }
  init();
