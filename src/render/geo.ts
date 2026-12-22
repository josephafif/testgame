import * as THREE from 'three';
import { lerp, TAU, type V3 } from '../core/math';
import { Rng } from '../core/rng';

const col = new THREE.Color();

export interface Paint { c: number; glow?: number; snow?: number }

/** Small mesh sculpting kit. Collects triangles with colour, glow and snow cover per vertex. */
export class Builder {
  p: number[] = []; n: number[] = []; c: number[] = []; x: number[] = []; i: number[] = [];
  private m = new THREE.Matrix4(); private nm = new THREE.Matrix3();
  private stack: THREE.Matrix4[] = [];
  private v = new THREE.Vector3();

  push(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, s = 1) {
    this.stack.push(this.m.clone());
    this.m.multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(s, s, s)));
    this.nm.getNormalMatrix(this.m); return this;
  }
  pop() { this.m = this.stack.pop()!; this.nm.getNormalMatrix(this.m); return this; }

  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, q: Paint, shade = 1): number {
    const v = this.v.set(x, y, z).applyMatrix4(this.m); this.p.push(v.x, v.y, v.z);
    v.set(nx, ny, nz).applyMatrix3(this.nm).normalize(); this.n.push(v.x, v.y, v.z);
    col.set(q.c).multiplyScalar(shade); this.c.push(col.r, col.g, col.b); this.x.push(q.glow ?? 0, q.snow ?? 0);
    return this.p.length / 3 - 1;
  }
  tri(a: number, b: number, c: number) { this.i.push(a, b, c); }

  /** Flat polygon (convex), counter-clockwise from outside. */
  face(pts: [number, number, number][], q: Paint, shade = 1) {
    const [a, b, c] = pts, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const id = pts.map((p) => this.vert(p[0], p[1], p[2], nx, ny, nz, q, shade));
    for (let k = 1; k < id.length - 1; k++) this.tri(id[0], id[k], id[k + 1]);
  }
  box(x: number, y: number, z: number, w: number, h: number, l: number, q: Paint, shade = 1) {
    const a = x - w / 2, b = x + w / 2, c = y - h / 2, d = y + h / 2, e = z - l / 2, f = z + l / 2;
    this.face([[a, c, f], [b, c, f], [b, d, f], [a, d, f]], q, shade); this.face([[b, c, e], [a, c, e], [a, d, e], [b, d, e]], q, shade);
    this.face([[b, c, f], [b, c, e], [b, d, e], [b, d, f]], q, shade); this.face([[a, c, e], [a, c, f], [a, d, f], [a, d, e]], q, shade);
    this.face([[a, d, f], [b, d, f], [b, d, e], [a, d, e]], q, shade); this.face([[a, c, e], [b, c, e], [b, c, f], [a, c, f]], q, shade * 0.6);
    return this;
  }
  /** Smooth tube through points with a radius at each. */
  tube(pts: V3[], r: number[], seg: number, q: Paint | ((k: number, a: number) => Paint), cap = true) {
    const rings: number[][] = [], T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3(), up = new THREE.Vector3(0.13, 0.05, 1).normalize();
    for (let k = 0; k < pts.length; k++) {
      const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)];
      T.set(b.x - a.x, b.y - a.y, b.z - a.z).normalize();
      N.copy(up).addScaledVector(T, -up.dot(T)); if (N.lengthSq() < 1e-4) N.set(1, 0, 0); N.normalize(); B.crossVectors(T, N);
      const ring: number[] = [];
      for (let s = 0; s < seg; s++) {
        const an = (s / seg) * TAU, cs = Math.cos(an), sn = Math.sin(an), nx = N.x * cs + B.x * sn, ny = N.y * cs + B.y * sn, nz = N.z * cs + B.z * sn;
        ring.push(this.vert(pts[k].x + nx * r[k], pts[k].y + ny * r[k], pts[k].z + nz * r[k], nx, ny, nz, typeof q === 'function' ? q(k / (pts.length - 1), an) : q));
      }
      rings.push(ring);
    }
    for (let k = 0; k < rings.length - 1; k++) for (let s = 0; s < seg; s++) {
      const a = rings[k][s], b = rings[k][(s + 1) % seg], c = rings[k + 1][s], d = rings[k + 1][(s + 1) % seg];
      this.tri(a, b, d); this.tri(a, d, c);
    }
    if (cap) for (const e of [0, pts.length - 1]) {
      const a = pts[e], o = pts[e ? e - 1 : 1], nx = a.x - o.x, ny = a.y - o.y, nz = a.z - o.z, P = typeof q === 'function' ? q(e ? 1 : 0, 0) : q;
      const ctr = this.vert(a.x, a.y, a.z, nx, ny, nz, P), ring: number[] = [];
      for (let s = 0; s < seg; s++) { const j = rings[e][s] * 3; const pv = this.p.slice(j, j + 3); this.p.push(...pv); this.n.push(...this.n.slice(ctr * 3, ctr * 3 + 3)); this.c.push(...this.c.slice(ctr * 3, ctr * 3 + 3)); this.x.push(...this.x.slice(ctr * 2, ctr * 2 + 2)); ring.push(this.p.length / 3 - 1); }
      for (let s = 0; s < seg; s++) e ? this.tri(ctr, ring[s], ring[(s + 1) % seg]) : this.tri(ctr, ring[(s + 1) % seg], ring[s]);
    }
    return this;
  }
  /** A sphere pushed out of shape. */
  blob(x: number, y: number, z: number, rx: number, ry: number, rz: number, q: Paint | ((nx: number, ny: number, nz: number) => Paint), detail = 2, warp?: (n: THREE.Vector3) => number) {
    const g = new THREE.IcosahedronGeometry(1, detail), pos = g.getAttribute('position'), map = new Map<string, number>(), n = new THREE.Vector3();
    const key = (k: number) => `${pos.getX(k).toFixed(4)},${pos.getY(k).toFixed(4)},${pos.getZ(k).toFixed(4)}`;
    const id: number[] = [], start = this.p.length / 3;
    for (let k = 0; k < pos.count; k++) {
      const s = key(k); let v = map.get(s);
      if (v === undefined) {
        n.set(pos.getX(k), pos.getY(k), pos.getZ(k)).normalize();
        const w = warp ? warp(n) : 1;
        v = this.vert(x + n.x * rx * w, y + n.y * ry * w, z + n.z * rz * w, n.x / rx, n.y / ry, n.z / rz, typeof q === 'function' ? q(n.x, n.y, n.z) : q);
        map.set(s, v);
      }
      id.push(v);
    }
    for (let k = 0; k < id.length; k += 3) this.tri(id[k], id[k + 1], id[k + 2]);
    if (warp) this.smooth(start);
    return this;
  }
  /** Recompute smooth normals for everything added since `start`. */
  smooth(start: number) {
    const N = new Float64Array(this.p.length), p = this.p;
    for (let k = 0; k < this.i.length; k += 3) {
      const a = this.i[k], b = this.i[k + 1], c = this.i[k + 2]; if (a < start) continue;
      const ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2], vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const v of [a, b, c]) { N[v * 3] += nx; N[v * 3 + 1] += ny; N[v * 3 + 2] += nz; }
    }
    for (let v = start; v < p.length / 3; v++) { const l = Math.hypot(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]) || 1; for (let k = 0; k < 3; k++) this.n[v * 3 + k] = N[v * 3 + k] / l; }
  }
  get size() { return this.p.length / 3; }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('aX', new THREE.Float32BufferAttribute(this.x, 2));
    g.setIndex(this.i); g.computeBoundingSphere(); return g;
  }
}

