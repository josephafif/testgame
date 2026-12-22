import * as THREE from 'three';
import { clamp } from '../core/math';

/**
 * Digital clay. Shapes are blended together as distance fields and then skinned with a
 * smooth mesh (naive surface nets), which is how the characters get their soft, sculpted look.
 */
export type Field = (x: number, y: number, z: number) => number;
type Vec = [number, number, number];

export const sphere = (c: Vec, r: number): Field => (x, y, z) => Math.hypot(x - c[0], y - c[1], z - c[2]) - r;
export const ellipsoid = (c: Vec, r: Vec): Field => (x, y, z) => {
  const px = x - c[0], py = y - c[1], pz = z - c[2];
  const k0 = Math.hypot(px / r[0], py / r[1], pz / r[2]), k1 = Math.hypot(px / (r[0] * r[0]), py / (r[1] * r[1]), pz / (r[2] * r[2]));
  return k1 < 1e-6 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1;
};
/** Capsule with a different radius at each end. */
export const limb = (a: Vec, b: Vec, ra: number, rb: number): Field => {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l2 = dx * dx + dy * dy + dz * dz;
  return (x, y, z) => {
    const px = x - a[0], py = y - a[1], pz = z - a[2], t = clamp((px * dx + py * dy + pz * dz) / l2);
    return Math.hypot(px - dx * t, py - dy * t, pz - dz * t) - (ra + (rb - ra) * t);
  };
};
export const ring = (c: Vec, R: number, r: number, sy = 1): Field => (x, y, z) => Math.hypot(Math.hypot(x - c[0], z - c[2]) - R, (y - c[1]) / sy) * Math.min(1, sy) - r;
export const below = (h: number): Field => (_x, y) => y - h;
export const warp = (f: Field, w: Field): Field => (x, y, z) => f(x, y, z) + w(x, y, z);
export const mirror = (f: Field): Field => (x, y, z) => f(Math.abs(x), y, z);

interface Op { f: Field; k: number; kind: 'add' | 'cut' | 'paint'; col: THREE.Color; glow: number; snow: number }

export class Clay {
  private ops: Op[] = [];
  add(f: Field, c: number, k = 0.05, o: { glow?: number; snow?: number } = {}) { this.ops.push({ f, k, kind: 'add', col: new THREE.Color(c), glow: o.glow ?? 0, snow: o.snow ?? 0 }); return this; }
  cut(f: Field, c: number, k = 0.05) { this.ops.push({ f, k, kind: 'cut', col: new THREE.Color(c), glow: 0, snow: 0 }); return this; }
  /** Colour whatever lies inside the field, without changing the shape. */
  paint(f: Field, c: number, k = 0.02, o: { glow?: number; snow?: number } = {}) { this.ops.push({ f, k, kind: 'paint', col: new THREE.Color(c), glow: o.glow ?? 0, snow: o.snow ?? 0 }); return this; }

  private dist(x: number, y: number, z: number): number {
    let d = 1e9;
    for (const o of this.ops) {
      if (o.kind === 'paint') continue;
      const e = o.kind === 'add' ? o.f(x, y, z) : -o.f(x, y, z);
      if (o.kind === 'add') { const h = clamp(0.5 + (0.5 * (d - e)) / o.k); d = d + (e - d) * h - o.k * h * (1 - h); }
      else { const h = clamp(0.5 - (0.5 * (d - e)) / o.k); d = d + (e - d) * h + o.k * h * (1 - h); }
    }
    return d;
  }
  private colour(x: number, y: number, z: number, out: number[]) {
    let d = 1e9, r = 0, g = 0, b = 0, gl = 0, sn = 0;
    for (const o of this.ops) {
      const raw = o.f(x, y, z); let h: number;
      if (o.kind === 'paint') h = clamp(0.5 - raw / (2 * o.k));
      else if (o.kind === 'add') { const kk = o.k * 0.35, hh = clamp(0.5 + (0.5 * (d - raw)) / o.k); h = clamp(0.5 + (0.5 * (d - raw)) / kk); d = d + (raw - d) * hh - o.k * hh * (1 - hh); }
      else { const e = -raw, hh = clamp(0.5 - (0.5 * (d - e)) / o.k); h = clamp(0.5 - (0.5 * (d - e)) / (o.k * 0.4)); d = d + (e - d) * hh + o.k * hh * (1 - hh); }
      r += (o.col.r - r) * h; g += (o.col.g - g) * h; b += (o.col.b - b) * h; gl += (o.glow - gl) * h; sn += (o.snow - sn) * h;
    }
    out[0] = r; out[1] = g; out[2] = b; out[3] = gl; out[4] = sn;
  }

