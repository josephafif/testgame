import { describe, expect, it } from 'vitest';
import { Game } from '../src/sim/game';
import { Score } from '../src/sim/score';
import type { GameEvent } from '../src/sim/events';

const flip = (flips: number, perfect = false) => ({ flips, spins: 0, grab: 0, perfect, points: 0, air: 1.5 });

describe('the chase', () => {
  it('ends if you brake all the way down', () => {
    const g = new Game(3);
    for (let i = 0; i < 120 * 400 && !g.over; i++) { g.step({ x: 0, y: -1, jump: false, boost: false }); g.events.length = 0; }
    expect(g.over).toBe(true);
  });
});

describe('score', () => {
  it('banks pot times multiplier after a calm moment', () => {
    const s = new Score(), ev: GameEvent[] = [];
    s.trick(flip(1)); s.trick(flip(2));
    const pot = s.pot, m = Math.floor(s.mult);
    for (let i = 0; i < 400; i++) s.step(1 / 120, false, ev);
    expect(s.total).toBe(pot * m);
    expect(ev.some((e) => e.t === 'bank')).toBe(true);
  });
  it('never banks while you are in the air', () => {
    const s = new Score(), ev: GameEvent[] = [];
    s.trick(flip(1));
    for (let i = 0; i < 4000; i++) s.step(1 / 120, true, ev);
    expect(s.total).toBe(0);
  });
  it('loses the pot in a crash and pays less for repeats', () => {
    const s = new Score(), ev: GameEvent[] = [];
    const a = s.trick(flip(1)), b = s.trick(flip(1));
    expect(b).toBeLessThan(a);
    s.drop(ev);
    expect(s.pot).toBe(0);
    expect(s.total).toBe(0);
  });
});