const P = (x: number, y: number, z: number): V3 => ({ x, y, z });

// -------------------------------------------------------------------- trees

/** Trees and stones come in three weights: close by, middle distance, and a few triangles for the horizon. */
export type Lod = 0 | 1 | 2;

export function spruce(seed: number, lod: Lod): THREE.BufferGeometry {
  const near = lod === 0, r = new Rng(seed), b = new Builder(), H = 7, tiers = near ? 8 : 4, m = near ? 7 : 4;
  if (lod === 2) {
    for (const [y0, R, h, sh] of [[0.7, 1.55, 3.4, 0.78], [2.9, 1.05, 2.7, 0.95], [4.8, 0.62, 2.1, 1.12]]) {
      const top = b.vert(0, y0 + h, 0, 0, 1, 0, { c: 0x2b4a40, snow: 0.95 }, sh), rim = [0, 1, 2, 3, 4].map((i) => { const a = i * TAU / 5 + y0, q = Math.cos(a), w = Math.sin(a); return b.vert(q * R, y0, w * R, q * 0.8, 0.6, w * 0.8, { c: 0x30554a, snow: 0.72 }, sh); });
      for (let i = 0; i < 5; i++) b.tri(top, rim[(i + 1) % 5], rim[i]);
    }
    return b.build();
  }
  const lean = r.range(-0.12, 0.12);
  b.tube([P(0, -0.6, 0), P(lean * 0.3, 2, 0), P(lean, H * 0.93, 0)], [0.19, 0.14, 0.03], near ? 6 : 3, { c: 0x3b2a22 }, false);
  for (let t = 0; t < tiers; t++) {
    const k = t / (tiers - 1), y0 = lerp(0.75, H - 0.75, Math.pow(k, 0.92)), R = lerp(1.72, 0.34, Math.pow(k, 0.85)) * r.range(0.9, 1.1), h = lerp(1.55, 0.95, k) * (near ? 1 : 1.75);
    const cx = lean * (y0 / H), off = r.range(0, TAU), n = m * 2, shade = lerp(0.72, 1.15, k);
    const top = b.vert(cx, y0 + h, 0, 0, 1, 0, { c: 0x2b4a40, snow: 0.95 }, shade);
    const mid: number[] = [], tip: number[] = [];
    for (let s = 0; s < n; s++) {
      const a = off + (s / n) * TAU, long = s % 2 === 0, q = (long ? r.range(0.92, 1.12) : r.range(0.6, 0.72)) * R, cs = Math.cos(a), sn = Math.sin(a);
      mid.push(b.vert(cx + cs * q * 0.5, y0 + h * 0.52, sn * q * 0.5, cs * 0.72, 0.8, sn * 0.72, { c: 0x24443a, snow: long ? 1 : 0.55 }, shade));
      tip.push(b.vert(cx + cs * q, y0 - (long ? r.range(0.08, 0.3) : -0.14), sn * q, cs * 0.95, 0.42, sn * 0.95, { c: long ? 0x37614c : 0x1b332d, snow: long ? 0.7 : 0.1 }, shade));
    }
    for (let s = 0; s < n; s++) { const e = (s + 1) % n; b.tri(top, mid[e], mid[s]); b.tri(mid[s], mid[e], tip[e]); b.tri(mid[s], tip[e], tip[s]); }
  }
  return b.build();
}

