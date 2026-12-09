// Design shots (local only): surface lineup, the board at 390x844, marked and excluded fields.
// node tests/meadow-shots.js [outdir]
const { chromium } = require('playwright-core');
const OUT = process.argv[2] || __dirname + '/../shots/meadow'; require('fs').mkdirSync(OUT, { recursive: true });
const B = 'http://localhost:8792/';
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errs = [];
  { const p = await b.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 1 }); p.on('pageerror', e => errs.push(e.message));
    await p.goto(B + 'tools/meadow-art.html?mode=lineup'); await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 60000 });
    await p.screenshot({ path: OUT + '/lineup.png' }); await p.close(); }
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text()); });
  await p.goto(B + 'index.html' + (process.env.Q ? '?lawn=' + process.env.Q : '')); await p.waitForFunction(() => document.documentElement.dataset.ready === '1');
  await p.evaluate(() => localStorage.setItem('squishdoku-v1', JSON.stringify({ v: 4, unlocked: 50, stars: {}, seenRules: true })));
  await p.reload(); await p.waitForFunction(() => document.documentElement.dataset.ready === '1');
  await p.screenshot({ path: OUT + '/home.png' });
  const lv = +(process.env.LV || 12);
  await p.evaluate(lv => SquishDoku.startLevel(lv), lv); await sleep(2500);
  if (await p.isVisible('#veil')) { await p.click('#dialog .nn-btn').catch(() => {}); await sleep(600); }
  await p.screenshot({ path: OUT + '/board.png' });
  const s = await p.evaluate(() => ({ N: SquishDoku.state.N, sol: SquishDoku.state.L.solution }));
  // mark one, exclude a row (not the solution)
  await p.evaluate(([r, c]) => SquishDoku.act.hold(r, c), [0, s.sol[0]]); await sleep(800);
  const row = 2, cols = [...Array(s.N).keys()].filter(c => c !== s.sol[row]);
  await p.evaluate(([row, cols]) => { cols.forEach((c, i) => setTimeout(() => SquishDoku.act.swipe(row, c), i * 60)); }, [row, cols]);
  for (const t of [420, 560, 760, 1100, 1800]) { await sleep(t - (t > 420 ? [420, 560, 760, 1100][[560, 760, 1100, 1800].indexOf(t)] : 0)); await p.screenshot({ path: `${OUT}/break-${t}.png` }); }
  await sleep(1500); await p.screenshot({ path: OUT + '/after.png' });
  console.log(JSON.stringify({ errs: errs.slice(0, 10), stats: await p.evaluate(() => SquishDoku.board.stats) }));
  await b.close();
})();
