import { expect } from 'vitest';
import { Game } from '../src/sim/game';
import { Bot } from '../src/sim/bot';

/** Ski one mountain with the bot and report what happened. */
export function skiMountain(seed: number, seconds: number, bot = new Bot()) {
  const g = new Game(seed), log: Record<string, number> = {};
  let maxAir = 0, below = 0;
  for (let i = 0; i < seconds * 120 && !g.over; i++) {
    g.step(bot.control(g));
    for (const e of g.events) { log[e.t] = (log[e.t] ?? 0) + 1; if (e.t === 'land') maxAir = Math.max(maxAir, e.air); }
    g.events.length = 0;
    const p = g.player;
    if (!Number.isFinite(p.pos.x + p.pos.y + p.pos.z + p.vel.x + p.yaw)) throw new Error(`NaN at ${p.d}`);
    if (p.mode !== 'air' && p.mode !== 'caught' && p.pos.y < g.course.terrain(p.pos.x, p.d) - 1) below++;
  }
  return { g, log, maxAir, below };
}

export function checkMountains(seeds: number[]) {
  const rows = seeds.map((seed) => {
    const { g, log, maxAir, below } = skiMountain(seed, 150);
    expect(below, `under the snow, seed ${seed}`).toBe(0);
    return { seed, d: Math.round(g.distance), t: Math.round(g.time), kmh: Math.round((g.distance / g.time) * 3.6), top: Math.round(g.player.topSpeed * 3.6), pts: g.score.total, crash: log.crash ?? 0, holes: log.chasmFail ?? 0, air: +maxAir.toFixed(1), flips: g.score.flips, rails: log.grindEnd ?? 0, near: log.near ?? 0, sparks: g.score.sparks, over: g.over };
  });
  if (process.env.VERBOSE) console.table(rows);
  const d = rows.map((r) => r.d).sort((a, b) => a - b);
  expect(d[Math.floor(d.length / 2)]).toBeGreaterThan(2500);
  expect(Math.max(...rows.map((r) => r.top))).toBeLessThan(200);
}
