import { clamp, damp, lerp, smoothstep, TAU, wrapAngle, approach, type V3, v3 } from '../core/math';
import { Course, type Obj, type Rail } from '../world/course';
import type { GameEvent, LandQuality } from './events';

/** What the player's hands are doing. `jump` is the held state of the jump/crouch button. */
export interface Controls { x: number; y: number; jump: boolean; boost: boolean }

export type Mode = 'ground' | 'air' | 'grind' | 'tumble' | 'caught';

export const GRAVITY = 18.5;

export interface Tuning { grip: number; iceGrip: number; drag: number; friction: number; turn: number }
const T: Tuning = { grip: 5.4, iceGrip: 2.1, drag: 0.0066, friction: 0.35, turn: 2.35 };

/**
 * The skier. Not a rigid-body simulation: a hand-tuned model in the tradition of arcade
 * snow games, where speed comes from the slope, turns hold their energy, and a landing
 * is judged by how well you lined it up.
 */
export class Player {
  pos: V3 = v3();
  vel: V3 = v3();
  mode: Mode = 'ground';
  /** Heading of the skis; 0 is straight downhill, positive is right. */
  yaw = 0;
  normal: V3 = v3(0, 1, 0);
  speed = 0;

  steer = 0;
  charge = 0;
  private held = false;
  private coyote = 0;
  brake = 0;
  slip = 0;

  // Air
  air = 0;
  flip = 0; spin = 0; private flipV = 0; private spinV = 0;
  grab = 0; grabbing = false;
  private pitch0 = 0;
  /** Forward pitch of the body (slope following on snow, trajectory in the air). */
  pitch = 0;
  timeToLand = 9;
  /** Leftover spin that the body unwinds after landing. Visual only. */
  unwind = 0;

  rail: Rail | null = null;
  railT = 0; private railDir = 1; private railCool = 0; private lastRail = -1;

  tumbleT = 0; tumbleLen = 0; roll = 0; ball = 0;
  invuln = 0;
  boosting = false;
  boostFx = 0;
  ice = 0;
  topSpeed = 0;
  onRoof = false;

  constructor(readonly course: Course) {
    this.pos = v3(0, course.surface(0, 0, 1e9), 0);
  }

  get d() { return -this.pos.z; }

  /** Forward unit vector of the skis on the horizontal plane. */
  heading(out: V3 = v3()): V3 { out.x = Math.sin(this.yaw); out.y = 0; out.z = -Math.cos(this.yaw); return out; }

  private sampleNormal() {
    const { x, z, y } = this.pos, c = this.course, sp = Math.max(0.01, Math.hypot(this.vel.x, this.vel.z));
    // Look backwards along the motion, so that the lip of a ramp does not read as a cliff.
    const fx = sp > 1 ? this.vel.x / sp : Math.sin(this.yaw), fz = sp > 1 ? this.vel.z / sp : -Math.cos(this.yaw);
    const e = 0.55, h = c.surface(x, z, y + 0.4);
    const sf = (h - c.surface(x - fx * e, z - fz * e, y + 0.4)) / e;
    const rx = -fz, rz = fx;
    let hl = c.surface(x - rx * e, z - rz * e, y + 0.4), hr = c.surface(x + rx * e, z + rz * e, y + 0.4);
    if (Math.abs(hl - h) > 0.8) hl = h; if (Math.abs(hr - h) > 0.8) hr = h;
    const ss = (hr - hl) / (2 * e), s = clamp(sf, -3, 1.4);
    const nx = -(s * fx + ss * rx), nz = -(s * fz + ss * rz), l = Math.hypot(nx, 1, nz);
    this.normal.x = nx / l; this.normal.y = 1 / l; this.normal.z = nz / l;
    return s;
  }

  step(dt: number, inp: Controls, ev: GameEvent[]) {
    this.invuln = Math.max(0, this.invuln - dt);
    this.railCool = Math.max(0, this.railCool - dt);
    this.steer += (inp.x - this.steer) * damp(Math.abs(inp.x) > Math.abs(this.steer) ? 9 : 13, dt);
    this.unwind *= Math.exp(-7 * dt);
    this.boostFx += ((this.boosting ? 1 : 0) - this.boostFx) * damp(6, dt);
    const released = this.held && !inp.jump;
    if (inp.jump) this.charge = Math.min(1, this.charge + dt / 0.42);

    switch (this.mode) {
      case 'ground': this.ground(dt, inp, released, ev); break;
      case 'air': this.airborne(dt, inp, released, ev); break;
      case 'grind': this.grind(dt, inp, released, ev); break;
      case 'tumble': this.tumble(dt, inp, ev); break;
      case 'caught': break;
    }
    if (!inp.jump) this.charge = 0;
    this.held = inp.jump;
    this.speed = Math.hypot(this.vel.x, this.vel.y, this.vel.z);
    if (this.mode === 'ground') this.topSpeed = Math.max(this.topSpeed, this.speed);
  }

