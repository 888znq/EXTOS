// Pane helpers, site manager popup, square grid, icon cache, AI/Bot bridges, and frame rules.
'use strict';

  function ps(p) {
    return state.panes[p.key];
  }
  function findSite(id) {
    for (let i = 0; i < state.sites.length; i++) if (state.sites[i].id === id) return state.sites[i];
    return null;
  }
    function activeSite(p) {
    const s = findSite(ps(p).active) || state.sites[0];
    // Gmail never loads inside a pane: fall back to the first normal app
    if (s && isGmailSite(s)) {
      return (
        state.sites.filter(function (x) {
          return !isGmailSite(x);
        })[0] || s
      );
    }
    return s;
  }
  // Reload every pane currently showing this app (used after an address change or delete).
  function reloadPanesShowing(site, fallback) {
    visibleKeys().forEach(function (k) {
      // a pane that has not loaded anything yet is left alone
      if (!hasSrc(panes[k])) return;
      if (ps(panes[k]).active === site.id) loadSite(panes[k], fallback || site);
    });
  }
  function armFallback(p) {
    clearTimeout(p.timer);
    p.catcher.classList.remove('on');
    p.timer = setTimeout(function () {
      p.catcher.classList.add('on');
    }, FALLBACK_MS);
  }
  function markReady(p) {
    clearTimeout(p.timer);
    p.catcher.classList.remove('on');
  }
  // Sites that break out of the frame (top.location = ...) and replace this whole window.
  // They load in a sandboxed frame WITHOUT allow-top-navigation, so the break-out is blocked.
  // To add another site, put its hostname in this list.
  const BREAKOUT_HOSTS = ['mail.google.com', 'gmail.com', 'www.gmail.com', 'accounts.google.com'];
  // NO allow-popups and NO allow-top-navigation: the page can neither open a new window
  // (window.open / target=_blank) nor replace this window (top.location = ...).
  const SANDBOX_FLAGS = 'allow-scripts allow-same-origin allow-forms allow-modals allow-downloads allow-pointer-lock allow-presentation allow-orientation-lock';
  function isBreakout(url) {
    try {
      return BREAKOUT_HOSTS.indexOf(new URL(url).hostname.toLowerCase()) >= 0;
        } catch (e) {
        return false;
      }
    }
    // Gmail can't be shown inside a pane (it refuses to be framed), so it opens in its own popup window.
    // The Split View window stays open and unchanged.
    function isGmailSite(site) {
      return !!site && (isBreakout(site.url) || /gmail/i.test(site.name || ''));
    }
    const popupWins = {};
    function openPopupWindow(site) {
      const url = site.url;
      const fallback = function () {
        try {
          window.open(url, '_blank', 'popup=yes,width=1000,height=760');
        } catch (e) {}
      };
      if (typeof chrome === 'undefined' || !chrome.windows || !chrome.windows.create) {
        fallback();
        return;
      }
      const create = function () {
        chrome.windows.create({ url: url, type: 'popup', width: 1000, height: 760 }, function (w) {
          if (chrome.runtime.lastError || !w) {
            fallback();
            return;
          }
          popupWins[site.id] = w.id;
        });
      };
      if (popupWins[site.id] == null) {
        create();
        return;
      }
      // Already open: just bring it to the front. If it was closed, open a new one.
      chrome.windows.update(popupWins[site.id], { focused: true }, function (w) {
        if (chrome.runtime.lastError || !w) {
          popupWins[site.id] = null;
          create();
        }
      });
    }
                function loadSite(p, site, opts) {
          ps(p).active = site.id;
          if (window.__aiReadyPanes) delete window.__aiReadyPanes[p.key];
          if (window.__aiPaneKey === p.key && !(window.__isAiUrl && window.__isAiUrl(site.url))) window.__aiPaneKey = null;
          updatePaneChrome(p);
          devLog('PANE', 'loadSite ' + p.key + ' -> ' + site.name + ' ' + site.url);
            armFallback(p);
          if (isBreakout(site.url) || /gmail/i.test(site.name || '')) p.view.setAttribute('sandbox', SANDBOX_FLAGS);
          else p.view.removeAttribute('sandbox');
          installFrameRule().then(function () {
            p.view.src = site.url;
          });
          if (!opts || opts.persist !== false) persist();
        }
  function paneFromSource(source) {
    if (!source) return null;
    for (let i = 0; i < PANE_KEYS.length; i++) {
      if (panes[PANE_KEYS[i]].view.contentWindow === source) return panes[PANE_KEYS[i]];
    }
    return null;
  }
  function isOlympUrl(url) {
    try {
      const h = new URL(url).hostname;
      return h === 'olymptrade.com' || h.endsWith('.olymptrade.com');
    } catch (e) {
      return false;
    }
  }
  function attachLongPress(node, onHold) {
    const HOLD_MS = 550;
    const SLOP = 12;
    let timer = 0,
      sx = 0,
      sy = 0;
    function cancel() {
      if (timer) {
        clearTimeout(timer);
        timer = 0;
      }
    }
    function begin(x, y) {
      cancel();
      sx = x;
      sy = y;
      timer = setTimeout(function () {
        timer = 0;
        onHold();
      }, HOLD_MS);
    }
    function move(x, y) {
      if (timer && Math.hypot(x - sx, y - sy) > SLOP) cancel();
    }
    node.addEventListener(
      'touchstart',
      function (e) {
        if (e.touches.length !== 1) {
          cancel();
          return;
        }
        begin(e.touches[0].clientX, e.touches[0].clientY);
      },
      { passive: true }
    );
    node.addEventListener(
      'touchmove',
      function (e) {
        if (e.touches.length !== 1) {
          cancel();
          return;
        }
        move(e.touches[0].clientX, e.touches[0].clientY);
      },
      { passive: true }
    );
    node.addEventListener('touchend', cancel, { passive: true });
    node.addEventListener('touchcancel', cancel, { passive: true });
    node.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'touch' || !e.isPrimary) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      begin(e.clientX, e.clientY);
    });
    node.addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'touch') move(e.clientX, e.clientY);
    });
    node.addEventListener('pointerup', function (e) {
      if (e.pointerType !== 'touch') cancel();
    });
    node.addEventListener('pointercancel', function (e) {
      if (e.pointerType !== 'touch') cancel();
    });
    node.addEventListener('contextmenu', function (e) {
      e.preventDefault();
    });
  }
  PANE_KEYS.forEach(function (k) {
    attachLongPress(panes[k].catcher, function () {
      if (!mgrIsOpen()) openManager(panes[k]);
    });
  });
  const mgr = {
    el: $('mgr'),
    title: $('mgrTitle'),
    body: $('mgrBody'),
    grid: $('mgrGrid'),
    list: $('mgrList'),
    hint: $('mgrHint'),
    addBox: $('mgrAdd'),
    modeBtn: $('mgrMode'),
    msg: $('mgrMsg'),
    sync: $('mgrSync'),
    nameIn: $('mgrName'),
    urlIn: $('mgrUrl'),
    pane: null,
    mode: 'grid',
    editId: null,
        delId: null,
      delTimer: 0,
      drag: null,
      openedAt: 0,
      addCell: null,
      panel: $('mgrPanel'),
      fab: $('mgrFab')
    };
    const SYNC_TEXT = {
      idle: 'Sync: starting…',
      saving: 'Sync: saving…',
    ok: 'Synced ✓',
    offline: 'Offline — saved on this device',
    denied: 'Sync blocked by database rules — saved on this device',
    error: 'Sync error — saved on this device'
  };
    let syncStatus = 'idle';
  function renderSyncStatus() {
    if (mgr.sync) mgr.sync.textContent = SYNC_TEXT[syncStatus] || '';
  }
      // LOCAL ONLY: Firebase is not used.
    SYNC_TEXT.local = 'Saved on this device';
    syncStatus = 'local';
    renderSyncStatus();
    function mgrIsOpen() {
    return !mgr.el.hidden;
  }
  let msgTimer = 0;
  function setMsg(text, isErr) {
    mgr.msg.textContent = text || '';
    mgr.msg.className = 'mgr-msg' + (isErr ? ' err' : '');
    clearTimeout(msgTimer);
    if (text) {
      msgTimer = setTimeout(function () {
        mgr.msg.textContent = '';
      }, isErr ? 4000 : 1800);
    }
  }
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
    // ── Square grid: app tiles in rows and columns, over a plain grid background ──
  const HIVE_TARGET = 78; // preferred square size (px)
  const HIVE_MAX = 112; // biggest a square may grow (px)
    const HIVE_MIN = 36; // smallest a square may shrink (px)
  const HIVE_PAD = 0; // edge to edge: no side padding inside the popup
    const HIVE_COLS_MAX = 12; // most columns you can set
  const HIVE_ROWS_MAX = 20; // most rows you can set
  const HIVE_CODE_LEN = 3; // letters shown on a tile when it has no icon
  const HIVE_KEY = 'split-view:hive:v1';
  const ICON_KEY = 'split-view:icons:v2'; // v2: icons are stored as small data: images (v1 kept links that could break)
  const ICON_RETRY_MS = 5 * 60 * 1000; // retry a failed icon lookup after 5 minutes (never a week)
  const ICON_FETCH_MS = 6000;
  const ICON_PX = 96; // stored icons are shrunk to this size
  try { localStorage.removeItem('split-view:icons:v1'); } catch (e) {}
  const hiveEff = { cols: 3, rows: 3 };
  const hiveBar = $('mgrGridBar');
  const hiveColsVal = $('mgrColsVal');
  const hiveRowsVal = $('mgrRowsVal');
  const hiveCfg = readHiveCfg(); // 0 = automatic
  const iconCache = readIconCache();
  const iconPending = {};
  function readHiveCfg() {
    var out = { cols: 0, rows: 0 };
    try {
      var o = JSON.parse(safeGet(HIVE_KEY) || '{}');
      out.cols = clamp(parseInt(o.cols, 10) || 0, 0, HIVE_COLS_MAX);
      out.rows = clamp(parseInt(o.rows, 10) || 0, 0, HIVE_ROWS_MAX);
    } catch (e) {}
    return out;
  }
  function saveHiveCfg() {
    safeSet(HIVE_KEY, JSON.stringify(hiveCfg));
  }
  function stepHive(which, delta) {
    var max = which === 'cols' ? HIVE_COLS_MAX : HIVE_ROWS_MAX;
    var cur = hiveCfg[which] > 0 ? hiveCfg[which] : hiveEff[which];
    hiveCfg[which] = clamp(cur + delta, 1, max);
    saveHiveCfg();
    layoutHive();
  }
  function resetHive(which) {
    hiveCfg[which] = 0;
    saveHiveCfg();
    layoutHive();
  }
  $('mgrColsMinus').addEventListener('click', function () {
    stepHive('cols', -1);
  });
  $('mgrColsPlus').addEventListener('click', function () {
    stepHive('cols', 1);
  });
  $('mgrRowsMinus').addEventListener('click', function () {
    stepHive('rows', -1);
  });
  $('mgrRowsPlus').addEventListener('click', function () {
    stepHive('rows', 1);
  });
  hiveColsVal.addEventListener('click', function () {
    resetHive('cols');
  });
  hiveRowsVal.addEventListener('click', function () {
    resetHive('rows');
  });

  // ── App icons: PWA manifest icon → page icon → /favicon.ico → short text code ──
  function readIconCache() {
    try {
      var o = JSON.parse(safeGet(ICON_KEY) || '{}');
      return o && typeof o === 'object' ? o : {};
    } catch (e) {
      return {};
    }
  }
  function saveIconCache() {
    safeSet(ICON_KEY, JSON.stringify(iconCache));
  }
  function hiveCode(name) {
    var s = Array.from(String(name || '').replace(/\s+/g, '')).slice(0, HIVE_CODE_LEN).join('');
    return s.toUpperCase() || '\u2022';
  }
  function absUrl(href, base) {
    try {
      var u = new URL(href, base);
      if (u.protocol === 'https:' || u.protocol === 'http:') return u.href;
      if (u.protocol === 'data:' && /^data:image\//i.test(u.href)) return u.href;
      return '';
    } catch (e) {
      return '';
    }
  }
  function iconArea(sizes) {
    var best = 0;
    String(sizes || '')
      .split(/\s+/)
      .forEach(function (t) {
        var m = /^(\d+)x(\d+)$/i.exec(t);
        if (m) best = Math.max(best, Number(m[1]) * Number(m[2]));
        else if (/^any$/i.test(t)) best = Math.max(best, 512 * 512);
      });
    return best;
  }
  function pickIcon(list, base) {
    var best = '';
    var bestScore = -1;
    list.forEach(function (it) {
      if (!it || !it.src) return;
      if (/monochrome/i.test(String(it.purpose || ''))) return;
      var href = absUrl(it.src, base);
      if (!href) return;
      var score = iconArea(it.sizes) || 1;
      if (score > bestScore) {
        bestScore = score;
        best = href;
      }
    });
    return best;
  }
  function fetchTimed(url, kind) {
    var ctrl = new AbortController();
    var timer = setTimeout(function () {
      ctrl.abort();
    }, ICON_FETCH_MS);
    return fetch(url, { signal: ctrl.signal, credentials: 'omit' })
      .then(function (res) {
        if (!res.ok) throw new Error('http ' + res.status);
        return (kind === 'json' ? res.json() : res.text()).then(function (data) {
          return { data: data, url: res.url || url };
        });
      })
      .then(
        function (v) {
          clearTimeout(timer);
          return v;
        },
        function (e) {
          clearTimeout(timer);
          throw e;
        }
      );
  }
  function discoverIcon(site) {
    return fetchTimed(site.url, 'text').then(function (page) {
      var base = page.url || site.url;
      var doc = new DOMParser().parseFromString(String(page.data || '').replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, ''), 'text/html');
      var fallback = absUrl('/favicon.ico', base);
      var fromPage = function () {
        var found = [];
        Array.prototype.forEach.call(doc.querySelectorAll('link[rel~="apple-touch-icon"][href], link[rel~="icon"][href]'), function (l) {
          var touch = /apple-touch-icon/i.test(l.getAttribute('rel') || '');
          found.push({ src: l.getAttribute('href'), sizes: l.getAttribute('sizes') || (touch ? '180x180' : '') });
        });
        return pickIcon(found, base) || fallback;
      };
      var manLink = doc.querySelector('link[rel~="manifest"][href]');
      var manUrl = manLink ? absUrl(manLink.getAttribute('href'), base) : '';
      if (!manUrl) return fromPage();
      return fetchTimed(manUrl, 'json').then(
        function (m) {
          var icons = m.data && Array.isArray(m.data.icons) ? m.data.icons : [];
          return pickIcon(icons, m.url) || fromPage();
        },
        function () {
          return fromPage();
        }
      );
    });
    }
  // Download an icon and shrink it to a small PNG data: URL, so it can be stored and shown
  // instantly later without depending on the network every time the grid is drawn.
  function iconToData(url) {
    if (/^data:image\//i.test(url)) return Promise.resolve(url);
    var ctrl = new AbortController();
    var timer = setTimeout(function () {
      ctrl.abort();
    }, ICON_FETCH_MS);
    return fetch(url, { signal: ctrl.signal, credentials: 'omit' })
      .then(function (res) {
        if (!res.ok) throw new Error('http ' + res.status);
        return res.blob();
      })
      .then(function (blob) {
        if (!blob || !blob.size) throw new Error('empty icon');
        return new Promise(function (resolve, reject) {
          var obj = URL.createObjectURL(blob);
          var img = new Image();
          img.onload = function () {
            try {
              var w = img.naturalWidth || ICON_PX;
              var h = img.naturalHeight || ICON_PX;
              var k = Math.min(1, ICON_PX / Math.max(w, h));
              var cv = document.createElement('canvas');
              cv.width = Math.max(1, Math.round(w * k));
              cv.height = Math.max(1, Math.round(h * k));
              cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
              resolve(cv.toDataURL('image/png'));
            } catch (e) {
              reject(e);
            } finally {
              URL.revokeObjectURL(obj);
            }
          };
          img.onerror = function () {
            URL.revokeObjectURL(obj);
            reject(new Error('icon could not be decoded'));
          };
          img.src = obj;
        });
      })
      .then(
        function (v) {
          clearTimeout(timer);
          return v;
        },
        function (e) {
          clearTimeout(timer);
          throw e;
        }
      );
  }
  // The stored icon (a data: image) for a site, or '' when there is none yet.
  function cachedIcon(site) {
    var hit = iconCache[site.url];
    return hit && typeof hit === 'object' && typeof hit.icon === 'string' && /^data:image\//i.test(hit.icon) ? hit.icon : '';
  }
  function resolveIcon(site) {
    var key = site.url;
    var hit = iconCache[key];
    if (hit && typeof hit === 'object') {
      if (cachedIcon(site)) return Promise.resolve(hit.icon);
      if (!hit.icon && Date.now() - (hit.t || 0) < ICON_RETRY_MS) return Promise.resolve('');
    }
    if (!iconPending[key]) {
      iconPending[key] = discoverIcon(site)
        .catch(function () {
          return absUrl('/favicon.ico', key);
        })
        .then(function (found) {
          // try the discovered icon first, then the plain /favicon.ico; keep the first one that really loads
          var list = [found, absUrl('/favicon.ico', key)].filter(function (u, i, a) {
            return u && a.indexOf(u) === i;
          });
          var i = 0;
          var next = function () {
            if (i >= list.length) return Promise.resolve('');
            return iconToData(list[i++]).catch(next);
          };
          return next();
        })
        .then(function (icon) {
          delete iconPending[key];
          iconCache[key] = { icon: icon || '', t: Date.now() };
          saveIconCache();
          return icon || '';
        });
    }
    return iconPending[key];
  }
  function attachIcon(btn, site, icon) {
    var img = document.createElement('img');
    img.className = 'mgr-ico';
    img.alt = '';
    img.draggable = false;
    img.referrerPolicy = 'no-referrer';
    img.onload = function () {
      if (img.naturalWidth && img.naturalWidth < 32) img.classList.add('sm');
      btn.classList.add('has-ico');
      btn.classList.remove('no-ico');
    };
    img.onerror = function () {
      if (img.parentNode) img.parentNode.removeChild(img);
      // forget the entry so the icon is looked up again next time (never keep a blank)
      delete iconCache[site.url];
      saveIconCache();
    };
    btn.appendChild(img);
    img.src = icon;
  }
  // Fills a tile button: short text code first, swapped for the icon (instantly when it is already stored).
  function paintHiveFace(btn, site) {
    // No icon (yet): full site name on a tile painted in a color of its own
    var shown = siteDisplayName(site);
    btn.classList.add('no-ico');
    btn.style.setProperty('--hue', String(hueFor(shown.toLowerCase())));
    btn.appendChild(el('span', 'mgr-code', shown));
    var stored = cachedIcon(site);
    if (stored) {
      attachIcon(btn, site, stored);
      return;
    }
    resolveIcon(site).then(function (icon) {
      if (icon && btn.isConnected) attachIcon(btn, site, icon);
    });
  }

    var hiveGhost = null;
    // Order-based layout: app #1 sits bottom-left, the list fills each row left to right and climbs upward.
    function hiveSlot(i, cols, rows) {
      return { r: rows - 1 - Math.floor(i / cols), c: i % cols };
    }
        // Apps with a saved cell (pr = row from bottom, pc = column) keep it. The rest fill the first free slot, bottom row first.
    function hivePlaces(cols, rows) {
      var out = {};
      var taken = {};
      var loose = [];
      state.sites.forEach(function (s) {
        var r = typeof s.pr === 'number' ? rows - 1 - s.pr : -1;
        if (typeof s.pc === 'number' && s.pc < cols && r >= 0 && !taken[r + ',' + s.pc]) {
          taken[r + ',' + s.pc] = true;
          out[s.id] = { r: r, c: s.pc };
        } else loose.push(s);
      });
      var i = 0;
      loose.forEach(function (s) {
        var p;
        do {
          p = hiveSlot(i++, cols, rows);
        } while (i <= cols * rows + 1 && (p.r < 0 || taken[p.r + ',' + p.c]));
        taken[p.r + ',' + p.c] = true;
        out[s.id] = p;
      });
      return out;
    }
    // Which square cell is under this screen point (row can be negative = above the current grid).
      function hexCellAt(x, y) {
      var w = hiveEff.w;
    var h = hiveEff.h || w;
    if (!w) return null;
    var box = mgr.body.getBoundingClientRect();
    if (x < box.left || x > box.right || y < box.top || y > box.bottom) return null;
    var g = mgr.grid.getBoundingClientRect();
    var best = { r: Math.floor((y - g.top) / h), c: Math.floor((x - g.left) / w) };
    if (best.c < 0 || best.c >= hiveEff.cols || best.r < -30 || best.r > hiveEff.rows - 1) return null;
    return best;
  }
  function showDropGhost(cell) {
    var g = hiveGhost;
    if (!cell || !hiveEff.w) {
      if (g) g.style.display = 'none';
      return;
    }
    if (!g) {
      g = document.createElement('div');
      g.className = 'mgr-ghost';
      hiveGhost = g;
    }
        if (g.parentNode !== mgr.grid) mgr.grid.appendChild(g);
    var w = hiveEff.w;
    var h = hiveEff.h || w;
    g.style.width = w + 'px';
    g.style.height = h + 'px';
    g.style.left = w * cell.c + 'px';
    g.style.top = h * cell.r + 'px';
    g.style.display = 'block';
  }
  function hideDropGhost() {
    if (hiveGhost && hiveGhost.parentNode) hiveGhost.parentNode.removeChild(hiveGhost);
  }
        // Drop an app on a blank box = move there. Drop on another app = swap places.
    function dropSiteOnCell(site, r, c) {
      var places = hiveEff.places || {};
      var rows = hiveEff.rows;
      if (r < 0 || c < 0 || !places[site.id]) {
        renderMgr();
        return;
      }
      var target = null;
      state.sites.forEach(function (s) {
        var p = places[s.id];
        if (s !== site && p && p.r === r && p.c === c) target = s;
      });
      var from = places[site.id];
      // freeze every app where it sits now
      state.sites.forEach(function (s) {
        var p = places[s.id];
        if (p) {
          s.pr = rows - 1 - p.r;
          s.pc = p.c;
        }
      });
      if (target) {
        target.pr = rows - 1 - from.r;
        target.pc = from.c;
      }
      site.pr = rows - 1 - r;
      site.pc = c;
      persist();
      renderMgr();
    }
  function layoutHive() {
    var hive = mgr.mode === 'grid';
    mgr.body.classList.toggle('hive', hive);
    hiveBar.hidden = !hive;
    if (!hive || mgr.el.hidden) return;
    var avail = mgr.body.clientWidth - 2 * HIVE_PAD;
    if (avail <= 0) return;
    var count = Math.max(1, state.sites.length);
    var maxCols = Math.max(1, Math.floor(avail / HIVE_MIN));
    var cols;
    if (hiveCfg.cols > 0) cols = hiveCfg.cols;
    else if (hiveCfg.rows > 0) cols = Math.ceil(count / hiveCfg.rows);
            else {
          cols = Math.max(2, Math.floor(avail / HIVE_TARGET));
          cols = Math.min(cols, HIVE_COLS_MAX); // edge to edge: fill the popup width
        }
                cols = Math.max(1, Math.min(cols, maxCols));
        var need = Math.max(1, Math.ceil(count / cols));
        state.sites.forEach(function (s) {
          if (typeof s.pr === 'number' && typeof s.pc === 'number' && s.pc < cols) need = Math.max(need, s.pr + 1);
        });
        var availH = mgr.body.clientHeight;
        var rowsAuto = Math.max(1, Math.floor(availH / HIVE_TARGET));
        var rowsShown = Math.max(need, hiveCfg.rows > 0 ? hiveCfg.rows : rowsAuto);
        var places = hivePlaces(cols, rowsShown); // apps fill bottom row first, then climb up
        // Edge to edge: cells stretch so the grid fills the whole popup (width and height).
        var w = Math.max(HIVE_MIN, avail / cols);
    var h = Math.max(HIVE_MIN, availH / rowsShown);
    mgr.body.classList.toggle('scroll', h * rowsShown > availH + 1);
    hiveEff.cols = cols;
    hiveEff.rows = rowsShown;
    hiveEff.w = w;
    hiveEff.h = h;
    hiveEff.places = places;
    hiveColsVal.textContent = hiveCfg.cols > 0 ? String(hiveCfg.cols) : 'auto';
    hiveRowsVal.textContent = hiveCfg.rows > 0 ? String(hiveCfg.rows) : 'auto';
    mgr.body.style.setProperty('--hw', w.toFixed(3) + 'px');
    mgr.body.style.setProperty('--hh', h.toFixed(3) + 'px');
    mgr.body.style.setProperty('--hm', Math.min(w, h).toFixed(2) + 'px');
    mgr.grid.style.setProperty('--hcols', cols);
    mgr.grid.style.gridTemplateRows = 'repeat(' + rowsShown + ', var(--hh, 84px))';
    Array.prototype.forEach.call(mgr.grid.children, function (li) {
      var p = places[li.getAttribute('data-id')];
      if (!p) return;
      li.style.gridColumn = p.c + 1;
      li.style.gridRow = p.r + 1;
    });
  }
  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(function () {
      layoutHive();
    }).observe(mgr.body);
  }
  function openManager(p) {
    mgr.pane = p;
    mgr.mode = 'grid';
    mgr.editId = null;
    mgr.delId = null;
    mgr.drag = null;
    clearTimeout(mgr.delTimer);
    mgr.nameIn.value = '';
    mgr.urlIn.value = '';
        mgr.openedAt = Date.now();
      mgr.addCell = null;
      mgr.panel.hidden = true;
      setMsg('');
      p.container.appendChild(mgr.el);
      renderMgr();
      mgr.el.hidden = false;
      layoutHive();
      mgr.body.scrollTop = 0;
    }
    function closeManager() {
      clearTimeout(mgr.delTimer);
      mgr.el.hidden = true;
      mgr.addCell = null;
      mgr.addBox.hidden = true;
      mgr.panel.hidden = true;
      hideDropGhost();
      mgr.pane = null;
    mgr.mode = 'grid';
    mgr.editId = null;
    mgr.delId = null;
    mgr.drag = null;
  }
  function setMode(mode) {
    if (mgr.drag || gridDrag) return;
        mgr.mode = mode;
      mgr.editId = null;
      mgr.delId = null;
      mgr.addCell = null;
      clearTimeout(mgr.delTimer);
      setMsg('');
      renderMgr();
      mgr.body.scrollTop = 0;
    }
    function openSite(site) {
    const p = mgr.pane;
    if (!p) return;
    if (isGmailSite(site)) {
      openPopupWindow(site);
      closeManager();
      return;
    }
    if (site.id !== ps(p).active) {
      loadSite(p, site);
      showToast(p.name + ': ' + site.name);
    }
    closeManager();
  }
    function hueFor(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
    return h % 360;
  }
  function deleteSite(site) {
    const list = state.sites;
    if (site.gh) {
      setMsg('GitHub app — delete the repo / Pages on GitHub to remove it', true);
      return;
    }
    if (list.length < 2) return;
    const idx = list.findIndex(function (x) {
      return x.id === site.id;
    });
    if (idx < 0) return;
    list.splice(idx, 1);
    reloadPanesShowing(site, list[Math.min(idx, list.length - 1)]);
    clearTimeout(mgr.delTimer);
    mgr.delId = null;
    persist();
    setMsg('Removed');
    renderMgr();
  }
  function startReorder(e, handle, li, site) {
    if (mgr.drag || mgr.editId) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const items = Array.prototype.slice.call(mgr.list.children);
    const from = items.indexOf(li);
    if (from < 0) return;
    e.preventDefault();
    mgr.drag = {
      id: site.id,
      li: li,
      items: items,
      handle: handle,
      pid: e.pointerId,
      from: from,
      to: from,
      startY: e.clientY,
      startScroll: mgr.body.scrollTop
    };
    try {
      handle.setPointerCapture(e.pointerId);
    } catch (err) {}
    li.classList.add('is-dragging');
  }
  function moveReorder(e) {
    const d = mgr.drag;
    if (!d || e.pointerId !== d.pid) return;
    const box = mgr.body.getBoundingClientRect();
    if (e.clientY < box.top + 40) mgr.body.scrollTop -= 10;
    else if (e.clientY > box.bottom - 40) mgr.body.scrollTop += 10;
    d.li.style.transform = 'translateY(' + (e.clientY - d.startY + (mgr.body.scrollTop - d.startScroll)) + 'px)';
    const others = d.items.filter(function (x) {
      return x !== d.li;
    });
    let to = 0;
    others.forEach(function (x) {
      const r = x.getBoundingClientRect();
      if (e.clientY > r.top + r.height / 2) to++;
    });
    d.to = to;
    others.forEach(function (x, i) {
      x.classList.toggle('drop-before', i === to);
      x.classList.toggle('drop-after', to === others.length && i === others.length - 1);
    });
  }
  function endReorder(cancelled) {
    const d = mgr.drag;
    if (!d) return;
    mgr.drag = null;
    try {
      d.handle.releasePointerCapture(d.pid);
    } catch (err) {}
    if (mgr.pane && !cancelled && d.to !== d.from) {
      const list = state.sites;
      const idx = list.findIndex(function (x) {
        return x.id === d.id;
      });
      if (idx >= 0) {
                const moved = list.splice(idx, 1)[0];
                list.splice(d.to, 0, moved);
        list.forEach(function (x) {
          delete x.pr;
          delete x.pc;
        });
        persist();
        setMsg('Order saved');
      }
    }
    renderMgr();
  }
  let gridDrag = null;
  let gridPreventClick = false;
  function startGridDrag(e, li, site) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (mgr.mode !== 'grid') return;
    gridDrag = {
      id: site.id,
      site: site,
      li: li,
      pid: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      isDragging: false,
      initialRect: li.getBoundingClientRect()
    };
    gridPreventClick = false;
    try {
      li.setPointerCapture(e.pointerId);
    } catch (err) {}
  }
    function moveGridDrag(e) {
    if (!gridDrag || gridDrag.pid !== e.pointerId) return;
    const dx = e.clientX - gridDrag.startX;
    const dy = e.clientY - gridDrag.startY;
    if (!gridDrag.isDragging && Math.hypot(dx, dy) > 8) {
      gridDrag.isDragging = true;
      gridPreventClick = true;
      gridDrag.li.classList.add('is-dragging');
      mgr.body.classList.add('arranging');
    }
        if (gridDrag.isDragging) {
        gridDrag.li.style.transform = 'translate(' + dx + 'px, ' + dy + 'px)';
        const box = mgr.body.getBoundingClientRect();
        if (e.clientY < box.top + 40) mgr.body.scrollTop -= 10;
        else if (e.clientY > box.bottom - 40) mgr.body.scrollTop += 10;
                          gridDrag.cell = hexCellAt(e.clientX, e.clientY);
                  showDropGhost(gridDrag.cell);
                }
              }
  function endGridDrag(e) {
    if (!gridDrag) return;
    const wasDragging = gridDrag.isDragging; // A clean pointerup with no drag is a TAP. Because the <li> holds pointer // capture, the browser sends the click to the <li> and never to the tile // <button>, so the tap has to launch the site from here.
    const tappedSite = !wasDragging && e && e.type === 'pointerup' && mgr.pane && mgr.mode === 'grid' ? gridDrag.site : null;
        gridDrag.li.classList.remove('is-dragging');
    gridDrag.li.style.transform = '';
        try {
      gridDrag.li.releasePointerCapture(gridDrag.pid);
    } catch (err) {}
    var dropCell = gridDrag.cell;
    var dragSite = gridDrag.site;
    hideDropGhost();
    mgr.body.classList.remove('arranging');
    gridDrag = null;
    if (wasDragging && mgr.pane && dropCell && e && e.type === 'pointerup') dropSiteOnCell(dragSite, dropCell.r, dropCell.c);
    setTimeout(function () {
      gridPreventClick = false;
    }, 50);
    if (tappedSite) openSite(tappedSite);
  }
  function buildViewRow(site, li) {
    const row = el('div', 'mgr-row');
    const handle = el('div', 'mgr-handle', '\u2261');
    handle.setAttribute('role', 'button');
    handle.setAttribute('aria-label', 'Drag to reorder ' + site.name);
    handle.title = 'Drag to reorder';
    handle.addEventListener('pointerdown', function (e) {
      startReorder(e, handle, li, site);
    });
    handle.addEventListener('pointermove', moveReorder);
    handle.addEventListener('pointerup', function () {
      endReorder(false);
    });
    handle.addEventListener('pointercancel', function () {
      endReorder(true);
    });
    handle.addEventListener('lostpointercapture', function () {
      endReorder(true);
    });
        function startEdit() {
      if (site.gh) return; // GitHub apps are locked
      mgr.editId = site.id;
      mgr.delId = null;
      setMsg('');
      renderMgr();
    }
    const open = el('button', 'mgr-open');
    open.type = 'button';
    open.appendChild(el('span', 'mgr-name', site.name));
    open.appendChild(el('span', 'mgr-url', site.url));
    open.addEventListener('click', startEdit);
    const edit = el('button', 'mgr-btn', 'Edit');
    edit.type = 'button';
    edit.addEventListener('click', startEdit);
    const del = el('button', 'mgr-btn danger', mgr.delId === site.id ? 'Sure?' : 'Delete');
    del.type = 'button';
    del.disabled = state.sites.length < 2;
    del.title = state.sites.length < 2 ? 'You need at least one app' : '';
    del.addEventListener('click', function () {
      if (mgr.delId === site.id) {
        deleteSite(site);
        return;
      }
      mgr.delId = site.id;
      clearTimeout(mgr.delTimer);
            mgr.delTimer = setTimeout(function () {
            mgr.delId = null;
            renderMgr();
          }, 3000);
          renderMgr();
        });
        row.appendChild(handle);
        row.appendChild(open);
        if (!site.gh) {
          row.appendChild(edit);
          row.appendChild(del);
        }
        return row;
      }
      function buildEditRow(site) {
        const wrap = el('div', 'mgr-edit');
    const nameIn = el('input', 'mgr-in');
    nameIn.type = 'text';
    nameIn.value = site.name;
    nameIn.maxLength = 40;
    nameIn.placeholder = 'Name';
    nameIn.setAttribute('aria-label', 'Site name');
    const urlIn = el('input', 'mgr-in');
    urlIn.type = 'text';
    urlIn.value = site.url;
    urlIn.placeholder = 'Address, e.g. aggr.trade';
    urlIn.setAttribute('aria-label', 'Site address');
    urlIn.setAttribute('inputmode', 'url');
    urlIn.setAttribute('autocapitalize', 'off');
    urlIn.setAttribute('autocomplete', 'off');
    urlIn.spellcheck = false;
    const btns = el('div', 'mgr-edit-btns');
    const saveBtn = el('button', 'mgr-btn primary', 'Save');
    saveBtn.type = 'button';
    const cancelBtn = el('button', 'mgr-btn', 'Cancel');
    cancelBtn.type = 'button';
    btns.appendChild(saveBtn);
    btns.appendChild(cancelBtn);
    function save() {
      const url = normalizeUrl(urlIn.value);
      if (!url) {
        setMsg('That address isn’t valid — use https://… or a domain like aggr.trade', true);
        return;
      }
      const changedUrl = url !== site.url;
      site.name = cleanName(nameIn.value, url);
      site.url = url;
      mgr.editId = null;
      if (changedUrl) reloadPanesShowing(site);
      persist();
      setMsg('Saved');
      renderMgr();
    }
    saveBtn.addEventListener('click', save);
    cancelBtn.addEventListener('click', function () {
      mgr.editId = null;
      setMsg('');
      renderMgr();
    });
    [nameIn, urlIn].forEach(function (inp) {
      inp.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          save();
        }
      });
    });
    wrap.appendChild(nameIn);
    wrap.appendChild(urlIn);
    wrap.appendChild(btns);
    setTimeout(function () {
      nameIn.focus();
    }, 0);
    return wrap;
  }
  function renderMgr() {
    if (!mgr.pane) return;
    const s = ps(mgr.pane);
    const editing = mgr.mode === 'edit';
        mgr.grid.hidden = editing;
        mgr.list.hidden = !editing;
        mgr.hint.hidden = !editing;
    mgr.addBox.hidden = editing || !mgr.addCell;
        mgr.title.textContent = editing ? 'Edit apps' : 'Apps';
    mgr.grid.textContent = '';
    mgr.list.textContent = '';
    if (!editing) {
      state.sites.forEach(function (site) {
        var li = el('li');
        li.setAttribute('data-id', site.id);
        var b = el('button', 'mgr-tile' + (site.id === s.active ? ' is-active' : ''));
        b.type = 'button';
        b.title = site.name + ' — ' + site.url;
        b.setAttribute('aria-label', site.name);
        paintHiveFace(b, site);
        b.addEventListener('click', function (e) {
          if (gridPreventClick) {
            e.preventDefault();
            e.stopPropagation();
            return;
          }
                    openSite(site);
            });
            li.addEventListener('pointerdown', function (e) {
              if (e.target.closest && e.target.closest('.mgr-del')) return;
              startGridDrag(e, li, site);
            });
            li.addEventListener('pointermove', moveGridDrag);
            li.addEventListener('pointerup', endGridDrag);
            li.addEventListener('pointercancel', endGridDrag);
            li.addEventListener('lostpointercapture', endGridDrag);
            li.appendChild(b);
            // Delete "x" (only visible while the settings gear panel is open, see CSS)
            var delBtn = el('button', 'mgr-del', '\u2715');
            delBtn.type = 'button';
            delBtn.title = 'Delete ' + site.name;
            delBtn.setAttribute('aria-label', 'Delete ' + site.name);
                        delBtn.addEventListener('click', function (e) {
                e.preventDefault();
                e.stopPropagation();
                if (state.sites.length < 2) {
                  setMsg('You need at least one app', true);
                  return;
                }
                deleteSite(site);
              });
              if (!site.gh) li.appendChild(delBtn); // GitHub apps have no delete button
              mgr.grid.appendChild(li);
            });
    } else {
      state.sites.forEach(function (site) {
        const li = el('li', 'mgr-item' + (site.id === s.active ? ' is-active' : ''));
        li.appendChild(site.id === mgr.editId ? buildEditRow(site) : buildViewRow(site, li));
                mgr.list.appendChild(li);
            });
          }
          layoutHive();
          if (mgr.addCell && !editing) showDropGhost(mgr.addCell);
          renderSyncStatus();
        }
        function addSite() {
    if (!mgr.pane) return;
    const url = normalizeUrl(mgr.urlIn.value);
    if (!url) {
      setMsg('Enter a valid address — e.g. aggr.trade or https://example.com', true);
      return;
    }
    if (state.sites.length >= MAX_SITES) {
      setMsg('Limit of ' + MAX_SITES + ' apps', true);
      return;
    }
        var newSite = { id: newId(), name: cleanName(mgr.nameIn.value, url), url: url };
                siteHistory.record(url);
      if (mgr.addCell) {
        // Freeze where everything sits now, then put the new app exactly in the tapped box.
                var curPlaces = hiveEff.places || {};
          var rowsNow = hiveEff.rows;
          state.sites.forEach(function (s) {
            var pl = curPlaces[s.id];
            if (pl) {
              s.pr = rowsNow - 1 - pl.r;
              s.pc = pl.c;
            }
          });
          newSite.pr = rowsNow - 1 - mgr.addCell.r;
          newSite.pc = mgr.addCell.c;
        }
      state.sites.push(newSite);
      mgr.nameIn.value = '';
      mgr.urlIn.value = '';
      mgr.addCell = null;
      mgr.addBox.hidden = true;
      hideDropGhost();
      persist();
      setMsg('Added');
      renderMgr();
    }
    $('mgrAddBtn').addEventListener('click', addSite);
    [mgr.nameIn, mgr.urlIn].forEach(function (inp) {
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        addSite();
      }
    });
  });
  // ── Add an app straight into a grid box: tap an empty box ──
    function setAddCell(cell) {
    mgr.addCell = cell;
    mgr.addBox.hidden = !cell;
    if (cell) {
      showDropGhost(cell);
      setTimeout(function () {
        mgr.urlIn.focus();
      }, 0);
    } else {
      hideDropGhost();
    }
  }
  mgr.grid.addEventListener('click', function (e) {
    // Only taps on empty space land here (app tiles handle their own taps).
    if (e.target !== mgr.grid || mgr.mode !== 'grid' || !hiveEff.w) return;
    mgr.panel.hidden = true;
    var g = mgr.grid.getBoundingClientRect();
        var c = Math.floor((e.clientX - g.left) / hiveEff.w);
      var r = Math.floor((e.clientY - g.top) / hiveEff.h);
      if (c < 0 || c >= hiveEff.cols || r < 0 || r >= hiveEff.rows) return;
            if (mgr.addCell && mgr.addCell.r === r && mgr.addCell.c === c) {
          setAddCell(null);
          return;
        }
        setAddCell({ r: r, c: c });
      });
    $('mgrAddCancel').addEventListener('click', function () {
      setAddCell(null);
    });
  // Floating settings button (bottom right)
  mgr.fab.addEventListener('click', function (e) {
    e.stopPropagation();
    mgr.panel.hidden = !mgr.panel.hidden;
  });
  // Close the popup as soon as you tap anywhere outside it (other pane, divider, taskbar...)
  document.addEventListener(
    'pointerdown',
    function (e) {
      if (!mgrIsOpen() || mgr.el.contains(e.target)) return;
      if (Date.now() - mgr.openedAt < 400) return;
      if (mgr.drag || gridDrag) return;
      closeManager();
    },
    true
  );
  document.addEventListener('keydown', function (e) {
        if (e.key !== 'Escape' || !mgrIsOpen()) return;
    if (mgr.addCell) {
      setAddCell(null);
      return;
    }
    if (!mgr.panel.hidden) {
      mgr.panel.hidden = true;
      return;
    }
        if (mgr.editId) {
        mgr.editId = null;
        setMsg('');
        renderMgr();
      } else if (mgr.mode === 'edit') setMode('grid');
      else closeManager();
    });
    function ensureBgAiShown(p) {
      if (!p || !p.container) return;
      if (visibleKeys().indexOf(p.key) < 0) {
        p.container.hidden = false;
        p.container.classList.add('bg-ai');
        p.container.style.left = '0%';
        p.container.style.top = '0%';
        p.container.style.width = '100%';
        p.container.style.height = '100%';
      }
    }
    function isAiPaneCandidate(p) {
      if (!p || !p.view || !p.view.contentWindow) return false;
      var src = p.view.getAttribute('src') || p.view.src || '';
      if (window.__aiReadyPanes && window.__aiReadyPanes[p.key] && hasSrc(p)) return true;
      return !!(window.__isAiUrl && window.__isAiUrl(src));
    }
    function resolveAiPaneForBridge(exceptPane) {
      var vis = visibleKeys();
      if (focusKey && vis.indexOf(focusKey) >= 0 && panes[focusKey] && panes[focusKey] !== exceptPane && isAiPaneCandidate(panes[focusKey])) {
        window.__aiPaneKey = focusKey;
        return panes[focusKey];
      }
      if (window.__aiPaneKey && panes[window.__aiPaneKey]) {
        var curAi = panes[window.__aiPaneKey];
        if (curAi !== exceptPane && isAiPaneCandidate(curAi)) return curAi;
      }
      var order = vis.concat(PANE_KEYS.filter(function (k) { return vis.indexOf(k) < 0; }));
      var i, o;
      for (i = 0; i < order.length; i++) {
        o = panes[order[i]];
        if (!o || o === exceptPane) continue;
        if (window.__aiReadyPanes && window.__aiReadyPanes[o.key] && isAiPaneCandidate(o)) {
          window.__aiPaneKey = o.key;
          return o;
        }
      }
      for (i = 0; i < order.length; i++) {
        o = panes[order[i]];
        if (!o || o === exceptPane) continue;
        if (isAiPaneCandidate(o)) {
          window.__aiPaneKey = o.key;
          return o;
        }
      }
      return null;
    }
    window.__broadcastNutsMode = function (on, exceptPane) {
      window.__nutsMode = !!on;
      var seen = {};
      PANE_KEYS.forEach(function (k) {
        var o = panes[k];
        if (!o || o === exceptPane || !o.view || !o.view.contentWindow) return;
        if (isAiPaneCandidate(o) || visibleKeys().indexOf(k) >= 0) {
          if (seen[k]) return;
          seen[k] = true;
          try { o.view.contentWindow.postMessage({ nutsMode: !!on }, '*'); } catch (e) {}
        }
      });
    };
    window.addEventListener('message', function (event) {
      const pane = paneFromSource(event.source);
    if (!pane) return;
    const data = event.data;
    if (!data || typeof data !== 'object') return;
    if (data.splitViewTap === true || data.splitViewMenu === true) setFocus(pane.key);
    if (data.splitViewTap === true) closeTileMenu();
    if (data.splitViewReady === true) {
      markReady(pane);
      return;
    }
    // A tap inside a framed page = tap outside the popup → close it
        if (data.splitViewTap === true) {
      if (mgrIsOpen() && Date.now() - mgr.openedAt > 400) closeManager();
      return;
    }
    // Double tap / double click no longer opens the apps menu
    if (data.splitViewMenu === true) {
      return;
    }
        // ── Bot /dev pane bridge (Nuts Mode + Gemini Voice) ──
    if (data.botDevPaneReady === true) {
      window.__botPaneKey = pane.key;
      if (typeof data.botNutsMode === 'boolean') window.__botNutsActive = data.botNutsMode;
      return;
    }
        if (data.extVoiceReq === 'toggle') {
      window.__botPaneKey = pane.key;
      if (typeof window.__devVoiceToggle === 'function') {
        window.__devVoiceToggle(pane.key, data.autoSend === true);
      }
      return;
    }
        // ── AI loop bridge: universal content-ai.js (any AI pane) <-> tool pane ──
        if (data.aiPaneReady === true) {
          window.__aiPaneKey = pane.key;
          if (!window.__aiReadyPanes) window.__aiReadyPanes = {};
          window.__aiReadyPanes[pane.key] = { site: data.aiSite || '', ts: Date.now() };
          ensureBgAiShown(pane);
          if (window.__nutsMode === true || window.__botNutsActive === true) {
            try { pane.view.contentWindow.postMessage({ nutsMode: true }, '*'); } catch (e) {}
          }
          return;
        }
        if (data.aiStreaming === true) {
          window.__aiPaneKey = pane.key;
          if (!window.__aiReadyPanes) window.__aiReadyPanes = {};
          window.__aiReadyPanes[pane.key] = { site: data.aiSite || '', ts: Date.now() };
          if (window.__apkLoopRepo || window.__uniLoopRepo) return;
          visibleKeys().map(function (k) { return panes[k]; }).forEach(function (o) {
            if (o && o !== pane && o.view && o.view.contentWindow) {
              try { o.view.contentWindow.postMessage({ aiStreaming: true, aiSite: data.aiSite || '' }, '*'); } catch (e) {}
            }
          });
          return;
        }
    if (typeof data.aiError === 'string' && data.aiError) {
      if (window.__apkLoopRepo || window.__uniLoopRepo) return;
      if (typeof devToast === 'function') devToast('⚠️ AI pane: ' + data.aiError, 5000);
      visibleKeys().map(function (k) { return panes[k]; }).forEach(function (o) {
        if (o && o !== pane && o.view && o.view.contentWindow) {
          try { o.view.contentWindow.postMessage({ aiError: data.aiError }, '*'); } catch (e) {}
        }
      });
      return;
    }
    if (typeof data.nutsMode === 'boolean') {
      if (pane.key === window.__botPaneKey) window.__botNutsActive = data.nutsMode;
      window.__broadcastNutsMode(data.nutsMode, pane);
      return;
    }
    // Clipboard helper for the patch tool: its pane cannot touch the clipboard while you are in the AI pane, this page can.
    // Allowed origins: GitHub Pages tools + Render bot URLs + localhost.
    if (typeof data.copyToClipboard === 'string' || data.readClipboard === true) {
      var allowTool = event.origin === 'https://888znq.github.io' ||
        /^https:\/\/[a-z0-9-]+\.onrender\.com$/i.test(event.origin) ||
        /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(event.origin);
      var cbReply = function (m) { try { pane.view.contentWindow.postMessage(m, '*'); } catch (e) {} };
      if (!allowTool) {
        cbReply(data.readClipboard === true ? { clipboardError: true, why: 'origin ' + event.origin + ' not allowed' } : { copyResult: false, why: 'origin ' + event.origin + ' not allowed' });
        return;
      }
          if (data.readClipboard === true) {
            navigator.clipboard.readText().then(function (t) { cbReply({ clipboardText: t || '' }); }, function (er) { cbReply({ clipboardError: true, why: String((er && er.message) || er) }); });
          } else {
            var cbText = data.copyToClipboard;
            navigator.clipboard.writeText(cbText).then(function () { cbReply({ copyResult: true }); }, function (er) {
              var ok = false;
              try {
                var ta = document.createElement('textarea');
                ta.value = cbText;
                ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
                document.body.appendChild(ta);
                ta.select();
                ok = document.execCommand('copy');
                ta.remove();
              } catch (e2) {}
              cbReply({ copyResult: ok, why: ok ? '' : String((er && er.message) || er) });
            });
          }
          return;
        }
                                                if (typeof data.aiReply === 'string' || typeof data.sendToAI === 'string') {
                          var fromAi = typeof data.aiReply === 'string';
                          if (fromAi) {
                            window.__aiPaneKey = pane.key;
                            if (!window.__aiReadyPanes) window.__aiReadyPanes = {};
                            window.__aiReadyPanes[pane.key] = { site: data.aiSite || '', ts: Date.now() };
                            if (window.__apkLoopRepo || window.__uniLoopRepo) return;
                          }
                          if (!fromAi && window.AI_AUTO_PASTE !== true && data.nuts !== true) return; // tool -> AI auto-paste is OFF: you paste into the AI yourself
                          if (!fromAi && data.sendToAI.length > 120000) {
                            try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(data.sendToAI).catch(function () {}); } catch (e) {}
                            var bigErr = 'Payload too large (' + Math.round(data.sendToAI.length / 1000) + 'k) for auto-paste — copied to clipboard';
                            if (typeof devToast === 'function') devToast('⚠️ ' + bigErr, 6000);
                            try { pane.view.contentWindow.postMessage({ aiError: bigErr }, '*'); } catch (e) {}
                            return;
                          }
                          var aiTargets = [];
                          if (!fromAi) {
                            var aiTargetPane = resolveAiPaneForBridge(pane);
                            if (aiTargetPane) {
                              ensureBgAiShown(aiTargetPane);
                              aiTargets = [aiTargetPane];
                            } else {
                              aiTargets = visibleKeys().map(function (k) { return panes[k]; }).filter(function (o) {
                                return o !== pane && o.view && o.view.contentWindow;
                              });
                            }
                            if (!aiTargets.length) {
                              var noAiErr = 'No AI tab found: open an AI chatbot (Gemini, Claude, ChatGPT, Mistral, Kimi, Qwen, etc.) in a tab first';
                              if (typeof devToast === 'function') devToast('⚠️ ' + noAiErr, 5000);
                              try { pane.view.contentWindow.postMessage({ aiError: noAiErr }, '*'); } catch (e) {}
                              return;
                            }
                          } else {
                            aiTargets = visibleKeys().map(function (k) { return panes[k]; }).filter(function (o) {
                              return o !== pane && o.view && o.view.contentWindow;
                            });
                            if (window.__botPaneKey && panes[window.__botPaneKey] && panes[window.__botPaneKey] !== pane) {
                              var botP = panes[window.__botPaneKey];
                              if (botP.view && botP.view.contentWindow && aiTargets.indexOf(botP) < 0) aiTargets.push(botP);
                            }
                          }
                          aiTargets.forEach(function (o) {
                            try {
                              if (!fromAi && data.nuts === true) o.view.contentWindow.postMessage({ nutsMode: true }, '*');
                              o.view.contentWindow.postMessage(fromAi ? { aiReply: data.aiReply, aiCode: data.aiCode || [], aiSite: data.aiSite || '', aiFinal: data.aiFinal === true } : { sendToAI: data.sendToAI, nuts: data.nuts === true }, '*');
                            } catch (e) {}
                          });
                          return;
                        }
        var tradeMsg = data.trinityOS_trade;
                if (tradeMsg && typeof tradeMsg === 'object') {
                  var tPair = String(tradeMsg.pair || '').trim();
                  var tAmt = Number(tradeMsg.amount);
                  if (!/^[A-Za-z0-9]{3,12}$/.test(tPair) || !isFinite(tAmt) || tAmt <= 0 || (tradeMsg.direction !== 'buy' && tradeMsg.direction !== 'sell')) return;
                  var tTargets = visibleKeys()
                    .map(function (k) {
                      return panes[k];
                    })
                    .filter(function (o) {
                      return o !== pane && o.view && o.view.contentWindow;
                    });
                  if (!tTargets.length) {
                    devLog('RELAY', 'no target pane for trade ' + tPair);
                    return;
                  }
                        tTargets.forEach(function (other) {
                        devLog('RELAY', 'TRADE ' + tradeMsg.direction + ' ' + tPair + ' ' + pane.key + ' -> ' + other.key);
                        try {
                          other.view.contentWindow.postMessage({ trinityOS_trade: { pair: tPair, amount: tAmt, direction: tradeMsg.direction } }, '*');
                        } catch (e) {}
                      });
                      return;
                    }
                    var rawPair = typeof data.trinityOS_pair === 'string' ? data.trinityOS_pair.trim() : '';
                    var cleanPair = /^[A-Za-z0-9]{3,12}$/.test(rawPair) ? rawPair : '';
                    var relayDir = String(data.forecast || data.trinityOS_dir || '').toUpperCase();
                    var hasDir = relayDir === 'BUY' || relayDir === 'SELL';
                    var relaySid = typeof data.sigId === 'string' && data.sigId && data.sigId.length <= 200 ? data.sigId : '';
                    if (data.trinityOS_pair != null && !cleanPair) return;
                    if (!cleanPair && !(hasDir && relaySid)) return;
                    const relayKeys = visibleKeys();
                    const targets = relayKeys
                      .map(function (k) {
                        return panes[k];
                      })
                      .filter(function (o) {
                        return o !== pane && o.view && o.view.contentWindow;
                      });
                    if (!targets.length) {
                      devLog('RELAY', 'no target pane for ' + (cleanPair || relayDir));
                      return;
                    }
                    targets.forEach(function (other) {
                      var relayMsg = {};
                      if (cleanPair) relayMsg.trinityOS_pair = cleanPair;
                      if (hasDir) {
                        relayMsg.trinityOS_dir = relayDir;
                        relayMsg.forecast = relayDir;
                      }
                      if (relaySid) relayMsg.sigId = relaySid;
                      devLog('RELAY', (cleanPair || 'ACTIVE') + ' ' + pane.key + ' -> ' + other.key + (hasDir ? ' ' + relayDir : ''));
                      try {
                        other.view.contentWindow.postMessage(relayMsg, '*');
                      } catch (e) {}
                    });
                  });
            function fixPoCookies() {
        return new Promise(function (resolve) {
          try {
            if (!chrome || !chrome.runtime || !chrome.runtime.sendMessage) { resolve(); return; }
            var done = false;
            var timer = setTimeout(function () { if (!done) { done = true; resolve(); } }, 600);
            chrome.runtime.sendMessage({ type: 'FIX_PO_COOKIES' }, function () {
              void chrome.runtime.lastError;
              if (!done) { done = true; clearTimeout(timer); resolve(); }
            });
          } catch (e) {
            resolve();
          }
        });
      }
        async function installFrameRule() {
        try {
          await fixPoCookies();
          if (!chrome || !chrome.tabs || !chrome.tabs.getCurrent || !chrome.declarativeNetRequest || !chrome.declarativeNetRequest.updateSessionRules) return;
          var tab = await chrome.tabs.getCurrent();
          var strip = {
            type: 'modifyHeaders',
            responseHeaders: [
              { header: 'X-Frame-Options', operation: 'remove' },
              { header: 'Frame-Options', operation: 'remove' },
              { header: 'Content-Security-Policy', operation: 'remove' },
              { header: 'Content-Security-Policy-Report-Only', operation: 'remove' },
              { header: 'Cross-Origin-Resource-Policy', operation: 'remove' },
              { header: 'Cross-Origin-Embedder-Policy', operation: 'remove' },
              { header: 'Cross-Origin-Opener-Policy', operation: 'remove' }
            ]
          };
          var tabCond = tab && tab.id != null
            ? { tabIds: [tab.id], resourceTypes: ['sub_frame'] }
            : { initiatorDomains: [chrome.runtime.id], resourceTypes: ['sub_frame'] };
          var SESSION_RULE_ID_AI = 9004;
          var AI_FRAME_DOMAINS = [
            'chatgpt.com', 'openai.com', 'oaistatic.com', 'oaiusercontent.com',
            'claude.ai', 'anthropic.com',
            'gemini.google.com', 'aistudio.google.com',
            'deepseek.com',
            'qwen.ai', 'qwenlm.ai', 'tongyi.aliyun.com',
            'kimi.com', 'kimi.ai', 'moonshot.cn',
            'grok.com', 'x.ai',
            'mistral.ai',
            'perplexity.ai',
            'z.ai',
            'poe.com',
            'openrouter.ai',
            'copilot.microsoft.com',
            'challenges.cloudflare.com'
          ];
          var poApiCond = tab && tab.id != null
            ? { tabIds: [tab.id], requestDomains: PO_FRAME_DOMAINS, resourceTypes: ['sub_frame', 'xmlhttprequest', 'websocket', 'script', 'other'] }
            : { requestDomains: PO_FRAME_DOMAINS, resourceTypes: ['sub_frame', 'xmlhttprequest', 'websocket', 'script', 'other'] };
          var aiApiCond = tab && tab.id != null
            ? { tabIds: [tab.id], requestDomains: AI_FRAME_DOMAINS, resourceTypes: ['sub_frame', 'xmlhttprequest', 'websocket', 'script', 'other'] }
            : { requestDomains: AI_FRAME_DOMAINS, resourceTypes: ['sub_frame', 'xmlhttprequest', 'websocket', 'script', 'other'] };
          await chrome.declarativeNetRequest.updateSessionRules({
            removeRuleIds: [SESSION_RULE_ID, SESSION_RULE_ID_SW, SESSION_RULE_ID_PO, SESSION_RULE_ID_AI],
            addRules: [
              {
                id: SESSION_RULE_ID,
                priority: 2,
                action: strip,
                condition: tabCond
              },
              {
                id: SESSION_RULE_ID_SW,
                priority: 2,
                action: strip,
                condition: { tabIds: [-1], resourceTypes: ['sub_frame', 'xmlhttprequest', 'other'] }
              },
              {
                id: SESSION_RULE_ID_PO,
                priority: 3,
                action: strip,
                condition: poApiCond
              },
              {
                id: SESSION_RULE_ID_AI,
                priority: 3,
                action: strip,
                condition: aiApiCond
              }
            ]
          });
        } catch (e) {
          console.warn('[SPLIT] frame rule failed', e);
        }
      }
      function applyRemote(raw) {
    const remote = normalizeState(raw);
    if (!remote || remote.ts <= state.ts || dirty || dragging || gridDrag) return;
    const before = visibleKeys();
    state.layout = remote.layout;
    state.sites = remote.sites;
    PANE_KEYS.forEach(function (k) {
      const rp = remote.panes[k];
      if (!rp) return;
      // a pane that was not open yet takes the site the other device had in it
      if (!hasSrc(panes[k])) state.panes[k].active = rp.active;
      state.panes[k].zoom = rp.zoom;
    });
    const now = visibleKeys();
    before.forEach(function (k) {
      if (now.indexOf(k) < 0) retirePane(k);
    });
    applyStateToUI();
    now.forEach(function (k) {
      if (hasSrc(panes[k]) && !findSite(state.panes[k].active)) loadSite(panes[k], state.sites[0], { persist: false });
    });
    ensureLoaded();
    state.ts = remote.ts;
    writeLocal();
    if (mgrIsOpen() && !mgr.drag && !gridDrag) renderMgr();
  }