/** Old, crooked forest pines, the kind trolls sit under. */
export function pine(seed: number, lod: Lod): THREE.BufferGeometry {
  const near = lod === 0; if (lod === 2) { const b = new Builder(); b.tube([P(0, -0.5, 0), P(0.1, 6, 0)], [0.42, 0.16], 3, { c: 0x4a332c }, false); for (const [x, y, z, q] of [[0.9, 4.2, 0.4, 1.5], [-0.7, 5.6, -0.3, 1.5], [0.1, 6.6, 0, 1.2]]) b.blob(x, y, z, q * 1.25, q * 0.5, q * 1.1, (_x, v) => ({ c: v > 0.1 ? 0x2f5443 : 0x182c2a, snow: 1 }), 0); return b.build(); }
  const r = new Rng(seed), b = new Builder(), H = 7.2, pts: V3[] = [], rad: number[] = [];
  let x = 0, z = 0;
  const n = near ? 7 : 4;
  for (let i = 0; i <= n; i++) { const k = i / n; pts.push(P(x, k * H - 0.5, z)); rad.push(lerp(0.44, 0.12, k) * (i === 0 ? 1.6 : 1)); x += r.range(-0.42, 0.42); z += r.range(-0.3, 0.3); }
  b.tube(pts, rad, near ? 8 : 4, (k) => ({ c: k < 0.45 ? 0x352a2a : 0x7a4630, snow: 0.15 }), false);
  const arms = near ? 7 : 4;
  for (let i = 0; i < arms; i++) {
    const k = 0.42 + 0.56 * (i / (arms - 1)), q = pts[Math.min(n, Math.round(k * n))], a = i * 2.4 + r.range(-0.4, 0.4), L = lerp(2.3, 0.5, (k - 0.42) / 0.56) * r.range(0.8, 1.15);
    const e = P(q.x + Math.cos(a) * L, q.y + r.range(0.1, 0.6), q.z + Math.sin(a) * L);
    if (near) b.tube([q, P((q.x + e.x) / 2, (q.y + e.y) / 2 - 0.12, (q.z + e.z) / 2), e], [0.11, 0.08, 0.04], 5, { c: 0x5a382c, snow: 0.8 }, false);
    const s = lerp(1.25, 0.95, k) * r.range(0.85, 1.15);
    b.blob(e.x, e.y + 0.15, e.z, s * 1.2, s * 0.42, s * 1.05, (_x, y) => ({ c: y > 0.1 ? 0x2f5443 : 0x182c2a, snow: 1 }), near ? 1 : 0, (v) => 1 + 0.22 * Math.sin(v.x * 7 + i) * Math.cos(v.z * 6));
  }
  if (near) for (let i = 0; i < 4; i++) { // dead lower limbs
    const k = r.range(0.14, 0.4), q = pts[Math.round(k * n)], a = r.range(0, TAU), L = r.range(0.7, 1.5);
    b.tube([q, P(q.x + Math.cos(a) * L * 0.6, q.y - 0.05, q.z + Math.sin(a) * L * 0.6), P(q.x + Math.cos(a) * L, q.y - 0.4, q.z + Math.sin(a) * L)], [0.08, 0.05, 0.015], 4, { c: 0x3a2f30, snow: 0.7 }, false);
  }
  return b.build();
}

