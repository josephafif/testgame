// Development only: renders the soundtrack and effects offline to WAV files so levels can be measured. node tools/audio.mjs <outdir>
import { createRequire } from 'node:module'; import { writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright'), out = process.argv[2];
const b = await chromium.launch(), p = await b.newPage(); p.on('pageerror', (e) => console.log('ERR', e.message)); p.on('console', (m) => m.type() === 'error' && !/favicon|404/.test(m.text()) && console.log(m.text()));
await p.goto('http://localhost:5199/dev/blank.html').catch(() => {});
const scenes = {
  title: `(t) => ({ ...base, title: true, gap: 999 })`,
  calm: `(t) => ({ ...base, speed: 22, gap: 90, drive: 0.25, slip: Math.sin(t * 1.5) * 0.12 })`,
  fast: `(t) => ({ ...base, speed: 40, gap: 90, drive: 1, boost: t > 5 && t < 7, slip: Math.sin(t * 1.5) * 0.25, mode: t % 6 > 4 ? 'air' : 'ground' })`,
  danger: `(t) => ({ ...base, speed: 24, gap: 12, heat: 0.95, drive: 0.5, slip: 0.2 })`,
  effects: `(t) => ({ ...base, speed: 25, gap: 60, drive: 0.4 })`,
};
await Promise.all(Object.entries(scenes).map(async ([name, fn]) => {
  const q = await b.newPage(); await q.goto('http://localhost:5199/dev/blank.html');
  const data = await q.evaluate(async ([name, fn]) => {
    const { Sound } = await import('/src/audio/sound.ts'), T = 12, sr = 32000, c = new OfflineAudioContext(2, T * sr, sr), s = new Sound(c), base = { speed: 0, slip: 0, mode: 'ground', ice: 0, boost: false, gap: 90, heat: 0, drive: 0, title: false, paused: false }, f = eval(fn);
    s.setVolumes(0.9, 0.7); s.music.start(0);
    const fx = [() => s.jump(1), () => s.land(14, true), () => s.trick(500, 4), () => s.spark(3, false), () => s.spark(9, true), () => s.bank(5000), () => s.near(1), () => s.crash(false), () => s.pop(), () => s.smash(), () => s.gate(4, true), () => s.boost(true), () => s.grind(), () => s.slam(1), () => s.boulder(1), () => s.roar(1), () => s.record(), () => s.caught(), () => s.stumble(), () => s.lost(), () => s.goal(), () => s.buy()], at = {};
    for (let i = 0; i * 0.05 < T - 0.1; i++) { const t = i * 0.05; void c.suspend(t).then(() => { s.update(f(t)); if (name === 'effects' && i % 10 === 5) { const k = (i - 5) / 10; fx[k]?.(); } c.resume(); }); }
    const r = await c.startRendering(), L = r.getChannelData(0), R = r.getChannelData(1), o = new Int16Array(L.length * 2); let pk = 0; for (let i = 0; i < L.length; i++) { pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i])); o[i * 2] = Math.max(-1, Math.min(1, L[i])) * 32767; o[i * 2 + 1] = Math.max(-1, Math.min(1, R[i])) * 32767; }
    let bin = ''; const u = new Uint8Array(o.buffer); for (let i = 0; i < u.length; i += 32768) bin += String.fromCharCode(...u.subarray(i, i + 32768)); return { pk, sr, b64: btoa(bin) };
  }, [name, fn]);
  const pcm = Buffer.from(data.b64, 'base64'), h = Buffer.alloc(44); h.write('RIFF'); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(data.sr, 24); h.writeUInt32LE(data.sr * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  writeFileSync(`${out}/${name}.wav`, Buffer.concat([h, pcm])); console.log(name, 'peak', data.pk.toFixed(3));
}));
await b.close();