  // ------------------------------------------------------------------- snow

  private ground(dt: number, inp: Controls, released: boolean, ev: GameEvent[]) {
    const c = this.course, d = this.d, v = this.vel;
    this.sampleNormal();
    const n = this.normal, cy = c.yawAt(d), sp0 = Math.hypot(v.x, v.y, v.z);
    this.ice = this.iceAt(d);
    this.brake += ((inp.y < -0.5 ? 1 : 0) - this.brake) * damp(10, dt);

    const tuck = this.charge;
    const turn = T.turn * lerp(1, 0.66, clamp(sp0 / 42)) * (1 - tuck * 0.35) * (1 + this.brake * 0.55);
    this.yaw += this.steer * turn * dt;
    const rel = wrapAngle(this.yaw - cy);
    // Skis want to run downhill, gently; and they refuse to point back up it.
    if (Math.abs(inp.x) < 0.15) this.yaw -= rel * damp(1.15, dt);
    if (Math.abs(rel) > 1.05) this.yaw -= (rel - Math.sign(rel) * 1.05) * damp(7, dt);

    // Gravity along the surface.
    const gn = -GRAVITY * n.y;
    v.x -= n.x * gn * dt; v.y -= (GRAVITY + n.y * gn) * dt; v.z -= n.z * gn * dt;
    const vn = v.x * n.x + v.y * n.y + v.z * n.z;
    v.x -= n.x * vn; v.y -= n.y * vn; v.z -= n.z * vn;
    let s = Math.hypot(v.x, v.y, v.z);

    // Carve: rotate the velocity towards the skis, keeping most of the energy.
    const hx = Math.sin(this.yaw), hz = -Math.cos(this.yaw), hn = hx * n.x + hz * n.z;
    let fx = hx - n.x * hn, fy = -n.y * hn, fz = hz - n.z * hn;
    const fl = Math.hypot(fx, fy, fz); fx /= fl; fy /= fl; fz /= fl;
    if (s > 0.5) {
      const dirx = v.x / s, diry = v.y / s, dirz = v.z / s;
      const al = clamp(dirx * fx + diry * fy + dirz * fz, -1, 1);
      this.slip = Math.sqrt(1 - al * al) * (fx * dirz - fz * dirx > 0 ? 1 : -1);
      const k = damp(lerp(T.grip, T.iceGrip, this.ice) * (1 - this.brake * 0.5), dt);
      let nx = lerp(dirx, fx, k), ny = lerp(diry, fy, k), nz = lerp(dirz, fz, k);
      const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
      s *= 1 - Math.abs(this.slip) * (0.42 + this.brake * 1.7) * dt;
      s -= (T.drag * (1 - tuck * 0.26) * s * s * (this.boosting ? 0.62 : 1) + T.friction * (1 - this.ice * 0.8)) * dt;
      if (this.boosting) s += 11 * dt;
      else if (s > 9) s -= this.brake * Math.min(10, s * 0.34) * dt;
      const lim = this.boosting ? 50 : 42;
      if (s > lim) s -= (s - lim) * 2.2 * dt;
      // A tired start or a fresh tumble gets a helping push.
      if (s < 13) s += 7.5 * dt;
      s = Math.max(s, 0.5);
      v.x = nx * s; v.y = ny * s; v.z = nz * s;
    } else { v.x = fx * 1; v.y = fy * 1; v.z = fz * 1; }

    const y0 = this.pos.y;
    this.pos.x += v.x * dt; this.pos.z += v.z * dt;
    const chasm = c.chasmNear(this.d);
    const hg = c.surface(this.pos.x, this.pos.z, y0 + v.y * dt + 0.5);
    const follow = (hg - y0) / dt;
    this.coyote = 0.13;

    if (released) { this.jump(ev); return; }
    // Leave the snow when the slope falls away faster than gravity can hold us down.
    if (follow < v.y - GRAVITY * (1.55 + (inp.jump ? 0.5 : 0)) * dt - 0.02) {
      this.pos.y = y0 + v.y * dt;
      if (chasm) this.chasmHop(chasm.d0 + chasm.w + 2);
      this.leave(ev);
      return;
    }
    this.pos.y = hg;
    this.pitch = Math.asin(clamp(fy, -1, 1));
    this.tryRail(inp, ev);
  }