export function birch(seed: number, lod: Lod): THREE.BufferGeometry {
  const near = lod === 0, r = new Rng(seed), b = new Builder();
  if (lod === 2) { b.tube([P(0, -0.4, 0), P(0, 4.8, 0)], [0.13, 0.05], 3, { c: 0xb8b2b2, snow: 0.2 }, false); for (let i = 0; i < 5; i++) { const a = i * 2.4, y = 1.9 + i * 0.6; b.tube([P(0, y, 0), P(Math.cos(a) * 1.5, y + 1.3, Math.sin(a) * 1.5)], [0.06, 0.03], 3, { c: 0x74646a, snow: 0.6 }, false); } return b.build(); }
  const grow = (o: V3, dx: number, dy: number, dz: number, L: number, rad: number, lvl: number) => {
    const mid = P(o.x + dx * L * 0.5 + r.range(-0.1, 0.1) * L * 0.4, o.y + dy * L * 0.52, o.z + dz * L * 0.5 + r.range(-0.1, 0.1) * L * 0.4), e = P(o.x + dx * L, o.y + dy * L, o.z + dz * L);
    b.tube([o, mid, e], [rad, rad * 0.78, rad * 0.5], lvl === 0 && near ? 6 : 3, (k) => ({ c: lvl === 0 ? (Math.floor(k * 23 + r.next() * 0.8) % 4 === 0 ? 0x2b2830 : 0xd9d6d2) : lvl === 1 ? 0x8d7f80 : 0x5a4448, snow: lvl ? 0.55 : 0.2 }), false);
    if (lvl >= (near ? 3 : 2)) return;
    const n = lvl === 0 ? 5 : 3;
    for (let i = 0; i < n; i++) {
      const k = lvl === 0 ? lerp(0.38, 1, i / (n - 1)) : lerp(0.35, 1, i / (n - 1)), a = i * 2.4 + r.range(-0.5, 0.5) + lvl, sp = lvl === 0 ? 0.62 : 0.72;
      const nx = dx * 0.5 + Math.cos(a) * sp, nz = dz * 0.5 + Math.sin(a) * sp, ny = dy * 0.75 + 0.18, l = Math.hypot(nx, ny, nz);
      grow(P(lerp(o.x, e.x, k), lerp(o.y, e.y, k), lerp(o.z, e.z, k)), nx / l, ny / l, nz / l, L * (lvl === 0 ? 0.46 : 0.58) * r.range(0.8, 1.1), rad * 0.46, lvl + 1);
    }
  };
  grow(P(0, -0.4, 0), r.range(-0.12, 0.12), 0.99, r.range(-0.1, 0.1), 5, 0.13, 0);
  return b.build();
}

export function snag(seed: number): THREE.BufferGeometry {
  const r = new Rng(seed), b = new Builder(), bark = { c: 0x4a4448, snow: 0.8 };
  b.tube([P(0, -0.5, 0), P(0.15, 1.2, 0.1), P(-0.2, 2.6, 0), P(0.25, 4.1, 0.1), P(0.1, 4.9, 0)], [0.52, 0.36, 0.3, 0.17, 0.02], 7, bark, false);
  for (let i = 0; i < 6; i++) { const y = 1.2 + i * 0.6, a = i * 2.3 + r.next(), L = r.range(0.8, 1.8); b.tube([P(0, y, 0), P(Math.cos(a) * L * 0.5, y + 0.4, Math.sin(a) * L * 0.5), P(Math.cos(a) * L, y + 0.15, Math.sin(a) * L), P(Math.cos(a) * L * 1.15, y + 0.5, Math.sin(a) * L * 1.15)], [0.13, 0.09, 0.05, 0.01], 4, bark, false); }
  for (let i = 0; i < 5; i++) { const a = i * 1.26; b.tube([P(0, 0.35, 0), P(Math.cos(a) * 0.7, 0.05, Math.sin(a) * 0.7), P(Math.cos(a) * 1.2, -0.35, Math.sin(a) * 1.2)], [0.24, 0.15, 0.05], 4, bark, false); }
  return b.build();
}

// -------------------------------------------------------------------- stone

export function rock(seed: number, detail = 2): THREE.BufferGeometry {
  const r = new Rng(seed), b = new Builder(), cuts = Array.from({ length: 9 }, () => ({ v: new THREE.Vector3(r.range(-1, 1), r.range(-0.5, 1), r.range(-1, 1)).normalize(), k: r.range(0.62, 0.9) }));
  const c = r.pick([0x5b5f6e, 0x656069, 0x545c68]);
  b.blob(0, 0.32, 0, 1, 0.95, 1, { c, snow: 1 }, detail, (n) => { let w = 1; for (const q of cuts) { const k = n.dot(q.v); if (k > 0) w = Math.min(w, q.k / k); } return w; });
  return b.build();
}

export function icicle(): THREE.BufferGeometry {
  const b = new Builder(), r = new Rng(5);
  for (let i = 0; i < 6; i++) { const a = i * 1.1, d = i ? 0.42 : 0, h = i ? r.range(0.8, 1.7) : 2.6, x = Math.cos(a) * d, z = Math.sin(a) * d; b.tube([P(x, -0.3, z), P(x, h * 0.4, z), P(x * 0.8, h, z * 0.8)], [0.34 * (i ? 0.7 : 1), 0.22 * (i ? 0.7 : 1), 0.01], 6, (k) => ({ c: k > 0.4 ? 0xc6ebf5 : 0x6db2cf, glow: 0.05, snow: 0.3 }), false); }
  return b.build();
}

