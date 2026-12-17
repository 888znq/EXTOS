// Panes, layout tree, tiling, drag/drop, orientation, fullscreen, and site history.
'use strict';

  // ════════ PANES: six fixed slots (min 1, max 6 shown). The layout decides which are visible. ════════
  const PANE_KEYS = ['top', 'bottom', 'third', 'fourth', 'fifth', 'sixth'];
  const PANE_SUFFIX = { top: 'Top', bottom: 'Bottom', third: 'Third', fourth: 'Fourth', fifth: 'Fifth', sixth: 'Sixth' };
  const MIN_PANES = 1;
  const MAX_PANES = 6;
  const frame = document.getElementById('frame');
  const panesWrapper = document.getElementById('panesWrapper');
  const GRIP_SVG =
    '<svg viewBox="0 0 12 12" width="12" height="12" fill="currentColor" aria-hidden="true" style="display:block">' +
    '<circle cx="4" cy="3" r="1"/><circle cx="8" cy="3" r="1"/><circle cx="4" cy="6" r="1"/><circle cx="8" cy="6" r="1"/>' +
        '<circle cx="4" cy="9" r="1"/><circle cx="8" cy="9" r="1"/></svg>';
    const SWAP_SVG =
      '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="display:block;margin:auto">' +
      '<path d="M2.5 5.5h10M10 3l2.5 2.5L10 8"/><path d="M13.5 10.5h-10M6 8l-2.5 2.5L6 13"/></svg>';
  function buildPane(k) {
    const S = PANE_SUFFIX[k];
    const c = document.createElement('div');
    c.className = 'pane';
    c.id = 'pane' + S;
    c.setAttribute('data-pane', k);
    c.hidden = true;
    c.innerHTML =
      '<div class="pane-bar">' +
      '<div class="pane-grip" title="Drag onto another pane to swap, or onto its edge to dock here" aria-label="Move pane">' + GRIP_SVG + '</div>' +
            '<div class="pane-title" title="Tap to pick a site \u00b7 drag to move"></div>' +
      '<button class="pane-btn pane-swap" type="button" title="Swap with the next pane" aria-label="Swap with the next pane">' + SWAP_SVG + '</button>' +
      '<button class="pane-btn pane-add"type="button" title="Split this pane" aria-label="Split this pane">+</button>' +
      '<button class="pane-btn pane-close" type="button" title="Close pane" aria-label="Close pane">&times;</button>' +
      '</div>' +
            '<div class="pane-body">' +
      '<iframe id="view' + S + '" title="Pane" allow="clipboard-read; clipboard-write; microphone"></iframe>' +
      '<div class="tap-catcher" id="catcher' + S + '">Page unavailable or still loading &mdash; long-press to pick a site</div>' +
      '<div class="zoom-controls">' +
      '<div class="zoom-btn zout" id="zoomOut' + S + '" role="button" aria-label="Zoom out">&minus;</div>' +
            '<div class="zoom-btn zin" id="zoomIn' + S + '" role="button" aria-label="Zoom in">+</div>' +
      '<div class="zoom-btn zpo" id="panesOnly' + S + '" role="button" aria-label="Show only panes" title="Show only panes (hide top and bottom bars)"><svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="display:block;pointer-events:none"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4"/></svg></div>' +
      '</div>' +
      '</div>';
    panesWrapper.appendChild(c);
    return {
      key: k,
      name: 'Pane',
      container: c,
      grip: c.querySelector('.pane-grip'),
      title: c.querySelector('.pane-title'),
            btnSwap: c.querySelector('.pane-swap'),
      btnAdd: c.querySelector('.pane-add'),
      btnClose: c.querySelector('.pane-close'),
      view: c.querySelector('iframe'),
      catcher: c.querySelector('.tap-catcher'),
      zoomIn: c.querySelector('.zin'),
      zoomOut: c.querySelector('.zout'),
      timer: 0
    };
  }
  const panes = {};
  PANE_KEYS.forEach(function (k) {
    panes[k] = buildPane(k);
  });

  // Pane page loads / failures
  PANE_KEYS.forEach(function (k) {
    const f = panes[k].view;
    f.addEventListener('load', function () {
      devLog('PANE', k + ' loaded: ' + (f.src || ''));
    });
    f.addEventListener('error', function () {
      devLog('ERROR', k + ' failed to load: ' + (f.src || ''));
    });
  });

  // App / browser events
  document.addEventListener('visibilitychange', function () {
    devLog('APP', 'visibility: ' + document.visibilityState);
  });
  document.addEventListener('fullscreenchange', function () {
    devLog('APP', 'fullscreen: ' + (document.fullscreenElement ? 'on' : 'off'));
  });
  window.addEventListener('online', function () {
    devLog('APP', 'network online');
  });
  window.addEventListener('offline', function () {
    devLog('APP', 'network offline');
  });
  devLog('APP', '=== Session start === ' + location.href);

    const MIN_RATIO = 0.15;
  const MAX_RATIO = 0.85;
  const ZOOM_MIN = 0.3;
  const ZOOM_MAX = 3;
  const ZOOM_STEP = 0.01;
    const LOCAL_KEY = 'split-view:state:v2';
  const QUAD_KEY = 'split-view:quad'; // old 4-pane divider positions (only read when converting an old save)
    const MAX_SITES = 200;
  const SAVE_DELAY_MS = 800;
  const REMOTE_WAIT_MS = 2000;
  const SESSION_RULE_ID = 9001;
  const SESSION_RULE_ID_SW = 9002;
  const SESSION_RULE_ID_PO = 9003;
  const PO_FRAME_DOMAINS = ['po.trade', 'pocketoption.com', 'po.market'];
  const FALLBACK_MS = 3000;
  function $(id) {
    return document.getElementById(id);
  }
  function clamp(n, lo, hi) {
    return Math.min(hi, Math.max(lo, n));
  }
  function safeGet(key) {
    try {
      const v = localStorage.getItem(key);
      return v === null ? null : v;
    } catch (e) {
      return null;
    }
  }
  function safeSet(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (e) {}
  }
  function newId() {
    return 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }
    // "www.aggr.trade" -> "aggr", "shop.example.co.uk" -> "shop.example", IPs / localhost are left alone
  function stripTld(host) {
    host = String(host || '').toLowerCase().replace(/^www\./, '');
    if (!host || host.indexOf('.') < 0 || host.indexOf(':') >= 0 || /^[\d.]+$/.test(host)) return host;
    var parts = host.split('.');
    var n = parts.length;
    var cut = n >= 3 && parts[n - 1].length === 2 && /^(co|com|org|net|gov|edu|ac)$/.test(parts[n - 2]) ? 2 : 1;
    return parts.slice(0, n - cut).join('.') || host;
  }
  function labelFor(url) {
    try {
      const u = new URL(url);
      if (u.hostname === '888znq.github.io') {
        return u.pathname.split('/').filter(Boolean)[0] || u.hostname;
      }
      return stripTld(u.hostname);
    } catch (e) {
      return url;
    }
  }
  // Name shown on a tile: a stored name that is just a domain (e.g. "aggr.trade") loses its ending
  function siteDisplayName(site) {
    var n = String((site && site.name) || '').trim();
    if (/^[^\s]+\.[a-z]{2,}$/i.test(n)) n = stripTld(n);
    return n || labelFor(site && site.url);
  }
  function normalizeUrl(input) {
    let s = String(input == null ? '' : input).trim();
    if (!s) return null;
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) {
      if (/^(javascript|data|blob|file|filesystem|about|chrome|chrome-extension|vbscript):/i.test(s)) return null;
      s = 'https://' + s;
    }
    try {
      const u = new URL(s);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
      if (!u.hostname) return null;
      return u.href;
    } catch (e) {
      return null;
    }
  }
  function cleanName(name, url) {
    const n = String(name == null ? '' : name).trim().slice(0, 40);
    return n || labelFor(url);
  }
  function defaultSites() {
    return {
      top: [
        { id: 'fft', name: 'FFT', url: 'https://888znq.github.io/FFT/' },
        { id: 'sys', name: 'SYS', url: 'https://888znq.github.io/SYS/' },
        { id: 'mip', name: 'MIP', url: 'https://888znq.github.io/MIP/' },
        { id: 'cmp', name: 'CMP', url: 'https://888znq.github.io/CMP/' },
        { id: 'aggr', name: 'aggr.trade', url: 'https://aggr.trade/' }
      ],
      bottom: [
        { id: 'olymp', name: 'OlympTrade', url: 'https://olymptrade.com/platform' },
        { id: 'rtn', name: 'RTN', url: 'https://888znq.github.io/RTN/' },
        { id: 'tnl', name: 'TNL', url: 'https://888znq.github.io/TNL/' },
        { id: 'img', name: 'Images', url: 'https://images.google.com/' },
        { id: 'gem', name: 'Gemini', url: 'https://gemini.google.com/' },
        { id: 'nte', name: 'NTE', url: 'https://888znq.github.io/NTE/' },
        { id: 'fil', name: 'FIL', url: 'https://888znq.github.io/FIL/' },
        { id: 'ptt', name: 'PTT', url: 'https://888znq.github.io/PTT/' }
      ]
    };
  }
  // ════════ LAYOUT TREE ════════
  // state.layout is a tree:
  //   leaf  = { p: 'top' }                                   one pane
  //   split = { d: 'r' | 'c', s: [shares], k: [children], g?: 1 }
  //           d: 'r' = children side by side, 'c' = children stacked
  //           s: share of each child (adds up to 1)
  //           g: grid flag (the rows of a grid move their dividers together)
  function isLeaf(n) {
    return !!n && typeof n.p === 'string';
  }
  function leafNode(k) {
    return { p: k };
  }
  function leavesOf(n, out) {
    out = out || [];
    if (isLeaf(n)) out.push(n.p);
    else n.k.forEach(function (c) {
      leavesOf(c, out);
    });
    return out;
  }
  function evenSizes(n) {
    const a = [];
    for (let i = 0; i < n; i++) a.push(1 / n);
    return a;
  }
  function makeSplit(d, kids, g) {
    const n = { d: d, s: evenSizes(kids.length), k: kids };
    if (g) n.g = 1;
    return n;
  }
  function numIn(v, lo, hi, fallback) {
    v = Number(v);
    return isFinite(v) ? clamp(v, lo, hi) : fallback;
  }
  function normSizes(sizes) {
    let sum = 0;
    sizes.forEach(function (s) {
      sum += s;
    });
    if (!(sum > 0)) return evenSizes(sizes.length);
    const out = sizes.map(function (s) {
      return s / sum;
    });
    // a sliver is never a good size: fall back to an even split
    for (let i = 0; i < out.length; i++) if (out[i] < 0.02) return evenSizes(out.length);
    return out;
  }
  // Rebuilds a layout from saved data. Returns null when it is unusable.
  function cleanLayout(raw, used) {
    if (!raw || typeof raw !== 'object') return null;
    if (typeof raw.p === 'string') {
      if (PANE_KEYS.indexOf(raw.p) < 0 || used[raw.p]) return null;
      used[raw.p] = true;
      return leafNode(raw.p);
    }
    const d = raw.d === 'r' || raw.d === 'c' ? raw.d : null;
    if (!d) return null;
    const rk = toArray(raw.k);
    const rs = toArray(raw.s);
    const kids = [];
    const sizes = [];
    rk.forEach(function (c, i) {
      const n = cleanLayout(c, used);
      if (!n) return;
      kids.push(n);
      const s = Number(rs[i]);
      sizes.push(isFinite(s) && s > 0 ? s : 0);
    });
    if (!kids.length) return null;
    if (kids.length === 1) return kids[0];
    const node = { d: d, s: normSizes(sizes), k: kids };
    if (raw.g) node.g = 1;
    return node;
  }
  // Collapses single-child splits and merges a split into its parent when both run the same way.
  function simplify(n) {
    if (isLeaf(n)) return n;
    const kids = [];
    const sizes = [];
    n.k.forEach(function (c, i) {
      const sc = simplify(c);
      const sz = n.s[i];
      if (!isLeaf(sc) && sc.d === n.d) {
        sc.k.forEach(function (gc, j) {
          kids.push(gc);
          sizes.push(sz * sc.s[j]);
        });
      } else {
        kids.push(sc);
        sizes.push(sz);
      }
    });
    if (kids.length === 1) return kids[0];
    n.k = kids;
    n.s = normSizes(sizes);
    return n;
  }
  function locate(root, key) {
    let found = null;
    (function walk(n, parent, idx) {
      if (found) return;
      if (isLeaf(n)) {
        if (n.p === key) found = { node: n, parent: parent, index: idx };
        return;
      }
      n.k.forEach(function (c, i) {
        walk(c, n, i);
      });
    })(root, null, -1);
    return found;
  }
  function removeLeaf(root, key) {
    const loc = locate(root, key);
    if (!loc || !loc.parent) return root;
    const par = loc.parent;
    const i = loc.index;
    const freed = par.s[i];
    par.k.splice(i, 1);
    par.s.splice(i, 1);
    par.s[i > 0 ? i - 1 : 0] += freed; // the neighbour grows into the freed space
    return simplify(root);
  }
  // side: 'left' | 'right' | 'top' | 'bottom'
  function insertBeside(root, targetKey, newKey, side) {
    const loc = locate(root, targetKey);
    if (!loc) return root;
    const d = side === 'left' || side === 'right' ? 'r' : 'c';
    const before = side === 'left' || side === 'top';
    const par = loc.parent;
    const fresh = leafNode(newKey);
    if (par && par.d === d) {
      const half = par.s[loc.index] / 2;
      par.s[loc.index] = half;
      const at = before ? loc.index : loc.index + 1;
      par.k.splice(at, 0, fresh);
      par.s.splice(at, 0, half);
      return simplify(root);
    }
    const split = makeSplit(d, before ? [fresh, loc.node] : [loc.node, fresh]);
    if (!par) return split;
    par.k[loc.index] = split;
    return simplify(root);
  }
  function swapLeaves(root, a, b) {
    const la = locate(root, a);
    const lb = locate(root, b);
    if (!la || !lb) return root;
    la.node.p = b;
    lb.node.p = a;
    return root;
  }
  function moveLeaf(root, key, targetKey, side) {
    if (key === targetKey) return root;
    return insertBeside(removeLeaf(root, key), targetKey, key, side);
  }
  function equalize(n) {
    if (isLeaf(n)) return;
    n.s = evenSizes(n.k.length);
    n.k.forEach(equalize);
  }
    // True when the screen is held upright (taller than wide)
  function isPortrait() {
    return window.innerHeight > window.innerWidth * 1.05;
  }
  // kind: 'cols' (side by side) | 'rows' (stacked) | 'grid'
  function presetLayout(kind, keys) {
    if (keys.length < 2) return leafNode(keys[0] || 'top');
    const leaves = keys.map(leafNode);
    if (kind === 'cols') return makeSplit('r', leaves);
    if (kind === 'rows') return makeSplit('c', leaves);
    if (keys.length === 2) return makeSplit(isPortrait() ? 'c' : 'r', leaves);
    const cols = isPortrait() ? (keys.length <= 3 ? 1 : 2) : Math.ceil(Math.sqrt(keys.length));
    const rows = [];
    for (let i = 0; i < leaves.length; i += cols) {
      const chunk = leaves.slice(i, i + cols);
      rows.push(chunk.length === 1 ? chunk[0] : makeSplit('r', chunk));
    }
    return makeSplit('c', rows, true);
  }
  function detectPreset(root) {
    if (isLeaf(root)) return 'single';
    const flat = root.k.every(function (c) {
      return isLeaf(c);
    });
    if (flat && root.d === 'r') return 'cols';
    if (flat && root.d === 'c') return 'rows';
    if (root.d === 'c' && root.g) return 'grid';
    return 'custom';
  }
  function defaultState() {
    const d = defaultSites();
    const oldRatio = parseFloat(safeGet('split-notes:ratio'));
    const oldZt = parseFloat(safeGet('split-notes:zoomTop'));
    const oldZb = parseFloat(safeGet('split-notes:zoomBottom'));
    const ratio = isFinite(oldRatio) ? clamp(oldRatio, MIN_RATIO, MAX_RATIO) : 0.58;
    const layout = makeSplit('c', [leafNode('top'), leafNode('bottom')]);
    layout.s = [ratio, 1 - ratio];
    return {
      v: 3,
      layout: layout,
      sites: d.top.concat(d.bottom),
      panes: {
        top: { active: 'fft', zoom: isFinite(oldZt) ? clamp(oldZt, ZOOM_MIN, ZOOM_MAX) : 1 },
        bottom: { active: 'olymp', zoom: isFinite(oldZb) ? clamp(oldZb, ZOOM_MIN, ZOOM_MAX) : 1 },
        third: { active: 'sys', zoom: 1 },
        fourth: { active: 'rtn', zoom: 1 },
        fifth: { active: 'mip', zoom: 1 },
        sixth: { active: 'cmp', zoom: 1 }
      },
      ts: 0
    };
  }
  function toArray(x) {
    if (Array.isArray(x)) return x;
    if (x && typeof x === 'object') {
      return Object.keys(x)
        .sort(function (a, b) {
          return a - b;
        })
        .map(function (k) {
          return x[k];
        });
    }
    return [];
  }
  function cleanSites(raw) {
    const out = [];
    const seen = {};
    toArray(raw).forEach(function (s) {
            if (!s || typeof s !== 'object') return;
        const url = normalizeUrl(s.url);
        if (!url) return;
        let id = typeof s.id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(s.id) ? s.id : newId();
              if (seen[id]) id = newId();
        seen[id] = true;
              var one = { id: id, name: cleanName(s.name, url), url: url };
          if (s.gh === true) one.gh = true; // GitHub-synced app (locked, cannot be deleted here)
          var pr = Number(s.pr);
          var pc = Number(s.pc);
          if (s.pr != null && s.pc != null && isFinite(pr) && isFinite(pc) && pr >= 0 && pc >= 0 && pr < 100 && pc < 100) {
            one.pr = Math.floor(pr); // saved cell: row counted from the bottom
            one.pc = Math.floor(pc); // saved cell: column
          }
          out.push(one);
        });
        return out.slice(0, MAX_SITES);
  }
  // Saves from before the tiling rewrite (orient 'v' / 'h' / 's' / 'q' + ratio) become a layout tree here.
  function layoutFromRaw(raw) {
    if (raw.layout) {
      const node = cleanLayout(raw.layout, {});
      if (node) return simplify(node);
    }
    const ratio = numIn(raw.ratio, MIN_RATIO, MAX_RATIO, 0.58);
    if (raw.orient === 's') return leafNode('top');
    if (raw.orient === 'q') {
      let qx = 0.5;
      let qy = 0.5;
      try {
        const qs = JSON.parse(safeGet(QUAD_KEY) || 'null'); // 4-pane divider positions were kept on the device
        if (qs) {
          qx = numIn(qs.x, MIN_RATIO, MAX_RATIO, 0.5);
          qy = numIn(qs.y, MIN_RATIO, MAX_RATIO, 0.5);
        }
      } catch (e) {}
      const g = presetLayout('grid', ['top', 'bottom', 'third', 'fourth']);
      g.s = [qy, 1 - qy];
      g.k[0].s = [qx, 1 - qx];
      g.k[1].s = [qx, 1 - qx];
      return g;
    }
    const n = makeSplit(raw.orient === 'h' ? 'r' : 'c', [leafNode('top'), leafNode('bottom')]);
    n.s = [ratio, 1 - ratio];
    return n;
  }
  function normalizeState(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const d = defaultSites();
    const st = { v: 3, panes: {}, ts: Number(raw.ts) || 0 };
    // ONE shared list of apps for all panes. Older saves kept two lists (top + bottom):
    // those are merged here, so nothing you added is lost.
    let pool = [];
    if (raw.sites) pool = toArray(raw.sites);
    else {
      ['top', 'bottom'].forEach(function (k) {
        const rp = raw.panes && raw.panes[k];
        pool = pool.concat(toArray(rp && rp.sites));
      });
    }
    let sites = cleanSites(pool);
    if (!sites.length) sites = d.top.concat(d.bottom);
    st.sites = sites;
    const legacyZoom = { top: raw.zoomTop, bottom: raw.zoomBottom, third: raw.zoomThird, fourth: raw.zoomFourth };
    PANE_KEYS.forEach(function (k, i) {
      const rp = raw.panes && raw.panes[k];
      let active = rp && typeof rp.active === 'string' ? rp.active : null;
      if (
        !sites.some(function (x) {
          return x.id === active;
        })
      )
        active = (sites[i] || sites[0]).id;
      const z = rp && rp.zoom != null ? rp.zoom : legacyZoom[k];
      st.panes[k] = { active: active, zoom: numIn(z, ZOOM_MIN, ZOOM_MAX, 1) };
    });
    st.layout = layoutFromRaw(raw);
    return st;
  }
  function readLocal() {
    const raw = safeGet(LOCAL_KEY);
    if (!raw) return null;
    try {
      return normalizeState(JSON.parse(raw));
    } catch (e) {
      return null;
    }
  }
    let state = readLocal() || defaultState();
  let saveTimer = 0;
  let dirty = false;
  var sessPing = function () {};
  function writeLocal() {
    safeSet(LOCAL_KEY, JSON.stringify(state));
  }
    // LOCAL ONLY: panes, layout, zoom and apps stay on this device (localStorage). Nothing goes to Firebase.
  function pushRemote() {
    clearTimeout(saveTimer);
    dirty = false;
  }
  function persist() {
    state.ts = Date.now();
    if (uiReady) refreshAllChrome();
    writeLocal();
        dirty = true;
    sessPing();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(pushRemote, SAVE_DELAY_MS);
  }
        document.addEventListener('visibilitychange', function () {
      if (document.hidden && dirty) pushRemote();
    });

    // ════════ TILING (Vivaldi style) ════════
    // Dividers snap to even splits (1/4, 1/3, 1/2, 2/3, 3/4) when dragged close to them.
    // Drag a pane's title strip onto the middle of another pane to swap them, or onto its
    // edge to dock it there. The + on a strip splits that pane, the x closes (untiles) it.
    const MAGNET_POINTS = [1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4];
    const MAGNET_RANGE = 0.025;
    const MIN_PANE_PX = 90;
    let uiReady = false; // true once init() runs (everything the first render must not touch is defined by then)
    let dragging = false; // a divider or a pane is being dragged
    let focusKey = 'top';
    const focusListeners = [];
    const dividerEls = [];

        function visibleKeys() {
      return leavesOf(state.layout);
    }
            var HOME_URLS = [
                    'about:blank'
          ];
          var HOME_URL = (function () {
      var hi = 0;
      try {
        hi = parseInt(localStorage.getItem('split-view:home-idx'), 10);
      } catch (e) {}
      if (!isFinite(hi) || hi < 0) hi = 0;
      hi = hi % HOME_URLS.length;
      try {
        localStorage.setItem('split-view:home-idx', String((hi + 1) % HOME_URLS.length));
      } catch (e2) {}
      return HOME_URLS[hi];
    })();
    function hasSrc(p) {
      const s = p.view.getAttribute('src');
      return !!s && s !== 'about:blank' && s !== HOME_URL;
    }
    function magnet(r) {
      for (let i = 0; i < MAGNET_POINTS.length; i++) {
        if (Math.abs(r - MAGNET_POINTS[i]) <= MAGNET_RANGE) return MAGNET_POINTS[i];
      }
      return r;
    }
    // Turns the tree into a rectangle per pane (0..1 of the wrapper) and a list of dividers.
    function layoutRects(root) {
      const rects = {};
      const dividers = [];
      (function walk(n, x, y, w, h, parent) {
        if (isLeaf(n)) {
          rects[n.p] = { x: x, y: y, w: w, h: h };
          return;
        }
        const row = n.d === 'r';
        let pos = 0;
        n.k.forEach(function (c, i) {
          const sz = n.s[i];
          if (row) walk(c, x + pos * w, y, sz * w, h, n);
          else walk(c, x, y + pos * h, w, sz * h, n);
          pos += sz;
          if (i < n.k.length - 1) dividers.push({ node: n, parent: parent, i: i, row: row, x: x, y: y, w: w, h: h, at: pos });
        });
      })(root, 0, 0, 1, 1, null);
      return { rects: rects, dividers: dividers };
    }

    function applyZoom(el, scale) {
      const clamped = Math.round(clamp(scale, ZOOM_MIN, ZOOM_MAX) * 100) / 100;
      const inv = (1 / clamped) * 100;
      el.style.width = inv + '%';
      el.style.height = inv + '%';
      el.style.transform = 'scale(' + clamped + ')';
      return clamped;
    }

    function setFocus(k) {
      if (!panes[k] || visibleKeys().indexOf(k) < 0) return;
      const changed = k !== focusKey;
      focusKey = k;
      const multi = visibleKeys().length > 1;
      PANE_KEYS.forEach(function (x) {
        panes[x].container.classList.toggle('focus', multi && x === focusKey);
      });
      if (changed)
        focusListeners.forEach(function (fn) {
          try {
            fn(k);
          } catch (e) {}
        });
    }
    function updatePaneChrome(p) {
      if (!uiReady) return;
      const s = activeSite(p);
      const name = s ? siteDisplayName(s) : '';
      if (p.title.textContent !== name) p.title.textContent = name;
      p.title.title = p.name + (s ? ' \u00b7 ' + s.url : '') + ' \u00b7 tap to pick a site, drag to move';
    }
    function refreshAllChrome() {
      if (!uiReady) return;
      const n = visibleKeys().length;
      PANE_KEYS.forEach(function (k) {
        const p = panes[k];
        updatePaneChrome(p);
        p.btnClose.disabled = n <= MIN_PANES;
                p.btnAdd.disabled = n >= MAX_PANES;
        p.btnSwap.disabled = n < 2;
      });
    }

    function makeDividerEl() {
      const el = document.createElement('div');
      el.className = 'divider';
      el.setAttribute('role', 'separator');
      el.setAttribute('aria-label', 'Resize panes');
      el.tabIndex = 0;
      panesWrapper.appendChild(el);
      wireDivider(el);
      return el;
    }
    // f = where the divider should sit, as a share (0..1) of the split it belongs to
    function moveDivider(dv, f, snap) {
      const node = dv.node;
      const i = dv.i;
      const rect = panesWrapper.getBoundingClientRect();
      const lenPx = (dv.row ? dv.w * rect.width : dv.h * rect.height) || 1;
      let left = 0;
      for (let a = 0; a < i; a++) left += node.s[a];
      const right = left + node.s[i] + node.s[i + 1];
      const span = right - left;
      if (snap) {
        f = left + magnet((f - left) / span) * span;
        const n = node.k.length;
        if (n > 2 && Math.abs(f - (i + 1) / n) <= MAGNET_RANGE) f = (i + 1) / n;
      }
      const min = clamp(MIN_PANE_PX / lenPx, 0.03, 0.45);
      f = left + min < right - min ? clamp(f, left + min, right - min) : (left + right) / 2;
      const sizes = node.s.slice();
      sizes[i] = f - left;
      sizes[i + 1] = right - f;
      node.s = sizes;
      // the rows of a grid keep their dividers lined up
      if (dv.parent && dv.parent.g && dv.parent.d === 'c' && node.d === 'r') {
        dv.parent.k.forEach(function (sib) {
          if (sib !== node && !isLeaf(sib) && sib.d === 'r' && sib.k.length === node.k.length) sib.s = sizes.slice();
        });
      }
      renderLayout();
    }
    function wireDivider(el) {
      let pid = null;
      let pending = null;
      let raf = 0;
      function flush() {
        raf = 0;
        const dv = el._dv;
        if (pid === null || !pending || !dv) return;
        const rect = panesWrapper.getBoundingClientRect();
        const startPx = dv.row ? rect.left + dv.x * rect.width : rect.top + dv.y * rect.height;
        const lenPx = (dv.row ? dv.w * rect.width : dv.h * rect.height) || 1;
        moveDivider(dv, ((dv.row ? pending.x : pending.y) - startPx) / lenPx, true);
        pending = null;
      }
      function end() {
        if (pid === null) return;
        if (raf) {
          cancelAnimationFrame(raf);
          raf = 0;
        }
        if (pending) flush();
        const id = pid;
        pid = null;
        pending = null;
        try {
          el.releasePointerCapture(id);
        } catch (err) {}
        el.classList.remove('active');
        document.body.classList.remove('is-dragging', 'is-dragging-col');
        dragging = false;
        persist();
      }
      el._end = end;
      el.addEventListener('pointerdown', function (e) {
        if (pid !== null || tileDrag) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        pid = e.pointerId;
        dragging = true;
        try {
          el.setPointerCapture(pid);
        } catch (err) {}
        el.classList.add('active');
        document.body.classList.add('is-dragging');
        if (el._dv && el._dv.row) document.body.classList.add('is-dragging-col');
        closeTileMenu();
        e.preventDefault();
      });
      el.addEventListener('pointermove', function (e) {
        if (pid === null || e.pointerId !== pid) return;
        pending = { x: e.clientX, y: e.clientY };
        if (!raf) raf = requestAnimationFrame(flush);
      });
      el.addEventListener('pointerup', end);
      el.addEventListener('pointercancel', end);
      el.addEventListener('lostpointercapture', end);
      el.addEventListener('keydown', function (e) {
        const dv = el._dv;
        if (!dv) return;
        let dir = 0;
        if (dv.row) dir = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
        else dir = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
        if (!dir) return;
        let left = 0;
        for (let a = 0; a < dv.i; a++) left += dv.node.s[a];
        moveDivider(dv, left + dv.node.s[dv.i] + dir * 0.02, false);
        persist();
        e.preventDefault();
      });
    }

            const BG_AI_RE = /^https:\/\/(?:(?:www\.)?(?:gemini\.google\.com|aistudio\.google\.com|chatgpt\.com|chat\.openai\.com|claude\.ai|chat\.mistral\.ai|kimi\.moonshot\.cn|kimi\.ai|kimi\.com|chat\.qwen\.ai|chat\.qwenlm\.ai|tongyi\.aliyun\.com|chat\.deepseek\.com|grok\.com|perplexity\.ai|poe\.com|copilot\.microsoft\.com|meta\.ai|openrouter\.ai|duck\.ai|chat\.z\.ai|z\.ai|you\.com|phind\.com|chatglm\.cn|doubao\.com|yuanbao\.tencent\.com))\b/i;
      window.__aiReadyPanes = window.__aiReadyPanes || {};
      window.__isAiUrl = function (url) {
        return BG_AI_RE.test(String(url || ''));
      };
      function isBgAiPane(k) {
        const p = panes[k];
        if (!p || !p.view) return false;
        const src = p.view.getAttribute('src') || p.view.src || '';
        return window.__isAiUrl(src) || ((window.__aiPaneKey === k || !!(window.__aiReadyPanes && window.__aiReadyPanes[k])) && hasSrc(p));
      }

      // Puts every pane and divider where the layout tree says.
    function renderLayout() {
      const root = state.layout;
      const L = layoutRects(root);
      const vis = leavesOf(root);
      panesWrapper.classList.toggle('solo', vis.length < 2);
      PANE_KEYS.forEach(function (k) {
        const p = panes[k];
        const r = L.rects[k];
        const s = p.container.style;
        if (!r) {
          if (isBgAiPane(k)) {
            p.container.hidden = false;
            p.container.classList.add('bg-ai');
            s.left = '0%';
            s.top = '0%';
            s.width = '100%';
            s.height = '100%';
          } else {
            p.container.classList.remove('bg-ai');
            p.container.hidden = true;
          }
          return;
        }
        p.container.classList.remove('bg-ai');
        p.container.hidden = false;
        s.left = r.x * 100 + '%';
        s.top = r.y * 100 + '%';
        s.width = r.w * 100 + '%';
        s.height = r.h * 100 + '%';
        p.name = 'Pane ' + (vis.indexOf(k) + 1);
      });
      if (vis.indexOf(focusKey) < 0) setFocus(vis[0]);
      else setFocus(focusKey);
      L.dividers.forEach(function (dv, idx) {
        const el = dividerEls[idx] || (dividerEls[idx] = makeDividerEl());
        el._dv = dv;
        const s = el.style;
        s.display = '';
        el.classList.toggle('vert', dv.row);
        el.setAttribute('aria-orientation', dv.row ? 'vertical' : 'horizontal');
        if (dv.row) {
          s.left = (dv.x + dv.at * dv.w) * 100 + '%';
          s.top = dv.y * 100 + '%';
          s.height = dv.h * 100 + '%';
          s.width = '';
        } else {
          s.top = (dv.y + dv.at * dv.h) * 100 + '%';
          s.left = dv.x * 100 + '%';
          s.width = dv.w * 100 + '%';
          s.height = '';
        }
      });
      for (let i = L.dividers.length; i < dividerEls.length; i++) {
        dividerEls[i]._dv = null;
        dividerEls[i].style.display = 'none';
      }
      syncOrientBtnIcon();
      if (uiReady) {
        refreshAllChrome();
        if (mgrIsOpen() && mgr.pane && vis.indexOf(mgr.pane.key) < 0) closeManager();
      }
    }
    function applyStateToUI() {
      PANE_KEYS.forEach(function (k) {
        state.panes[k].zoom = applyZoom(panes[k].view, state.panes[k].zoom);
      });
      renderLayout();
    }

        // RULE: every open starts totally blank. Panes never auto-load a site from the saved or
    // Firebase state; a pane only loads when you pick a site yourself (grid, address bar, +).
    function ensureLoaded() {
      return;
    }
    // A pane that leaves the layout stops running (its site is remembered for when it comes back).
        let resetPaneTabs = function () {};
                    // keep = true: the pane only leaves the screen (its page keeps running hidden in the background).
          function retirePane(k, keep) {
            const p = panes[k];
            clearTimeout(p.timer);
            if (keep) return;
            resetPaneTabs(k);
            p.container.classList.remove('bg-ai');
            p.container.hidden = true;
            if (window.__aiPaneKey === k) window.__aiPaneKey = null;
            if (window.__aiReadyPanes) delete window.__aiReadyPanes[k];
            p.catcher.classList.remove('on');
            try {
              p.view.src = 'about:blank';
            } catch (e) {}
          }
        function addPane(besideKey, noLoad) {
      const vis = visibleKeys();
      if (vis.length >= MAX_PANES) {
        showToast('Maximum is ' + MAX_PANES + ' panes');
        return null;
      }
            // prefer a pane that is not keeping a background tab's page alive
      const freeKeys = PANE_KEYS.filter(function (k) {
        return vis.indexOf(k) < 0;
      });
      const key =
        freeKeys.filter(function (k) {
          return !hasSrc(panes[k]);
        })[0] || freeKeys[0];
      if (hasSrc(panes[key])) {
        try {
          panes[key].view.src = HOME_URL;
        } catch (e) {}
      }
      const ref = besideKey && vis.indexOf(besideKey) >= 0 ? besideKey : vis.indexOf(focusKey) >= 0 ? focusKey : vis[0];
      const box = panes[ref].container.getBoundingClientRect();
      const side = box.width >= box.height * 1.15 ? 'right' : 'bottom';
      // the new pane starts on an app that is not on screen yet
      const shown = {};
      vis.forEach(function (k) {
        shown[state.panes[k].active] = true;
      });
      const pick =
        state.sites.filter(function (s) {
          return !shown[s.id] && !isGmailSite(s);
        })[0] || activeSite(panes[ref]);
      state.layout = insertBeside(state.layout, ref, key, side);
      state.panes[key].active = pick.id;
      renderLayout();
            if (noLoad && !/^https?:/i.test(panes[key].view.getAttribute('src') || '')) panes[key].view.src = HOME_URL;
                  if (!noLoad) loadSite(panes[key], pick, { persist: false });
      persist();
      setFocus(key);
      return panes[key];
    }
    function closePane(key) {
      const vis = visibleKeys();
      if (vis.length <= MIN_PANES || vis.indexOf(key) < 0) return;
      const name = panes[key].name;
      if (mgrIsOpen() && mgr.pane === panes[key]) closeManager();
      state.layout = removeLeaf(state.layout, key);
      retirePane(key);
      renderLayout();
      persist();
      showToast('Closed ' + name);
    }
    function untileAll() {
      const vis = visibleKeys();
      if (vis.length < 2) return;
      const keep = vis.indexOf(focusKey) >= 0 ? focusKey : vis[0];
      if (mgrIsOpen()) closeManager();
      vis.forEach(function (k) {
        if (k !== keep) retirePane(k);
      });
      state.layout = leafNode(keep);
      renderLayout();
      persist();
      showToast('Single pane');
    }
    const PRESET_NAME = { cols: 'Side by side', rows: 'Stacked', grid: 'Grid' };
    function applyPreset(kind) {
      if (visibleKeys().length < 2 && !addPane()) return;
      state.layout = presetLayout(kind, visibleKeys());
            renderLayout();
        persist();
        showToast(PRESET_NAME[kind]);
      }

      // ── Portrait support ──
      // Upright screens get stacked panes, wide screens get side-by-side panes. Side-by-side and
      // stacked layouts swap when the screen turns; custom layouts are left exactly as they are.
      try {
        let vpMeta = document.querySelector('meta[name="viewport"]');
        if (!vpMeta) {
          vpMeta = document.createElement('meta');
          vpMeta.setAttribute('name', 'viewport');
          vpMeta.setAttribute('content', 'width=device-width, initial-scale=1, viewport-fit=cover');
          document.head.appendChild(vpMeta);
        }
      } catch (e) {}
      let portraitNow = false;
      let orientTimer = 0;
      function followOrientation(force) {
        const up = isPortrait();
        if (!force && up === portraitNow) return;
        portraitNow = up;
        if (force && !up) return;
        const vis = visibleKeys();
        if (vis.length < 2) return;
        const kind = detectPreset(state.layout);
        let next = '';
        if (up) next = kind === 'cols' ? 'rows' : kind === 'grid' && !force ? 'grid' : '';
        else next = kind === 'rows' ? 'cols' : kind === 'grid' ? 'grid' : '';
        if (!next) return;
        state.layout = presetLayout(next, vis);
        renderLayout();
        persist();
        showToast(PRESET_NAME[next]);
      }
      function queueOrientation() {
        clearTimeout(orientTimer);
        orientTimer = setTimeout(function () {
          followOrientation(false);
        }, 250);
      }
      window.addEventListener('resize', queueOrientation);
      window.addEventListener('orientationchange', queueOrientation);

    // ── Drag a pane's title strip: middle of another pane = swap, edge = dock there ──
    const dropHint = document.createElement('div');
    dropHint.className = 'drop-hint';
    dropHint.style.display = 'none';
    panesWrapper.appendChild(dropHint);
    let tileDrag = null;

    function tileZoneAt(x, y, exceptKey) {
      const vis = visibleKeys();
      for (let i = 0; i < vis.length; i++) {
        const k = vis[i];
        if (k === exceptKey) continue;
        const r = panes[k].container.getBoundingClientRect();
        if (x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
        const fx = (x - r.left) / r.width;
        const fy = (y - r.top) / r.height;
        let zone;
        if (fx > 0.28 && fx < 0.72 && fy > 0.28 && fy < 0.72) zone = 'center';
        else {
          const m = Math.min(fx, 1 - fx, fy, 1 - fy);
          zone = m === fx ? 'left' : m === 1 - fx ? 'right' : m === fy ? 'top' : 'bottom';
        }
        return { key: k, zone: zone, rect: r };
      }
      return null;
    }
    function showDropHint(hit) {
      if (!hit) {
        dropHint.style.display = 'none';
        return;
      }
      const w = panesWrapper.getBoundingClientRect();
      const r = hit.rect;
      let left = r.left - w.left;
      let top = r.top - w.top;
      let width = r.width;
      let height = r.height;
      if (hit.zone === 'left') width = r.width / 2;
      else if (hit.zone === 'right') {
        left += r.width / 2;
        width = r.width / 2;
      } else if (hit.zone === 'top') height = r.height / 2;
      else if (hit.zone === 'bottom') {
        top += r.height / 2;
        height = r.height / 2;
      }
      const s = dropHint.style;
      s.left = left + 'px';
      s.top = top + 'px';
      s.width = width + 'px';
      s.height = height + 'px';
      s.display = 'block';
    }
    function onTileMove(e) {
      const t = tileDrag;
      if (!t || e.pointerId !== t.id) return;
      if (!t.active) {
        if (Math.hypot(e.clientX - t.sx, e.clientY - t.sy) < 8) return;
        t.active = true;
        dragging = true;
        if (mgrIsOpen()) closeManager();
        closeTileMenu();
        document.body.classList.add('is-moving');
        panes[t.key].container.classList.add('lifting');
      }
      t.hit = tileZoneAt(e.clientX, e.clientY, t.key);
      showDropHint(t.hit);
      e.preventDefault();
    }
    function endTileDrag(cancelled) {
      const t = tileDrag;
      if (!t) return;
      tileDrag = null;
      dragging = false;
      document.body.classList.remove('is-moving');
      panes[t.key].container.classList.remove('lifting');
      dropHint.style.display = 'none';
      try {
        t.h.releasePointerCapture(t.id);
      } catch (err) {}
      if (!t.active) {
        // a tap on the title opens the site grid for that pane
        if (!cancelled && t.tap) {
          setFocus(t.key);
          if (!mgrIsOpen() || mgr.pane !== panes[t.key]) openManager(panes[t.key]);
        }
        return;
      }
      if (cancelled || !t.hit) return;
      const hit = t.hit;
      if (hit.zone === 'center') {
        state.layout = swapLeaves(state.layout, t.key, hit.key);
        showToast('Swapped ' + panes[t.key].name + ' and ' + panes[hit.key].name);
      } else {
        state.layout = moveLeaf(state.layout, t.key, hit.key, hit.zone);
        showToast('Moved pane');
      }
      renderLayout();
      persist();
      setFocus(t.key);
    }
        // Swaps this pane with the next one (in screen order). With 2 panes it simply trades places.
    function swapWithNext(key) {
      const vis = visibleKeys();
      if (vis.length < 2) return;
      const other = vis[(vis.indexOf(key) + 1) % vis.length];
      state.layout = swapLeaves(state.layout, key, other);
      renderLayout();
      persist();
      setFocus(key);
      showToast('Swapped panes');
    }
    function wirePane(p) {
      p.btnSwap.addEventListener('click', function (e) {
        e.stopPropagation();
        swapWithNext(p.key);
      });
      p.zoomIn.addEventListener('click', function () {
        state.panes[p.key].zoom = applyZoom(p.view, state.panes[p.key].zoom + ZOOM_STEP);
        persist();
      });
      p.zoomOut.addEventListener('click', function () {
        state.panes[p.key].zoom = applyZoom(p.view, state.panes[p.key].zoom - ZOOM_STEP);
        persist();
      });
      p.btnClose.addEventListener('click', function (e) {
        e.stopPropagation();
        closePane(p.key);
      });
      p.btnAdd.addEventListener('click', function (e) {
        e.stopPropagation();
        const np = addPane(p.key);
        if (np) openManager(np);
      });
      // pressing anywhere on a pane's own chrome makes it the active one (taps inside the page come as messages)
      p.container.addEventListener(
        'pointerdown',
        function () {
          setFocus(p.key);
        },
        true
      );
      [p.grip, p.title].forEach(function (h) {
        h.addEventListener('pointerdown', function (e) {
          if (tileDrag || dragging) return;
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          tileDrag = { key: p.key, id: e.pointerId, sx: e.clientX, sy: e.clientY, active: false, hit: null, h: h, tap: h === p.title };
          try {
            h.setPointerCapture(e.pointerId);
          } catch (err) {}
        });
        h.addEventListener('pointermove', onTileMove);
        h.addEventListener('pointerup', function () {
          endTileDrag(false);
        });
        h.addEventListener('pointercancel', function () {
          endTileDrag(true);
        });
        h.addEventListener('lostpointercapture', function () {
          endTileDrag(true);
        });
        h.addEventListener('contextmenu', function (e) {
          e.preventDefault();
        });
      });
    }
                PANE_KEYS.forEach(function (k) {
                            wirePane(panes[k]);
                      });
                      // Blank panes (about:blank) show the app color instead of white.
                      (function blankPaneColor() {
                        if (document.getElementById('blank-pane-style')) return;
                        const bst = document.createElement('style');
                        bst.id = 'blank-pane-style';
                        bst.textContent =
                          '#panesWrapper .pane iframe[src="about:blank"],#panesWrapper .pane iframe:not([src]){background:var(--app-bg,#ede7f6)!important;color-scheme:light!important}' +
                          '#panesWrapper .pane:has(iframe[src="about:blank"]),#panesWrapper .pane:has(iframe:not([src])){background:var(--app-bg,#ede7f6)!important}';
                        document.head.appendChild(bst);
                      })();
                      // Keep the + / - zoom buttons of every pane on screen, above the page, at any window size.
        (function paneExtrasStyle() {
          if (document.getElementById('pane-extras-style')) return;
          const st = document.createElement('style');
          st.id = 'pane-extras-style';
                st.textContent =
            '#panesWrapper .pane .zoom-controls{position:absolute!important;left:50%!important;right:auto!important;bottom:6px!important;transform:translateX(-50%)!important;z-index:60!important;display:flex!important;flex-direction:row!important;gap:3px!important;opacity:0.75!important;visibility:visible!important;pointer-events:auto!important}' +
            '#panesWrapper .pane .zoom-btn{display:flex!important;align-items:center;justify-content:center;width:16px;height:16px;box-sizing:border-box;border-radius:50%;background:rgba(243,238,252,0.92);color:#2a184a;border:1px solid rgba(124,77,255,0.45);font:600 12px/1 system-ui,sans-serif;padding:0;cursor:pointer;user-select:none;-webkit-user-select:none;touch-action:manipulation}' +
            '#panesWrapper .pane .zoom-btn:active{background:#7c4dff;color:#ffffff}' +
            '#panesWrapper .pane .zoom-btn svg{width:9px!important;height:9px!important}' +
                    '#panesWrapper .pane-swap{display:inline-flex;align-items:center;justify-content:center}' +
            '#panesWrapper .pane-swap:disabled{opacity:0.35}' +
                          '#frame.panes-only > .cr-strip,#frame.panes-only > #taskbarMain,#frame.panes-only > #bmBar,#frame.panes-only > #devBottomBar{display:none!important}' +
                    '#panesWrapper .pane:not(.bg-ai):not(.lifting){z-index:1}' +
                    '#panesWrapper .pane.bg-ai{z-index:0!important;opacity:0!important;pointer-events:none!important}' +
                    '#panesWrapper .divider{z-index:3!important}' +
                    '#panesWrapper .pane .zpo.on{background:#7c4dff;color:#ffffff}';
                  panesWrapper.addEventListener('click', function (e) {
                    const b = e.target && e.target.closest ? e.target.closest('.zpo') : null;
                    if (!b) return;
                    e.stopPropagation();
                    const on = frame.classList.toggle('panes-only');
                PANE_KEYS.forEach(function (k) {
                  const z = panes[k].container.querySelector('.zpo');
                  if (!z) return;
                  z.classList.toggle('on', on);
                  z.title = on ? 'Show top and bottom bars' : 'Show only panes (hide top and bottom bars)';
                  z.setAttribute('aria-label', z.title);
                });
                try {
                  window.dispatchEvent(new Event('resize'));
                } catch (err) {}
              });
      document.head.appendChild(st);
    })();

    // ── Page Tiling button (taskbar) → menu ──
    const orientBtn = document.getElementById('orientBtn');
    let tileMenu = null;
    function tIcon(inner) {
      return (
        '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        inner +
        '</svg>'
      );
    }
    const TILE_ICON = {
      single: tIcon('<rect x="2" y="2.5" width="12" height="11" rx="1.5"/><rect x="5" y="5.5" width="6" height="5" rx="0.8"/>'),
      cols: tIcon('<rect x="2" y="2.5" width="12" height="11" rx="1.5"/><path d="M8 2.5v11"/>'),
      rows: tIcon('<rect x="2" y="2.5" width="12" height="11" rx="1.5"/><path d="M2 8h12"/>'),
      grid: tIcon('<rect x="2" y="2.5" width="12" height="11" rx="1.5"/><path d="M8 2.5v11M2 8h12"/>'),
      add: tIcon('<path d="M8 3v10M3 8h10"/>'),
      close: tIcon('<path d="M4 4l8 8M12 4l-8 8"/>'),
      even: tIcon('<path d="M3 5h10M3 11h10M8 3v10"/>')
    };
    function closeTileMenu() {
      if (!tileMenu) return;
      tileMenu.remove();
      tileMenu = null;
      if (orientBtn) orientBtn.setAttribute('aria-expanded', 'false');
    }
    function runTileAction(id) {
      closeTileMenu();
      if (id === 'single') untileAll();
      else if (id === 'cols' || id === 'rows' || id === 'grid') applyPreset(id);
      else if (id === 'add') {
        const np = addPane();
        if (np) openManager(np);
      } else if (id === 'close') closePane(focusKey);
      else if (id === 'even') {
        equalize(state.layout);
        renderLayout();
        persist();
        showToast('Panes evened out');
      }
    }
    function openTileMenu() {
      closeTileMenu();
      if (mgrIsOpen()) closeManager();
      const vis = visibleKeys();
      const preset = detectPreset(state.layout);
      const m = document.createElement('div');
      m.className = 'tile-menu';
      m.setAttribute('role', 'menu');
      const head = document.createElement('div');
      head.className = 'tile-head';
      head.textContent = 'Page tiling \u00b7 ' + vis.length + ' / ' + MAX_PANES + ' panes' + (preset === 'custom' ? ' \u00b7 custom' : '');
      m.appendChild(head);
      const items = [
        { id: 'single', label: 'Single pane (untile all)', on: preset === 'single' },
        { id: 'cols', label: 'Side by side', on: preset === 'cols' },
        { id: 'rows', label: 'Stacked', on: preset === 'rows' },
        { id: 'grid', label: 'Grid', on: preset === 'grid' },
        null,
        { id: 'add', label: 'Add pane', disabled: vis.length >= MAX_PANES },
        { id: 'close', label: 'Close ' + panes[focusKey].name, disabled: vis.length <= MIN_PANES },
        { id: 'even', label: 'Even out sizes', disabled: vis.length < 2 }
      ];
      items.forEach(function (it) {
        if (!it) {
          const sep = document.createElement('div');
          sep.className = 'tile-sep';
          m.appendChild(sep);
          return;
        }
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'tile-item' + (it.on ? ' on' : '');
        b.setAttribute('role', 'menuitem');
        b.disabled = !!it.disabled;
        b.innerHTML = '<span class="tile-ico">' + TILE_ICON[it.id] + '</span><span class="tile-lbl"></span><span class="tile-tick">' + (it.on ? '\u2713' : '') + '</span>';
        b.querySelector('.tile-lbl').textContent = it.label;
        b.addEventListener('click', function () {
          runTileAction(it.id);
        });
        m.appendChild(b);
      });
      document.body.appendChild(m);
      tileMenu = m;
      if (orientBtn) {
        const ob = orientBtn.getBoundingClientRect();
        m.style.bottom = 'auto';
        m.style.top = (ob.bottom + 6) + 'px';
        m.style.right = Math.max(8, window.innerWidth - ob.right) + 'px';
        orientBtn.setAttribute('aria-expanded', 'true');
      }
    }
    function syncOrientBtnIcon() {
      const btn = document.getElementById('orientBtn');
      if (!btn || !state || !state.layout) return;
      const root = state.layout;
      const isHoriz = !isLeaf(root) && root.d === 'c';
      btn.dataset.orient = isHoriz ? 'horizontal' : 'vertical';
      btn.removeAttribute('aria-haspopup');
      btn.removeAttribute('aria-expanded');
      if (isHoriz) {
        btn.innerHTML = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="2.5" width="12" height="11" rx="1.5"/><path d="M2 8h12"/></svg>';
        btn.title = 'Horizontal split (top & bottom) — click for vertical split';
        btn.setAttribute('aria-label', 'Horizontal split, switch to vertical');
      } else {
        btn.innerHTML = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="2.5" width="12" height="11" rx="1.5"/><path d="M8 2.5v11"/></svg>';
        btn.title = 'Vertical split (side by side) — click for horizontal split';
        btn.setAttribute('aria-label', 'Vertical split, switch to horizontal');
      }
    }
    function toggleSplitOrientation(e) {
      if (e) e.preventDefault();
      closeTileMenu();
      const root = state.layout;
      const next = isLeaf(root) ? (isPortrait() ? 'rows' : 'cols') : (root.d === 'c' ? 'cols' : 'rows');
      applyPreset(next);
    }
    if (orientBtn) {
      orientBtn.addEventListener('click', toggleSplitOrientation);
      orientBtn.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') toggleSplitOrientation(e);
      });
      syncOrientBtnIcon();
    }
    document.addEventListener(
      'pointerdown',
      function (e) {
        if (!tileMenu) return;
        if (tileMenu.contains(e.target) || (orientBtn && orientBtn.contains(e.target))) return;
        closeTileMenu();
      },
      true
    );
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && tileMenu) closeTileMenu();
    });
    // Losing focus / hiding the app ends any drag that is in progress
    function endAllDrags() {
      dividerEls.forEach(function (el) {
        if (el._end) el._end();
      });
      endTileDrag(true);
    }
    window.addEventListener('blur', endAllDrags);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) endAllDrags();
    });
    focusKey = visibleKeys()[0] || 'top';
    applyStateToUI();
  const fsButtons = document.querySelectorAll('.fs-btn');
  const root = document.documentElement;
  let toastTimer = 0;
  let lastToggle = 0;
    function fsElement() {
    return document.fullscreenElement || document.webkitFullscreenElement || null;
  }
  function showToast(msg) {
    devLog('TOAST', msg);
    let t = document.getElementById('fsToast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'fsToast';
      t.className = 'fs-toast';
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      t.classList.remove('show');
    }, 3500);
  }
  function requestFs(el) {
    const fn = el.requestFullscreen || el.webkitRequestFullscreen || el.webkitRequestFullScreen;
    if (!fn) return Promise.reject(new Error('Fullscreen API not supported'));
    try {
      const r = fn.call(el);
      return r && typeof r.then === 'function' ? r : Promise.resolve();
    } catch (e) {
      return Promise.reject(e);
    }
  }
  function exitFs() {
    const fn = document.exitFullscreen || document.webkitExitFullscreen || document.webkitCancelFullScreen;
    if (!fn) return Promise.reject(new Error('Exit fullscreen not supported'));
    try {
      const r = fn.call(document);
      return r && typeof r.then === 'function' ? r : Promise.resolve();
    } catch (e) {
      return Promise.reject(e);
    }
  }
  function toggleFullscreen(e) {
    if (e) e.preventDefault();
    const now = Date.now();
    if (now - lastToggle < 400) return;
    lastToggle = now;
    if (fsElement()) {
      exitFs().catch(function (err) {
        showToast('Exit fullscreen failed: ' + (err && err.message ? err.message : err));
      });
      return;
    }
    requestFs(root)
      .catch(function () {
        return requestFs(document.getElementById('frame'));
      })
      .catch(function (err) {
        showToast('Fullscreen blocked: ' + (err && err.message ? err.message : err));
      });
  }
  function syncFullscreenLabels() {
    const on = !!fsElement();
    root.classList.toggle('is-fs', on);
    fsButtons.forEach(function (b) {
      b.setAttribute('aria-label', on ? 'Exit fullscreen' : 'Enter fullscreen');
      b.title = on ? 'Exit fullscreen' : 'Fullscreen';
    });
  }
  fsButtons.forEach(function (b) {
    b.addEventListener('click', toggleFullscreen);
    b.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') toggleFullscreen(e);
    });
  });
  document.addEventListener('fullscreenchange', syncFullscreenLabels);
  document.addEventListener('webkitfullscreenchange', syncFullscreenLabels);
  document.addEventListener('fullscreenerror', function () {
    showToast('Fullscreen was refused by the browser');
  });

    // ════════ SITE HISTORY: every site you add or visit, saved to Firebase ════════
        const siteHistory = (function () {
                    const LS_HIST = 'split-view:history:v1';
          const MAX_ENTRIES = 500;
          const SAVE_MS = 1500;
          const map = {};
          try {
            const saved = JSON.parse(localStorage.getItem(LS_HIST));
            if (saved && typeof saved === 'object') Object.assign(map, saved);
          } catch (e) {}
          const lastSeen = {};
          let timer = 0;
          let dirty = false;
          let busy = false;

          function keyOf(host) { return String(host).replace(/\./g, ','); }

          // Returns { host, url } for a normal website, or null (search pages, about:blank, etc.)
          function parse(url) {
            try {
              const u = new URL(String(url));
              if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
              const host = u.hostname.toLowerCase().replace(/^www\./, '');
              if (!host || !/^[a-z0-9.-]+$/.test(host)) return null;
              if (host.indexOf('.') < 0 && host !== 'localhost') return null;
              if (/(^|\.)google\.[a-z.]+$/.test(host) && u.pathname === '/search') return null;
              return { host: host, url: u.origin + '/' };
            } catch (e) {
              return null;
            }
          }

          function merge(remote) {
            if (!remote || typeof remote !== 'object') return;
            Object.keys(remote).forEach(function (rk) {
              const r = remote[rk];
              if (!r || typeof r !== 'object' || !r.h) return;
              const host = String(r.h).toLowerCase();
              if (!/^[a-z0-9.-]+$/.test(host)) return;
              const k = keyOf(host);
              const l = map[k];
              if (!l) {
                map[k] = { h: host, u: String(r.u || ''), n: +r.n || 0, ts: +r.ts || 0 };
                return;
              }
              if ((+r.n || 0) > l.n) l.n = +r.n;
              if ((+r.ts || 0) > l.ts) {
                l.ts = +r.ts;
                if (r.u) l.u = String(r.u);
              }
            });
          }

          function prune() {
            const keys = Object.keys(map);
            if (keys.length <= MAX_ENTRIES) return;
            keys.sort(function (a, b) { return (map[b].ts || 0) - (map[a].ts || 0); });
            keys.slice(MAX_ENTRIES).forEach(function (k) { delete map[k]; });
          }

                              // RULE: visited-site history stays in memory only. It is never saved to
                    // localStorage or Firebase, so every fresh open starts blank.
                    function store() {
                      try { localStorage.setItem(LS_HIST, JSON.stringify(map)); } catch (e) {}
                    }

                    // RULE: nothing is pushed to Firebase from here. Only added groups sync (see saveGroups).
                    function push() {
                      clearTimeout(timer);
                      dirty = false;
                      if (window.SplitSync) SplitSync.saveHistory(map);
                    }

                    function changed() {
            prune();
            store();
            dirty = true;
            clearTimeout(timer);
            timer = setTimeout(push, SAVE_MS);
          }

          if (window.SplitSync) {
            SplitSync.loadHistory().then(function (remote) {
              if (remote) { merge(remote); store(); }
            });
          }

          // record(url)        -> a real visit (count + 1, last visited = now)
          // record(url, true)  -> just remember the site (used for apps), no visit counted
          function record(url, seed) {
            const p = parse(url);
            if (!p) return;
            const k = keyOf(p.host);
            const now = Date.now();
            if (seed) {
              if (map[k]) return;
              map[k] = { h: p.host, u: p.url, n: 0, ts: 0 };
            } else {
              if (lastSeen[k] && now - lastSeen[k] < 3000) return;
              lastSeen[k] = now;
              const e = map[k] || (map[k] = { h: p.host, u: p.url, n: 0, ts: 0 });
              e.u = p.url;
              e.n = (e.n || 0) + 1;
              e.ts = now;
            }
            changed();
          }

          function all() {
            return Object.keys(map).map(function (k) { return map[k]; });
          }

                    // RULE: start blank every time. No history is loaded from this device or from Firebase.

          return { record: record, all: all, parse: parse };
        })();

