// w26: the game has NO audio (Sascha: "nehm den Ton raus"). Plays a few things (hold, wrong field, swipe, find, undo, win)
// and asserts that nothing audible is ever created: no AudioContext, no Audio element, no <audio>, no buffer source starts,
// no sound switch in the settings, and no console errors.
const { chromium } = require('playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let bad = 0; const ok = (c, m) => { console.log((c ? '  ✔ ' : '  ✘ ') + m); if (!c) bad++; };
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addInitScript(() => {
    window.__aud = { ctx: 0, el: 0, start: 0, play: 0 };
    for (const k of ['AudioContext', 'webkitAudioContext']) { const O = window[k]; if (O) window[k] = function (...a) { window.__aud.ctx++; return new O(...a); }; }
    const A = window.Audio; window.Audio = function (...a) { window.__aud.el++; return new A(...a); };
    const ps = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { window.__aud.play++; return ps.call(this); };
    if (window.AudioBufferSourceNode) { const o = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a) { window.__aud.start++; return o.apply(this, a); }; }
    if (window.OscillatorNode) { const o = OscillatorNode.prototype.start; OscillatorNode.prototype.start = function (...a) { window.__aud.start++; return o.apply(this, a); }; }
  });
  const p = await ctx.newPage(); const errs = [];
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); p.on('pageerror', e => errs.push('pageerror ' + e.message));
  await p.goto(process.argv[2] || 'http://localhost:8792/index.html');
  await p.evaluate(() => localStorage.setItem('squishdoku-v1', JSON.stringify({ v: 4, unlocked: 50, stars: {}, seenRules: true })));
  await p.reload(); await p.waitForFunction(() => document.documentElement.dataset.ready === '1');
  await p.mouse.click(200, 400);
  for (const lv of [1, 8]) {
    await p.evaluate(l => SquishDoku.startLevel(l), lv); await sleep(1800);
    await p.evaluate(() => { const T = SquishDoku.tutorial; if (T.active) T.stop(); });
    const s = await p.evaluate(() => ({ N: SquishDoku.state.N, sol: SquishDoku.state.L.solution }));
    await p.evaluate(([r, c]) => SquishDoku.act.swipe(r, c), [1, (s.sol[1] + 2) % s.N]); await sleep(900);
    await p.evaluate(([r, c]) => SquishDoku.act.tap(r, c), [1, (s.sol[1] + 2) % s.N]); await sleep(600);
    await p.evaluate(([r, c]) => SquishDoku.act.find(r, c), [0, s.sol[0]]); await sleep(5500);
    await p.evaluate(() => SquishDoku.undo()); await sleep(600);
  }
  await p.evaluate(() => SquishDoku.showHome('home')); await sleep(300);
  const a = await p.evaluate(() => ({ ...window.__aud, media: document.querySelectorAll('audio,video').length, toggle: !!document.getElementById('sound-toggle') }));
  ok(a.ctx === 0, `no AudioContext created (${a.ctx})`);
  ok(a.el === 0 && a.play === 0 && a.media === 0, `no Audio element / media play (${a.el}/${a.play}/${a.media})`);
  ok(a.start === 0, `no audio source started (${a.start})`);
  ok(!a.toggle, 'no sound toggle in the settings');
  ok(errs.length === 0, `no console errors (${JSON.stringify(errs.slice(0, 3))})`);
  await b.close(); console.log(bad ? `\n${bad} FAILED` : '\nALL PASSED'); process.exit(bad ? 1 : 0);
})();