export function arch(): THREE.BufferGeometry {
  // A natural bridge of ice across the ravine, for a 13 m half width.
  const b = new Builder(), pts: V3[] = [], rad: number[] = [], r = new Rng(8);
  for (let i = 0; i <= 16; i++) { const a = Math.PI * (i / 16), k = Math.sin(a); pts.push(P(-Math.cos(a) * 19, k * 15.5 + 1.5 + r.range(-0.5, 0.5), r.range(-0.9, 0.9))); rad.push(lerp(4.6, 1.7, Math.pow(k, 0.8)) * r.range(0.88, 1.12)); }
  b.tube(pts, rad, 10, (_k, a) => ({ c: Math.sin(a * 3) > 0.2 ? 0x8cc6da : 0x5d97b4, snow: 1, glow: 0.012 }), false);
  for (let i = 3; i < 14; i++) for (let j = 0; j < 2; j++) { const q = pts[i], h = r.range(1, 3.4), x = q.x + r.range(-0.8, 0.8), z = q.z + r.range(-1, 1), y = q.y - rad[i] * 0.8; b.tube([P(x, y + 0.6, z), P(x, y - h * 0.4, z), P(x, y - h, z)], [0.32, 0.17, 0.01], 5, { c: 0xbfe7f3, glow: 0.03 }, false); }
  b.smooth(0);
  return b.build();
}

export function cairn(): THREE.BufferGeometry {
  const b = new Builder(), r = new Rng(3); let y = 0;
  for (let i = 0; i < 6; i++) { const s = lerp(0.8, 0.26, i / 5), h = s * 0.42; b.blob(r.range(-0.06, 0.06), y + h, r.range(-0.06, 0.06), s, h * 1.15, s * 0.9, { c: r.pick([0x6a6c78, 0x595d6a, 0x77727a]), snow: i === 5 ? 1 : 0.6 }, 1, (n) => 1 + 0.12 * Math.sin(n.x * 5 + i * 2) * Math.cos(n.z * 4)); y += h * 1.55; }
  return b.build();
}

export function rune(): THREE.BufferGeometry {
  const b = new Builder(), st = { c: 0x686873, snow: 0.9 };
  const out: [number, number][] = [[-0.62, -0.4], [0.66, -0.4], [0.7, 0.9], [0.52, 1.9], [0.12, 2.45], [-0.3, 2.3], [-0.64, 1.5]], t = 0.17;
  b.face(out.map(([x, y]) => [x, y, t]), st); b.face([...out].reverse().map(([x, y]) => [x, y, -t]), st);
  out.forEach((q, i) => { const e = out[(i + 1) % out.length]; b.face([[q[0], q[1], t], [q[0], q[1], -t], [e[0], e[1], -t], [e[0], e[1], t]], st, 0.85); });
  // Carved band and strokes, painted red the old way, faintly lit.
  const red = { c: 0xc23a2a, glow: 0.12 };
  const line = (x0: number, y0: number, x1: number, y1: number, w = 0.05) => { for (const z of [t + 0.012, -t - 0.012]) { const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy), nx = (-dy / l) * w, ny = (dx / l) * w; const q: [number, number, number][] = [[x0 + nx, y0 + ny, z], [x0 - nx, y0 - ny, z], [x1 - nx, y1 - ny, z], [x1 + nx, y1 + ny, z]]; b.face(z > 0 ? q : q.reverse(), red); } };
  const band = [[-0.42, 0.1], [-0.44, 1.4], [-0.2, 2.02], [0.1, 2.1], [0.38, 1.75], [0.5, 0.9], [0.46, 0.1]];
  for (let i = 0; i < band.length - 1; i++) line(band[i][0], band[i][1], band[i + 1][0], band[i + 1][1], 0.028);
  line(-0.2, 0.25, -0.2, 0.75); line(-0.2, 0.72, 0.05, 0.55); line(0.2, 0.25, 0.2, 0.75); line(0.2, 0.5, 0.36, 0.7);
  line(-0.2, 0.95, -0.2, 1.4); line(-0.2, 1.38, 0.04, 1.2); line(-0.2, 1.18, 0.02, 1.0); line(0.24, 0.95, 0.24, 1.45); line(0.24, 1.42, 0.08, 1.25);
  return b.build();
}

// ------------------------------------------------------------------ village

