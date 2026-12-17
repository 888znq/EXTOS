// extos-chrome-shim.js — Transparent Cloud Runtime Bridge for EXT OS.
// When EXT OS runs from Render inside the Thin Bridge extension shell, this shims the exact chrome.* APIs
// used by EXT OS (cookies, declarativeNetRequest, windows, tabs, runtime, storage) over postMessage RPC,
// proxies local APK agent HTTP/WebSocket traffic through THN, AND keeps a live /ws-bridge connection.
(function (global) {
  "use strict";

  var isNativeExtension = !!(
    typeof global.chrome !== "undefined" &&
    global.chrome &&
    global.chrome.runtime &&
    global.chrome.runtime.id &&
    location.protocol === "chrome-extension:"
  );

  // Even in standalone mode, expose a clean flag
  global.__EXTOS_CLOUD_MODE__ = !isNativeExtension;

  if (isNativeExtension) return;

  var LOCAL_AGENT_ORIGIN = "http://127.0.0.1:4888";
  var LOCAL_AGENT_WS = "ws://127.0.0.1:4888/ws";

  var pending = new Map();
  var onMsgListeners = [];
  var localEventListeners = [];
  /* BARE_METAL_LOCAL_WS_GATE_V1 */
  var localWsState = "disconnected";
  var standaloneLocalWs = null;
  var standaloneLocalRetryMs = 1500;
  var standaloneLocalTimer = null;
  var standaloneLocalAttempts = 0;
  var MAX_CLOUD_WS_RETRIES = 2;
  var seq = 0;

  function isCloudHosted() {
    try {
      var h = String(location.hostname || "").toLowerCase();
      return /\.onrender\.com$/i.test(h) || (location.protocol === "https:" && h !== "localhost" && h !== "127.0.0.1");
    } catch (e) { return false; }
  }

  function isLocalWsEnabled() {
    try {
      var flag = localStorage.getItem("extos:local-ws");
      if (flag === "1") return true;
      if (flag === "0") return false;
    } catch (e) {}
    return !isCloudHosted();
  }

  function emitLocalEvent(evObj) {
    if (!evObj || typeof evObj !== "object") return;
    if (evObj.type === "ws_state" && evObj.state) localWsState = evObj.state;
    localEventListeners.forEach(function (fn) {
      try { fn(evObj); } catch (e) {}
    });
    try {
      global.dispatchEvent(new CustomEvent("extos:local-event", { detail: evObj }));
    } catch (e) {}
  }

  function connectStandaloneLocalWs(force) {
    if (global.parent !== global) return;
    if (!force && !isLocalWsEnabled()) {
      clearTimeout(standaloneLocalTimer);
      emitLocalEvent({ type: "ws_state", state: "disconnected", ts: Date.now() });
      return;
    }
    if (!force && standaloneLocalWs && (standaloneLocalWs.readyState === 0 || standaloneLocalWs.readyState === 1)) {
      return;
    }
    clearTimeout(standaloneLocalTimer);
    if (standaloneLocalWs) {
      try {
        standaloneLocalWs.onopen = null;
        standaloneLocalWs.onmessage = null;
        standaloneLocalWs.onclose = null;
        standaloneLocalWs.onerror = null;
        standaloneLocalWs.close();
      } catch (e) {}
      standaloneLocalWs = null;
    }
    if (force) {
      standaloneLocalRetryMs = 1500;
      standaloneLocalAttempts = 0;
    }
    var cloud = isCloudHosted();
    if (!force && cloud && standaloneLocalAttempts >= MAX_CLOUD_WS_RETRIES) {
      emitLocalEvent({ type: "ws_state", state: "disconnected", ts: Date.now() });
      return;
    }
    standaloneLocalAttempts++;
    emitLocalEvent({ type: "ws_state", state: "connecting", ts: Date.now() });
    var ws;
    try { ws = new WebSocket(LOCAL_AGENT_WS); } catch (e) {
      emitLocalEvent({ type: "ws_state", state: "disconnected", ts: Date.now() });
      if (!cloud || standaloneLocalAttempts < MAX_CLOUD_WS_RETRIES) {
        standaloneLocalTimer = setTimeout(function () { connectStandaloneLocalWs(false); }, standaloneLocalRetryMs);
        standaloneLocalRetryMs = Math.min(8000, Math.round(standaloneLocalRetryMs * 1.4));
      }
      return;
    }
    standaloneLocalWs = ws;
    ws.onopen = function () {
      standaloneLocalRetryMs = 1500;
      standaloneLocalAttempts = 0;
      emitLocalEvent({ type: "ws_state", state: "connected", ts: Date.now() });
    };
    ws.onmessage = function (ev) {
      var m;
      try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m && typeof m === "object") emitLocalEvent(m);
    };
    ws.onclose = function () {
      if (standaloneLocalWs === ws) standaloneLocalWs = null;
      emitLocalEvent({ type: "ws_state", state: "disconnected", ts: Date.now() });
      if (!isLocalWsEnabled() || (cloud && standaloneLocalAttempts >= MAX_CLOUD_WS_RETRIES)) return;
      standaloneLocalTimer = setTimeout(function () { connectStandaloneLocalWs(false); }, standaloneLocalRetryMs);
      standaloneLocalRetryMs = Math.min(8000, Math.round(standaloneLocalRetryMs * 1.4));
    };
    ws.onerror = function () { try { ws.close(); } catch (e) {} };
  }

  global.addEventListener("message", function (ev) {
    var d = ev.data;
    if (!d || typeof d !== "object") return;
    if (d.__extosBridgeReply && d.reqId && pending.has(d.reqId)) {
      var cb = pending.get(d.reqId);
      pending.delete(d.reqId);
      cb(d);
      return;
    }
    if (d.__extosCloudEvent) {
      onMsgListeners.forEach(function (fn) {
        try { fn(d.event, { id: "thin-bridge" }, function () {}); } catch (e) {}
      });
      return;
    }
    if (d.__extosLocalEvent && d.event) {
      emitLocalEvent(d.event);
    }
  });

  function rpc(action, payload, timeoutMs) {
    return new Promise(function (resolve, reject) {
      if (global.parent === global) {
        reject(new Error("Thin Bridge shell not detected"));
        return;
      }
      var reqId = "ex_" + Date.now() + "_" + (++seq);
      var timer = setTimeout(function () {
        pending.delete(reqId);
        reject(new Error("Thin Bridge RPC timeout: " + action));
      }, timeoutMs || 12000);

      pending.set(reqId, function (reply) {
        clearTimeout(timer);
        if (reply.ok) resolve(reply.data);
        else reject(new Error(reply.error || "Thin Bridge RPC error"));
      });

      try {
        global.parent.postMessage({
          __extosBridge: true,
          reqId: reqId,
          action: action,
          payload: payload || {}
        }, "*");
      } catch (e) {
        clearTimeout(timer);
        pending.delete(reqId);
        reject(e);
      }
    });
  }

  function defaultLocalTimeout(pathOrUrl) {
    var s = String(pathOrUrl || "");
    if (/\/(repo\/baseline|apply|rollback)(\?|$)/.test(s)) return 960000;
    return 30000;
  }

  function localFetch(pathOrUrl, opts) {
    var o = opts || {};
    var pathStr = String(pathOrUrl || "/health");
    var method = String(o.method || (o.body !== undefined ? "POST" : "GET")).toUpperCase();
    var timeoutMs = Math.max(1000, Math.min(960000, Number(o.timeoutMs) || defaultLocalTimeout(pathStr)));

    if (global.parent !== global) {
      return rpc("local.fetch", {
        path: pathStr,
        method: method,
        body: o.body,
        headers: o.headers || {},
        timeoutMs: timeoutMs
      }, timeoutMs + 5000);
    }

    var url = new URL(pathStr, LOCAL_AGENT_ORIGIN).toString();
    var headers = Object.assign({}, o.headers || {});
    var init = { method: method, headers: headers, cache: "no-store" };
    if (method === "POST" && o.body !== undefined) {
      if (typeof o.body === "string") {
        init.body = o.body;
      } else {
        init.body = JSON.stringify(o.body);
        if (!headers["Content-Type"] && !headers["content-type"]) {
          headers["Content-Type"] = "application/json";
        }
      }
    }
    var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, timeoutMs) : null;
    if (ctrl) init.signal = ctrl.signal;
    return fetch(url, init).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        try { data = text ? JSON.parse(text) : null; } catch (e) {}
        return { ok: res.ok, status: res.status, data: data, text: text };
      });
    }).finally(function () {
      if (timer) clearTimeout(timer);
    });
  }

  function withCallback(promise, cb) {
    if (typeof cb === "function") {
      promise.then(
        function (val) {
          shimChrome.runtime.lastError = null;
          try { cb(val); } catch (e) {}
        },
        function (err) {
          shimChrome.runtime.lastError = { message: String((err && err.message) || err) };
          try { cb(undefined); } catch (e) {}
          shimChrome.runtime.lastError = null;
        }
      );
      return;
    }
    return promise;
  }

  var shimChrome = {
    runtime: {
      id: "extos-cloud-bridge",
      lastError: null,
      getManifest: function () {
        return { version: "1.9.8-cloud", name: "EXT OS Cloud" };
      },
      getURL: function (rel) {
        var clean = String(rel || "").replace(/^\/+/, "");
        return location.origin + "/" + clean;
      },
      sendMessage: function (msg, cb) {
        if (msg && msg.type === "RELOAD_APP") {
          var pReload = rpc("runtime.reloadCloud", {}).catch(function () {
            location.reload();
            return { ok: true };
          });
          return withCallback(pReload, cb);
        }
        var p = rpc("runtime.sendMessage", { message: msg });
        return withCallback(p, cb);
      },
      onMessage: {
        addListener: function (fn) {
          if (typeof fn === "function" && onMsgListeners.indexOf(fn) < 0) onMsgListeners.push(fn);
        },
        removeListener: function (fn) {
          var i = onMsgListeners.indexOf(fn);
          if (i >= 0) onMsgListeners.splice(i, 1);
        }
      }
    },
    tabs: {
      create: function (createProps, cb) {
        var p = rpc("tabs.create", createProps || {});
        return withCallback(p, cb);
      },
      getCurrent: function (cb) {
        var p = rpc("tabs.getCurrent", {});
        return withCallback(p, cb);
      },
      query: function (queryInfo, cb) {
        var p = rpc("tabs.query", { queryInfo: queryInfo || {} });
        return withCallback(p, cb);
      },
    captureVisibleTab: function (winIdOrOpts, optsOrCb, maybeCb) {
      var opts = (winIdOrOpts && typeof winIdOrOpts === "object") ? winIdOrOpts : ((optsOrCb && typeof optsOrCb === "object") ? optsOrCb : { format: "png" });
      var cb = typeof winIdOrOpts === "function" ? winIdOrOpts : (typeof optsOrCb === "function" ? optsOrCb : maybeCb);
        var p = rpc("tabs.captureVisibleTab", { options: opts });
        return withCallback(p, cb);
      }
    },
    windows: {
      create: function (createData, cb) {
        var p = rpc("windows.create", createData || {});
        return withCallback(p, cb);
      },
      update: function (windowId, updateInfo, cb) {
        var p = rpc("windows.update", { windowId: windowId, updateInfo: updateInfo || {} });
        return withCallback(p, cb);
      }
    },
    cookies: {
      getAll: function (details, cb) {
        var p = rpc("cookies.getAll", details || {});
        return withCallback(p, cb);
      },
      set: function (details, cb) {
        var p = rpc("cookies.set", details || {});
        return withCallback(p, cb);
      },
      remove: function (details, cb) {
        var p = rpc("cookies.remove", details || {});
        return withCallback(p, cb);
      }
    },
    declarativeNetRequest: {
      updateSessionRules: function (opts, cb) {
        var p = rpc("dnr.updateSessionRules", opts || {});
        return withCallback(p, cb);
      }
    },
    storage: {
      local: {
        get: function (keys, cb) {
          var p = rpc("storage.get", { keys: keys });
          return withCallback(p, cb);
        },
        set: function (items, cb) {
          var p = rpc("storage.set", { items: items || {} });
          return withCallback(p, cb);
        }
      }
    }
  };

  global.chrome = shimChrome;
  global.EXTOSBridge = {
    isInThinBridge: function () { return global.parent !== global; },
    rpc: rpc,
    sandboxEval: function (code, context) { return rpc("sandbox.eval", { code: code, context: context || {} }); },
    localFetch: localFetch,
    localWsState: function () { return localWsState; },
    isLocalWsEnabled: isLocalWsEnabled,
    setLocalWsEnabled: function (enabled) {
      try { localStorage.setItem("extos:local-ws", enabled ? "1" : "0"); } catch (e) {}
      if (enabled) connectStandaloneLocalWs(true);
      else {
        clearTimeout(standaloneLocalTimer);
        if (standaloneLocalWs) { try { standaloneLocalWs.close(); } catch (e2) {} standaloneLocalWs = null; }
        emitLocalEvent({ type: "ws_state", state: "disconnected", ts: Date.now() });
      }
      return isLocalWsEnabled();
    },
    localWsReconnect: function () {
      if (global.parent !== global) return rpc("local.wsReconnect", {}, 5000);
      connectStandaloneLocalWs(true);
      return Promise.resolve({ state: localWsState });
    },
    onLocalEvent: function (fn) {
      if (typeof fn !== "function") return function () {};
      if (localEventListeners.indexOf(fn) < 0) localEventListeners.push(fn);
      if (global.parent === global) {
        connectStandaloneLocalWs(false);
      } else {
        rpc("local.wsState", {}, 3000).then(function (d) {
          if (d && d.state) {
            localWsState = d.state;
            try { fn({ type: "ws_state", state: localWsState, ts: Date.now() }); } catch (e) {}
          }
        }).catch(function () {});
      }
      return function () {
        var i = localEventListeners.indexOf(fn);
        if (i >= 0) localEventListeners.splice(i, 1);
      };
    }
  };

  if (global.parent !== global) {
    rpc("local.wsState", {}, 3000).then(function (d) {
      if (d && d.state) localWsState = d.state;
    }).catch(function () {});
  }

  // Live /ws-bridge client on the EXTOS Render host (instant hot-reload after patch/redeploy)
  (function initLiveCloudWs() {
    var ws = null;
    var retryMs = 1500;
    var bootSeen = "";
    var pingTimer = null;

    function showCloudToast(text) {
      try {
        var el = document.getElementById("dev-toast");
        if (el) {
          el.textContent = text;
          el.classList.add("show");
          clearTimeout(el.__ct);
          el.__ct = setTimeout(function () { el.classList.remove("show"); }, 3200);
          return;
        }
      } catch (e) {}
    }

    function connect() {
      clearInterval(pingTimer);
      var proto = location.protocol === "https:" ? "wss:" : "ws:";
      var tok = "";
      try { tok = localStorage.getItem("wsBridgeToken") || ""; } catch (e) {}
      var url = proto + "//" + location.host + "/ws-bridge?role=extos" + (tok ? "&token=" + encodeURIComponent(tok) : "");
      try { ws = new WebSocket(url); } catch (e) { setTimeout(connect, retryMs); return; }

      ws.onopen = function () {
        retryMs = 1500;
        pingTimer = setInterval(function () {
          if (ws && ws.readyState === 1) {
            try { ws.send(JSON.stringify({ type: "ping", ts: Date.now() })); } catch (e) {}
          }
        }, 25000);
      };

      ws.onmessage = function (ev) {
        var m;
        try { m = JSON.parse(ev.data); } catch (e) { return; }
        if (!m || typeof m !== "object") return;
        if (m.type === "welcome") {
          if (bootSeen && m.bootId && m.bootId !== bootSeen) {
            showCloudToast("EXTOS Cloud updated — reloading...");
            setTimeout(function () { location.reload(); }, 600);
          }
          if (m.bootId) bootSeen = m.bootId;
          return;
        }
        if (m.type === "patch_applied" || m.type === "patch_pushed" || m.type === "reload_ui") {
          showCloudToast("Live cloud patch received — syncing...");
          setTimeout(function () { location.reload(); }, m.type === "patch_pushed" ? 1200 : 400);
        }
      };

      ws.onclose = function () {
        clearInterval(pingTimer);
        setTimeout(connect, retryMs);
        retryMs = Math.min(15000, Math.round(retryMs * 1.5));
      };
      ws.onerror = function () { try { ws.close(); } catch (e) {} };
    }

    if (location.protocol === "http:" || location.protocol === "https:") {
      if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", connect);
      else connect();
    }
  })();
})(window);