  /** Whoever reaches the edge of a chasm with any speed at all will clear it, barely. */
  private chasmHop(toD: number) {
    const v = this.vel, vd = Math.max(3, -v.z), dist = toD - this.d;
    if (dist < 0 || vd < 9) return;
    const t = dist / vd, target = this.course.terrain(this.pos.x + v.x * t, toD) + 0.6;
    const need = (target - this.pos.y + 0.5 * GRAVITY * t * t) / t;
    if (v.y < need) v.y = Math.min(need, v.y + 14);
  }

  private iceAt(d: number) { return this.course.biomeAt(d) === 'river' ? 1 : this.course.biomeAt(d) === 'ravine' ? 0.25 : 0; }

  jump(ev: GameEvent[]) {
    const p = 5.2 + this.charge * 3.6, n = this.normal, v = this.vel;
    v.x += n.x * 0.55 * p; v.z += n.z * 0.55 * p; v.y += (n.y * 0.55 + 0.45) * p;
    this.pos.y += 0.05;
    ev.push({ t: 'jump', power: this.charge });
    const ch = this.course.chasmNear(this.d, 3);
    if (ch) this.chasmHop(ch.d0 + ch.w + 2);
    this.leave(ev);
    this.coyote = 0;
  }

  private leave(ev: GameEvent[]) {
    this.mode = 'air'; this.air = 0; this.flip = 0; this.spin = 0; this.flipV = 0; this.spinV = 0; this.grab = 0; this.grabbing = false;
    this.pitch0 = this.pitch; this.timeToLand = 9;
    ev.push({ t: 'takeoff', speed: this.speed });
  }

  // -------------------------------------------------------------------- air

  private predictLanding() {
    const { x, y, z } = this.pos, v = this.vel;
    for (let i = 1; i <= 34; i++) {
      const t = i * 0.09, py = y + v.y * t - 0.5 * GRAVITY * t * t, px = x + v.x * t, pz = z + v.z * t;
      if (-pz > this.course.end - 4) break;
      if (py <= this.course.surface(px, pz, py + 0.8)) return t;
    }
    return 3.1;
  }

  private airborne(dt: number, inp: Controls, released: boolean, ev: GameEvent[]) {
    const v = this.vel, c = this.course;
    if (this.coyote > 0) {
      this.coyote -= dt;
      if (released && this.air < 0.13) { this.jump(ev); return; }
    }
    this.air += dt;
    v.y -= GRAVITY * dt;
    // A little drift, so a jump can still be steered.
    const hx = Math.cos(this.yaw), hz = Math.sin(this.yaw);
    v.x += hx * inp.x * 4.2 * dt; v.z += hz * inp.x * 4.2 * dt;
    if (this.boosting) { const s = Math.hypot(v.x, v.z) || 1; v.x += (v.x / s) * 6 * dt; v.z += (v.z / s) * 6 * dt; }
    this.pos.x += v.x * dt; this.pos.y += v.y * dt; this.pos.z += v.z * dt;
    this.timeToLand = this.predictLanding();

    // Rotation. Input drives it; near the ground, or with hands off, the body finds its feet.
    const near = smoothstep(0.55, 0.12, this.timeToLand);
    const fi = Math.abs(inp.y) > 0.25 ? inp.y : 0, si = Math.abs(inp.x) > 0.25 && this.air > 0.1 ? inp.x : 0;
    this.flipV = this.rotate(dt, fi, 7.9, this.flipV, this.flip, near);
    this.flip += this.flipV * dt;
    this.spinV = this.rotate(dt, si * (fi ? 0.75 : 1), 8.4, this.spinV, this.spin, near);
    this.spin += this.spinV * dt;

    this.grabbing = inp.jump && this.air > 0.22;
    if (this.grabbing) this.grab += dt;

    // Trajectory pitch, blended so that flip = 0 always means "ready to land".
    const vh = Math.hypot(v.x, v.z), traj = Math.atan2(v.y, vh);
    this.pitch = lerp(this.pitch0, clamp(traj, -0.75, 0.5), smoothstep(0, 0.6, this.air));

    if (this.tryRail(inp, ev)) return;

    const hg = c.surface(this.pos.x, this.pos.z, this.pos.y + 0.8);
    const ch = c.chasmNear(this.d, 2);
    if (ch && this.pos.y < c.terrain(this.pos.x, ch.d0 - 3) - 8 - (this.d - ch.d0) * 0.4) { this.fall(ch.d0 + ch.w + 5, ev); return; }
    if (this.pos.y <= hg) this.land(hg, ev);
  }