const FALU = 0x8e2a1e, WHITE = 0xece6dc, GLASS = 0xffb04a;
export function cabin(wall = FALU): THREE.BufferGeometry {
  // Ridge along x, matching the skiable roof in Course.cabinRoof (eave 2.85, ridge 4.2, half length 4.3).
  const b = new Builder(), W = 3.8, D = 3.55, E = 2.35, R = 3.62, r = new Rng(17);
  b.box(0, -0.9, 0, W * 2 + 0.2, 2, D * 2 + 0.2, { c: 0x5a5b64, snow: 0.8 });
  for (const s of [1, -1]) { // long walls, planked
    for (let i = 0; i < 19; i++) { const x = lerp(-W, W, i / 19), x2 = lerp(-W, W, (i + 1) / 19), z = s * D, sh = r.range(0.82, 1.1); const q: [number, number, number][] = [[x, 0, z], [x2, 0, z], [x2, E, z], [x, E, z]]; b.face(s > 0 ? q : q.reverse(), { c: wall }, sh); }
    for (let i = 0; i < 17; i++) { const z = lerp(-D, D, i / 17), z2 = lerp(-D, D, (i + 1) / 17), x = s * W, sh = r.range(0.82, 1.1), h = (q: number) => lerp(R, E, Math.abs(q) / D); const q: [number, number, number][] = [[x, 0, z2], [x, 0, z], [x, h(z), z], [x, h(z2), z2]]; b.face(s > 0 ? q : q.reverse(), { c: wall }, sh); }
  }
  for (const x of [-W, W]) for (const z of [-D, D]) b.box(x, E / 2, z, 0.26, E, 0.26, { c: WHITE });
  const win = (x: number, y: number, z: number, ry: number, w = 0.9, h = 1.05) => {
    b.push(x, y, z, ry); b.box(0, 0, 0.02, w + 0.26, h + 0.26, 0.09, { c: WHITE }); b.box(0, 0, 0.05, w, h, 0.09, { c: GLASS, glow: 0.62 });
    b.box(0, 0, 0.09, 0.06, h, 0.07, { c: WHITE }); b.box(0, h * 0.12, 0.09, w, 0.06, 0.07, { c: WHITE }); b.box(0, -h / 2 - 0.14, 0.12, w + 0.4, 0.1, 0.2, { c: 0xe8eef6, snow: 1 }); b.pop();
  };
  for (const x of [-2.4, 2.3]) win(x, 1.35, -D, Math.PI); win(-2.4, 1.35, D, 0); win(2.4, 1.35, D, 0);
  win(W, 1.35, -1.7, Math.PI / 2); win(W, 1.35, 1.7, Math.PI / 2); win(-W, 1.35, 0, -Math.PI / 2); win(W, 2.7, 0, Math.PI / 2, 0.5, 0.5); win(-W, 2.7, 0, -Math.PI / 2, 0.5, 0.5);
  b.box(0, 1.0, -D - 0.02, 1.25, 2.15, 0.12, { c: WHITE }); b.box(0, 0.98, -D - 0.07, 0.98, 1.95, 0.1, { c: 0x2f5a5a }); b.box(0, 1.5, -D - 0.12, 0.5, 0.4, 0.05, { c: GLASS, glow: 0.5 });
  b.box(0, -0.15, -D - 0.7, 2.2, 0.3, 1.3, { c: 0x6b5442, snow: 1 });
  // Roof boards and a thick duvet of snow.
  const L = W + 0.55, Z = 4.3, y = (z: number) => 4.2 - (1.35 * Math.abs(z)) / Z;
  for (const s of [1, -1]) {
    const q: [number, number, number][] = [[-L, y(0) - 0.55, 0], [L, y(0) - 0.55, 0], [L, y(Z) - 0.55, s * Z], [-L, y(Z) - 0.55, s * Z]]; b.face(s > 0 ? q.reverse() : q, { c: 0x4a3328 }); b.face([...q].reverse(), { c: 0x4a3328 }, 0.6);
    for (const x of [-L, L]) { const f: [number, number, number][] = [[x, y(0) - 0.72, 0], [x, y(0) - 0.5, 0], [x, y(Z) - 0.5, s * Z], [x, y(Z) - 0.72, s * Z]]; b.face(f, { c: WHITE }); b.face([...f].reverse(), { c: WHITE }); }
  }
  const st = b.size, nx = 10, nz = 14, ids: number[][] = [], sn = { c: 0xe4ecf7, snow: 1 };
  for (let j = 0; j <= nz; j++) { const row: number[] = [], z = lerp(-Z - 0.18, Z + 0.18, j / nz); for (let i = 0; i <= nx; i++) { const x = lerp(-L - 0.12, L + 0.12, i / nx), edge = Math.min(1, Math.min(L + 0.12 - Math.abs(x), Z + 0.18 - Math.abs(z)) / 0.5); row.push(b.vert(x, y(Math.min(Z, Math.abs(z))) - 0.52 + 0.52 * Math.sqrt(1 - (1 - edge) ** 2) - (Math.abs(z) < 0.5 ? 0.05 : 0), z, 0, 1, 0, sn)); } ids.push(row); }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { b.tri(ids[j][i], ids[j + 1][i], ids[j + 1][i + 1]); b.tri(ids[j][i], ids[j + 1][i + 1], ids[j][i + 1]); }
  b.smooth(st);
  b.box(2.1, 3.9, 1.6, 0.75, 1.9, 0.75, { c: 0x7a3f33 }); b.box(2.1, 4.93, 1.6, 0.95, 0.22, 0.95, { c: 0xe8eef6, snow: 1 });
  return b.build();
}

export function woodpile(): THREE.BufferGeometry {
  const b = new Builder(), r = new Rng(2);
  for (let j = 0; j < 4; j++) for (let i = 0; i < 9 - (j % 2); i++) { const x = (i - 4) * 0.27 + (j % 2) * 0.13, y = 0.12 + j * 0.23, l = r.range(0.42, 0.5); b.tube([P(x, y, -l), P(x, y, l)], [0.13, 0.13], 6, (k) => ({ c: k === 0 || k === 1 ? 0xd9ab74 : 0x6b4a36, snow: 0.2 })); }
  b.blob(0, 1.02, 0, 1.45, 0.2, 0.62, { c: 0xe8eef6, snow: 1 }, 2);
  return b.build();
}

