import { clamp } from '../core/math';
import { getLang, num, t, type Key } from '../core/i18n';
import type { Trick } from '../sim/events';
import type { Game } from '../sim/game';
import { Score } from '../sim/score';
import { add, btn, el, replay } from './dom';
import { I } from './icons';

export function trickName(k: Trick): string {
  const f = Math.abs(k.flips), s = Math.abs(k.spins) * 180, out: string[] = [], grab = k.grab > 0.35;
  if (f) { const base = t(k.flips > 0 ? 'front1' : 'back1'), pre = f > 1 ? t((['x2', 'x3', 'x4'] as Key[])[Math.min(f, 4) - 2]) + ' ' : ''; out.push(pre ? pre + base.toLowerCase() : base); }
  if (s) out.push(String(s));
  if (grab) out.push(out.length ? t('grabWith') : t('grab'));
  return out.length ? out.join(' ') : t('air');
}

const CANDLE = `<svg viewBox="0 0 84 132" aria-hidden="true"><defs><radialGradient id="halo"><stop offset="0" stop-color="#ffcf6a" stop-opacity=".75"/><stop offset="1" stop-color="#ffb01f" stop-opacity="0"/></radialGradient><linearGradient id="wax" x1="0" x2="1"><stop offset="0" stop-color="#fff8e6"/><stop offset="1" stop-color="#dfc99a"/></linearGradient></defs>
<g class="top"><circle class="ha" cx="42" cy="-12" r="38" fill="url(#halo)"/><path d="M42 2V-7" stroke="#3a2a20" stroke-width="3"/><g class="fl"><path d="M42-36c3 9 11 14 11 23 0 7-5 11-11 11s-11-4-11-11c0-9 8-14 11-23Z" fill="#ffb01f"/><path d="M42-22c2 5 5 7 5 12 0 4-2 6-5 6s-5-2-5-6c0-5 3-7 5-12Z" fill="#fff4cf"/></g></g>
<rect class="wx" x="28" width="28" rx="3" fill="url(#wax)"/><path class="dr" d="M28 1c0-4 28-4 28 0v7c0 5-5 5-5 0 0-3-4-3-4 1v9c0 5-6 5-6 0v-8c0-4-5-4-5 0 0 6-8 7-8 0Z" fill="#fff8e6"/>
<path d="M12 108h60l-7 13H19Z" fill="#2a3146"/><path d="M22 103h40v6H22Z" fill="#3b4563"/><path d="M69 106c12-3 14 11 2 13" fill="none" stroke="#2a3146" stroke-width="5"/></svg>`;

/** Everything drawn over the slope during a run. Touches the page only when a value has changed. */
export class Hud {
  readonly root = el('div', 'hud off'); readonly candle = btn('candle', CANDLE + '<span></span>', () => {}); readonly look = el('div', 'chase', `<div class="line"><i></i></div><div class="it">${I.troll}</div><div class="me">${I.tomte}</div><b></b>`);
  private score = el('div', 'score', '<b>0</b><span>0 m</span>'); private right = el('div', 'hudr'); private sparks = el('span', 'purse'); private calls = el('div', 'calls'); private pot = el('div', 'pot off', '<div class="v"><span></span><em></em></div><div class="bar"><i></i></div>'); private hintEl: HTMLElement | null = null; private stick = el('div', 'stick hide', '<i></i>');
  private memo = new Map<string, string | number>(); private shown = 0; private top: SVGGElement; private wax: SVGRectElement; private drip: SVGPathElement; private line: HTMLElement; private it: HTMLElement; private gapB: HTMLElement; private width = 300;

  constructor(parent: HTMLElement, onPause: () => void) {
    this.candle.tabIndex = -1; this.candle.setAttribute('aria-hidden', 'true');
    add(this.right, this.sparks, btn('icon', I.pause, onPause, t('k7'))); add(this.root, this.score, this.look, this.right, this.calls, this.pot, this.candle, this.stick); parent.append(this.root);
    const q = <T extends Element>(s: string) => this.root.querySelector(s) as T; this.top = q('.top'); this.wax = q('.wx'); this.drip = q('.dr'); this.line = q('.line i'); this.it = q('.it'); this.gapB = q('.chase b');
    addEventListener('resize', () => { this.width = 0; });
  }
  private set(k: string, v: string | number, fn: () => void) { if (this.memo.get(k) !== v) { this.memo.set(k, v); fn(); } }

