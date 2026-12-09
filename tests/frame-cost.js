// Frame cost on mission 2 (375x667, CPU x4): renderer.info + average cost of a forced render, idle and during pops.
// node tests/frame-cost.js [baseUrl]
const { chromium } = require('playwright-core');
const BASE = process.argv.find(a => a.startsWith('http')) || 'http://localhost:8792/index.html';
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 375, height: 667 }, deviceScaleFactor: +(process.env.DPR || 2), hasTouch: true, isMobile: true });
  const p = await ctx.newPage(); const cdp = await ctx.newCDPSession(p);
  await p.goto(BASE); await p.evaluate(() => localStorage.setItem('squishdoku-v1', JSON.stringify({ v: 4, unlocked: 50, stars: {}, seenRules: true })));
  await p.reload(); await p.waitForFunction(() => document.documentElement.dataset.ready === '1');
  await p.evaluate(() => SquishDoku.startLevel(2)); await sleep(3000);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const forced = n => p.evaluate(n => { const g = SquishDoku.board.graphics, t = []; for (let i = 0; i < n; i++) { const t0 = performance.now(); g.render(0.016); g.renderer.getContext().finish(); t.push(performance.now() - t0); } t.sort((a, b) => a - b); return { p50: +t[n >> 1].toFixed(1), p90: +t[Math.floor(n * .9)].toFixed(1) }; }, n);
  const info = await p.evaluate(() => { const r = SquishDoku.board.graphics.renderer, i = r.info; return { calls: i.render.calls, tris: i.render.triangles, programs: i.programs.length, geometries: i.memory.geometries, textures: i.memory.textures, pr: r.getPixelRatio(), cubesMesh: SquishDoku.board.cubes?.mesh.count }; });
  const idle = await forced(20);
  // pops: forced render while 4 soaps are breaking
  await p.evaluate(() => { for (const c of [[0, 0], [0, 1], [1, 0], [1, 1]]) SquishDoku.act.swipe(...c); });
  await sleep(750);
  const during = await p.evaluate(() => { const g = SquishDoku.board.graphics, t = []; for (let i = 0; i < 6; i++) { const t0 = performance.now(); g.render(0.016); g.renderer.getContext().finish(); t.push(performance.now() - t0); } const i = g.renderer.info; return { ms: t.map(x => +x.toFixed(0)), calls: i.render.calls, tris: i.render.triangles, alive: SquishDoku.board.cubes?.alive ?? SquishDoku.board.crumbs?.alive }; });
  console.log(JSON.stringify({ base: BASE, info, idleRenderMs: idle, duringBreak: during }));
  await b.close();
})();
