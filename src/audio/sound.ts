import { clamp } from '../core/math';
import { Music, type Mood } from './music';

export interface Feel { speed: number; slip: number; mode: 'ground' | 'air' | 'grind' | 'tumble' | 'caught'; ice: number; boost: boolean; gap: number; heat: number; drive: number; title: boolean; paused: boolean }
const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
const PENTA = [62, 65, 67, 69, 72, 74, 77, 79, 81, 84, 86, 89];

/** Every sound in the game is made here, from oscillators and noise. No samples, no downloads. */
export class Sound {
  readonly master: GainNode; readonly sfx: GainNode; private verb: ConvolverNode; private noise: AudioBuffer; readonly music: Music;
  private loops!: { wind: [GainNode, BiquadFilterNode]; hiss: [GainNode, BiquadFilterNode]; rumble: [GainNode, BiquadFilterNode]; fire: [GainNode, BiquadFilterNode]; grind: [GainNode, BiquadFilterNode] };
  constructor(readonly ctx: BaseAudioContext) {
    const c = ctx, comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.18;
    this.master = c.createGain(); this.master.gain.value = 0.85; this.master.connect(comp).connect(c.destination); this.sfx = c.createGain(); this.sfx.connect(this.master);
    const n = c.sampleRate * 2; this.noise = c.createBuffer(1, n, c.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const L = Math.floor(c.sampleRate * 2.4), ir = c.createBuffer(2, L, c.sampleRate); for (let k = 0; k < 2; k++) { const q = ir.getChannelData(k); let lp = 0; for (let i = 0; i < L; i++) { const t = i / L; lp += ((Math.random() * 2 - 1) - lp) * (0.75 - 0.6 * t); q[i] = lp * Math.pow(1 - t, 2.8) * (i < 700 ? i / 700 : 1); } }
    this.verb = c.createConvolver(); this.verb.buffer = ir; const vg = c.createGain(); vg.gain.value = 0.5; this.verb.connect(vg).connect(this.master);
    this.music = new Music(c, this.master, this.verb, this.noise);
    const loop = (type: BiquadFilterType, f: number, q: number): [GainNode, BiquadFilterNode] => { const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true; s.playbackRate.value = 0.8 + Math.random() * 0.3; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0; s.connect(b).connect(g).connect(this.sfx); s.start(0, Math.random()); return [g, b]; };
    this.loops = { wind: loop('bandpass', 400, 0.7), hiss: loop('highpass', 2600, 0.4), rumble: loop('lowpass', 90, 0.8), fire: loop('bandpass', 700, 0.5), grind: loop('bandpass', 950, 3.5) };
  }

  /** Continuous sounds follow the skier. */
  update(f: Feel) {
    const t = this.ctx.currentTime, sp = clamp(f.speed / 42), L = this.loops, on = f.paused ? 0 : 1, set = (q: [GainNode, BiquadFilterNode], v: number, hzz: number, k = 0.08) => { q[0].gain.setTargetAtTime(v * on, t, k); q[1].frequency.setTargetAtTime(hzz, t, k); };
    const gust = 0.85 + 0.15 * Math.sin(t * 1.7) * Math.sin(t * 0.6), air = f.mode === 'air';
    set(L.wind, (f.title ? 0.05 : 0.03 + sp * sp * 0.27 * (air ? 1.35 : 1)) * gust, 260 + sp * 900 + (air ? 250 : 0), 0.15);
    set(L.hiss, f.mode === 'ground' && !f.title ? 0.012 + sp * 0.05 + clamp(Math.abs(f.slip) * 2.6) * 0.24 * (0.3 + sp) : 0, f.ice > 0.5 ? 4600 : 1700 + Math.abs(f.slip) * 2400, 0.045);
    set(L.rumble, f.title ? 0 : clamp(1 - f.gap / 90) ** 1.5 * 0.95 + (f.mode === 'tumble' ? 0.35 : 0), 70 + f.heat * 110, 0.2);
    set(L.fire, f.boost ? 0.3 : 0, 500 + sp * 900, 0.07); set(L.grind, f.mode === 'grind' ? 0.34 : 0, 700 + sp * 700, 0.02);
    const m: Mood = { drive: f.drive, danger: f.title ? 0 : f.heat, air: air ? 1 : 0, title: f.title }; this.music.mood = m; if (!f.paused) this.music.tick(t + 0.16);
  }

  // ------------------------------------------------------------------ voices

  private env(g: GainNode, t: number, a: number, v: number, len: number) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(v, 0.0002), t + a); g.gain.exponentialRampToValueAtTime(0.0005, t + a + len); }
  private burst(o: { f: number; f2?: number; q?: number; v: number; a?: number; len: number; type?: BiquadFilterType; at?: number; wet?: number; pan?: number }) {
    const c = this.ctx, t = c.currentTime + (o.at ?? 0), s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true; b.type = o.type ?? 'bandpass'; b.Q.value = o.q ?? 0.8; b.frequency.setValueAtTime(o.f, t); if (o.f2) b.frequency.exponentialRampToValueAtTime(o.f2, t + o.len); this.env(g, t, o.a ?? 0.005, o.v, o.len); s.connect(b).connect(g); this.route(g, o.pan, o.wet); s.start(t, Math.random()); s.stop(t + o.len + 0.2);
  }
  private tone(o: { m?: number; f?: number; f2?: number; v: number; a?: number; len: number; type?: OscillatorType; at?: number; wet?: number; pan?: number }) {
    const c = this.ctx, t = c.currentTime + (o.at ?? 0), s = c.createOscillator(), g = c.createGain(), f = o.f ?? hz(o.m!); s.type = o.type ?? 'sine'; s.frequency.setValueAtTime(f, t); if (o.f2) s.frequency.exponentialRampToValueAtTime(o.f2, t + o.len); this.env(g, t, o.a ?? 0.005, o.v, o.len); s.connect(g); this.route(g, o.pan, o.wet); s.start(t); s.stop(t + o.len + 0.2);
  }
  private route(g: AudioNode, pan = 0, wet = 0) { let n = g; if (pan) { const p = this.ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); g.connect(p); n = p; } n.connect(this.sfx); if (wet) { const w = this.ctx.createGain(); w.gain.value = wet; n.connect(w).connect(this.verb); } }

  jump(p: number) { this.burst({ f: 700, f2: 1900, v: 0.2, len: 0.16 }); this.tone({ f: 170 + p * 60, f2: 420 + p * 180, v: 0.14, len: 0.13, type: 'triangle' }); }
  land(impact: number, perfect: boolean) { const k = clamp(impact / 22); this.tone({ f: 125, f2: 42, v: 0.25 + k * 0.5, len: 0.18 + k * 0.16 }); this.burst({ f: 900, f2: 260, v: 0.14 + k * 0.34, len: 0.16 + k * 0.24, type: 'lowpass' }); if (perfect) this.chime([74, 81, 86], 0.13); }
  private chime(ms: number[], v: number, gap = 0.05) { ms.forEach((m, i) => { this.tone({ m, v, len: 0.7, at: i * gap, wet: 0.5 }); this.tone({ m: m + 12, v: v * 0.35, len: 0.35, at: i * gap, wet: 0.5, type: 'triangle' }); }); }
  spark(streak: number, big: boolean) { const m = PENTA[Math.min(PENTA.length - 1, streak % (PENTA.length + 4))]; this.tone({ m: m + 12, v: 0.13, len: 0.24, wet: 0.35 }); this.tone({ m: m + 24, v: 0.05, len: 0.4, wet: 0.5, type: 'triangle' }); if (big) this.chime([m + 12, m + 19, m + 24], 0.1, 0.045); }
  trick(points: number, mult: number) { const r = 62 + Math.min(10, mult) , n = points > 700 ? 4 : points > 280 ? 3 : 2; const t = this.ctx.currentTime; for (let i = 0; i < n; i++) this.music.pluck(t + i * 0.055, r + [0, 7, 12, 16][i], 0.85, this.sfx); }
  bank(points: number) { const big = points > 3000; this.chime(big ? [62, 69, 74, 78, 81, 86] : [69, 74, 81], big ? 0.15 : 0.11, 0.06); }
  lost() { this.tone({ m: 50, f2: hz(43), v: 0.2, len: 0.5, type: 'triangle', wet: 0.3 }); this.tone({ m: 53, f2: hz(45), v: 0.14, len: 0.5, type: 'triangle', at: 0.05 }); }
  near(side: number) { this.burst({ f: 500, f2: 2600, v: 0.42, a: 0.07, len: 0.22, q: 1.6, pan: side * 0.8 }); }
  crash(soft: boolean) { this.tone({ f: 190, f2: 38, v: 0.8, len: 0.36 }); this.burst({ f: 1600, f2: 180, v: 0.62, len: 0.5, type: 'lowpass', wet: 0.2 }); if (!soft) for (let i = 0; i < 5; i++) this.burst({ f: 900 + Math.random() * 1500, q: 7, v: 0.3, len: 0.05, at: i * 0.028 + Math.random() * 0.02 }); this.tone({ f: 620, f2: 240, v: 0.12, len: 0.3, type: 'triangle', at: 0.04 }); }
  pop() { this.burst({ f: 400, f2: 2200, v: 0.45, len: 0.28 }); this.tone({ f: 200, f2: 560, v: 0.24, len: 0.14, type: 'triangle' }); }
  smash() { this.burst({ f: 1300, f2: 300, v: 0.5, len: 0.22, type: 'lowpass' }); this.tone({ f: 260, f2: 70, v: 0.35, len: 0.16 }); this.tone({ m: 86, v: 0.08, len: 0.18, at: 0.04 }); }
  stumble() { this.burst({ f: 600, f2: 200, v: 0.45, len: 0.24, type: 'lowpass' }); this.tone({ f: 230, f2: 120, v: 0.25, len: 0.18, type: 'square' }); }
  gate(n: number, last: boolean) { this.burst({ f: 500, f2: 1500, v: 0.3, a: 0.03, len: 0.4, wet: 0.2 }); this.tone({ m: PENTA[Math.min(n + 1, 10)], v: 0.16, len: 0.35, wet: 0.4, type: 'triangle' }); if (last) this.chime([74, 78, 81, 86], 0.13); }
  boost(on: boolean) { if (on) { this.burst({ f: 220, f2: 2600, v: 0.55, a: 0.03, len: 0.5, wet: 0.25 }); this.tone({ f: 110, f2: 330, v: 0.24, len: 0.35, type: 'sawtooth' }); } else this.burst({ f: 1400, f2: 260, v: 0.16, len: 0.3 }); }
  grind() { this.tone({ f: 340, f2: 210, v: 0.22, len: 0.08, type: 'square' }); this.burst({ f: 1800, q: 5, v: 0.25, len: 0.07 }); }
  slam(k: number) { if (k < 0.03) return; this.tone({ f: 74, f2: 27, v: 0.9 * k, len: 0.5 }); this.burst({ f: 420, f2: 80, v: 0.55 * k, len: 0.4, type: 'lowpass' }); }
  boulder(k: number) { this.tone({ f: 95, f2: 28, v: 0.95 * k, len: 0.6 }); this.burst({ f: 900, f2: 90, v: 0.8 * k, len: 0.7, type: 'lowpass', wet: 0.3 }); }
  whistle() { this.tone({ f: 900, f2: 260, v: 0.07, a: 0.4, len: 2.0, wet: 0.4 }); }
  /** Throat, chest and gravel. */
  roar(v = 1, len = 1.5) {
    const c = this.ctx, t = c.currentTime, out = c.createGain(), sh = c.createWaveShaper(), cv = new Float32Array(257); for (let i = 0; i < 257; i++) { const x = i / 128 - 1; cv[i] = Math.tanh(x * 3.2); } sh.curve = cv; this.env(out, t, 0.12, 0.62 * v, len);
    for (const [f, q, k] of [[230, 3, 1], [520, 4, 0.8], [980, 5, 0.35]]) { const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.setValueAtTime(f * 0.7, t); b.frequency.linearRampToValueAtTime(f * 1.25, t + len * 0.3); b.frequency.linearRampToValueAtTime(f * 0.62, t + len); b.Q.value = q; const g = c.createGain(); g.gain.value = k * 1.9; sh.connect(b).connect(g).connect(out); }
    for (const [f, d] of [[58, 0], [61.5, 5], [87, -8]]) { const o = c.createOscillator(), g = c.createGain(), l = c.createOscillator(), lg = c.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f * 0.8, t); o.frequency.linearRampToValueAtTime(f * 1.35, t + len * 0.28); o.frequency.linearRampToValueAtTime(f * 0.6, t + len); o.detune.value = d; l.frequency.value = 23 + d; lg.gain.value = 0.32; g.gain.value = 0.4; l.connect(lg).connect(g.gain); o.connect(g).connect(sh); for (const q of [o, l]) { q.start(t); q.stop(t + len + 0.3); } }
    const s = c.createBufferSource(), sg = c.createGain(); s.buffer = this.noise; s.loop = true; s.playbackRate.value = 0.35; sg.gain.value = 0.3; s.connect(sg).connect(sh); s.start(t); s.stop(t + len + 0.3); this.route(out, 0, 0.55);
  }
  biome() { this.chime([62, 69, 74], 0.07, 0.12); }
  record() { this.chime([74, 78, 81, 86, 90], 0.15, 0.08); }
  goal() { this.chime([69, 74, 78, 81], 0.12, 0.07); }
  caught() { this.roar(1, 1.7); this.tone({ m: 38, f2: hz(26), v: 0.5, len: 1.4, type: 'triangle', at: 0.15 }); }
  ui(ok = true) { this.tone({ m: ok ? 74 : 69, v: 0.09, len: 0.12, type: 'triangle', wet: 0.15 }); this.burst({ f: 2400, q: 3, v: 0.08, len: 0.03 }); }
  buy() { this.chime([69, 74, 81, 86], 0.12, 0.05); }
  setVolumes(sfx: number, music: number) { this.sfx.gain.setTargetAtTime(sfx, this.ctx.currentTime, 0.05); this.music.setVolume(music); }
}
