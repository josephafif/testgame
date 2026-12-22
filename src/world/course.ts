import { clamp, lerp, smoothstep, type V3 } from '../core/math';
import { Noise, Rng } from '../core/rng';
import { BIOMES, FIRST_DESCENT, type BiomeDef, type BiomeId } from './biomes';
import { pickPattern, type Pattern } from './patterns';

/**
 * The mountain. World axes: +x right, +y up, and the descent runs along -z.
 * Inside the generator we use `d` = distance downhill = -z.
 *
 * Everything here is pure and deterministic for a seed, so the daily mountain is the
 * same for everyone and the whole game can be simulated without a screen.
 */

export const STEP = 2;
export const ROW = 1.25;
const D0 = -200;
const BUCKET = 20;

export type ObjType =
  | 'spruce' | 'pine' | 'birch' | 'snag' | 'rock' | 'icicle' | 'cabin' | 'snowman' | 'torch' | 'cairn'
  | 'deer' | 'rune' | 'mushroom' | 'lantern' | 'flag' | 'arch' | 'woodpile' | 'boulder';

/** none = scenery, solid = crash, stumble = lose speed, smash = burst through it for points. */
export type Hit = 'none' | 'solid' | 'stumble' | 'smash';

export interface Obj {
  id: number; type: ObjType;
  x: number; y: number; z: number;
  r: number; h: number; s: number; rot: number; v: number;
  hit: Hit;
  gone?: boolean; passed?: boolean; lit?: boolean;
  /** For moving things. */
  vx?: number; vz?: number; t?: number;
}

export interface Platform {
  id: number; kind: 'kicker' | 'roof';
  x: number; z: number; yaw: number;
  /** Half width, length along the slope and lip height. */
  w: number; L: number; H: number;
  /** Roof only: absolute profile. */
  y0: number; eave: number; ridge: number;
}

export interface Rail { id: number; kind: 'log' | 'fence'; pts: V3[]; cum: number[]; len: number }
export interface Spark { id: number; x: number; y: number; z: number; taken?: boolean; big?: boolean }
export interface Gate { id: number; x: number; z: number; yaw: number; w: number; a: Obj; b: Obj; passed?: boolean; chain: number; last: boolean }
export interface Chasm { d0: number; w: number }
interface Clear { x: number; d: number; slope: number; len: number; hw: number }

interface Node {
  elev: number; grade: number; cx: number; mx: number; lane: number;
  halfW: number; wall: number; cap: number; und: number; ice: number; biome: BiomeDef;
}

export interface BiomeSpan { id: BiomeId; d: number; index: number }

export class Course {
  readonly rng: Rng;
  readonly noise: Noise;
  private nodes: Node[] = [];
  private objs = new Map<number, Obj[]>();
  private plats = new Map<number, Platform[]>();
  private railB = new Map<number, Rail[]>();
  private sparkB = new Map<number, Spark[]>();
  private gateB = new Map<number, Gate[]>();
  private clears: Clear[] = [];
  readonly chasms: Chasm[] = [];
  readonly spans: BiomeSpan[] = [];
  private nextId = 1;
  private biomeEnd = 0;
  private biome!: BiomeDef;
  private queue: BiomeId[] = [...FIRST_DESCENT];
  private lastPattern = '';
  private cur = { halfW: 34, wall: 0.3, cap: 30, und: 0.4, ice: 0, grade: 0, lane: 0 };
  private laneTarget = 0;
  segments: { id: string; d: number; len: number }[] = [];

  constructor(readonly seed: number) {
    this.rng = new Rng(seed);
    this.noise = new Noise(seed ^ 0x5f3759df);
    this.startBiome(D0);
    this.nodes.push(this.node(0, 0, 0, 0));
    // The summit: nearly flat, then it rolls over the edge.
    this.profile(-D0 + 40, (d) => (d < -14 ? 0.03 : lerp(0.03, 0.42, smoothstep(-14, 26, d))) - this.cur.grade, true);
    this.cur.grade = 0.42;
    // Re-base so the start line sits at y = 0.
    const y = this.terrain(0, 0), x = this.center(0);
    for (const n of this.nodes) { n.elev -= y; n.cx -= x; }
    this.scatter(-60, 40);
  }

  // ------------------------------------------------------------------ profile