  private rotate(dt: number, input: number, max: number, vel: number, angle: number, near: number) {
    if (input) return approach(vel, input * max, (near > 0.5 ? 14 : 34) * dt);
    const err = wrapAngle(angle);
    // Hands off: finish the rotation if it is nearly home, otherwise ease out of it.
    const going = vel * err < 0 ? 1.9 : 0.9;
    if (Math.abs(err) < going) {
      const want = clamp(-err * (6 + near * 7), -max, max);
      return vel + (want - vel) * damp(13, dt);
    }
    return vel * Math.exp(-(0.7 + near) * dt);
  }

  private land(hg: number, ev: GameEvent[]) {
    const v = this.vel;
    this.pos.y = hg;
    this.sampleNormal();
    const n = this.normal, vn = v.x * n.x + v.y * n.y + v.z * n.z, impact = Math.max(0, -vn);
    const full = Math.hypot(v.x, v.y, v.z);
    const fe = wrapAngle(this.flip), se = wrapAngle(this.spin), a = Math.abs(se), f = Math.abs(fe);
    if (f > 1.3 && this.invuln <= 0) { this.crash('fall', ev); return; }
    const off = Math.min(a, Math.PI - a); // Landing switch is fine; landing sideways is not.
    const q: LandQuality = f > 0.72 || off > 0.85 ? 'sketchy' : f < 0.34 && off < 0.42 ? 'perfect' : 'ok';
    v.x -= n.x * vn; v.y -= n.y * vn; v.z -= n.z * vn;
    const t = Math.hypot(v.x, v.y, v.z) || 1;
    let s = lerp(t, full, q === 'perfect' ? 0.42 : q === 'ok' ? 0.2 : 0);
    if (q === 'sketchy') s *= 0.72;
    // The hill takes the edge off a wild landing: speed above a brisk pace is only partly kept.
    s = clamp(s > 36 ? 36 + (s - 36) * 0.42 : s, 9, 50);
    v.x *= s / t; v.y *= s / t; v.z *= s / t;

    // Whole flips and half spins count; the assist has already tidied up the remainder.
    const flips = Math.round(this.flip / TAU), spins = Math.round(this.spin / Math.PI);
    this.unwind = wrapAngle(this.spin);
    const air = this.air;
    this.mode = 'ground';
    ev.push({ t: 'land', q, impact, air });
    ev.push({ t: 'trick', trick: { flips, spins, grab: this.grab, perfect: q === 'perfect', points: 0, air } });
    this.flip = 0; this.spin = 0; this.air = 0; this.grabbing = false;
    // Point the skis where we are going, so a drifted jump does not bite on landing.
    const course = Math.atan2(v.x, -v.z);
    this.yaw = lerp(this.yaw, course, 0.75);
  }

  // ------------------------------------------------------------------ rails

  private railAt(r: Rail, s: number, out: V3): number {
    let i = 1;
    while (i < r.cum.length - 1 && r.cum[i] < s) i++;
    const a = r.pts[i - 1], b = r.pts[i], k = clamp((s - r.cum[i - 1]) / (r.cum[i] - r.cum[i - 1]));
    out.x = lerp(a.x, b.x, k); out.y = lerp(a.y, b.y, k); out.z = lerp(a.z, b.z, k);
    return i;
  }