  mesh(min: Vec, max: Vec, cell: number): THREE.BufferGeometry {
    const nx = Math.ceil((max[0] - min[0]) / cell) + 1, ny = Math.ceil((max[1] - min[1]) / cell) + 1, nz = Math.ceil((max[2] - min[2]) / cell) + 1;
    const v = new Float32Array(nx * ny * nz), at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
    // Sample coarsely first, and skip blocks that are nowhere near the surface.
    const B = 4;
    for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
      const c = this.dist(min[0] + (i + B / 2) * cell, min[1] + (j + B / 2) * cell, min[2] + (k + B / 2) * cell), far = Math.abs(c) > cell * B * 1.35;
      for (let kk = k; kk < Math.min(nz, k + B); kk++) for (let jj = j; jj < Math.min(ny, j + B); jj++) for (let ii = i; ii < Math.min(nx, i + B); ii++)
        v[at(ii, jj, kk)] = far ? c : this.dist(min[0] + ii * cell, min[1] + jj * cell, min[2] + kk * cell);
    }
    const id = new Int32Array(nx * ny * nz).fill(-1), pos: number[] = [], idx: number[] = [];
    const corner = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
    const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      let mask = 0; const g: number[] = [];
      for (let c = 0; c < 8; c++) { const q = v[at(i + corner[c][0], j + corner[c][1], k + corner[c][2])]; g.push(q); if (q < 0) mask |= 1 << c; }
      if (mask === 0 || mask === 255) continue;
      let sx = 0, sy = 0, sz = 0, n = 0;
      for (const [a, b] of edges) {
        if (g[a] < 0 === g[b] < 0) continue;
        const t = g[a] / (g[a] - g[b]), A = corner[a], C = corner[b];
        sx += A[0] + (C[0] - A[0]) * t; sy += A[1] + (C[1] - A[1]) * t; sz += A[2] + (C[2] - A[2]) * t; n++;
      }
      id[at(i, j, k)] = pos.length / 3;
      pos.push(min[0] + (i + sx / n) * cell, min[1] + (j + sy / n) * cell, min[2] + (k + sz / n) * cell);
    }
    const quad = (a: number, b: number, c: number, d: number, flip: boolean) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; flip ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d); };
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const s = v[at(i, j, k)] < 0;
      if (s !== v[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !s);
      if (s !== v[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !s);
      if (s !== v[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !s);
    }
    const N = pos.length / 3, nor = new Float32Array(N * 3), col = new Float32Array(N * 3), ax = new Float32Array(N * 2), e = cell * 0.35, out = [0, 0, 0, 0, 0];
    for (let q = 0; q < N; q++) {
      const x = pos[q * 3], y = pos[q * 3 + 1], z = pos[q * 3 + 2];
      const a = this.dist(x + e, y - e, z - e), b = this.dist(x - e, y - e, z + e), c = this.dist(x - e, y + e, z - e), d = this.dist(x + e, y + e, z + e);
      const gx = a - b - c + d, gy = -a - b + c + d, gz = -a + b - c + d, l = Math.hypot(gx, gy, gz) || 1;
      nor[q * 3] = gx / l; nor[q * 3 + 1] = gy / l; nor[q * 3 + 2] = gz / l;
      this.colour(x, y, z, out); col[q * 3] = out[0]; col[q * 3 + 1] = out[1]; col[q * 3 + 2] = out[2]; ax[q * 2] = out[3]; ax[q * 2 + 1] = out[4];
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setAttribute('aX', new THREE.BufferAttribute(ax, 2));
    geo.setIndex(idx); geo.computeBoundingSphere();
    return geo;
  }
}
