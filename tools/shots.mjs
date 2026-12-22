// node tools/shots.mjs <outdir> <seed> <WxH> name:distance[:shot[:frames]] ...
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require('/opt/node22/lib/node_modules/playwright'); }
const [out, seed, size, ...jobs] = process.argv.slice(2), [w, h] = size.split('x').map(Number);
const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: w, height: h } });
p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|swiftshader/i.test(m.text())) console.log(m.type(), m.text().slice(0, 1500)); });
p.on('pageerror', (e) => console.log('PAGEERROR', e.message, e.stack?.slice(0, 600)));
await p.goto(process.env.URL ?? 'http://localhost:5199/dev/scene.html'); await p.waitForFunction(() => document.title === 'ready', null, { timeout: 60000 });
await p.evaluate((s) => window.api.load(s), +seed);
for (const j of jobs) {
  const [name, d, shot = 'chase', frames = '14'] = j.split(':'), t = Date.now();
  const r = await p.evaluate(([d, s, f]) => window.api.go(d, f, s), [+d, shot, +frames]);
  await p.screenshot({ path: `${out}/${name}.png` }); console.log(name, JSON.stringify(r), `${Date.now() - t}ms`);
}
await b.close();
