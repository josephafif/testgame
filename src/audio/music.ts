/**
 * The score: a small folk tune in D dorian, 6/8, that is arranged while you play.
 * Layers come in with speed and tricks, thin out in the air, and darken when the troll is near.
 */
type N = number | null;
const NAMES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const midi = (s: string) => NAMES[s[0]] + 12 * (Number(s[1]) + 1);
const line = (s: string): N[] => s.trim().split(/\s+/).map((q) => (q === '.' ? null : midi(q)));

const TUNE: N[][] = [
  'A4 . D5 . E5 F5', 'E5 . C5 . . G4', 'D5 . B4 . G4 B4', 'A4 . . . . .', 'A4 . D5 . E5 F5', 'G5 . E5 . C5 E5', 'E5 . C5 . B4 C5', 'D5 . . . . .',
  'A5 . F5 . A5 .', 'G5 . E5 . C5 .', 'F5 . D5 . B4 D5', 'E5 . . C5 . A4', 'A5 . F5 . A5 .', 'G5 . E5 . G5 .', 'F5 E5 D5 E5 . C5', 'D5 . . . . .',
].map(line);
// root, third, fifth (midi, low octave)
const DM = [38, 41, 45], C = [36, 40, 43], G = [43, 47, 50], AM = [45, 48, 52], F = [41, 45, 48];
const CHORDS = [DM, C, G, DM, DM, C, AM, DM, F, C, G, AM, F, C, AM, DM];
const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

export interface Mood { drive: number; danger: number; air: number; title: boolean }

export class Music {
  private out: GainNode; private filter: BiquadFilterNode; private g: Record<'drone' | 'harp' | 'bass' | 'drum' | 'shaker' | 'lead' | 'pad' | 'dread', GainNode>;
  private plucks = new Map<number, AudioBuffer>(); private noise: AudioBuffer; private next = 0; private step = 0;
  mood: Mood = { drive: 0, danger: 0, air: 0, title: true };
  private playing = false; private drones: OscillatorNode[] = [];

  constructor(private ctx: BaseAudioContext, dest: AudioNode, verb: AudioNode, noise: AudioBuffer) {
    this.noise = noise; this.out = ctx.createGain(); this.filter = ctx.createBiquadFilter(); this.filter.type = 'lowpass'; this.filter.frequency.value = 16000; this.filter.Q.value = 0.4;
    this.filter.connect(this.out).connect(dest);
    const mk = (v: number, wet = 0) => { const n = ctx.createGain(); n.gain.value = v; n.connect(this.filter); if (wet) { const s = ctx.createGain(); s.gain.value = wet; n.connect(s).connect(verb); } return n; };
    this.g = { drone: mk(0, 0.3), harp: mk(0, 0.4), bass: mk(0), drum: mk(0, 0.12), shaker: mk(0, 0.06), lead: mk(0, 0.45), pad: mk(0, 0.5), dread: mk(0, 0.25) };
  }
  get chord() { return CHORDS[Math.floor(this.step / 6) % CHORDS.length]; }

  start(at = this.ctx.currentTime) {
    if (this.playing) return; this.playing = true; this.next = at + 0.06; this.step = 0;
    // The open strings of a key fiddle, always humming.
    for (const [m, v, det] of [[38, 0.5, -4], [38, 0.5, 5], [45, 0.34, 3], [50, 0.16, -3]] as const) {
      const o = this.ctx.createOscillator(), f = this.ctx.createBiquadFilter(), a = this.ctx.createGain(), l = this.ctx.createOscillator(), lg = this.ctx.createGain();
      o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = det; f.type = 'lowpass'; f.frequency.value = 420; f.Q.value = 1.2; a.gain.value = v * 0.24; l.frequency.value = 0.11 + v * 0.13; lg.gain.value = 170; l.connect(lg).connect(f.frequency);
      o.connect(f).connect(a).connect(this.g.drone); o.start(at); l.start(at); this.drones.push(o, l);
    }
    for (const [m, det] of [[34, 0], [39, 7], [33, -6]] as const) { const o = this.ctx.createOscillator(), f = this.ctx.createBiquadFilter(), a = this.ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = det; f.type = 'lowpass'; f.frequency.value = 240; a.gain.value = 0.2; o.connect(f).connect(a).connect(this.g.dread); o.start(at); this.drones.push(o); }
  }