  private node(elev: number, grade: number, cx: number, mx: number): Node {
    const c = this.cur;
    return { elev, grade, cx, mx, lane: c.lane, halfW: c.halfW, wall: c.wall, cap: c.cap, und: c.und, ice: c.ice, biome: this.biome };
  }

  get end() { return D0 + (this.nodes.length - 1) * STEP; }

  private startBiome(d: number) {
    if (this.queue.length === 0) {
      const all: BiomeId[] = ['fell', 'forest', 'river', 'village', 'trollwood', 'ravine'];
      const last = this.biome.id;
      while (all.length) this.queue.push(all.splice(this.rng.int(0, all.length - 1), 1)[0]);
      if (this.queue[0] === last) this.queue.push(this.queue.shift()!);
    }
    this.biome = BIOMES[this.queue.shift()!];
    this.biomeEnd = Math.max(d, 0) + this.biome.length;
    this.spans.push({ id: this.biome.id, d: Math.max(d, 0), index: this.spans.length });
  }

  /** Lay down `len` metres of slope. `extra` adds grade on top of the biome's natural profile. */
  private profile(len: number, extra?: (d: number, t: number) => number, summit = false) {
    const n = Math.round(len / STEP), b = this.biome, c = this.cur, start = this.end;
    for (let i = 1; i <= n; i++) {
      const d = start + i * STEP, prev = this.nodes[this.nodes.length - 1];
      const k = 0.055;
      if (!summit) {
        c.halfW += (b.halfW - c.halfW) * k; c.wall += (b.wall - c.wall) * k; c.cap += (b.cap - c.cap) * k;
        c.und += (b.und - c.und) * k; c.ice += (b.ice - c.ice) * k; c.grade += (b.grade - c.grade) * k;
        c.lane += (this.laneTarget - c.lane) * 0.05;
      }
      const roll = summit ? 0 : b.roll * Math.sin((d / b.rollLen) * Math.PI * 2) * (0.65 + 0.5 * this.noise.at(d / 140, 7.7));
      const slow = this.noise.at(d / 260, 3.3) * 0.05;
      const grade = c.grade + (summit ? 0 : roll + slow) + (extra ? extra(d, i / n) : 0);
      const mx = d < 30 ? 0 : (this.noise.at(d / 210, 11.1) * 0.42 + this.noise.at(d / 96, 17.7) * 0.16) * b.meander * smoothstep(30, 160, d);
      const pmx = prev.mx + clamp(mx - prev.mx, -0.02, 0.02);
      const elev = prev.elev - (prev.grade + grade) * 0.5 * STEP;
      const cx = prev.cx + (prev.mx + pmx) * 0.5 * STEP;
      this.nodes.push(this.node(elev, grade, cx, pmx));
    }
  }

  private at(d: number): [Node, Node, number] {
    const f = clamp((d - D0) / STEP, 0, this.nodes.length - 1.0001);
    const i = Math.floor(f);
    return [this.nodes[i], this.nodes[i + 1], f - i];
  }

  private herm(a: number, b: number, ma: number, mb: number, t: number) {
    const t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * STEP * ma + (-2 * t3 + 3 * t2) * b + (t3 - t2) * STEP * mb;
  }

  center(d: number) { const [a, b, t] = this.at(d); return this.herm(a.cx, b.cx, a.mx, b.mx, t); }
  /** Lateral drift of the piste per metre downhill. */
  slopeX(d: number) { const [a, b, t] = this.at(d); return lerp(a.mx, b.mx, t); }
  yawAt(d: number) { return Math.atan(this.slopeX(d)); }
  halfWidth(d: number) { const [a, b, t] = this.at(d); return lerp(a.halfW, b.halfW, t); }
  lane(d: number) { const [a, b, t] = this.at(d); return lerp(a.lane, b.lane, t); }
  grade(d: number) { const [a, b, t] = this.at(d); return lerp(a.grade, b.grade, t); }
  ice(d: number) { const [a, b, t] = this.at(d); return lerp(a.ice, b.ice, t); }
  biomeAt(d: number): BiomeId { return this.at(d)[1].biome.id; }
  laneX(d: number) { return this.center(d) + this.lane(d); }

  // ------------------------------------------------------------------- height

  chasmWobble(x: number) { return this.noise.at(x / 9, 91.3) * 1.5; }

  chasmNear(d: number, pad = 0): Chasm | undefined {
    for (const c of this.chasms) if (d > c.d0 - pad && d < c.d0 + c.w + pad) return c;
    return undefined;
  }

