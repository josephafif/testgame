import { lerp, wrapAngle } from '../core/math';
import type { Player } from './player';

/** A run remembered as a handful of numbers per tick, so you can race your best self. */
const HZ = 10, F = 8, MODES = ['ground', 'air', 'grind', 'tumble', 'caught'] as const;
export class GhostRecorder {
  data: number[] = []; private next = 0;
  sample(t: number, p: Player) {
    if (t < this.next || this.data.length > F * HZ * 600) return;
    this.next = this.data.length / F / HZ + 1 / HZ;
    this.data.push(...[p.pos.x, p.pos.y, p.pos.z, p.yaw, p.pitch, p.flip, p.spin].map((v) => Math.round(v * 100) / 100), MODES.indexOf(p.mode));
  }
}
export class GhostPlayer {
  constructor(private d: number[]) {}
  /** Write the pose at time t into a stand-in player. Returns false when the ghost has finished. */
  at(t: number, p: Player): boolean {
    const n = this.d.length / F, f = t * HZ, i = Math.floor(f);
    if (i >= n - 1) return false;
    const a = i * F, b = a + F, k = f - i, d = this.d, L = (q: number) => lerp(d[a + q], d[b + q], k);
    p.pos.x = L(0); p.pos.y = L(1); p.pos.z = L(2); p.yaw = d[a + 3] + wrapAngle(d[b + 3] - d[a + 3]) * k; p.pitch = L(4); p.flip = L(5); p.spin = L(6);
    if (Math.abs(d[b + 5] - d[a + 5]) > 4) p.flip = d[b + 5]; if (Math.abs(d[b + 6] - d[a + 6]) > 4) p.spin = d[b + 6];
    p.mode = MODES[d[a + 7]]; p.vel.x = (d[b] - d[a]) * HZ; p.vel.y = (d[b + 1] - d[a + 1]) * HZ; p.vel.z = (d[b + 2] - d[a + 2]) * HZ; p.speed = Math.hypot(p.vel.x, p.vel.y, p.vel.z);
    if (p.mode === 'tumble') p.mode = 'ground';
    return true;
  }
}