  /** Eighth note length in seconds. */
  private get beat() { return this.mood.title ? 0.31 : 0.196; }

  /** Schedule everything up to `until`. */
  tick(until: number) {
    if (!this.playing) return;
    if (this.next < this.ctx.currentTime - 0.3) this.next = this.ctx.currentTime + 0.05;
    while (this.next < until) { this.mix(this.next); this.eighth(this.next); this.next += this.beat; this.step++; }
  }

  private mix(t: number) {
    const { drive: d, danger: x, air, title } = this.mood, s = (n: GainNode, v: number, k = 0.5) => n.gain.setTargetAtTime(v, t, k);
    s(this.g.drone, title ? 0.85 : 0.3); s(this.g.harp, title ? 1.7 : 1.35 - air * 0.25); s(this.g.bass, title ? 0 : 0.24 * (1 - air * 0.7), 0.15);
    s(this.g.drum, title ? 0 : (0.15 + d * 0.2) * (1 - air * 0.8), 0.12); s(this.g.shaker, title ? 0 : (0.12 + d * 0.42) * (1 - air * 0.4)); s(this.g.lead, title ? 0.0 : 0.38 + d * 0.72, 0.8);
    s(this.g.pad, title ? 0.8 : 0.42 + air * 0.6, 0.4); s(this.g.dread, x * 0.4, 0.5);
    this.filter.frequency.setTargetAtTime(air > 0.5 ? 1700 : 16000, t, air > 0.5 ? 0.18 : 0.06);
  }

  private eighth(t: number) {
    const s = this.step, bar = Math.floor(s / 6), q = s % 6, ch = CHORDS[bar % CHORDS.length], { drive: d, danger: x, title } = this.mood, sw = q % 3 === 1 ? 0.012 : 0; t += sw;
    // Harp: rolling arpeggio, sparser on the title.
    const arp = [ch[0], ch[2], ch[0] + 12, ch[1] + 12, ch[2] + 12, ch[1] + 12];
    if (!title || q % 3 === 0 || (q === 4 && bar % 2)) this.pluck(t, arp[q] + 12, q % 3 === 0 ? 0.5 : 0.32);
    if (title) { const n = TUNE[bar % 16][q]; if (n !== null) this.pluck(t, n, 0.5); }
    if (q === 0) this.pad(t, ch, this.beat * 6.3);
    if (!title) {
      if (q === 0 || q === 3 || (q === 5 && bar % 2)) this.bass(t, ch[q === 3 ? 2 : 0], this.beat * (q === 5 ? 0.9 : 2.4));
      const fill = bar % 8 === 7;
      if (q === 0) this.drum(t, 1); if (q === 3) this.drum(t, 0.7); if (d > 0.3 && (q === 5 || (fill && q > 1))) this.drum(t, 0.36, 1.5);
      if (q === 3 || (d > 0.65 && q === 0 && bar % 2)) this.clap(t, 0.4 + d * 0.3);
      this.shake(t, q % 3 === 0 ? 0.6 : 0.3 + (q === 5 ? 0.15 : 0));
      const n = TUNE[bar % 16][q];
      if (n !== null) { let l = 1; while (q + l < 6 && TUNE[bar % 16][q + l] === null) l++; this.bow(t, n, this.beat * l * 0.96, 0.5); if (d > 0.7) this.bow(t, n - 12, this.beat * l * 0.9, 0.24); }
    }
    if (x > 0.05) { if (q === 0 || q === 2 || q === 3) this.drum(t, 0.9 * x, 0.55, this.g.dread); }
  }

  // ------------------------------------------------------------- instruments

