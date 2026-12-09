// Board build time (board.build incl. prewarm/compile) for a few levels, CPU throttled 4x, 390x844 @3x.
const { chromium } = require('playwright-core');
const BASE = process.argv.find(a => a.startsWith('http')) || 'http://localhost:8792/index.html';
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });
  const p = await ctx.newPage(); const cdp = await ctx.newCDPSession(p);
  await p.goto(BASE); await p.waitForFunction(() => document.documentElement.dataset.ready === '1');
  await p.evaluate(() => localStorage.setItem('squishdoku-v1', JSON.stringify({ v: 4, unlocked: 50, stars: {}, seenRules: true })));
  await p.reload(); await p.waitForFunction(() => document.documentElement.dataset.ready === '1'); await sleep(3000);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await p.evaluate(() => SquishDoku.startLevel(8)); await sleep(3000);
  await p.evaluate(() => { const bd = SquishDoku.board, o = bd.build.bind(bd); window.__bt = []; bd.build = (...a) => { const t = performance.now(); const r = o(...a); window.__bt.push(+(performance.now() - t).toFixed(1)); return r; }; });
  const out = {};
  for (const lv of [7, 12, 12, 30, 50]) {
    await p.evaluate(lv => SquishDoku.startLevel(lv), lv); await sleep(2500);
    if (await p.isVisible('#veil')) { await p.click('#dialog .nn-btn').catch(() => {}); await sleep(500); }
    const t = await p.evaluate(() => window.__bt.slice(-1)[0]); (out[lv] = out[lv] || []).push(t);
  }
  console.log(JSON.stringify({ buildMs: out }));
  await b.close();
})();