export function lanternPost(): THREE.BufferGeometry {
  const b = new Builder(), w = { c: 0x4b362a, snow: 0.8 };
  b.box(0, 1.4, 0, 0.16, 4, 0.16, w); b.box(-0.45, 3.25, 0, 1.05, 0.11, 0.11, w); b.tube([P(-0.1, 2.7, 0), P(-0.5, 3.2, 0)], [0.04, 0.04], 4, w, false);
  b.box(-0.82, 2.98, 0, 0.03, 0.4, 0.03, { c: 0x22202a }); b.box(-0.82, 2.62, 0, 0.24, 0.34, 0.24, { c: 0xffb54e, glow: 1 }); b.box(-0.82, 2.83, 0, 0.36, 0.08, 0.36, { c: 0x22202a, snow: 1 }); b.box(-0.82, 2.42, 0, 0.3, 0.06, 0.3, { c: 0x22202a });
  return b.build();
}

export function torch(): THREE.BufferGeometry {
  const b = new Builder();
  b.tube([P(0, -0.5, 0), P(0, 1.35, 0)], [0.055, 0.05], 5, { c: 0x5a4030 }, false); b.tube([P(0, 1.3, 0), P(0, 1.72, 0)], [0.09, 0.15], 7, { c: 0x2b2326 }); b.tube([P(0, 1.38, 0), P(0, 1.46, 0)], [0.125, 0.135], 7, { c: 0xc9372c }, false);
  return b.build();
}

export function snowman(): THREE.BufferGeometry {
  const b = new Builder(), s = { c: 0xe8eef6, snow: 1 };
  b.blob(0, 0.5, 0, 0.72, 0.66, 0.72, s, 2); b.blob(0, 1.33, 0, 0.5, 0.48, 0.5, s, 2); b.blob(0, 1.95, 0, 0.36, 0.35, 0.36, s, 2);
  b.tube([P(0, 1.95, 0.3), P(0, 1.92, 0.78)], [0.07, 0.01], 6, { c: 0xe07a2c });
  for (const [x, y, z] of [[-0.13, 2.05, 0.31], [0.13, 2.05, 0.31], [0, 1.5, 0.47], [0, 1.28, 0.49]]) b.blob(x, y, z, 0.045, 0.045, 0.045, { c: 0x1c1a20 }, 0);
  for (const k of [-1, 1]) b.tube([P(k * 0.42, 1.42, 0), P(k * 0.95, 1.72, 0.1), P(k * 1.12, 2.0, 0.05)], [0.035, 0.028, 0.012], 4, { c: 0x4a3328 }, false);
  b.tube([P(0, 1.62, 0), P(0, 1.72, 0)], [0.42, 0.36], 12, { c: 0xb5332a }, false); b.box(0.2, 1.42, 0.42, 0.15, 0.5, 0.07, { c: 0xb5332a });
  b.tube([P(0, 2.2, 0), P(0, 2.24, 0)], [0.44, 0.44], 12, { c: 0x26242c, snow: 1 }); b.tube([P(0, 2.22, 0), P(0, 2.62, 0)], [0.27, 0.25], 12, { c: 0x26242c, snow: 1 });
  return b.build();
}

export function mushroom(lod: Lod = 0): THREE.BufferGeometry {
  const b = new Builder(), r = new Rng(4);
  for (let i = 0; i < 5; i++) { const a = i * 1.35, d = i ? 0.34 : 0, h = i ? r.range(0.22, 0.42) : 0.62, x = Math.cos(a) * d, z = Math.sin(a) * d, s = h * 0.62; b.tube([P(x, -0.2, z), P(x * 1.05, h, z * 1.05)], [0.07, 0.045], 6, { c: 0x9fd8cf, glow: 0.12 }, false); b.blob(x * 1.05, h, z * 1.05, s, s * 0.5, s, (_a, y) => (y < -0.1 ? { c: 0x7ff5d6, glow: 0.85 } : { c: 0x2f8f8a, glow: 0.28, snow: 0.35 }), lod ? 0 : 1, (n) => (n.y < 0 ? 0.55 + 0.45 * (1 + n.y) : 1)); }
  return b.build();
}

