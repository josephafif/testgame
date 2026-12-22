import { clamp, wrapAngle } from '../core/math';
import { Course } from '../world/course';
import type { Game } from './game';
import type { Controls } from './player';

/**
 * A modest computer skier. It plays the title-screen demo and, in the test suite, proves
 * that every generated mountain can actually be skied.
 */
export class Bot {
  private flipGoal = 0; private hold = 0;
  constructor(private skill = 1, private tricks = true) {}

  control(g: Game): Controls {
    const p = g.player, c = g.course, out: Controls = { x: 0, y: 0, jump: false, boost: false };
    if (p.mode === 'air') {
      if (this.tricks) {
        if (p.air < 0.05) this.flipGoal = p.timeToLand > 1.25 ? Math.floor((p.timeToLand - 0.25) / 0.95) : 0;
        if (this.flipGoal && Math.abs(p.flip) < this.flipGoal * 6.283 - 1.6 && p.timeToLand > 0.45) out.y = -1;
      }
      return out;
    }
    const v = Math.max(10, p.speed), look = 8 + v * 0.55, d = p.d + look;
    let tx = c.laneX(d);
    // Follow the light when there is some.
    const b = Course.bucket(p.d + 14);
    for (const s of [...c.sparksIn(b), ...c.sparksIn(b + 1)]) {
      const q = -s.z - p.d;
      if (!s.taken && q > 9 && q < 30 && Math.abs(s.x - p.pos.x) < q * 0.45 && s.y < c.terrain(s.x, -s.z) + 1.8) { tx = tx * 0.5 + s.x * 0.5; break; }
    }
    let aim = Math.atan2(tx - p.pos.x, look);
    for (let k = Course.bucket(p.d); k <= Course.bucket(p.d + 34); k++) for (const o of c.objectsIn(k)) {
      if (o.hit !== 'solid' && o.hit !== 'stumble') continue;
      const q = -o.z - p.d; if (q < 1 || q > v * 1.1) continue;
      const lat = p.pos.x + Math.tan(p.yaw) * q - o.x, need = o.r + 1.1;
      if (Math.abs(lat) < need) aim += (lat >= 0 ? 1 : -1) * (need - Math.abs(lat)) * (0.9 * this.skill) * (1.3 - q / (v * 1.1));
    }
    out.x = clamp(wrapAngle(aim - p.yaw) * 4 * this.skill, -1, 1);
    out.boost = g.glow > 55 && Math.abs(out.x) < 0.4;
    // Crouch before a lip and pop off it.
    const plat = c.platformsNear(p.d + 6).find((q) => { const [r, f] = Course.local(q, p.pos.x, p.pos.z); return Math.abs(r) < q.w && f > -8 && f < q.L; });
    if (plat) {
      const [, f] = Course.local(plat, p.pos.x, p.pos.z), lip = plat.kind === 'roof' ? 11.3 : plat.L;
      out.jump = f < lip - 0.9;
      this.hold = 0;
    } else if (this.hold > 0) this.hold--;
    return out;
  }
}
