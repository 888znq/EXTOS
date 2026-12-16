(() => {
  const DB = 'https://system-data-bf026-default-rtdb.asia-southeast1.firebasedatabase.app';
  const KEY = 'extos_logq';
  const send = window.fetch.bind(window);
  let queue = [], busy = false;
  try { queue = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(queue)); } catch {} };
  const clean = s => s.replace(/(gh[pousr]_\w+|github_pat_\w+|AIza[\w-]+|gsk_\w+|sk-[\w-]+|Bearer [\w.~+\/=-]+)/g, '***');

  function log(type, data = {}, trace = null) {
    try {
      const t = Date.now();
      const id = `${t}-${Math.random().toString(36).slice(2, 8)}`;
      queue.push({ id, t, src: 'extos', type, trace, data: clean(JSON.stringify(data) ?? '').slice(0, 2000) });
      if (queue.length > 1000) queue.shift();
      save();
    } catch {}
  }
  window.extosLog = log;

  async function flush() {
    if (busy || !queue.length) return;
    busy = true;
    const batch = queue.slice(0, 200);
    try {
      const day = new Date().toISOString().slice(0, 10);
      const res = await send(`${DB}/logs/${day}.json`, {
        method: 'PATCH',
        body: JSON.stringify(Object.fromEntries(batch.map(e => [e.id, e])))
      });
      if (res.ok) {
        const sent = new Set(batch.map(e => e.id));
        queue = queue.filter(e => !sent.has(e.id));
        save();
      }
    } catch {} finally { busy = false; }
  }
  setInterval(flush, 5000);

  window.fetch = async (input, init) => {
    const start = Date.now();
    const url = String(input?.url || input).split('?')[0].slice(0, 200);
    const method = init?.method || input?.method || 'GET';
    try {
      const res = await send(input, init);
      log('fetch', { method, url, status: res.status, ms: Date.now() - start });
      return res;
    } catch (err) {
      log('fetch_fail', { method, url, error: String(err), ms: Date.now() - start });
      throw err;
    }
  };

  for (const level of ['error', 'warn']) {
    const original = console[level].bind(console);
    console[level] = (...args) => {
      original(...args);
      log('console_' + level, args.map(a => a instanceof Error ? a.stack : a));
    };
  }

  addEventListener('click', e => {
    const el = e.target.closest?.('button, a, [id]');
    if (el) log('click', { id: el.id, text: el.matches('button, a') ? el.textContent.trim().slice(0, 40) : '' });
  }, true);
  addEventListener('error', e => log('error', { msg: e.message, file: e.filename, line: e.lineno }));
  addEventListener('unhandledrejection', e => log('promise_error', { msg: String(e.reason) }));
})();
