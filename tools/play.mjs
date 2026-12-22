// Development only: walks through the real game in a browser and takes pictures on the way.
// node tools/play.mjs <outdir> <WxH> <touch 0|1> <lang> <step>...   steps: title cabin goals settings help run:<metres> pause caught results
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [out, size, touch, lang, ...steps] = process.argv.slice(2), [w, h] = size.split('x').map(Number), url = process.env.URL ?? 'http://localhost:5199/';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: touch === '1', isMobile: touch === '1', deviceScaleFactor: 1, locale: lang === 'sv' ? 'sv-SE' : 'en-GB' }), page = await ctx.newPage();
const errs = []; page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ' ' + m.text().slice(0, 400)); }); page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
if (process.env.SAVE) await page.addInitScript((s) => { if (!localStorage.getItem('trollskred.v1')) localStorage.setItem('trollskred.v1', s); }, process.env.SAVE);
await page.goto(url); await page.waitForFunction(() => window.trollskred && !document.getElementById('boot'), null, { timeout: 60000 });
// Take over the clock: frames are drawn only when asked for, so a slow machine sees the same thing as a fast one.
await page.evaluate(() => { const a = window.trollskred, tick = a.tick.bind(a); let now = performance.now(); a.tick = () => {}; a.pace = () => {}; a.input.touch = matchMedia('(pointer: coarse)').matches; window.adv = (ms, step = 50) => { for (let i = 0; i < ms / step; i++) { now += step; tick(now); } }; });
const adv = (ms) => page.evaluate((v) => window.adv(v), ms);
const shot = (n) => page.screenshot({ path: `${out}/${n}.jpg`, quality: 88, type: 'jpeg', timeout: 90000 });
for (const s of steps) {
  const [k, v] = s.split(':');
  const t0 = Date.now();
  if (k === 'title') await adv(300);
  else if (['cabin', 'goals', 'settings', 'help'].includes(k)) { await page.evaluate((q) => { window.trollskred.menus.go(q); window.trollskred.view.cab = q === 'cabin' ? 1 : 0; window.trollskred.frame2(); }, k); await adv(400); }
  else if (k === 'back') { await page.evaluate(() => window.trollskred.menus.back()); await adv(300); }
  else if (k === 'click') { await page.locator(v).first().click(); await adv(400); }
  else if (k === 'run') { await page.evaluate(async (d) => {
    const a = window.trollskred, { Bot } = await import('/src/sim/bot.ts'), bot = new Bot(); a.pilot = (g) => bot.control(g); if (a.state !== 'run') a.play(false, false); if (a.state !== 'run') return;
    for (let i = 0; i < 400000 && a.game.player.d < d && a.state === 'run'; i++) a.step(); a.view.snap(); a.view.fade = 0;
  }, Number(v)); await adv(500); }
  else if (k === 'gap') { await page.evaluate((v) => { const a = window.trollskred, q = a.pilot; a.pilot = (g) => { g.troll.gap = v; return q(g); }; a.game.troll.heat = Math.min(1, Math.max(0, 1 - (v - 8) / 52)); for (let i = 0; i < 80; i++) a.step(); a.view.snap(); }, Number(v)); await adv(450); }
  else if (k === 'intro') { await page.evaluate(() => window.trollskred.play(false, true)); for (let i = 0; i < 6; i++) { await page.evaluate(() => { const a = window.trollskred; a.skip = 0; window.adv(150); window.adv(200, 50); }); await shot(`intro-${i}`); } continue; }
  else if (k === 'back2') { await page.evaluate(() => { window.trollskred.input.lookBack = true; Object.defineProperty(window.trollskred.input, 'lookBack', { get: () => true, set() {} }); }); await adv(500); await shot('lookback'); continue; }
  else if (k === 'calm') await page.evaluate(async (v) => { const a = window.trollskred, { Bot } = await import('/src/sim/bot.ts'), b = new Bot(); a.pilot = (g) => { const c = b.control(g); g.troll.gap = v; return { x: c.x, y: 0, jump: false, boost: false }; }; }, Number(v));
  else if (k === 'strip') { for (let i = 0; i < 6; i++) { await adv(100); await shot(`strip-${v}-${i}`); } continue; }
  else if (k === 'wait') await adv(Number(v));
  else if (k === 'key') { await page.keyboard.down(v); await page.waitForTimeout(400); await page.keyboard.up(v); }
  else if (k === 'pause') { await page.evaluate(() => window.trollskred.action('pause')); await adv(100); await page.waitForTimeout(350); }
  else if (k === 'caught') { await page.evaluate(() => { const a = window.trollskred; a.pilot = () => ({ x: 0, y: 0, jump: false, boost: false }); a.game.troll.gap = 2; a.step(); }); await adv(700); }
  else if (k === 'results') { await page.evaluate(() => { window.trollskred.after = 2; }); await adv(100); await page.evaluate(() => { const v = window.trollskred.view; v.shotT = 1.4; Object.assign(v.foc, v.focus); }); await adv(100); await page.waitForTimeout(1100); }
  else if (k === 'eval') console.log(v, JSON.stringify(await page.evaluate(s.slice(5))));
  if (!['wait', 'calm', 'eval', 'click', 'back', 'key'].includes(k)) await shot(s.replace(':', '-'));
  if (process.env.TIME) console.log(s, Date.now() - t0);
}
console.log([...new Set(errs)].join('\n') || 'no console errors'); await b.close();