  reset() { this.memo.clear(); this.shown = 0; this.calls.textContent = ''; this.hint(null); this.width = 0; }
  private on: boolean | null = null;
  show(on: boolean) { if (on === this.on) return; this.on = on; this.root.classList.toggle('off', !on); this.root.style.visibility = on ? '' : 'hidden'; }

  update(g: Game, dt: number) {
    const s = g.score, target = s.total; this.shown += (target - this.shown) * Math.min(1, dt * 11); if (target - this.shown < 1.5) this.shown = target;
    const sc = this.score.children as unknown as HTMLElement[], L = getLang();
    this.set('s', L + Math.round(this.shown), () => { sc[0].textContent = num(this.shown); }); this.set('d', L + Math.floor(g.distance), () => { sc[1].textContent = `${num(Math.floor(g.distance))} m`; });
    this.set('p', s.sparks, () => { this.sparks.innerHTML = I.light + s.sparks; });
    const gap = g.troll.gap, f = Math.round((1 - clamp((gap - 4) / 96)) * 200) / 200, hot = g.troll.danger;
    if (!this.width) { this.width = this.look.clientWidth; this.memo.delete('g'); }
    this.set('g', f, () => { this.it.style.transform = `translateX(${f * (this.width - 34)}px)`; this.line.style.width = `${f * 100}%`; }); this.set('h', hot ? 1 : 0, () => this.look.classList.toggle('hot', hot)); if (hot) this.set('gm', Math.max(0, Math.round(gap - 4)), () => { this.gapB.textContent = `${Math.max(0, Math.round(gap - 4))} m`; });
    const on = s.pot > 0, pv = this.pot.children as unknown as HTMLElement[], m = Math.floor(s.mult); this.set('po', on ? 1 : 0, () => this.pot.classList.toggle('off', !on));
    if (on) { const v = pv[0].children as unknown as HTMLElement[]; this.set('pv', s.pot, () => { v[0].textContent = num(s.pot); }); this.set('pm', m, () => { v[1].textContent = m > 1 ? `×${m}` : ''; replay(v[1], 'bump'); }); const w = Math.round(clamp(s.timer / Score.HOLD) * 100); this.set('pt', w, () => { (pv[1].firstElementChild as HTMLElement).style.width = `${w}%`; }); }
    const gl = Math.round(g.glow); this.set('c', gl, () => { const y = 100 - gl * 0.62; this.top.setAttribute('transform', `translate(0 ${y})`); this.wax.setAttribute('y', String(y)); this.wax.setAttribute('height', String(106 - y)); this.drip.setAttribute('transform', `translate(0 ${y})`); this.drip.style.opacity = gl > 25 ? '1' : '0'; });
    this.set('b', g.player.boosting ? 2 : g.glow < 8 ? 1 : 0, () => { this.candle.classList.toggle('burn', g.player.boosting); this.candle.classList.toggle('low', !g.player.boosting && g.glow < 8); });
  }

  /** Big lettering, upper third: the name of what you just did. */
  call(text: string, sub = '', cls = '') {
    const e = el('div', 'call ' + cls); e.textContent = text; if (sub) { const q = el('small'); q.textContent = sub; e.append(q); }
    while (this.calls.children.length > 1) this.calls.firstElementChild!.remove(); this.calls.append(e); setTimeout(() => e.remove(), 1500);
  }
  private hintKey: string | null = null;
  hint(html: string | null) { if (html === this.hintKey) return; this.hintKey = html; this.hintEl?.remove(); this.hintEl = null; if (html) { this.hintEl = el('div', 'hint', html); this.hintEl.setAttribute('role', 'status'); this.root.append(this.hintEl); } }
  touch(on: boolean) { this.root.classList.toggle('touchy', on); this.candle.lastElementChild!.textContent = on ? '' : t('shift'); }
  thumb(s: { x: number; y: number; dx: number; dy: number } | null) { this.stick.classList.toggle('hide', !s); if (s) { this.stick.style.left = `${s.x}px`; this.stick.style.top = `${s.y}px`; const l = Math.hypot(s.dx, s.dy), k = l > 46 ? 46 / l : 1; (this.stick.firstElementChild as HTMLElement).style.transform = `translate(${s.dx * k}px, ${s.dy * k}px)`; } }
}
