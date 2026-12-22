import type { GameEvent, Trick } from './events';

/**
 * Points live in a pot until you bank them. Every new trick adds to the pot and raises the
 * multiplier; ski calmly for a moment and the pot is yours, crash and it is gone.
 */
export class Score {
  total = 0; pot = 0; mult = 1; timer = 0;
  private used = new Map<string, number>();
  best = 0; tricks = 0; flips = 0; perfects = 0; nears = 0; sparks = 0; grindM = 0; smashes = 0; gates = 0; bestAir = 0; maxFlip = 0; maxSpin = 0; crashes = 0; bestMult = 1;
  private streak = 0; private streakT = 0;
  static readonly HOLD = 2.8;

  /** Repeating the same trick in one chain pays less and less. */
  private add(key: string, pts: number, mult: number) {
    const n = this.used.get(key) ?? 0;
    this.used.set(key, n + 1);
    const p = Math.round((pts * Math.pow(0.72, n)) / 5) * 5;
    this.pot += p;
    this.mult = Math.min(20, this.mult + (n ? mult * 0.5 : mult));
    this.bestMult = Math.max(this.bestMult, Math.floor(this.mult));
    this.timer = Score.HOLD;
    return p;
  }

  trick(t: Trick): number {
    const f = Math.abs(t.flips), s = Math.abs(t.spins);
    this.bestAir = Math.max(this.bestAir, t.air);
    let pts = f * 150 + Math.max(0, f - 1) * 200 + s * 45 + Math.max(0, s - 2) * 40;
    if (f && s) pts *= 1.35;
    if (t.grab > 0.35) pts += Math.min(3, t.grab) * 80;
    if (!f && !s && t.grab <= 0.35) {
      if (t.air < 1.35) return 0;
      pts = 30 * t.air;
    }
    if (t.perfect) { pts *= 1.25; this.perfects++; }
    this.tricks++; this.flips += f; this.maxFlip = Math.max(this.maxFlip, f); this.maxSpin = Math.max(this.maxSpin, s);
    return this.add(`${t.flips}/${s}/${t.grab > 0.35}`, pts, f || s ? 1 : 0.5);
  }

  grind(m: number, kind: string) { this.grindM += m; return m < 3 ? 0 : this.add('grind-' + kind, 40 + m * 9, 1); }
  near() { this.nears++; return this.add('near', 45, 0.5); }
  smash() { this.smashes++; return this.add('smash', 60, 0.5); }
  gate(last: boolean, chain: number) { this.gates++; return this.add('gate' + (last ? 'L' : ''), last ? 120 + chain * 30 : 30, last ? 1 : 0.25); }

  spark(big: boolean) {
    this.sparks += big ? 5 : 1;
    this.streak = this.streakT > 0 ? this.streak + 1 : 0;
    this.streakT = 0.9;
    this.total += big ? 25 : 5;
    if (this.pot > 0) this.timer = Math.max(this.timer, 0.8);
    return this.streak;
  }

  step(dt: number, busy: boolean, ev: GameEvent[]) {
    this.streakT = Math.max(0, this.streakT - dt);
    if (this.pot > 0 && !busy) {
      this.timer -= dt;
      if (this.timer <= 0) this.bank(ev);
    }
  }

  bank(ev: GameEvent[]) {
    if (this.pot <= 0) return;
    const m = Math.floor(this.mult), pts = this.pot * m;
    this.total += pts; this.best = Math.max(this.best, pts);
    ev.push({ t: 'bank', points: pts, mult: m, pot: this.pot });
    this.pot = 0; this.mult = 1; this.used.clear();
  }

  drop(ev: GameEvent[]) {
    this.crashes++;
    if (this.pot > 0) ev.push({ t: 'lostpot', pot: this.pot * Math.floor(this.mult) });
    this.pot = 0; this.mult = 1; this.used.clear();
  }
}
