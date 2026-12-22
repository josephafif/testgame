import { describe, expect, it } from 'vitest';
import { Course } from '../src/world/course';

describe('course', () => {
  it('is deterministic for a seed', () => {
    const a = new Course(7), b = new Course(7);
    a.extendTo(3000);
    for (let d = 0; d < 3000; d += 170) b.extendTo(d);
    b.extendTo(3000);
    for (let d = 0; d < 2900; d += 37) for (const x of [-60, -8, 0, 13, 90]) expect(a.terrain(x, d)).toBe(b.terrain(x, d));
  });

  it('is continuous and always descends', () => {
    const c = new Course(42);
    c.extendTo(6000);
    for (let d = 0; d < 5900; d += 0.5) {
      if (c.chasmNear(d, 12)) continue;
      const x = c.center(d);
      expect(Math.abs(c.terrain(x, d + 0.5) - c.terrain(x, d))).toBeLessThan(1.4);
    }
    for (let d = 0; d < 5900; d += 200) expect(c.terrain(c.center(d + 200), d + 200)).toBeLessThan(c.terrain(c.center(d), d));
  });

  it('keeps the lane free of solid obstacles', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const c = new Course(seed);
      c.extendTo(7000);
      for (let b = 0; b < 340; b++) for (const o of c.objectsIn(b)) {
        if (o.hit !== 'solid') continue;
        expect(Math.abs(o.x - c.laneX(-o.z)) - o.r, `${o.type} seed ${seed} d ${-o.z}`).toBeGreaterThan(1.6);
      }
    }
  });
});
