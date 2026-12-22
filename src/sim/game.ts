import { clamp, damp, lerp, v3, type V3 } from '../core/math';
import { Rng } from '../core/rng';
import { Course, type Obj } from '../world/course';
import type { GameEvent } from './events';
import { GRAVITY, Player, type Controls } from './player';
import { Score } from './score';

export const DT = 1 / 120;
/** How far of the mountain must exist ahead of the player. */
export const AHEAD = 860;

export interface Projectile { obj: Obj; from: V3; to: V3; t: number; T: number; landed: boolean; vx: number; vz: number; vy: number; life: number }

/** The hunter. It never tires, it only gets closer. */
export class Troll {
  gap = 46;
  speed = 0;
  x = 0;
  danger = false;
  nextThrow = 9;
  shots: Projectile[] = [];
  /** 0..1 how hard it is breathing down your neck. */
  heat = 0;
  constructor(readonly rng: Rng) {}

  static pace(d: number) { return 20.5 + 9.5 * (1 - Math.exp(-d / 3200)) + Math.min(4, d / 4500); }
  static leash(d: number) { return lerp(150, 88, clamp(d / 7000)); }
}

/** One run, start to finish, with no knowledge of screens or speakers. */
export class Game {
  readonly course: Course;
  readonly player: Player;
  readonly troll: Troll;
  readonly score = new Score();
  glow = 25;
  time = 0;
  over = false;
  events: GameEvent[] = [];
  private spanIx = 0;
  private recordShown = false;
  distance = 0;
  /** Practice grace: the troll takes its time on a player's very first runs. */
  grace: number;

  constructor(readonly seed: number, readonly bestDistance = 0, rookie = false) {
    this.course = new Course(seed);
    this.course.extendTo(AHEAD);
    this.player = new Player(this.course);
    this.troll = new Troll(new Rng(seed ^ 0x7ea11));
    this.grace = rookie ? 1 : 0;
    this.player.vel = v3(0, 0, -9);
    if (bestDistance > 400) this.course.extendTo(Math.min(bestDistance, AHEAD));
  }

  step(inp: Controls) {
    const p = this.player, ev = this.events, dt = DT, c = this.course;
    if (this.over) return;
    this.time += dt;
    c.extendTo(p.d + AHEAD);

    // Burn the lantern for speed.
    const want = inp.boost && this.glow > 0 && p.mode !== 'tumble';
    if (want && !p.boosting) { if (this.glow >= 8) { p.boosting = true; ev.push({ t: 'boost', on: true }); } }
    else if (!want && p.boosting) { p.boosting = false; ev.push({ t: 'boost', on: false }); if (this.glow <= 0) ev.push({ t: 'empty' }); }
    if (p.boosting) this.glow = Math.max(0, this.glow - 30 * dt);

    const first = ev.length;
    p.step(dt, inp, ev);
    p.collide(ev, (o, side) => { this.score.near(); this.addGlow(6); ev.push({ t: 'near', obj: o, side }); });
    this.react(first);
    this.collect();
    this.movers(dt);
    this.chase(dt);

    this.score.step(dt, p.mode === 'air' || p.mode === 'grind', ev);
    this.distance = Math.max(this.distance, p.d);
    if (this.spanIx < c.spans.length && p.d >= c.spans[this.spanIx].d + 20) { const s = c.spans[this.spanIx++]; ev.push({ t: 'biome', id: s.id, index: s.index }); }
    if (!this.recordShown && this.bestDistance > 300 && p.d > this.bestDistance) { this.recordShown = true; ev.push({ t: 'record' }); }
  }

  private addGlow(n: number) { this.glow = Math.min(100, this.glow + n); }

  private react(from: number) {
    const ev = this.events, s = this.score;
    for (let i = from; i < ev.length; i++) {
      const e = ev[i];
      if (e.t === 'trick') {
        e.trick.points = s.trick(e.trick);
        this.addGlow(Math.min(34, e.trick.points * 0.075) + (e.trick.perfect && e.trick.points ? 5 : 0));
      } else if (e.t === 'grindEnd') { e.points = s.grind(e.metres, e.rail.kind); this.addGlow(Math.min(20, e.metres * 0.6)); }
      else if (e.t === 'crash') s.drop(ev);
      else if (e.t === 'smash') { s.smash(); this.addGlow(6); }
    }
  }

  private collect() {
    const p = this.player, b = Course.bucket(p.d), c = this.course, y = p.pos.y + 0.8;
    const reach = p.mode === 'tumble' ? 1.6 : p.mode === 'air' ? 2.7 : 2.0;
    for (let k = b - 1; k <= b + 1; k++) {
      for (const s of c.sparksIn(k)) {
        if (s.taken) continue;
        const dx = s.x - p.pos.x, dy = (s.y - y) * 0.72, dz = s.z - p.pos.z;
        if (dx * dx + dy * dy + dz * dz < reach * reach) {
          s.taken = true;
          const streak = this.score.spark(!!s.big);
          this.addGlow(s.big ? 7 : 1.7);
          this.events.push({ t: 'spark', spark: s, streak });
        }
      }
      for (const g of c.gatesIn(k)) {
        if (g.passed || p.pos.z > g.z) continue;
        g.passed = true;
        const clean = Math.abs((p.pos.x - g.x) * Math.cos(g.yaw)) < g.w + 0.3 && p.mode !== 'tumble';
        if (clean) {
          g.a.lit = g.b.lit = true;
          this.gateRun = g.chain === 1 ? 1 : this.gateRun + 1;
          this.score.gate(g.last && this.gateRun === g.chain, g.chain);
          this.addGlow(g.last && this.gateRun === g.chain ? 22 : 4);
        } else this.gateRun = 0;
        this.events.push({ t: 'gate', gate: g, clean });
      }
    }
  }
  private gateRun = 0;

