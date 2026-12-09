// extos-chrome-shim.js — Transparent Cloud Runtime Bridge for EXT OS.
// When EXT OS runs from Render inside the Thin Bridge extension shell, this shims the exact chrome.* APIs
// used by EXT OS (cookies, declarativeNetRequest, windows, tabs, runtime, storage) over postMessage RPC
// AND keeps a live /ws-bridge connection for zero-touch hot-reload whenever you push an update.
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

  var pending = new Map();
  var onMsgListeners = [];
  var seq = 0;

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
        var opts = typeof winIdOrOpts === "object" ? winIdOrOpts : (typeof optsOrCb === "object" ? optsOrCb : { format: "jpeg", quality: 60 });
        var cb = typeof optsOrCb === "function" ? optsOrCb : maybeCb;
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
    sandboxEval: function (code, context) { return rpc("sandbox.eval", { code: code, context: context || {} }); }
  };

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