  /** Bare terrain height, without ramps and roofs. */
  terrain(x: number, d: number): number {
    const [a, b, t] = this.at(d);
    let h = this.herm(a.elev, b.elev, -a.grade, -b.grade, t);
    const cx = this.herm(a.cx, b.cx, a.mx, b.mx, t);
    const w = lerp(a.halfW, b.halfW, t), wall = lerp(a.wall, b.wall, t), cap = lerp(a.cap, b.cap, t);
    const und = lerp(a.und, b.und, t);
    const u = x - cx, au = Math.abs(u), n = this.noise;
    h += 0.7 * Math.min(1, (u * u) / (w * w));
    const s = au - w;
    if (s > 0) {
      const raw = (wall * s * s) / (s + 11);
      // Soft ledges on the steep walls, so ravines read as layered rock.
      const side = cap * (1 - Math.exp(-raw / cap));
      const ledge = wall > 1.2 ? Math.sin(side * 0.55 + n.at(x / 24, d / 24) * 2.5) * smoothstep(1.2, 2.4, wall) * 1.1 * smoothstep(3, 9, side) : 0;
      h += side + ledge;
      const far = smoothstep(6, 90, s);
      h += far * (n.at(x / 78, d / 78 + 31) * 17 + n.at(x / 30 + 9, d / 30) * 4.5);
    }
    if (und > 0) {
      const k = d < 20 ? smoothstep(-20, 20, d) * 0.7 + 0.3 : 1;
      h += und * k * (n.at(x / 31, d / 43) * 0.95 + n.at(x / 11.3, d / 14.1) * 0.16);
    }
    if (this.chasms.length) {
      const c = this.chasmNear(d, 14);
      if (c) {
        const q = d - this.chasmWobble(x) - c.d0;
        if (q > -10 && q <= 0) { const k = (q + 10) / 10; h += 1.35 * k * k; }
        else if (q > 0 && q < c.w) h -= 38 * Math.min(1, Math.min(q, c.w - q) / 0.9);
      }
    }
    return h;
  }

  /** Local frame of a platform: [right, forward]. */
  static local(p: { x: number; z: number; yaw: number }, x: number, z: number): [number, number] {
    const dx = x - p.x, dd = -(z - p.z), s = Math.sin(p.yaw), c = Math.cos(p.yaw);
    return [dx * c - dd * s, dx * s + dd * c];
  }

  /** Surface of a platform at a point, or -Infinity outside its footprint. `ground` is the terrain there. */
  platformTop(p: Platform, x: number, z: number, ground: number): number {
    const [r, f] = Course.local(p, x, z);
    if (f < 0 || f > p.L || Math.abs(r) > p.w) return -Infinity;
    if (p.kind === 'kicker') { const t = f / p.L; return ground + p.H * t * t; }
    const drift = 7;
    const half = (p.L - drift) / 2;
    if (f < drift) {
      const t = f / drift, t2 = t * t, t3 = t2 * t;
      return Math.max(ground, (2 * t3 - 3 * t2 + 1) * p.y0 + (t3 - 2 * t2 + t) * drift * -0.33 + (-2 * t3 + 3 * t2) * p.eave + (t3 - t2) * drift * ((p.ridge - p.eave) / half));
    }
    const k = (f - drift) / half;
    return k < 1 ? lerp(p.eave, p.ridge, k) : lerp(p.ridge, p.eave, k - 1);
  }

  platformsNear(d: number): Platform[] { return this.plats.get(Math.floor(d / BUCKET)) ?? EMPTY; }
  railsNear(d: number): Rail[] { return this.railB.get(Math.floor(d / BUCKET)) ?? EMPTY; }
  objectsIn(bucket: number): Obj[] { return this.objs.get(bucket) ?? EMPTY; }
  sparksIn(bucket: number): Spark[] { return this.sparkB.get(bucket) ?? EMPTY; }
  gatesIn(bucket: number): Gate[] { return this.gateB.get(bucket) ?? EMPTY; }
  static bucket(d: number) { return Math.floor(d / BUCKET); }
  static readonly BUCKET = BUCKET;
  platformsStartingIn(bucket: number) { return (this.plats.get(bucket) ?? EMPTY).filter((p) => Math.floor(-p.z / BUCKET) === bucket); }
  railsStartingIn(bucket: number) { return (this.railB.get(bucket) ?? EMPTY).filter((r) => Math.floor(-r.pts[0].z / BUCKET) === bucket); }

