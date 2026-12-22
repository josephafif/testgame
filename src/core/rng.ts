/** Deterministic randomness: the same seed always builds the same mountain. */
export class Rng {
  private s: number;
  constructor(seed: number) { this.s = seed >>> 0; }
  next(): number {
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number) { return a + (b - a) * this.next(); }
  int(a: number, b: number) { return Math.floor(this.range(a, b + 1)); }
  chance(p: number) { return this.next() < p; }
  sign() { return this.next() < 0.5 ? -1 : 1; }
  pick<T>(a: readonly T[]): T { return a[Math.floor(this.next() * a.length)]; }
}

export function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Seeded 2D gradient noise, roughly in [-1, 1]. */
export class Noise {
  private p = new Uint8Array(512);
  constructor(seed: number) {
    const r = new Rng(seed);
    const b = new Uint8Array(256);
    for (let i = 0; i < 256; i++) b[i] = i;
    for (let i = 255; i > 0; i--) { const j = r.int(0, i); const t = b[i]; b[i] = b[j]; b[j] = t; }
    for (let i = 0; i < 512; i++) this.p[i] = b[i & 255];
  }
  private g(h: number, x: number, y: number) {
    switch (h & 7) {
      case 0: return x + y; case 1: return x - y; case 2: return -x + y; case 3: return -x - y;
      case 4: return 1.414 * x; case 5: return -1.414 * x; case 6: return 1.414 * y; default: return -1.414 * y;
    }
  }
  at(x: number, y: number): number {
    const xi = Math.floor(x), yi = Math.floor(y);
    const fx = x - xi, fy = y - yi;
    const X = xi & 255, Y = yi & 255, p = this.p;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const a = p[X] + Y, b = p[X + 1] + Y;
    const n0 = this.g(p[a], fx, fy), n1 = this.g(p[b], fx - 1, fy);
    const n2 = this.g(p[a + 1], fx, fy - 1), n3 = this.g(p[b + 1], fx - 1, fy - 1);
    const l0 = n0 + (n1 - n0) * u, l1 = n2 + (n3 - n2) * u;
    return l0 + (l1 - l0) * v;
  }
}
