import { clamp, smoothstep } from '../core/math';
import type { Rng } from '../core/rng';
import type { BiomeId } from './biomes';
import type { Course } from './course';

/**
 * Level design. A descent is a chain of hand-made set pieces, each with its own idea,
 * strung together by the generator. Every pattern keeps the "lane" open: a line that a
 * player can always ski without hitting anything.
 */

export interface Ctx { c: Course; d: number; L: number; rng: Rng; diff: number; biome: BiomeId }

export interface Pattern {
  id: string;
  len: [number, number];
  /** Relative weight per biome; missing = never. */
  in: Partial<Record<BiomeId, number>>;
  from?: number;
  grade?: (t: number, d: number, diff: number) => number;
  build?: (k: Ctx) => void;
}

const bump = (t: number, c: number, w: number) => { const k = clamp(1 - Math.abs(t - c) / w); return k * k * (3 - 2 * k); };

const rockR = (rng: Rng, a: number, b: number) => { const s = rng.range(a, b); return { s, r: s * 0.85, h: s * 1.15 }; };

export const PATTERNS: Pattern[] = [
  {
    id: 'glide', len: [60, 90],
    in: { fell: 2, forest: 1.2, river: 1.2, village: 1, trollwood: 1, ravine: 1 },
    build: ({ c, d, L, rng }) => {
      const a = rng.range(2, 5) * rng.sign();
      c.sparkLine(d + 12, d + L - 12, 5, (t) => Math.sin(t * Math.PI * 2) * a * Math.sin(t * Math.PI));
    },
  },
  {
    id: 'kicker', len: [120, 140],
    in: { fell: 3, forest: 2, village: 1, trollwood: 2, ravine: 1 },
    build: ({ c, d, rng, diff }) => {
      const at = d + 26, x = c.laneX(at), big = rng.chance(0.25 + diff * 0.4);
      const L = big ? 13 : 10, H = big ? 3.0 : 1.9;
      const p = c.kicker(x, at, 3.4, L, H);
      const lx = x + Math.sin(p.yaw) * L, ld = at + Math.cos(p.yaw) * L;
      c.sparkLine(d + 4, at - 3, 5);
      c.sparkArc(lx, ld, c.terrain(lx, ld) + H, p.yaw, big ? 12 : 9.5, big ? 12 : 9);
    },
  },
  {
    id: 'twins', len: [130, 150], from: 500,
    in: { fell: 1.5, forest: 1, village: 0.7, trollwood: 1 },
    build: ({ c, d, rng }) => {
      const at = d + 24, w = c.halfWidth(at) * 0.5, side = rng.sign();
      for (const [k, H] of [[-side, 1.5], [side, 2.9]] as const) {
        const x = c.center(at) + k * w;
        const p = c.kicker(x, at, 2.6, H > 2 ? 12 : 9, H);
        const lx = x + Math.sin(p.yaw) * p.L, ld = at + Math.cos(p.yaw) * p.L;
        if (H > 2) c.sparkArc(lx, ld, c.terrain(lx, ld) + H, p.yaw, 11.5, 12);
        else c.sparkArc(lx, ld, c.terrain(lx, ld) + H, p.yaw, 7.5, 5);
      }
    },
  },
  {
    id: 'whoops', len: [150, 150],
    in: { fell: 1.6, forest: 1, trollwood: 1, river: 0.6 },
    // Three steep rollers: pump them, or leap from crest to crest.
    grade: (t) => Math.sin(t * Math.PI * 6) * 0.34 * smoothstep(0, 0.12, t) * smoothstep(1, 0.88, t),
    build: ({ c, d, L }) => c.sparkLine(d + 14, d + L - 10, 6),
  },
  {
    id: 'cliff', len: [150, 170], from: 700,
    in: { fell: 1.3, forest: 0.9, trollwood: 1, ravine: 0.9 },
    grade: (t, _d, diff) => -0.2 * bump(t, 0.13, 0.09) + (0.95 + diff * 0.45) * bump(t, 0.245, 0.075) + 0.14 * bump(t, 0.42, 0.2),
    build: ({ c, d, L }) => {
      const at = d + L * 0.17, x = c.laneX(at);
      c.clear(x, d, c.slopeX(at), 125, 8);
      c.sparkArc(x, at + 2, c.terrain(x, at + 2), c.yawAt(at), 4, 11);
    },
  },
  {
    id: 'logs', len: [110, 130], from: 260,
    in: { forest: 2.4, trollwood: 1.6, river: 0.7 },
    build: ({ c, d, rng, diff }) => {
      const n = diff > 0.4 ? 3 : 2;
      let s = rng.sign();
      for (let i = 0; i < n; i++) {
        const at = d + 14 + i * 34, len = rng.range(16, 24), x = c.laneX(at) + s * 2.6;
        const r = c.rail('log', x, at, len, 0.55);
        for (let k = 0.15; k < 0.95; k += 0.2) {
          const a = r.pts[0], b = r.pts[1];
          c.spark(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k + 1.1, -(a.z + (b.z - a.z) * k));
        }
        s = -s;
      }
    },
  },
  {
    id: 'fences', len: [110, 130],
    in: { village: 2.4, fell: 0.4 },
    build: ({ c, d, rng }) => {
      const at = d + 26, len = rng.range(40, 58), x = c.laneX(at) + rng.range(-1, 1);
      c.kicker(x, at - 9, 1.7, 7, 1.15, 20);
      const r = c.rail('fence', x + c.slopeX(at) * 2, at + 1, len, 1.05);
      for (let i = 1; i < r.pts.length; i++) c.spark(r.pts[i].x, r.pts[i].y + 1.1, -r.pts[i].z);
    },
  },
  {
    id: 'slalom', len: [130, 160], from: 350,
    in: { fell: 1, forest: 1, village: 1.2, trollwood: 1.8, river: 0.8 },
    build: ({ c, d, L, rng, diff }) => {
      const gap = 27 - diff * 5, n = Math.floor((L - 24) / gap), amp = Math.min(c.halfWidth(d) * 0.45, 5 + diff * 3);
      let s = rng.sign();
      for (let i = 0; i < n; i++) {
        const at = d + 18 + i * gap, x = c.center(at) + s * amp;
        if (!c.blocked(x, at, 2.4)) c.gate(x, at, 2.7, i + 1, i === n - 1);
        s = -s;
      }
    },
  },
  {
    id: 'boulders', len: [90, 120], from: 450,
    in: { fell: 1.6, river: 1.6, ravine: 1.6, trollwood: 0.8 },
    build: ({ c, d, L, rng, diff }) => {
      const n = Math.round(L * (0.10 + diff * 0.12));
      for (let i = 0; i < n; i++) {
        const at = rng.range(d + 10, d + L - 6), w = c.halfWidth(at) + 1;
        c.solid('rock', c.center(at) + rng.range(-w, w), at, rockR(rng, 0.8, 1.9), 3.6 - diff * 0.6);
      }
      c.sparkLine(d + 16, d + L - 10, 7);
    },
  },
  {
    id: 'grove', len: [90, 130], from: 300,
    in: { forest: 2.2, trollwood: 2 },
    build: ({ c, d, L, rng, diff, biome }) => {
      const n = Math.round(L * (0.13 + diff * 0.14));
      for (let i = 0; i < n; i++) {
        const at = rng.range(d + 10, d + L - 4), w = c.halfWidth(at), s = rng.range(0.6, 1.05);
        const type = biome === 'trollwood' && rng.chance(0.4) ? 'pine' : 'spruce';
        const x = c.center(at) + rng.range(-w, w);
        c.solid(type, x, at, { y: c.terrain(x, at) - 0.15, s, r: 0.45 * s, h: 7 * s }, 3.5 - diff * 0.6);
      }
      c.sparkLine(d + 14, d + L - 8, 6);
    },
  },
  {
    id: 'chasm', len: [130, 150], from: 900,
    in: { ravine: 3, fell: 0.5, river: 0.7 },
    grade: (t) => -0.12 * bump(t, 0.3, 0.12) + 0.3 * bump(t, 0.42, 0.1),
    build: ({ c, d, rng, diff }) => {
      const at = d + 46, w = rng.range(14, 18 + diff * 8), x = c.laneX(at);
      c.clear(x, d, c.slopeX(at), 125, 9);
      c.sparkArc(x, at, c.terrain(x, at - 1) + 1.3, c.yawAt(at), 6, 9);
      c.chasm(at, w);
    },
  },
  {
    id: 'roofs', len: [170, 190],
    in: { village: 2.6 },
    build: ({ c, d, rng }) => {
      const at = d + 20, x = c.laneX(at) + rng.range(-2, 2);
      const p = c.cabinRoof(x, at);
      const s = Math.sin(p.yaw), k = Math.cos(p.yaw);
      for (let f = -12; f <= 10; f += 4) c.spark(x + s * f, c.surface(x + s * f, -(at + k * f), 1e9) + 1, at + k * f);
      c.sparkArc(x + s * 11.3, at + k * 11.3, p.ridge, p.yaw, 8.5, 13);
    },
  },
  {
    id: 'herd', len: [110, 130], from: 600,
    in: { fell: 1.2, forest: 0.8, village: 0.5 },
    build: ({ c, d, rng, diff }) => {
      const at = d + 62, n = 5 + Math.round(diff * 3), side = rng.sign();
      for (let i = 0; i < n; i++) {
        const x = c.center(at) + side * rng.range(-3, c.halfWidth(at) * 0.75), dd = at + rng.range(-13, 13);
        if (c.blocked(x, dd, 1)) continue;
        c.add('deer', x, dd, { r: 0.75, h: 1.9, s: rng.range(0.88, 1.12), hit: 'stumble', vx: side, vz: 0, t: -1 });
      }
      c.sparkLine(d + 10, d + 44, 6);
    },
  },
  {
    id: 'snowmen', len: [80, 100], from: 200,
    in: { village: 1.8, fell: 0.7, forest: 0.4 },
    build: ({ c, d, L, rng }) => {
      for (let at = d + 20; at < d + L - 8; at += 13) {
        const n = rng.int(1, 2);
        for (let i = 0; i < n; i++) {
          const x = c.laneX(at) + rng.range(-6, 6);
          if (!c.blocked(x, at, 0.8)) c.add('snowman', x, at, { r: 0.8, h: 2, hit: 'smash', rot: rng.range(-0.5, 0.5) });
        }
      }
    },
  },
  {
    id: 'wallride', len: [100, 130],
    in: { ravine: 2, river: 2.4 },
    // Light climbs the side of the channel. Follow it up and carve back down.
    build: ({ c, d, L, rng }) => {
      const s = rng.sign();
      for (let q = 14; q < L - 8; q += 4.5) {
        const t = q / L, at = d + q, w = c.halfWidth(at);
        const x = c.center(at) + s * (w + 6.5) * Math.sin(t * Math.PI * 2);
        c.spark(x, c.terrain(x, at) + 1, at);
      }
    },
  },
  {
    id: 'icefall', len: [150, 160],
    in: { river: 2.6 },
    // Three frozen steps.
    grade: (t, _d, diff) => {
      const h = 0.62 + diff * 0.3;
      let g = -0.1;
      for (const c of [0.24, 0.53, 0.82]) g += h * bump(t, c, 0.045) - 0.1 * bump(t, c - 0.08, 0.05);
      return g * smoothstep(0, 0.05, t) * smoothstep(1, 0.95, t);
    },
    build: ({ c, d, L, rng }) => {
      for (const t of [0.24, 0.53, 0.82]) {
        const at = d + L * t - 5, x = c.laneX(at);
        c.sparkArc(x, at, c.terrain(x, at), c.yawAt(at), 2.2, 5);
      }
      for (let i = 0; i < 6; i++) {
        const at = rng.range(d + 12, d + L - 6), s = rng.sign();
        c.solid('icicle', c.center(at) + s * (c.halfWidth(at) - rng.range(-1, 3)), at, { r: 0.6, h: 2.6, s: rng.range(0.8, 1.6) });
      }
    },
  },
  {
    id: 'arches', len: [110, 130], from: 900,
    in: { ravine: 1.8 },
    build: ({ c, d, L, rng }) => {
      for (let i = 0; i < 2; i++) {
        const at = d + 30 + i * 46;
        c.add('arch', c.center(at), at, { rot: -c.yawAt(at), s: c.halfWidth(at) / 13, v: rng.next(), y: c.terrain(c.center(at), at) });
      }
      c.sparkLine(d + 10, d + L - 10, 6);
    },
  },
];

/** The opening is fixed so that a first-time player meets turn, jump and air in that order. */
const OPENING = ['glide', 'kicker', 'whoops', 'kicker'];

export function pickPattern(rng: Rng, biome: BiomeId, d: number, diff: number, last: string): Pattern {
  if (d < 480) {
    const i = [70, 200, 340].filter((q) => d >= q).length;
    return PATTERNS.find((p) => p.id === OPENING[i])!;
  }
  const pool = PATTERNS.filter((p) => p.in[biome] && p.id !== last && d >= (p.from ?? 0));
  // Breathers get rarer the further you go.
  const w = pool.map((p) => p.in[biome]! * (p.id === 'glide' ? 1.1 - diff * 0.8 : 1));
  let k = rng.next() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) if ((k -= w[i]) <= 0) return pool[i];
  return pool[pool.length - 1];
}
