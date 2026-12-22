import type { Game } from '../sim/game';
import type { Save } from './save';

/** One run boiled down to numbers. */
export type Stats = Record<'dist' | 'score' | 'flips' | 'maxFlip' | 'maxSpin' | 'sparks' | 'nears' | 'grind' | 'smash' | 'gates' | 'chain' | 'mult' | 'perfects' | 'air' | 'clean' | 'runs' | 'tricks', number>;
export function statsOf(g: Game): Stats {
  const s = g.score;
  return { dist: Math.floor(g.distance), score: s.total, flips: s.flips, maxFlip: s.maxFlip, maxSpin: s.maxSpin * 180, sparks: s.sparks, nears: s.nears, grind: Math.floor(s.grindM), smash: s.smashes, gates: s.gates, chain: s.best, mult: s.bestMult, perfects: s.perfects, air: Math.floor(s.bestAir * 10) / 10, clean: s.crashes === 0 ? Math.floor(g.distance) : 0, runs: 1, tricks: s.tricks };
}
export interface Goal { id: string; stat: keyof Stats; need: number; total?: boolean; pay: number; text: [string, string] }
const g = (id: string, stat: keyof Stats, need: number, pay: number, sv: string, en: string, total = false): Goal => ({ id, stat, need, pay, total, text: [sv, en] });

/** Three at a time, in order. Early ones teach, late ones brag. */
export const GOALS: Goal[] = [
  g('d1', 'dist', 800, 40, 'Åk 800 meter', 'Ski 800 metres'), g('f1', 'flips', 1, 40, 'Landa en volt', 'Land a flip'), g('s1', 'sparks', 40, 40, 'Fånga 40 ljus i ett åk', 'Catch 40 lights in one run'),
  g('n1', 'nears', 3, 50, 'Kom nära ögat 3 gånger i ett åk', 'Have 3 close calls in one run'), g('gr1', 'grind', 15, 50, 'Glid 15 meter på stock eller gärdsgård', 'Slide 15 metres on a log or fence'), g('sm1', 'smash', 3, 50, 'Kör över 3 snögubbar i ett åk', 'Flatten 3 snowmen in one run'),
  g('d2', 'dist', 1600, 60, 'Nå den frusna forsen, 1 600 meter', 'Reach the frozen rapids, 1,600 metres'), g('sp1', 'maxSpin', 360, 60, 'Snurra 360 grader', 'Spin 360 degrees'), g('m1', 'mult', 5, 60, 'Bygg en kedja med ×5', 'Build a ×5 chain'),
  g('p1', 'perfects', 5, 70, 'Landa perfekt 5 gånger i ett åk', 'Land 5 perfect tricks in one run'), g('f2', 'maxFlip', 2, 80, 'Landa en dubbelvolt', 'Land a double flip'), g('g1', 'gates', 8, 70, 'Tänd 8 fackelportar i ett åk', 'Light 8 torch gates in one run'),
  g('c1', 'clean', 1200, 90, 'Åk 1 200 meter utan att falla', 'Ski 1,200 metres without a fall'), g('ch1', 'chain', 4000, 90, 'Säkra en kedja värd 4 000', 'Bank a chain worth 4,000'), g('d3', 'dist', 3000, 100, 'Nå Trollskogen, 3 000 meter', 'Reach the Trollwood, 3,000 metres'),
  g('ts', 'sparks', 1000, 120, 'Fånga 1 000 ljus sammanlagt', 'Catch 1,000 lights in total', true), g('sp2', 'maxSpin', 720, 120, 'Snurra 720 grader', 'Spin 720 degrees'), g('a1', 'air', 3, 120, 'Håll dig i luften i 3 sekunder', 'Stay in the air for 3 seconds'),
  g('sc1', 'score', 25000, 140, 'Få 25 000 poäng i ett åk', 'Score 25,000 in one run'), g('n2', 'nears', 15, 140, 'Kom nära ögat 15 gånger i ett åk', 'Have 15 close calls in one run'), g('f3', 'maxFlip', 3, 180, 'Landa en trippelvolt', 'Land a triple flip'),
  g('d4', 'dist', 4700, 200, 'Åk ett helt dygn, 4 700 meter', 'Ski through a whole day, 4,700 metres'), g('m2', 'mult', 12, 200, 'Bygg en kedja med ×12', 'Build a ×12 chain'), g('tf', 'flips', 200, 200, 'Landa 200 volter sammanlagt', 'Land 200 flips in total', true),
  g('ch2', 'chain', 25000, 260, 'Säkra en kedja värd 25 000', 'Bank a chain worth 25,000'), g('c2', 'clean', 3500, 300, 'Åk 3 500 meter utan att falla', 'Ski 3,500 metres without a fall'), g('d5', 'dist', 8000, 400, 'Åk 8 000 meter', 'Ski 8,000 metres'),
];
export const active = (s: Save) => GOALS.filter((q) => !s.goals.done.includes(q.id)).slice(0, 3);
export const progress = (q: Goal, s: Save, run: Stats | null) => Math.min(q.need, q.total ? (s.totals[q.stat] ?? 0) + (run?.[q.stat] ?? 0) : run?.[q.stat] ?? 0);
