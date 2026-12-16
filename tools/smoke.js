/* EXTOS real-loop smoke test. Paste in DevTools console with the extos-cloud frame selected. */
(async () => {
  const O = window.PatchOrchestrator;
  if (!O) return console.error('HALTED: wrong console context. Select extos-cloud-888znq.onrender.com.');
  if (!('stage' in O.getState())) return console.error('HALTED: old EXTOS build loaded. Wait for the Render deploy, then hard reload.');

  const id = Date.now();
  const RUNS = [
    { repo: 'TNL', path: 'index.html', line: `<!-- smoke-${id} -->`, pane: '/TNL' },
    { repo: 'DRVBOT', path: 'public/index.html', line: `<!-- smoke-${id} -->`, pane: 'drvbot-bridge' },
    { repo: 'selfpatch-apk', path: 'app/src/main/java/com/selfpatch/app/MainActivity.kt', line: `// smoke-${id}`, pane: 'selfpatch-apk' }
  ];
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  async function waitFor(what, ms, done) {
    const end = Date.now() + ms;
    let last = '';
    while (Date.now() < end) {
      const s = O.getState();
      const tag = s.stage + (s.state === 'RETRYING' ? ` RETRY ${s.retryCount}/${s.maxRetries}` : '');
      if (tag !== last) console.log('  ', last = tag, '|', s.statusText);
      if (s.state === 'HALTED_NEEDS_USER') throw new Error(s.logs.filter(l => l.level === 'ERR').map(l => l.text).pop() || s.statusText);
      if (done(s)) return s;
      await sleep(500);
    }
    throw new Error('timeout waiting for ' + what);
  }

  for (const run of RUNS) {
    try {
      console.log(`== ${run.repo}`);
      O.selectRepo(run.repo, { prime: true, switchPane: true });
      await waitFor('the app pane to switch', 15000, () =>
        (document.getElementById('viewTop')?.getAttribute('src') || '').toLowerCase().includes(run.pane.toLowerCase()));
      await waitFor('the AI to confirm the pull', 240000, s => s.state === 'IDLE' && s.pulledRepo === run.repo);

      const prompt = `In ${run.path}, add one comment line "${run.line}". If a smoke- comment line already exists there, replace it instead. Change nothing else.`;
      if (!O.executePayload(prompt)) throw new Error('executePayload refused the prompt');
      const s = await waitFor('LIVE', 1800000, s => s.state === 'VERIFIED' && s.outcome === 'FIXED');
      const c = s.lastCommit;
      console.log(`LIVE ${run.repo} @ ${c && c.shortRepo === run.repo ? c.commit_sha.slice(0, 7) : '?'}`);
      await sleep(6000); /* app pane refresh */
    } catch (e) {
      return console.error(`HALTED ${run.repo}: ${e.message}`);
    }
  }
  console.log('FIXED: all 3 repos reached LIVE');
})();
