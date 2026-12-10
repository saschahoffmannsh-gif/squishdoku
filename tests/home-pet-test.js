// Start-screen hamster: ?pet=1 forces the live (3D) one on the software renderer; checks it goes live, the canvas covers only the
// hamster, reactions run (hop, wink, tilt), pauses when hidden, and that the painted fallback stays without ?pet=1. 390x844.
// node tests/home-pet-test.js [baseUrl]
const { chromium } = require('playwright-core');
const BASE = process.argv.find(a => a.startsWith('http')) || 'http://localhost:8792/index.html';
let fails = 0; const ok = (c, m) => { console.log((c ? '  ✔ ' : '  ✘ ') + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const open = async q => {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    const p = await ctx.newPage(); const errs = [];
    p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); p.on('pageerror', e => errs.push('pageerror ' + e.message));
    await p.goto(BASE + q); await p.waitForFunction(() => document.documentElement.dataset.boot === 'done', null, { timeout: 60000 });
    return { ctx, p, errs };
  };
  // 1) default on a software renderer: the painted hamster stays, no canvas
  let { ctx, p, errs } = await open('');
  await p.waitForTimeout(2500);
  ok(await p.evaluate(() => !document.querySelector('.is-pet canvas') && !document.querySelector('.is-pet.is-live')), 'software renderer: painted hamster stays (no canvas)');
  ok(await p.evaluate(() => { const i = document.querySelector('.is-pet-st'); return i && i.complete && i.naturalWidth > 100; }), 'painted hamster image loaded');
  ok(errs.length === 0, 'no console errors (fallback)'); await ctx.close();
  // 2) forced live
  ({ ctx, p, errs } = await open('?pet=1'));
  await p.waitForFunction(() => document.querySelector('.is-pet.is-live canvas'), null, { timeout: 20000 });
  ok(true, 'live hamster canvas appears after the loader');
  const g = await p.evaluate(() => { const h = document.querySelector('.is-pet'), s = document.querySelector('.nn-stage-in').getBoundingClientRect(), r = h.getBoundingClientRect(); return { w: r.width / s.width, h: r.height / s.height, n: document.querySelectorAll('.is-pet canvas').length, cw: h.querySelector('canvas').width }; });
  ok(g.w < .3 && g.h < .4 && g.n === 1, `canvas only over the hamster (${(g.w * 100).toFixed(0)}% x ${(g.h * 100).toFixed(0)}% of the island)`);
  ok(g.cw <= 220 * 2, `canvas is tiny (${g.cw}px wide)`);
  // pixels: the canvas has non-transparent hamster pixels and transparent corners
  const px = await p.evaluate(() => { const c = document.querySelector('.is-pet canvas'), t = document.createElement('canvas'); t.width = c.width; t.height = c.height; const x = t.getContext('2d'); x.drawImage(c, 0, 0); const a = (u, v) => x.getImageData(Math.floor(c.width * u), Math.floor(c.height * v), 1, 1).data[3]; return { centre: a(.5, .55), corner: a(.02, .02), corner2: a(.98, .98) }; });
  ok(px.centre > 200 && px.corner === 0 && px.corner2 === 0, `hamster pixels opaque in the middle, corners transparent (${JSON.stringify(px)})`);
  // reactions don't throw; the loop pauses while hidden
  await p.evaluate(() => { document.querySelector('.is-pethit').click(); });
  await p.waitForTimeout(900);
  await p.evaluate(() => { document.querySelector('.is-pethit').click(); });
  await p.waitForTimeout(1500);
  ok(await p.evaluate(() => !!document.querySelector('.is-pet.is-live')), 'tapping the hamster keeps it live (hop / wink / tilt)');
  await p.evaluate(() => document.querySelector('.nn-tile,.is-hot[data-hot="levels"]').click()); await p.waitForTimeout(800);
  ok(await p.evaluate(() => document.querySelector('.is-pet')?.getBoundingClientRect().width === 0 || !document.querySelector('.is-pet')), 'start screen left: hamster host gone / hidden (loop pauses via IntersectionObserver)');
  ok(errs.length === 0, 'no console errors (live) ' + errs.join('|')); await ctx.close();
  // 3) reduced motion: still live, blinks only (no mood timers)
  const ctx3 = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: 'reduce' });
  const p3 = await ctx3.newPage(); const e3 = []; p3.on('pageerror', e => e3.push(e.message));
  await p3.goto(BASE + '?pet=1'); await p3.waitForFunction(() => document.querySelector('.is-pet.is-live canvas'), null, { timeout: 30000 });
  ok(e3.length === 0, 'prefers-reduced-motion: live hamster without errors'); await ctx3.close();
  await b.close(); console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0);
})();