  /** Height you can ski on, given that you are at height `y` (a roof above your head does not count). */
  surface(x: number, z: number, y: number): number {
    const d = -z, g = this.terrain(x, d);
    let h = g;
    for (const p of this.platformsNear(d)) {
      const t = this.platformTop(p, x, z, g);
      if (t > h && y > t - 0.9) h = t;
    }
    return h;
  }

  // --------------------------------------------------------------- generation

  extendTo(d: number) {
    while (this.end < d) this.segment();
  }

  /** Forget what is far behind. */
  trim(d: number) {
    const b = Course.bucket(d);
    for (const m of [this.objs, this.plats, this.railB, this.sparkB, this.gateB] as Map<number, unknown>[]) {
      for (const k of m.keys()) if (k < b) m.delete(k);
    }
    this.clears = this.clears.filter((c) => c.d + c.len > d);
  }

  private segment() {
    const d = this.end;
    if (d >= this.biomeEnd) this.startBiome(d);
    const diff = clamp(d / 6500);
    const pat: Pattern = pickPattern(this.rng, this.biome.id, d, diff, this.lastPattern);
    this.lastPattern = pat.id;
    const L = Math.round(this.rng.range(pat.len[0], pat.len[1]) / 10) * 10;
    const w = this.biome.halfW;
    this.laneTarget = this.rng.range(-0.42, 0.42) * w;
    this.segments.push({ id: pat.id, d, len: L });
    this.profile(L, pat.grade ? (dd, t) => pat.grade!(t, dd, diff) : undefined);
    pat.build?.({ c: this, d, L, rng: this.rng, diff, biome: this.biome.id });
    this.scatter(d, d + L);
  }

  private push<T>(m: Map<number, T[]>, b: number, v: T) { const a = m.get(b); if (a) a.push(v); else m.set(b, [v]); }

  /** Keep a straight strip free of solid things (run-ups and landings). */
  clear(x: number, d: number, slope: number, len: number, hw: number) { this.clears.push({ x, d, slope, len, hw }); }

  blocked(x: number, d: number, r: number): boolean {
    for (const c of this.clears) {
      const k = d - c.d;
      if (k > -2 && k < c.len && Math.abs(x - (c.x + c.slope * k)) < c.hw + r) return true;
    }
    return !!this.chasmNear(d, 5);
  }

  add(type: ObjType, x: number, d: number, o: Partial<Obj> = {}): Obj {
    const obj: Obj = {
      id: this.nextId++, type, x, z: -d, y: this.terrain(x, d), r: 0.5, h: 2, s: 1,
      rot: this.rng.range(0, 6.283), v: this.rng.next(), hit: 'none', ...o,
    };
    this.push(this.objs, Course.bucket(d), obj);
    return obj;
  }

  /** Add an obstacle unless it would sit in a landing zone or on the guaranteed line. */
  solid(type: ObjType, x: number, d: number, o: Partial<Obj>, laneGap = 3.4): Obj | undefined {
    const r = o.r ?? 0.5;
    if (this.blocked(x, d, r) || Math.abs(x - this.laneX(d)) < laneGap + r) return undefined;
    return this.add(type, x, d, { hit: 'solid', ...o });
  }

  kicker(x: number, d: number, w: number, L: number, H: number, landing = 105): Platform {
    const yaw = this.yawAt(d + L * 0.5);
    const p: Platform = { id: this.nextId++, kind: 'kicker', x, z: -d, yaw, w, L, H, y0: 0, eave: 0, ridge: 0 };
    for (let b = Course.bucket(d); b <= Course.bucket(d + L + 1); b++) this.push(this.plats, b, p);
    this.clear(x, d - 26, Math.tan(yaw), landing + 26, Math.max(6.5, w + 3));
    return p;
  }

  cabinRoof(x: number, d: number, w = 4.2): Platform {
    const yaw = this.yawAt(d + 11), s = Math.sin(yaw), c = Math.cos(yaw), L = 15.6;
    const cxr = x + s * 11.3, cd = d + c * 11.3;
    const yc = this.terrain(cxr, cd);
    const p: Platform = { id: this.nextId++, kind: 'roof', x, z: -d, yaw, w, L, H: 0, y0: this.terrain(x, d), eave: yc + 2.85, ridge: yc + 4.2 };
    for (let b = Course.bucket(d - 2); b <= Course.bucket(d + L + 1); b++) this.push(this.plats, b, p);
    this.clear(x, d - 26, Math.tan(yaw), 155, 7.5);
    this.add('cabin', cxr, cd, { y: yc, rot: -yaw, s: 1, v: 2 });
    return p;
  }