export function flag(): THREE.BufferGeometry {
  const b = new Builder(); b.tube([P(0, -0.5, 0), P(0, 3.6, 0)], [0.05, 0.035], 5, { c: 0xc9a26a }, false);
  const n = 8, top: number[] = [], bot: number[] = [], bk: number[] = [], bb: number[] = [], q = { c: 0xe0a526, glow: 0.12 };
  for (let i = 0; i <= n; i++) { const k = i / n, z = Math.sin(k * 5) * 0.13 * k, h = 0.45 * (1 - k * 0.55); top.push(b.vert(k * 1.6, 3.1 + h - k * 0.1, z, 0, 0.1, 1, q)); bot.push(b.vert(k * 1.6, 3.1 - h - k * 0.1, z, 0, 0.1, 1, q)); bk.push(b.vert(k * 1.6, 3.1 + h - k * 0.1, z, 0, 0.1, -1, q)); bb.push(b.vert(k * 1.6, 3.1 - h - k * 0.1, z, 0, 0.1, -1, q)); }
  for (let i = 0; i < n; i++) { b.tri(bot[i], bot[i + 1], top[i + 1]); b.tri(bot[i], top[i + 1], top[i]); b.tri(bb[i], bk[i + 1], bb[i + 1]); b.tri(bb[i], bk[i], bk[i + 1]); }
  return b.build();
}

export function deer(): THREE.BufferGeometry {
  const b = new Builder(), hide = { c: 0x7b6455 }, pale = { c: 0xcdbfae }, dark = { c: 0x43352f }, horn = { c: 0xb59b7c };
  // Faces -z.
  b.tube([P(0, 1.12, 0.72), P(0, 1.16, 0.45), P(0, 1.14, 0), P(0, 1.2, -0.42), P(0, 1.3, -0.62)], [0.16, 0.29, 0.32, 0.31, 0.2], 10, (_k, a) => (Math.sin(a) > 0.55 ? pale : hide));
  b.tube([P(0, 1.22, -0.5), P(0, 1.46, -0.78), P(0, 1.68, -0.98)], [0.24, 0.2, 0.14], 9, pale); b.tube([P(0, 1.72, -0.92), P(0, 1.7, -1.12), P(0, 1.6, -1.38)], [0.13, 0.13, 0.07], 8, (k) => (k > 0.9 ? dark : hide));
  b.blob(0, 1.24, 0.82, 0.09, 0.13, 0.07, { c: 0xf0ece4 }, 1);
  for (const x of [-1, 1]) {
    for (const [z, q] of [[-0.42, 0.16], [0.52, -0.12]]) b.tube([P(x * 0.17, 1.05, z), P(x * 0.18, 0.55, z + q), P(x * 0.17, 0, z + q * 0.3)], [0.11, 0.055, 0.05], 6, (k) => (k > 0.6 ? dark : hide));
    b.blob(x * 0.17, 1.78, -0.9, 0.09, 0.045, 0.035, hide, 1);
    b.tube([P(x * 0.07, 1.8, -0.94), P(x * 0.32, 2.1, -0.72), P(x * 0.5, 2.5, -0.72), P(x * 0.4, 2.86, -0.96)], [0.04, 0.035, 0.03, 0.012], 5, horn, false);
    b.tube([P(x * 0.14, 1.9, -0.88), P(x * 0.2, 2.02, -1.14), P(x * 0.16, 2.16, -1.24)], [0.03, 0.025, 0.01], 4, horn, false); b.tube([P(x * 0.48, 2.42, -0.72), P(x * 0.66, 2.62, -0.62), P(x * 0.66, 2.8, -0.68)], [0.026, 0.02, 0.008], 4, horn, false); b.tube([P(x * 0.45, 2.28, -0.72), P(x * 0.42, 2.44, -0.96), P(x * 0.4, 2.62, -1.02)], [0.024, 0.02, 0.008], 4, horn, false);
  }
  return b.build();
}

export function boulder(): THREE.BufferGeometry {
  const b = new Builder();
  b.blob(0, 0, 0, 1, 1, 1, (_x, y, z) => ({ c: y + z * 0.4 > 0.35 ? 0x5d7048 : 0x5e5a62, snow: 0.25 }), 3, (n) => 1 + 0.1 * Math.sin(n.x * 5.1 + 1) * Math.cos(n.y * 4.3) + 0.06 * Math.sin(n.z * 9 + n.x * 4));
  return b.build();
}

/** Spruce twigs stuck in the snow: how Swedes mark a winter trail, and how this game marks a lip. */
export function twig(b: Builder, x: number, y: number, z: number, h = 1.25) {
  b.tube([P(x, y - 0.4, z), P(x, y + h, z)], [0.035, 0.012], 4, { c: 0x4b362a }, false);
  for (let i = 0; i < 6; i++) { const k = 0.25 + i * 0.13, L = 0.36 * (1.25 - k); for (let s = 0; s < 4; s++) { const a = s * 1.57 + i * 0.8; const cx = Math.cos(a), sz = Math.sin(a); b.face([[x, y + h * k, z], [x + cx * L + sz * 0.07, y + h * k + 0.1, z + sz * L - cx * 0.07], [x + cx * L - sz * 0.07, y + h * k + 0.1, z + sz * L + cx * 0.07]], { c: 0x37684f, snow: 0.5 }); b.face([[x, y + h * k, z], [x + cx * L - sz * 0.07, y + h * k + 0.1, z + sz * L + cx * 0.07], [x + cx * L + sz * 0.07, y + h * k + 0.1, z + sz * L - cx * 0.07]], { c: 0x2a4f3f }); } }
}
