// Development only: plays the built game (dist/index.html, straight from disk) with a real keyboard, like a person would. node tools/keys.mjs <seconds>
import { createRequire } from 'node:module'; import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright'), T = Number(process.argv[2] ?? 30) * 1000;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=user-gesture-required'] }), p = await b.newPage({ viewport: { width: 256, height: 160 }, locale: 'sv-SE' }), errs = new Set();
p.on('pageerror', (e) => errs.add('PAGEERROR ' + e.stack)); p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|AudioContext was not allowed/.test(m.text())) errs.add(m.text().slice(0, 300)); });
await p.goto('file://' + resolve('dist/index.html')); await p.waitForFunction(() => window.trollskred && !document.getElementById('boot'), null, { timeout: 40000 });
const info = () => p.evaluate(() => { const a = trollskred, g = a.game, q = g.player, c = g.course, k = c.laneX(q.d + 14 + q.speed * 0.7) - q.pos.x; return { st: a.state, d: q.d, v: q.speed, mode: q.mode, side: k, yaw: q.yaw - c.yawAt(q.d + 10), gap: g.troll.gap, score: g.score.total, tr: g.score.tricks, fl: g.score.flips, cr: g.score.crashes, glow: g.glow, ttl: q.timeToLand, flip: q.flip, plat: c.platformsNear(q.d + q.speed * 0.45).length > 0, snd: a.sound?.ctx.state, frames: a.view.time, hint: document.querySelector('.hint')?.textContent, w: a.view.time, open: a.menus.open }; });
console.log('title', JSON.stringify(await info())); await p.keyboard.press('Enter'); const t0 = Date.now(), held = new Set(), log = []; let n = 0, hints = new Set(), last = null;
const set = async (k, on) => { if (on && !held.has(k)) { held.add(k); await p.keyboard.down(k); } else if (!on && held.has(k)) { held.delete(k); await p.keyboard.up(k); } };
while (Date.now() - t0 < T) {
  const i = last = await info(); n++; if (i.hint) hints.add(i.hint); if (i.st !== 'run') break;
  const w = Math.atan2(i.side, 14 + i.v * 0.7) - i.yaw; const air = i.mode === 'air';
  await set('KeyD', !air && w > 0.06); await set('KeyA', !air && w < -0.06);
  if (air) { await set('Space', false); await set('KeyS', i.ttl > 0.62 || Math.abs(i.flip) % 6.28 > 0.8 && Math.abs(i.flip) % 6.28 < 5.2 && i.ttl > 0.25); } else { await set('KeyS', false); await set('Space', i.plat); }
  await set('ShiftLeft', i.glow > 45 || (held.has('ShiftLeft') && i.glow > 6)); if (n % 40 === 0) log.push(`${i.d.toFixed(0)}m v${i.v.toFixed(0)} gap${i.gap.toFixed(0)} s${i.score} t${i.tr} f${i.fl} c${i.cr}`);
  await p.waitForTimeout(25);
}
console.log(log.join('\n')); console.log('end', JSON.stringify(last)); console.log('polls', n, 'hints', [...hints]);
for (const k of [...held]) await set(k, false); await p.keyboard.press('Escape'); await p.waitForTimeout(400); console.log('after Esc:', (await info()).st, (await info()).open); await p.keyboard.press('Escape'); await p.waitForTimeout(400); console.log('after Esc again:', (await info()).st); await p.keyboard.press('KeyR'); await p.waitForTimeout(600); const r = await info(); console.log('after R:', r.st, r.d.toFixed(0) + 'm'); console.log('saved', await p.evaluate(() => localStorage.getItem('trollskred.v1')));
console.log([...errs].join('\n') || 'no errors'); await b.close();