  /** Reindeer that bolt when you come close. */
  private movers(dt: number) {
    const p = this.player, b = Course.bucket(p.d), c = this.course;
    for (let k = b; k <= b + 4; k++) for (const o of c.objectsIn(k)) {
      if (o.type !== 'deer') continue;
      const ahead = p.pos.z - o.z;
      if (o.t! < 0) { if (ahead < 58 && ahead > 0) { o.t = 0; o.vx = (o.x >= p.pos.x ? 1 : -1) * (5 + o.v * 4); o.vz = -6 - o.v * 6; } continue; }
      o.t! += dt;
      o.x += o.vx! * dt * Math.min(1, o.t! * 3); o.z += o.vz! * dt * Math.min(1, o.t! * 3);
      const want = Math.atan2(o.vx!, o.vz!) + Math.PI;
      o.rot += Math.atan2(Math.sin(want - o.rot), Math.cos(want - o.rot)) * damp(6, dt);
      o.y = c.terrain(o.x, -o.z) + Math.abs(Math.sin(o.t! * 9 + o.v * 6)) * 0.45;
    }
  }

  private chase(dt: number) {
    const p = this.player, t = this.troll, d = p.d, ev = this.events;
    const vd = -p.vel.z;
    let pace = Troll.pace(d) * (1 - this.grace * 0.12);
    // Over the first stretch it is still shaking the snow off.
    pace *= clamp(0.45 + this.time * 0.045, 0, 1);
    if (t.gap < 22) pace *= 0.95; // One last chance.
    t.speed = pace;
    t.gap += (vd - pace) * dt;
    const leash = Troll.leash(d) * (1 + this.grace * 0.2);
    if (t.gap > leash) t.gap += (leash - t.gap) * damp(1.2, dt);
    t.x += (p.pos.x - t.x) * damp(1.4, dt);
    t.heat += (clamp(1 - (t.gap - 8) / 52) - t.heat) * damp(3, dt);
    const danger = t.gap < 34;
    if (danger !== t.danger) { t.danger = danger; ev.push({ t: 'danger', on: danger }); }
    if (t.gap <= 2.5) {
      p.mode = 'caught'; this.over = true;
      this.score.bank(ev);
      ev.push({ t: 'caught' });
      return;
    }
    this.throwing(dt);
  }

  private throwing(dt: number) {
    const t = this.troll, p = this.player, d = p.d, c = this.course, rng = t.rng;
    if (d > 1300 && p.mode !== 'tumble') t.nextThrow -= dt;
    if (t.nextThrow <= 0) {
      t.nextThrow = rng.range(9, 15) - clamp(d / 9000) * 5;
      const T = 2.5, lead = Math.max(18, -p.vel.z), ld = d + lead * (T + 0.75);
      const lx = c.laneX(ld) + rng.range(-6, 6);
      if (!c.chasmNear(ld, 12) && c.platformsNear(ld).length === 0) {
        const to = v3(lx, c.terrain(lx, ld), -ld), from = v3(t.x, p.pos.y + 12, p.pos.z + t.gap);
        const obj: Obj = { id: 1e6 + this.shotId++, type: 'boulder', x: from.x, y: from.y, z: from.z, r: 1.7, h: 3.0, s: 1.7, rot: 0, v: rng.next(), hit: 'none' };
        t.shots.push({ obj, from, to, t: 0, T, landed: false, vx: 0, vz: 0, vy: 0, life: 0 });
        this.events.push({ t: 'throw', obj, x: lx, z: -ld, eta: T });
      }
    }
    for (const s of t.shots) {
      const o = s.obj;
      if (!s.landed) {
        s.t += dt;
        const k = Math.min(1, s.t / s.T);
        o.x = lerp(s.from.x, s.to.x, k); o.z = lerp(s.from.z, s.to.z, k);
        o.y = lerp(s.from.y, s.to.y, k) + Math.sin(Math.PI * k) * 26;
        if (k >= 1) { s.landed = true; s.vz = -11; s.vx = 0; s.vy = 5; o.hit = 'solid'; this.events.push({ t: 'boulderLand', obj: o }); }
      } else {
        // Then it rolls, slower than you, straight down your line.
        s.life += dt;
        s.vy -= GRAVITY * dt; o.x += s.vx * dt + c.slopeX(-o.z) * 11 * dt; o.z += s.vz * dt; o.y += s.vy * dt;
        const g = c.terrain(o.x, -o.z) - 0.3;
        if (o.y < g) { o.y = g; s.vy = s.vy < -5 ? -s.vy * 0.35 : -1; }
        this.hitShot(o);
      }
      o.rot += dt * 5;
    }
    t.shots = t.shots.filter((s) => s.obj.z < p.pos.z + 40 && s.life < 14);
  }
  private shotId = 0;

  private hitShot(o: Obj) {
    const p = this.player, dx = p.pos.x - o.x, dz = p.pos.z - o.z, dist = Math.hypot(dx, dz);
    if (p.mode === 'tumble' || p.mode === 'caught' || p.invuln > 0) return;
    if (dist < o.r + 0.3 && p.pos.y < o.y + o.h) { p.crash('boulder', this.events); this.score.drop(this.events); o.passed = true; }
    else if (!o.passed && p.pos.z < o.z) {
      o.passed = true;
      if (dist < o.r + 2.4) { this.score.near(); this.addGlow(10); this.events.push({ t: 'near', obj: o, side: Math.sign(-dx) }); }
    }
  }
}
