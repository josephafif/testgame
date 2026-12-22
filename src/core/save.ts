import { HATS, SKIS } from './wardrobe';
import type { Lang } from './i18n';

export interface Save {
  v: 1; runs: number; sparks: number; bestScore: number; bestDist: number; hat: string; skis: string; owned: string[]; hints: string[];
  totals: Record<string, number>; goals: { done: string[] };
  daily: { date: string; score: number; dist: number; ghost: number[] };
  set: { music: number; sfx: number; shake: boolean; quality: 'low' | 'medium' | 'high' | 'auto'; lang: Lang; mute: boolean; tuned?: 'low' | 'medium' };
}
const KEY = 'trollskred.v1';
const fresh = (): Save => ({
  v: 1, runs: 0, sparks: 0, bestScore: 0, bestDist: 0, hat: HATS[0].id, skis: SKIS[0].id, owned: [HATS[0].id, SKIS[0].id], hints: [], totals: {}, goals: { done: [] }, daily: { date: '', score: 0, dist: 0, ghost: [] },
  set: { music: 0.7, sfx: 0.9, shake: !matchMedia('(prefers-reduced-motion: reduce)').matches, quality: 'auto', lang: /^(sv|nb|nn|no|da)\b/i.test(navigator.language) ? 'sv' : 'en', mute: false },
});
export function load(): Save {
  const f = fresh();
  try { const s = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (s?.v === 1) return { ...f, ...s, set: { ...f.set, ...s.set }, daily: { ...f.daily, ...s.daily }, goals: { ...f.goals, ...s.goals } }; } catch { /* private mode, or blocked storage: play without memory */ }
  return f;
}
export function store(s: Save) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* same */ } }
/** The viewer's own calendar day. */
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
