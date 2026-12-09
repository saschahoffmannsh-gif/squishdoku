// SquishDoku – Ladebildschirm: erscheint sofort, Brücke füllt sich mit echtem Fortschritt bis 100 %, Insel springt nicht,
// danach ploppen Schilder/Knöpfe auf und die Insel-Hotspots funktionieren. Auch ?level=N und reduzierte Bewegung.
// Usage: VP=pro|se THROTTLE=4 node tests/loading-test.js [baseUrl] [--shots]   (--shots: review/loading*-WxH.png)
const { chromium } = require('playwright-core');
const BASE = process.argv.find(a => a.startsWith('http')) || 'http://localhost:8792/index.html';
const SHOTS = process.argv.includes('--shots');
const THROTTLE = +(process.env.THROTTLE || 4);
const REVIEW = '/workspace/squish-doku-refs/review';
let failures = 0;
const ok = (cond, msg) => { console.log((cond ? '  ✔ ' : '  ✘ ') + msg); if (!cond) failures++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const url = q => BASE + (q ? (BASE.includes('?') ? '&' : '?') + q : '');

async function page(b, vp, { slow = 0, reduce = false, cacheOff = false } = {}) {
  const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: 'de-DE', reducedMotion: reduce ? 'reduce' : 'no-preference' });
  const p = await ctx.newPage(); const errors = [];
  p.on('pageerror', e => errors.push('pageerror: ' + e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const cdp = await ctx.newCDPSession(p);
  if (THROTTLE > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
  if (slow || cacheOff) { await cdp.send('Network.enable'); await cdp.send('Network.setCacheDisabled', { cacheDisabled: true }); }
  if (slow) await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 60, downloadThroughput: slow * 1024 / 8, uploadThroughput: 1e5 });
  await p.addInitScript(() => {
    const L = window.__boot = { samples: [], first: null, pops: [], frames: [], reveal: null };
    let H = null;
    requestAnimationFrame(() => { H = document.documentElement; watch(); const b = document.getElementById('boot'); L.first = { boot: !!b, on: H.classList.contains('bt-on'), t: performance.now(), bg: b && getComputedStyle(b).backgroundImage !== 'none' }; });
    let last = 0; const loop = t => { if (last) L.frames.push([Math.round(t), Math.round(t - last), H.dataset.boot || '']); last = t;
      const B = window.SDBoot; if (B && !H.dataset.boot) L.samples.push(Math.round(B.shown * 1000) / 1000); if (H.dataset.boot !== 'done') requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    const watch = () => new MutationObserver(() => {
      if (H.dataset.boot === 'reveal' && !L.reveal) { const bi = document.querySelector('#boot .bt-isle'), ri = document.querySelector('#home .is-isle');
        L.reveal = { t: performance.now(), aria: document.getElementById('boot')?.getAttribute('aria-valuenow'), planks: document.querySelectorAll('#boot .bt-planks b.is-on').length,
          from: window.SDBoot.isleR, to: ri && (r => [r.left, r.top, r.width, r.height])(ri.getBoundingClientRect()) }; }
      if (!H.classList.contains('bt-hold') && L.reveal && !L.pops.length) L.pops = document.getAnimations().filter(a => a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('#home') && !a.animationName)
        .map(a => { const t = a.effect.target, k = a.effect.getKeyframes(); return { id: t.id || t.dataset.hot || t.className, scale: k.some(f => f.scale && f.scale !== '1') }; });
      if (H.dataset.boot === 'done') L.done = performance.now();
    }).observe(H, { attributes: true, attributeFilter: ['data-boot', 'class'] });
  });
  return { ctx, p, errors };
}
const doneWait = p => p.waitForFunction(() => document.documentElement.dataset.boot === 'done', null, { timeout: 60000 });

async function run(b, vp) {
  console.log('\n=== ' + vp.width + 'x' + vp.height + ', CPU x' + THROTTLE + ' ===');
  // 1) kalter Start, langsames Netz: Lader sofort da, Fortschritt steigt bis 100 %, Planken voll
  let { ctx, p, errors } = await page(b, vp, { slow: 6000 });
  await p.goto(url(), { waitUntil: 'commit' });
  await p.waitForFunction(() => window.__boot && window.__boot.first, null, { timeout: 20000 });
  const first = await p.evaluate(() => window.__boot.first);
  ok(first.boot && first.on && first.bg, 'loader is there on the very first frame (inline markup + CSS, sky background)');
  await p.waitForFunction(() => window.SDBoot && SDBoot.shown > .3 && SDBoot.shown < .8, null, { timeout: 60000 });
  const mid = await p.evaluate(() => ({ on: document.querySelectorAll('#boot .bt-planks b.is-on').length, signs: [...document.querySelectorAll('#home .is-hot')].filter(e => getComputedStyle(e).opacity !== '0').length, vis: getComputedStyle(document.querySelector('#boot .bt-isle')).opacity, logo: getComputedStyle(document.querySelector('#boot .bt-logo')).opacity }));
  ok(mid.on > 0 && mid.on < 12, 'mid-load: bridge partly filled (' + mid.on + '/12 planks)');
  ok(mid.signs === 0, 'mid-load: no signs / hotspots on the island');
  if (SHOTS && vp.width === 390) { await p.screenshot({ path: REVIEW + '/loading-390x844.png' }); console.log('    shot ' + REVIEW + '/loading-390x844.png'); }
  await doneWait(p);
  let L = await p.evaluate(() => window.__boot);
  const s = L.samples; let mono = true; for (let i = 1; i < s.length; i++) if (s[i] < s[i - 1] - 1e-9) mono = false;
  ok(mono && s.length > 5, 'progress only moves forward (' + s.length + ' samples, ' + s.slice(0, 1) + ' → ' + s.slice(-1) + ')');
  ok(L.reveal && L.reveal.aria === '100' && L.reveal.planks === 12, 'reaches 100 % (aria ' + (L.reveal && L.reveal.aria) + ', ' + (L.reveal && L.reveal.planks) + '/12 planks) before the menu shows');
  ok(L.done >= 800, 'minimum display time kept (done after ' + Math.round(L.done) + ' ms)');
  const hot = L.pops.filter(x => /^(daily|levels|stats|settings|play)$/.test(x.id)).length;
  ok(hot === 5 && L.pops.length >= 10 && L.pops.every(x => x.scale), 'signs + buttons pop in with squash & stretch (' + L.pops.length + ' items, ' + hot + '/5 island signs)');
  ok(await p.evaluate(() => !document.getElementById('boot') && !document.documentElement.classList.contains('bt-on')), 'loader removed afterwards, menu is live');
  const fl = L.frames.filter(f => f[2] === 'reveal'); const worst = Math.max(0, ...fl.map(f => f[1]));
  console.log('    reveal frames: ' + fl.length + ', longest ' + worst + ' ms (CPU x' + THROTTLE + ', software GL)');
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await ctx.close();

  // 2) zweiter Start (Positionen gemerkt): Insel steht exakt wie auf der Startseite; danach funktionieren die Hotspots
  ({ ctx, p, errors } = await page(b, vp));
  await p.goto(url()); await doneWait(p); await p.reload(); await doneWait(p);
  L = await p.evaluate(() => window.__boot);
  const d = L.reveal && L.reveal.to ? Math.max(...L.reveal.to.map((v, i) => Math.abs(v - L.reveal.from[i]))) : 99;
  ok(d < 1.5, 'island does not jump between loader and menu (max offset ' + d.toFixed(2) + ' px)' + (d >= 1.5 ? ' ' + JSON.stringify(L.reveal) : ''));
  if (SHOTS && vp.width === 390) { await sleep(300); await p.screenshot({ path: REVIEW + '/loading-done-390x844.png' }); console.log('    shot ' + REVIEW + '/loading-done-390x844.png'); }
  // echter Touch auf die Mitte des Schilds (die Insel schaukelt sanft, deshalb kein Playwright-"stable"-Klick)
  const tapHot = async k => { const r = await p.evaluate(k => { const e = document.querySelector('#home .is-hot[data-hot="' + k + '"]').getBoundingClientRect(); return { x: e.left + e.width / 2, y: e.top + e.height / 2 }; }, k); await p.touchscreen.tap(r.x, r.y); await sleep(700); };
  await tapHot('levels'); ok(await p.evaluate(() => document.getElementById('home').dataset.screen === 'levels'), 'barn sign → Levels');
  await p.click('#tab-home'); await sleep(600);
  await tapHot('stats'); ok(await p.evaluate(() => document.getElementById('home').dataset.screen === 'stats'), 'signpost → Statistik');
  await p.click('#tab-home'); await sleep(600);
  await tapHot('settings'); ok(await p.evaluate(() => !document.getElementById('sheet-veil').hidden), 'windmill sign → Optionen sheet');
  await p.click('#sheet-close'); await sleep(700);
  await tapHot('play'); ok(await p.waitForFunction(() => !document.getElementById('game').hidden && SquishDoku.state, null, { timeout: 20000 }).then(() => true, () => false), 'garden gate → starts the next level');
  await p.click('#btn-back'); await sleep(800); await p.click('#tab-home').catch(() => {}); await sleep(600);
  await tapHot('daily'); ok(await p.waitForFunction(() => !document.getElementById('game').hidden && SquishDoku.state && SquishDoku.state.L.daily, null, { timeout: 20000 }).then(() => true, () => false), 'mailbox sign → Tagesrätsel');
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await ctx.close();

  // 3) Direktstart ?level=3: Lader läuft durch, dann das Spiel (keine Schilder nötig)
  ({ ctx, p, errors } = await page(b, vp));
  await p.goto(url('level=3')); await doneWait(p);
  ok(await p.evaluate(() => !document.getElementById('boot') && !document.getElementById('game').hidden && SquishDoku.state.id === 3), '?level=3: loader finishes into the game');
  await ctx.close();

  // 4) reduzierte Bewegung: nur weiche Überblendungen
  ({ ctx, p, errors } = await page(b, vp, { reduce: true }));
  await p.goto(url()); await doneWait(p); L = await p.evaluate(() => window.__boot);
  ok(L.pops.length >= 10 && L.pops.every(x => !x.scale), 'prefers-reduced-motion: no squash, items just fade in');
  ok(await p.evaluate(() => getComputedStyle(document.querySelector('#home .is-hot')).opacity === '1'), 'prefers-reduced-motion: menu fully visible');
  await ctx.close();
}

(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  if (process.env.VP !== 'se') await run(b, { width: 390, height: 844 });
  if (process.env.VP !== 'pro') await run(b, { width: 375, height: 667 });
  await b.close();
  console.log(failures ? '\n' + failures + ' FAILED' : '\nall loading checks passed');
  process.exit(failures ? 1 : 0);
})();
