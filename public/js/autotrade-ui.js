// Auto-trade panel (#atPanel), day history modal (#atDay), live trade overlay (#atLive), and window.onload boot.
window._drvPairs = ["1HZ10V", "1HZ15V", "1HZ25V", "1HZ30V", "1HZ50V", "1HZ75V", "1HZ90V", "1HZ100V"];
(function () {
var APP_ID = "", BASE = "https://api.derivws.com", STAKE = 1, MAX_LOSS = 10, MIN_DUR = 15, TOKEN = "";
var st = { on: true, token: TOKEN === "PASTE_TOKEN_HERE" ? "" : TOKEN, ws: null, ready: false, busy: false, cur: "USD", bal: null, pnl: 0, day: "", lbl: "", rid: 1, cb: {}, c: {}, q: [] };
function refresh() { if (window._ucRender) window._ucRender(); renderPanel(); }
var AMT_KEY = "wsTradeAmt", MIN_AMT = 0.35;
st.trades = [];
try {
var savedAmt = +localStorage.getItem(AMT_KEY);
if (isFinite(savedAmt) && savedAmt >= MIN_AMT) STAKE = savedAmt;
} catch (e) {}
function sessKey(sec) { return Math.floor(sec / 86400) + "|" + _lsSess(sec, +(srvState.scan || {}).ssMin || 0); }
function hm(sec) { return new Date(sec * 1000).toLocaleTimeString("en-GB").slice(0, 5); }
function money(v) { return (v > 0 ? "+" : "") + v.toFixed(2); }
function col(title, list, color) {
var items = list.map(function (r) {
return '<div class="atpItem"><span>' + hm(r.t / 1000) + '</span><span>' + _esc(getPairDisplayName(r.sym)) + '</span><span style="color:' + color + '">' + money(r.profit) + '</span></div>';
}).join("");
return '<div class="atpCol"><div class="atpTitle" style="color:' + color + '">' + title + ' ' + list.length + '</div>' + items + '</div>';
}
function renderDay() {
var box = document.getElementById("atDay");
if (!box || box.style.display !== "flex") return;
var day0 = Math.floor(Date.now() / 86400000) * 86400;
var won = [], lost = [], open = 0, total = 0;
st.trades.forEach(function (r) {
if (r.t < day0 * 1000) return;
if (r.status === "OPEN") open++;
if (r.status !== "WON" && r.status !== "LOST") return;
total += r.profit;
(r.status === "WON" ? won : lost).push(r);
});
var totalColor = total < 0 ? "var(--sig-dn)" : (total > 0 ? "var(--sig-up)" : "#FFFFFF");
var html = '<div class="atpHead"><span>DAY ' + hm(day0) + ' - ' + hm(day0 + 86400) + (open ? ' | OPEN ' + open : '') + '</span>' +
'<button type="button" class="atpNav" data-close="1" title="Close">\u2715</button></div>' +
'<div class="atpCols">' + col("WIN", won, "var(--sig-up)") + col("LOSS", lost, "var(--sig-dn)") + '</div>' +
'<div class="atpTotal" style="color:' + totalColor + '">TOTAL ' + money(total) + ' $</div>';
if (box._h === html) return;
var tops = Array.prototype.map.call(box.querySelectorAll(".atpCol"), function (c) { return c.scrollTop; });
box._h = html;
box.innerHTML = html;
Array.prototype.forEach.call(box.querySelectorAll(".atpCol"), function (c, i) { c.scrollTop = tops[i] || 0; });
}
window._atDayPnl = function () {
var from = Math.floor(Date.now() / 86400000) * 86400000, sum = 0;
st.trades.forEach(function (r) {
if (r.t >= from && (r.status === "WON" || r.status === "LOST")) sum += r.profit;
});
return Math.round(sum * 100) / 100;
};
window._atDayToggle = function () {
var box = document.getElementById("atDay");
if (!box) {
var host = document.getElementById("main-container");
if (!host) return;
box = document.createElement("div");
box.id = "atDay";
box.addEventListener("click", function (ev) {
if (ev.target && ev.target.closest && ev.target.closest("button[data-close]")) box.style.display = "none";
});
host.appendChild(box);
}
box.style.display = box.style.display === "flex" ? "none" : "flex";
renderDay();
};
function renderLive() {
var box = document.getElementById("atLive");
if (!box) {
var host = document.getElementById("canvas-viewport");
if (!host) return;
box = document.createElement("div");
box.id = "atLive";
host.appendChild(box);
}
var now = Math.floor(Date.now() / 1000);
var html = st.trades.filter(function (r) { return r.status === "OPEN" && r.exp && now < r.exp + 30; }).map(function (r) {
var left = r.exp - now, has = typeof r.live === "number" && isFinite(r.live);
var color = !has ? "var(--warn)" : (r.live > 0 ? "var(--sig-up)" : "var(--sig-dn)");
var side = r.type === "CALL" ? "\u25B2 BUY" : (r.type === "PUT" ? "\u25BC SELL" : _esc(r.type));
return '<div class="atlRow" style="border-color:' + color + '"><span>' + side + '</span><span>' + _esc(getPairDisplayName(r.sym)) + '</span><span>' + r.amt.toFixed(2) + ' $</span><span>' + (left > 0 ? left + 's' : 'SETTLE') + '</span><span style="color:' + color + '">' + (has ? money(r.live) : '...') + '</span></div>';
}).join("");
if (box._h !== html) { box._h = html; box.innerHTML = html; }
}
function renderPanel() {
renderLive();
renderDay();
var box = document.getElementById("atPanel");
if (!box) return;
var now = Math.floor(Date.now() / 1000), day = Math.floor(now / 86400), cur = +sessKey(now).split("|")[1];
var sess = (st.pick && st.pickDay === day && st.pick < cur) ? st.pick : cur, key = day + "|" + sess;
var bounds = _ssBounds(sess), day0 = day * 86400;
box._sess = sess;
box._cur = cur;
box._day = day;
var won = [], lost = [], open = 0, total = 0;
st.trades.forEach(function (r) {
if (sessKey(Math.floor(r.t / 1000)) !== key) return;
if (r.status === "OPEN") open++;
if (r.status !== "WON" && r.status !== "LOST") return;
total += r.profit;
(r.status === "WON" ? won : lost).push(r);
});
var totalColor = total < 0 ? "var(--sig-dn)" : (total > 0 ? "var(--sig-up)" : "#FFFFFF");
var html = '<div class="atpHead"><button type="button" class="atpNav" data-nav="-1" title="Previous Session"' + (sess <= 1 ? ' disabled' : '') + '>\u25C0\uFE0E</button>' +
'<span>S' + sess + ' ' + hm(day0 + bounds.a) + ' - ' + hm(day0 + bounds.b - 1) + (open ? ' | OPEN ' + open : '') + '</span>' +
'<button type="button" class="atpNav" data-nav="1" title="Next Session"' + (sess >= cur ? ' disabled' : '') + '>\u25B6\uFE0E</button></div>' +
'<div class="atpCols">' + col("WIN", won, "var(--sig-up)") + col("LOSS", lost, "var(--sig-dn)") + '</div>' +
'<div class="atpTotal" style="color:' + totalColor + '">TOTAL ' + money(total) + ' $</div>';
if (box._h !== html) { box._h = html; box.innerHTML = html; }
}
setInterval(renderPanel, 1000);
var navBox = document.getElementById("atPanel");
if (navBox) navBox.addEventListener("click", function (ev) {
var b = ev.target && ev.target.closest ? ev.target.closest("button[data-nav]") : null;
if (!b || b.disabled) return;
var next = Math.max(1, Math.min(navBox._cur, navBox._sess + Number(b.getAttribute("data-nav"))));
st.pick = next < navBox._cur ? next : 0;
st.pickDay = navBox._day;
renderPanel();
});
function merge(x) {
if (!x || !x.contract_id) return;
var r = st.trades.filter(function (q) { return q.id !== null && String(q.id) === String(x.contract_id); })[0];
if (!r) {
var code = String(x.shortcode || ""), span = /_(\d{10})F?_(\d{10})F?_/.exec(code), sm = /1HZ\d+V|R_\d+/.exec(code);
r = {
id: x.contract_id,
t: x.purchase_time * 1000,
sym: x.underlying_symbol || (sm ? sm[0] : "-"),
type: x.contract_type || code.split("_")[0],
amt: +x.buy_price || 0,
dur: span ? span[2] - span[1] : Math.max(0, (x.sell_time || x.purchase_time) - x.purchase_time)
};
st.trades.push(r);
}
r.profit = Math.round(((+x.sell_price || 0) - (+x.buy_price || 0)) * 100) / 100;
r.status = r.profit > 0 ? "WON" : "LOST";
}
function history(offset) {
var skip = offset || 0, from = Math.floor(Date.now() / 86400000) * 86400;
if (!st.ws || !st.ready) return;
send({ profit_table: 1, description: 1, sort: "DESC", limit: 500, offset: skip, date_from: String(from) }, function (m) {
if (m.error || !m.profit_table) {
try { console.warn("HISTORY", m.error && m.error.message); } catch (e) {}
return;
}
var list = m.profit_table.transactions || [];
st.trades = st.trades.filter(function (q) { return q.status === "OPEN" || q.t >= from * 1000; });
list.forEach(merge);
st.trades.sort(function (a, b) { return b.t - a.t; });
refresh();
if (list.length === 500) history(skip + 500);
});
}
setInterval(function () { history(); }, 60000);
function track(c) {
var hit = st.trades.filter(function (q) { return q.id !== null && String(q.id) === String(c.contract_id); })[0];
var over = !!(c.is_sold || c.is_expired || c.status === "won" || c.status === "lost");
if (!hit && !over && c.underlying_symbol) {
var born = +c.purchase_time || +c.date_start || Math.floor(Date.now() / 1000);
hit = { id: c.contract_id, t: born * 1000, sym: c.underlying_symbol, type: c.contract_type, amt: +c.buy_price || 0, dur: Math.max(0, (+c.date_expiry || born) - born), status: "OPEN", profit: null };
st.trades.unshift(hit);
}
if (hit && hit.status === "OPEN") {
if (+c.date_expiry) hit.exp = +c.date_expiry;
if (c.profit !== undefined && c.profit !== null) hit.live = +c.profit;
}
if (c.is_sold || c.status === "won" || c.status === "lost") {
clearTimeout(st.ht);
st.ht = setTimeout(function () { history(); }, 2000);
}
st.trades.forEach(function (r) {
if (r.id === null || String(r.id) !== String(c.contract_id) || r.profit !== null) return;
if (!(c.is_sold || c.status === "won" || c.status === "lost")) return;
r.profit = +c.profit || 0;
r.status = r.profit > 0 ? "WON" : "LOST";
});
renderPanel();
}
window._atAmt = function () { return STAKE; };
window._atSetAmt = function (v) {
var n = Math.round(Number(v) * 100) / 100;
if (!isFinite(n) || n < MIN_AMT) return false;
STAKE = n;
try { localStorage.setItem(AMT_KEY, String(n)); } catch (e) {}
return true;
};
function flash(t) {
st.lbl = t; refresh();
setTimeout(function () { if (st.lbl === t) { st.lbl = ""; refresh(); } }, 3000);
}
function rollDay() {
var d = new Date().toISOString().slice(0, 10);
if (st.day !== d) { st.day = d; st.pnl = 0; st.on = true; }
}
function send(o, cb) {
if (!st.ws || st.ws.readyState !== 1) return false;
o.req_id = st.rid++;
if (cb) st.cb[o.req_id] = cb;
st.ws.send(JSON.stringify(o));
return true;
}
function flushQ(ok) {
var q = st.q;
st.q = [];
q.forEach(function (f) { f(ok); });
}
function onPoc(c) {
if (!c || !c.contract_id) return;
track(c);
if (!(c.is_sold || c.is_expired || c.status === "won" || c.status === "lost")) { st.c[c.contract_id] = 1; return; }
if (!st.c[c.contract_id]) return;
delete st.c[c.contract_id];
st.pnl += +c.profit || 0;
if (st.on && st.pnl <= -MAX_LOSS) { st.on = false; flash("LIMIT"); return; }
refresh();
}
function connect() {
if (st.ws || st.conn || !st.token) return;
st.conn = true;
var hd = { "Deriv-App-ID": APP_ID, "Authorization": "Bearer " + st.token };
fetch(BASE + "/trading/v1/options/accounts", { headers: hd }).then(function (r) { return r.json(); }).then(function (j) {
var a = (j.data || []).filter(function (q) { return q.account_type === "demo"; })[0];
if (!a) throw new Error("no demo account");
return fetch(BASE + "/trading/v1/options/accounts/" + a.account_id + "/otp", { method: "POST", headers: hd });
}).then(function (r) { return r.json(); }).then(function (j) {
st.conn = false;
openWs(j.data.url);
}).catch(function () {
st.conn = false;
flushQ(false);
flash("AUTH");
if (st.on) setTimeout(connect, 5000);
});
}
function openWs(url) {
var w = new WebSocket(url);
st.ws = w;
st.ready = false;
w.onopen = function () {
st.ready = true;
send({ balance: 1, subscribe: 1 });
send({ proposal_open_contract: 1, subscribe: 1 });
st.trades.forEach(function (r) { if (r.status === "OPEN" && r.id !== null) send({ proposal_open_contract: 1, contract_id: r.id }); });
history();
flushQ(true);
refresh();
};
w.onmessage = function (ev) {
var m, f;
try { m = JSON.parse(ev.data); } catch (e) { return; }
if (m.msg_type === "proposal_open_contract") onPoc(m.proposal_open_contract);
if (m.balance && m.balance.balance !== undefined) {
st.bal = +m.balance.balance;
if (m.balance.currency) st.cur = m.balance.currency;
refresh();
}
f = m.req_id ? st.cb[m.req_id] : null;
if (f) { delete st.cb[m.req_id]; f(m); }
};
w.onclose = function () {
if (st.ws === w) { st.ws = null; st.ready = false; st.bal = null; }
flushQ(false);
if (st.on && st.token) setTimeout(connect, 3000);
};
}
function ready(cb) {
if (st.ws && st.ready) { cb(true); return; }
st.q.push(cb);
connect();
setTimeout(function () {
var i = st.q.indexOf(cb);
if (i >= 0) { st.q.splice(i, 1); cb(false); }
}, 8000);
}
window._atTrade = function (x) {
if (st.busy || !x) return;
rollDay();
if (!st.on) return;
if (st.pnl <= -MAX_LOSS) { st.on = false; flash("LIMIT"); return; }
if (Object.keys(st.c).length) return;
var sym = String(x.pair), type = _isBuyDir(x) ? "CALL" : "PUT";
if (!/^1HZ(10|15|25|30|50|75|90|100)V$/.test(sym)) return;
st.busy = true;
setTimeout(function () { st.busy = false; }, 10000);
ready(function (ok) {
var lf = _sigBoxLeft(x), dur = lf === null ? 0 : Math.floor(lf);
if (!ok || !st.on || dur < MIN_DUR) { st.busy = false; return; }
var amt = STAKE, rec = { id: null, t: Date.now(), sym: sym, type: type, amt: amt, dur: dur, status: "OPEN", profit: null };
var sent = send({
buy: "1", price: amt * 2,
parameters: { amount: amt, basis: "stake", contract_type: type, currency: st.cur, duration: dur, duration_unit: "s", underlying_symbol: sym }
}, function (m) {
st.busy = false;
if (m.error || !m.buy) {
try { console.warn("AUTO BUY", m.error && m.error.message); } catch (e) {}
rec.status = "ERR";
st.trades.unshift(rec);
flash("ERR");
return;
}
rec.id = m.buy.contract_id;
rec.exp = Math.floor(Date.now() / 1000) + dur;
st.trades = st.trades.filter(function (q) { return String(q.id) !== String(rec.id); });
st.trades.unshift(rec);
st.c[m.buy.contract_id] = 1;
setTimeout(function () { delete st.c[m.buy.contract_id]; }, (dur + 30) * 1000);
send({ proposal_open_contract: 1, contract_id: m.buy.contract_id, subscribe: 1 });
refresh();
});
if (!sent) st.busy = false;
});
};
window._atBal = function () {
if (st.lbl) return st.lbl;
if (st.bal === null || !isFinite(st.bal)) return st.token ? "..." : "BAL";
return (st.cur === "USD" ? "$" : "") + st.bal.toFixed(2);
};
window._atBalClick = function () {
if (!st.token) {
var t = window.prompt("Deriv API token");
if (!t || !t.trim()) return;
st.token = t.trim();
connect();
refresh();
return;
}
if (st.ws && st.ready) send({ balance: 1 });
else connect();
};
setInterval(function () { if (st.ws && st.ready) send({ ping: 1 }); }, 30000);
window._atTrade = function () {};
window._atBalClick = function () {};
window._atSetAmt = function (v) {
var n = Math.round(Number(v) * 100) / 100;
if (!isFinite(n) || n < MIN_AMT) return false;
srvControl({ action: "set_amount", amount: n }).then(function (res) {
if (res && res.ok) STAKE = n; else if (window._ucFlashErr) window._ucFlashErr("amt");
poll();
});
STAKE = n;
return true;
};
function poll() {
fetch("/trade", { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (j) {
st.trades = j.trades; st.bal = j.bal; st.cur = j.cur; st.lbl = j.label; STAKE = j.stake;
refresh();
}).catch(function () {});
}
setInterval(poll, 1000);
})();
window.onload = async function () {
bootLog("Connecting to server: " + TICK_SERVER);
var ok = await pollState();
bootLog(ok ? ("Connected — Feed: " + srvState.feedState + " | Pairs: " + ALL_PAIRS.length) : "Server waking up (retrying...)");
syncActiveChartPairs();
setInterval(pollState, 1000);
setInterval(syncActiveChartPairs, 1000);
setTimeout(function () {
var o = document.getElementById("bootOverlay");
if (o) o.style.display = "none";
}, ok ? 350 : 1800);
};