  private tryRail(_inp: Controls, ev: GameEvent[]): boolean {
    if (this.railCool > 0) return false;
    const { x, y, z } = this.pos;
    for (const r of this.course.railsNear(this.d)) {
      if (r.id === this.lastRail && this.mode === 'ground') continue;
      for (let i = 1; i < r.pts.length; i++) {
        const a = r.pts[i - 1], b = r.pts[i], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
        const k = ((x - a.x) * dx + (z - a.z) * dz) / l2;
        if (k < 0 || k > 1) continue;
        const lat = Math.hypot(a.x + dx * k - x, a.z + dz * k - z), ry = lerp(a.y, b.y, k), s = r.cum[i - 1] + Math.sqrt(l2) * k;
        const fromAir = this.mode === 'air' && this.vel.y < 4 && y < ry + 0.75 && y > ry - 0.85 && lat < 1.25;
        // Logs lie half buried at the uphill end: you can simply ski up onto them.
        const fromSnow = this.mode === 'ground' && r.kind === 'log' && s < 4.5 && lat < 1.05 && Math.abs(ry - y) < 1.4;
        if (!fromAir && !fromSnow) continue;
        const f = Math.abs(wrapAngle(this.flip));
        if (this.mode === 'air' && f > 1.4) continue;
        if (this.mode === 'air') {
          const flips = Math.round(this.flip / TAU), spins = Math.round(this.spin / Math.PI);
          if (flips || spins) ev.push({ t: 'trick', trick: { flips, spins, grab: this.grab, perfect: true, points: 0, air: this.air } });
        }
        this.unwind = wrapAngle(this.spin);
        this.flip = 0; this.spin = 0; this.grabbing = false;
        this.mode = 'grind'; this.rail = r; this.railT = s; this.railDir = 1; this.grindFrom = s;
        ev.push({ t: 'grind', rail: r });
        return true;
      }
    }
    return false;
  }
  private grindFrom = 0;