  rail(kind: 'log' | 'fence', x: number, d: number, len: number, height: number): Rail {
    const yaw = this.yawAt(d + len / 2), s = Math.sin(yaw), c = Math.cos(yaw);
    const n = kind === 'fence' ? Math.max(2, Math.round(len / 5)) : 2;
    const pts: V3[] = [], cum: number[] = [0];
    for (let i = 0; i <= n; i++) {
      const f = (i / n) * len, px = x + s * f, pd = d + c * f;
      pts.push({ x: px, y: this.terrain(px, pd) + height, z: -pd });
    }
    if (kind === 'log') { // A straight trunk: rest it on the highest ground beneath.
      let lift = 0;
      for (let i = 1; i < 8; i++) {
        const t = i / 8, px = lerp(pts[0].x, pts[n].x, t), pz = lerp(pts[0].z, pts[n].z, t);
        lift = Math.max(lift, this.terrain(px, -pz) + 0.35 - lerp(pts[0].y, pts[n].y, t));
      }
      for (const p of pts) p.y += lift;
      pts.splice(1, pts.length - 2);
    }
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y, pts[i].z - pts[i - 1].z));
    const rail: Rail = { id: this.nextId++, kind, pts, cum, len: cum[cum.length - 1] };
    for (let b = Course.bucket(d - 1); b <= Course.bucket(d + len + 1); b++) this.push(this.railB, b, rail);
    this.clear(x, d - 16, Math.tan(yaw), len + 60, 3.2);
    return rail;
  }

  spark(x: number, y: number, d: number, big = false) {
    this.push(this.sparkB, Course.bucket(d), { id: this.nextId++, x, y, z: -d, big });
  }

  /** Sparks along the path a skier takes off a lip, so the light shows you the jump. */
  sparkArc(x: number, d: number, y: number, yaw: number, vy: number, n: number, speed = 29) {
    const s = Math.sin(yaw), c = Math.cos(yaw);
    for (let i = 0; i < n; i++) {
      const t = 0.22 + i * 0.13, dd = d + c * speed * t, px = x + s * speed * t;
      const py = y + vy * t - 9.5 * t * t + 1.1;
      if (dd > this.end - 2 || py < this.terrain(px, dd) + 0.8) break;
      this.spark(px, py, dd, i === Math.floor(n / 2));
    }
  }

  sparkLine(d0: number, d1: number, gap = 5, off?: (t: number) => number) {
    for (let d = d0; d <= d1; d += gap) {
      const t = (d - d0) / Math.max(1, d1 - d0), x = this.laneX(d) + (off ? off(t) : 0);
      if (this.chasmNear(d, 3)) continue;
      this.spark(x, this.surface(x, -d, 1e9) + 1.0, d);
    }
  }

  gate(x: number, d: number, w: number, chain: number, last: boolean) {
    const yaw = this.yawAt(d), c = Math.cos(yaw), s = Math.sin(yaw);
    const mk = (k: number) => this.add('torch', x + c * w * k, d - s * w * k, { r: 0.25, h: 1.7, hit: 'stumble' });
    this.push(this.gateB, Course.bucket(d), { id: this.nextId++, x, z: -d, yaw, w, a: mk(-1), b: mk(1), chain, last });
  }

  chasm(d: number, w: number) {
    d = Math.round(d / ROW) * ROW; w = Math.round(w / ROW) * ROW;
    this.chasms.push({ d0: d, w });
  }

  /** Woods, rocks and small things along the piste. */
  private scatter(d0: number, d1: number) {
    const b = this.biome, r = this.rng, L = d1 - d0;
    const place = (density: number, reach: number, fn: (x: number, d: number, side: number) => void) => {
      const n = density * L * reach * 2, count = Math.floor(n) + (r.next() < n % 1 ? 1 : 0);
      for (let i = 0; i < count; i++) {
        const d = r.range(d0, d1), w = this.halfWidth(d);
        // Denser close to the piste, where trees frame the view.
        const side = Math.pow(r.next(), 1.45) * reach;
        fn(this.center(d) + r.sign() * (w - 1.5 + side), d, side);
      }
    };
    const summit = d1 <= 60;
    place(summit ? 0 : b.trees, 85, (x, d, side) => {
      if (this.noise.at(x / 26, d / 26) < -0.22 && side > 4) return;
      const near = side < 24;
      if (near ? this.blocked(x, d, 0.6) || Math.abs(x - this.laneX(d)) < 4.2 : !!this.chasmNear(d, 4)) return;
      const y = this.terrain(x, d);
      if (b.id === 'ravine' && Math.abs(this.terrain(x + 0.8, d) - y) > 1.4) return;
      const birch = b.id === 'village' ? 0.45 : b.id === 'river' ? 0.4 : b.id === 'forest' ? 0.12 : b.id === 'fell' ? 0.8 : 0.03;
      const k = r.next();
      let type: ObjType = k < birch ? 'birch' : 'spruce';
      if (b.id === 'trollwood') type = k < 0.42 ? 'pine' : k < 0.5 ? 'snag' : 'spruce';
      const s = type === 'birch' ? r.range(0.7, 1.15) : type === 'pine' ? r.range(1.0, 1.7) : r.range(0.62, 1.3) * (side > 20 ? 1.15 : 1);
      this.add(type, x, d, { y: y - 0.15, r: (type === 'pine' ? 0.62 : 0.42) * s, h: 7 * s, s, hit: near ? 'solid' : 'none' });
    });
    place(b.rocks, 60, (x, d, side) => {
      const s = r.range(0.7, side > 12 ? 3.4 : 1.7);
      if (this.blocked(x, d, s) || Math.abs(x - this.laneX(d)) < 4 + s) return;
      this.add('rock', x, d, { r: s * 0.85, h: s * 1.15, s, hit: side < 26 ? 'solid' : 'none' });
    });
    if (b.id === 'trollwood') place(0.006, 22, (x, d) => {
      if (this.blocked(x, d, 0.4)) return;
      this.add('mushroom', x, d, { s: r.range(0.6, 1.5) });
    });
    if (b.id === 'fell' && !summit && r.chance(0.5)) {
      const d = r.range(d0, d1), x = this.center(d) + r.sign() * (this.halfWidth(d) - 2);
      if (!this.blocked(x, d, 1)) this.add('cairn', x, d, { r: 0.7, h: 1.6, hit: 'solid' });
    }
    if ((b.id === 'trollwood' || b.id === 'fell') && !summit && r.chance(0.3)) {
      const d = r.range(d0, d1), x = this.center(d) + r.sign() * (this.halfWidth(d) + 1);
      if (!this.blocked(x, d, 1)) this.add('rune', x, d, { r: 0.7, h: 2.4, s: r.range(0.9, 1.4), rot: r.range(-0.4, 0.4), hit: 'solid' });
    }
    if (b.id === 'village') {
      const n = Math.round(L / 30);
      for (let i = 0; i < n; i++) {
        const d = r.range(d0 + 6, d1 - 6), side = r.sign(), x = this.center(d) + side * (this.halfWidth(d) + r.range(3.5, 17));
        if (this.blocked(x, d, 6) || this.nearCabin(x, d)) continue;
        this.add('cabin', x, d, { y: this.terrain(x, d) - 0.3, r: 4.4, h: 4, rot: -this.yawAt(d) + side * r.range(0.9, 1.6), v: r.next(), hit: 'solid' });
        if (r.chance(0.6)) this.add('woodpile', x - side * 6.5, d + r.range(-2, 2), { rot: -this.yawAt(d), r: 1, h: 1.1, hit: 'none' });
      }
      for (let d = Math.ceil(d0 / 26) * 26; d < d1; d += 26) {
        const side = Math.round(d / 26) % 2 ? 1 : -1, x = this.center(d) + side * (this.halfWidth(d) - 1.5);
        if (!this.blocked(x, d, 0.5)) this.add('lantern', x, d, { r: 0.25, h: 3.4, rot: side > 0 ? 0 : Math.PI, hit: 'solid' });
      }
    }
  }

  private nearCabin(x: number, d: number) {
    for (let b = Course.bucket(d) - 1; b <= Course.bucket(d) + 1; b++)
      for (const o of this.objectsIn(b)) if (o.type === 'cabin' && Math.hypot(o.x - x, -o.z - d) < 12) return true;
    return false;
  }
}

const EMPTY: never[] = [];