  /** Karplus-Strong string, rendered once per pitch. */
  private string(m: number): AudioBuffer {
    let b = this.plucks.get(m); if (b) return b;
    const sr = this.ctx.sampleRate, n = Math.floor(sr * 1.9), f = hz(m), P = sr / f, len = Math.floor(P), fr = P - len; b = this.ctx.createBuffer(1, n, sr);
    const o = b.getChannelData(0), ring = new Float32Array(len + 1); let lp = 0;
    for (let i = 0; i <= len; i++) { lp += ((Math.random() * 2 - 1) - lp) * 0.5; ring[i] = lp * (1 - 0.5 * Math.sin((Math.PI * i) / len)); }
    let i = 0, last = 0, damp_ = 0.9965 - 0.0009 * Math.max(0, (m - 50) / 12);
    for (let k = 0; k < n; k++) { const j = (i + 1) % (len + 1), v = ring[i] * (1 - fr) + ring[j] * fr, y = (v * 0.56 + last * 0.44) * damp_; last = v; o[k] = v; ring[i] = y; i = j; }
    let pk = 0; for (let k = 0; k < n; k++) pk = Math.max(pk, Math.abs(o[k])); for (let k = 0; k < n; k++) o[k] *= (0.9 / pk) * Math.min(1, (n - k) / 4000);
    this.plucks.set(m, b); return b;
  }
  pluck(t: number, m: number, v: number, dest: AudioNode = this.g.harp) { const s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = this.string(m); g.gain.value = v * 0.55; s.connect(g).connect(dest); s.start(t); }

  private bow(t: number, m: number, len: number, v: number) {
    const c = this.ctx, g = c.createGain(), f = c.createBiquadFilter(), p = c.createBiquadFilter(), vib = c.createOscillator(), vg = c.createGain();
    f.type = 'lowpass'; f.frequency.value = 2600; p.type = 'peaking'; p.frequency.value = 1150; p.gain.value = 7; p.Q.value = 1.4; vib.frequency.value = 5.4; vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(len > 0.35 ? 9 : 3, t + 0.22);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * 0.26, t + 0.035); g.gain.setTargetAtTime(v * 0.19, t + 0.05, 0.1); g.gain.setTargetAtTime(0, t + len * 0.86, 0.05);
    vib.connect(vg);
    for (const [det, k] of [[-5, 1], [6, 0.8]]) { const o = c.createOscillator(), og = c.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(hz(m) * 0.985, t); o.frequency.exponentialRampToValueAtTime(hz(m), t + 0.045); o.detune.value = det; vg.connect(o.detune); og.gain.value = k; o.connect(og).connect(f); o.start(t); o.stop(t + len + 0.35); }
    f.connect(p).connect(g).connect(this.g.lead); vib.start(t); vib.stop(t + len + 0.35);
  }
  private pad(t: number, ch: number[], len: number) { const c = this.ctx, g = c.createGain(), f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.055, t + len * 0.35); g.gain.linearRampToValueAtTime(0, t + len * 1.25); f.connect(g).connect(this.g.pad); for (const m of ch) for (const d of [-7, 7]) { const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = hz(m + 24); o.detune.value = d; o.connect(f); o.start(t); o.stop(t + len * 1.3); } }
  private bass(t: number, m: number, len: number) { const c = this.ctx, o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter(), k = m > 43 ? m - 12 : m; o.type = 'triangle'; o2.type = 'sine'; o.frequency.value = hz(k); o2.frequency.value = hz(k); f.type = 'lowpass'; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(180, t + 0.25); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.42, t + 0.012); g.gain.setTargetAtTime(0, t + len * 0.55, 0.09); o.connect(f); o2.connect(f); f.connect(g).connect(this.g.bass); for (const q of [o, o2]) { q.start(t); q.stop(t + len + 0.4); } }
  drum(t: number, v: number, pitch = 1, dest: AudioNode = this.g.drum) { const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(150 * pitch, t); o.frequency.exponentialRampToValueAtTime(52 * pitch, t + 0.11); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v * 0.75, t + 0.004); g.gain.exponentialRampToValueAtTime(0.001, t + 0.34 / Math.sqrt(pitch)); o.connect(g).connect(dest); o.start(t); o.stop(t + 0.5); this.hiss(t, 1400 * pitch, 0.7, v * 0.18, 0.035, dest); }
  private hiss(t: number, f: number, q: number, v: number, len: number, dest: AudioNode, type: BiquadFilterType = 'bandpass') { const c = this.ctx, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0008, t + len); s.connect(b).connect(g).connect(dest); s.start(t, Math.random() * 1.5, len + 0.05); }
  private clap(t: number, v: number) { for (const o of [0, 0.011, 0.024]) this.hiss(t + o, 1500, 1.1, v * 0.42, o > 0.02 ? 0.12 : 0.02, this.g.drum); }
  private shake(t: number, v: number) { this.hiss(t, 7200, 0.8, v * 0.24, 0.055, this.g.shaker, 'highpass'); }
  setVolume(v: number) { this.out.gain.setTargetAtTime(v, this.ctx.currentTime, 0.1); }
}