  private grind(dt: number, _inp: Controls, released: boolean, ev: GameEvent[]) {
    const r = this.rail!, v = this.vel;
    let s = Math.max(10, Math.hypot(v.x, v.y, v.z));
    const p = v3(), i = this.railAt(r, this.railT, p), a = r.pts[i - 1], b = r.pts[i];
    const l = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), dx = (b.x - a.x) / l, dy = (b.y - a.y) / l, dz = (b.z - a.z) / l;
    s += (-GRAVITY * dy - T.drag * 0.8 * s * s) * dt + (this.boosting ? 9 * dt : 0);
    this.railT += s * dt * this.railDir;
    v.x = dx * s; v.y = dy * s; v.z = dz * s;
    this.railAt(r, this.railT, p);
    const k = damp(22, dt);
    this.pos.x += (p.x - this.pos.x) * k + v.x * dt * (1 - k); this.pos.z += (p.z - this.pos.z) * k + v.z * dt * (1 - k);
    this.pos.y += (p.y - this.pos.y) * k + v.y * dt * (1 - k);
    this.yaw += wrapAngle(Math.atan2(dx, -dz) - this.yaw) * damp(14, dt);
    this.pitch = Math.asin(clamp(dy, -1, 1));
    this.normal.x = 0; this.normal.y = 1; this.normal.z = 0;
    const done = this.railT >= r.len;
    if (done || released) {
      const m = this.railT - this.grindFrom;
      ev.push({ t: 'grindEnd', rail: r, metres: m, points: 0 });
      this.rail = null; this.railCool = 0.35; this.lastRail = r.id;
      this.coyote = 0.13;
      if (released) this.jump(ev); else { v.y += 2.4; this.leave(ev); }
    }
  }

  // ------------------------------------------------------------------ tumble

  crash(why: 'tree' | 'rock' | 'fall' | 'house' | 'boulder', ev: GameEvent[]) {
    if (this.invuln > 0 || this.mode === 'tumble' || this.mode === 'caught') return;
    if (this.rail) { this.rail = null; this.railCool = 0.6; }
    this.mode = 'tumble'; this.tumbleT = 0; this.tumbleLen = 1.55; this.ball = 0.2; this.boosting = false;
    this.flip = 0; this.spin = 0; this.grabbing = false;
    if (why !== 'fall') { const v = this.vel; v.x *= 0.45; v.z *= 0.45; v.y = Math.max(v.y * 0.4, 2.5); }
    ev.push({ t: 'crash', why });
  }

  /** Down the hole: a snowball is spat out on the far side, and the troll gains on you. */
  private fall(toD: number, ev: GameEvent[]) {
    ev.push({ t: 'chasmFail' });
    const x = this.course.laneX(toD);
    this.pos.x = x; this.pos.z = -toD; this.pos.y = this.course.terrain(x, toD) + 1.5;
    this.vel = v3(0, 5, -9);
    this.invuln = 0;
    this.crash('fall', ev);
  }

  private tumble(dt: number, inp: Controls, ev: GameEvent[]) {
    const v = this.vel, c = this.course;
    this.tumbleT += dt;
    this.ball = Math.min(1, this.ball + dt * 1.5);
    const d = this.d, cy = c.yawAt(d), s = Math.hypot(v.x, v.z), target = 14.5;
    const ns = s + (target - s) * damp(2.2, dt), dir = Math.atan2(v.x, -v.z);
    const nd = dir + wrapAngle(cy + (c.laneX(d + 12) - this.pos.x) * 0.03 - dir) * damp(2.5, dt) + inp.x * 0.5 * dt;
    v.x = Math.sin(nd) * ns; v.z = -Math.cos(nd) * ns;
    v.y -= GRAVITY * dt;
    this.pos.x += v.x * dt; this.pos.y += v.y * dt; this.pos.z += v.z * dt;
    const g = c.surface(this.pos.x, this.pos.z, this.pos.y + 1.2);
    const ch = c.chasmNear(this.d);
    if (ch && this.d < ch.d0 + ch.w) { this.pos.y = Math.max(this.pos.y, c.terrain(this.pos.x, ch.d0 - 2) + 0.4 - (this.d - ch.d0) * 0.3); v.y = Math.max(v.y, 0); }
    else if (this.pos.y <= g) {
      this.pos.y = g;
      const slope = (g - c.surface(this.pos.x - v.x * 0.03, this.pos.z - v.z * 0.03, g + 1)) / 0.03;
      v.y = Math.max(slope, v.y < -6 ? -v.y * 0.32 : slope);
    }
    this.yaw = nd; this.pitch = 0;
    this.roll += (ns / (0.45 + this.ball * 0.55)) * dt;
    if (this.tumbleT >= this.tumbleLen && !(ch && this.d < ch.d0 + ch.w + 1)) {
      this.mode = 'air'; this.air = 0; this.pitch0 = 0; this.flip = 0; this.spin = 0; this.flipV = 0; this.spinV = 0; this.grab = 0;
      this.coyote = 0; v.y = Math.max(v.y, 4.5); this.invuln = 1.6; this.unwind = 0;
      const k = 17 / Math.max(1, Math.hypot(v.x, v.z)); v.x *= k; v.z *= k;
      ev.push({ t: 'burst' });
    }
  }

  // -------------------------------------------------------------- obstacles

  /** Push the player around things and report what was hit. */
  collide(ev: GameEvent[], onNear: (o: Obj, side: number) => void) {
    if (this.mode === 'tumble' || this.mode === 'caught') return;
    const { x, y, z } = this.pos, c = this.course, b = Course.bucket(this.d);
    for (let k = b - 1; k <= b + 1; k++) for (const o of c.objectsIn(k)) {
      if (o.hit === 'none' || o.gone) continue;
      const dx = x - o.x, dz = z - o.z, dist = Math.hypot(dx, dz);
      const hitR = o.r + (o.hit === 'solid' ? 0.26 : 0.55);
      if (dist < hitR && y < o.y + o.h && y > o.y - 3) {
        if (o.hit === 'smash') { o.gone = true; ev.push({ t: 'smash', obj: o }); continue; }
        if (this.invuln > 0) continue;
        if (o.hit === 'stumble') {
          if (o.passed) continue;
          o.passed = true;
          const v = this.vel; v.x *= 0.7; v.y *= 0.7; v.z *= 0.7; this.invuln = 0.4;
          ev.push({ t: 'stumble', obj: o });
          continue;
        }
        o.passed = true;
        this.crash(o.type === 'cabin' ? 'house' : o.type === 'boulder' ? 'boulder' : o.type === 'rock' || o.type === 'cairn' || o.type === 'rune' || o.type === 'icicle' ? 'rock' : 'tree', ev);
        return;
      }
      if (!o.passed && z < o.z) {
        o.passed = true;
        if (dist < hitR + 1.35 && y < o.y + o.h * 0.8 && this.speed > 17 && this.invuln <= 0 && o.hit === 'solid') onNear(o, Math.sign(-dx));
      }
    }
    // The walls of a house: you go over it or around it, never through it.
    this.onRoof = false;
    for (const p of c.platformsNear(this.d)) {
      const top = c.platformTop(p, x, z, c.terrain(x, this.d));
      if (top === -Infinity) continue;
      if (p.kind === 'roof' && Math.abs(y - top) < 0.2) this.onRoof = true;
      if (y >= top - 0.9) continue;
      const [r, f] = Course.local(p, x, z), side = Math.sign(r) || 1, push = p.w + 0.35 - Math.abs(r);
      this.pos.x += Math.cos(p.yaw) * side * push; this.pos.z += Math.sin(p.yaw) * side * push;
      if (p.kind === 'roof' && f > 7 && Math.abs(r) < p.w - 1.2) { this.crash('house', ev); return; }
    }
  }
}
