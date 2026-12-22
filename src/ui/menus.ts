import { active, progress, type Goal, type Stats } from '../core/goals';
import { getLang, num, pick, setLang, t, type Key } from '../core/i18n';
import { store, today, type Save } from '../core/save';
import { HATS, SKIS } from '../core/wardrobe';
import { add, btn, el } from './dom';
import { hatIcon, I, skiIcon } from './icons';
import { logo } from './logo';

export interface Result { daily: boolean; stats: Stats; topSpeed: number; newBest: boolean; beatGhost: boolean; done: Goal[]; pay: number; best: number }
export interface Host {
  save: Save; touch(): boolean; play(daily: boolean): void; resume(): void; quit(): void; again(): void; toTitle(): void;
  wear(hat: string, skis: string): void; cabin(open: boolean): void; volumes(): void; sound(kind: 'ui' | 'back' | 'buy' | 'no'): void; toggleMute(): void; relabel(): void;
}
type Open = 'title' | 'cabin' | 'goals' | 'settings' | 'help' | 'pause' | 'results' | null;

export const kbd = (s: string) => `<kbd>${s}</kbd>`;
const canFull = () => !!document.fullscreenEnabled;

export class Menus {
  open: Open = null; private root = el('div'); private last: Result | null = null; private from: Open = 'title'; private trying: { hat: string; skis: string } | null = null; private raf = 0; private focusBack = false;
  constructor(parent: HTMLElement, private h: Host) { parent.append(this.root); }

  close() { cancelAnimationFrame(this.raf); this.root.textContent = ''; this.open = null; }
  private set(o: Open, node: HTMLElement) { this.close(); this.open = o; this.root.append(node); if (!this.h.touch()) (node.querySelector('[data-main]') as HTMLElement | null)?.focus({ preventScroll: true, focusVisible: this.focusBack } as FocusOptions); }
  /** The main button of whatever is open; what Enter, Space or the gamepad's A press. */
  confirm() { (this.root.querySelector('[data-main]') as HTMLElement | null)?.click(); }
  back() { const o = this.open; if (o === 'cabin' || o === 'goals' || o === 'settings' || o === 'help') { this.h.sound('back'); this.leave(); } else if (o === 'pause') this.h.resume(); }
  private leave() { if (this.open === 'cabin') { this.trying = null; this.h.wear(this.h.save.hat, this.h.save.skis); this.h.cabin(false); } if (this.from === 'pause') this.pause(); else if (this.from === 'results' && this.last) this.results(this.last, true); else this.title(); }
  private go(o: 'cabin' | 'goals' | 'settings' | 'help') { this.h.sound('ui'); this.from = this.open === 'pause' || this.open === 'results' ? this.open : 'title'; this[o](); }
  private main(b: HTMLButtonElement) { b.dataset.main = '1'; return b; }

  private panel(cls: string, head: string, right: HTMLElement | null, ...rest: (HTMLElement | null)[]) {
    const s = el('div', 'sheet ' + cls), p = el('section', 'panel'), b = el('div', 'body'); p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', head);
    if (head) { const h = el('h2'); h.textContent = head; b.append(add(el('div', 'headrow'), h, right)); } add(b, ...rest); return add(s, add(p, b));
  }
  private purse() { return el('span', 'purse', I.light + num(this.h.save.sparks)); }
  private backBtn() { return this.main(btn('btn', t('back'), () => this.back())); }

  // ------------------------------------------------------------------ title

  title() {
    const s = this.h.save, box = el('div', 'title'), menu = el('div', 'menu'), d = s.daily.date === today() && s.daily.dist > 0;
    add(menu, this.main(btn('btn go', t('play'), () => this.h.play(false))), btn('btn', `${I.sun}<span>${t('daily')}<small>${d ? t('todayBest', { m: num(s.daily.dist) }) : t('dailySub')}</small></span>`, () => this.h.play(true)),
      add(el('div', 'two'), btn('btn', I.house + t('cabin'), () => this.go('cabin')), btn('btn', I.list + t('goals'), () => this.go('goals'))));
    const tag = el('p', 'tag'); tag.textContent = t('tagline'); const top = el('div', '', logo());
    const best = s.bestDist > 0 ? el('div', 'bests', `<span>${I.flag}${num(s.bestDist)} m</span><span>${t('best')} ${num(s.bestScore)}</span><span>${I.light}${num(s.sparks)}</span>`) : null;
    add(top, tag); add(box, top, add(menu, best));
    const corner = add(el('div', 'corner'), btn('icon', I.gear, () => this.go('settings'), t('settings')), btn('icon', s.set.mute ? I.soundOff : I.soundOn, () => { this.h.toggleMute(); this.title(); }, t('mute')), btn('icon', I.help, () => this.go('help'), t('how')));
    this.set('title', add(el('div'), corner, box));
  }

  // ------------------------------------------------------------------ cabin

  private cabin() {
    const s = this.h.save; this.h.cabin(true); const tr = (this.trying ??= { hat: s.hat, skis: s.skis }); this.h.wear(tr.hat, tr.skis);
    const grid = (kind: 'hat' | 'skis') => {
      const g = el('div', 'wares');
      for (const w of kind === 'hat' ? HATS : SKIS) {
        const own = s.owned.includes(w.id), on = tr[kind] === w.id, worn = s[kind] === w.id, pic = 'base' in w ? hatIcon(w) : skiIcon(w);
        const b = btn(`ware${on ? ' on' : ''}${!own && w.cost > s.sparks ? ' poor' : ''}`, `${pic}<span>${pick(w.name)}</span>${own ? `<span class="own">${worn ? t('wear') : '\u00a0'}</span>` : `<span class="cost">${I.light}${num(w.cost)}</span>`}`, () => { tr[kind] = w.id; if (own) { s[kind] = w.id; store(s); } this.h.sound('ui'); const y = this.scroll(); this.cabin(); this.scroll(y); });
        b.setAttribute('aria-pressed', String(on)); g.append(b);
      }
      return g;
    };
    const wants = [...HATS, ...SKIS].filter((w) => (w.id === tr.hat || w.id === tr.skis) && !s.owned.includes(w.id)), w = wants[0]; let foot: HTMLElement;
    if (w) {
      const can = s.sparks >= w.cost, kind = 'base' in w ? 'hat' : 'skis';
      const b = btn('btn go', can ? t('buy', { n: num(w.cost) }) : t('short', { n: num(w.cost - s.sparks) }), () => { if (!can) { this.h.sound('no'); return; } s.sparks -= w.cost; s.owned.push(w.id); s[kind] = w.id; store(s); this.h.sound('buy'); const y = this.scroll(); this.cabin(); this.scroll(y); }); b.classList.add('small'); if (!can) b.style.filter = 'saturate(.25) brightness(.8)';
      foot = add(el('div', 'row'), b, btn('btn', t('back'), () => this.back()));
    } else foot = add(el('div', 'row'), this.backBtn());
    const lab = (k: Key) => { const e = el('h3'); e.textContent = t(k); return e; };
    const node = this.panel('side', t('cabin'), this.purse(), lab('hats'), grid('hat'), lab('skis'), grid('skis')); node.querySelector('.panel')!.append(add(el('div', 'foot'), foot)); this.set('cabin', node);
  }
  /** Remember, then restore, how far every list was scrolled when the panel is rebuilt. */
  private scroll(y?: number[]) { const q = [...this.root.querySelectorAll<HTMLElement>('.body, .wares')]; if (y) { q.forEach((e, i) => { e.scrollTop = y[i * 2]; e.scrollLeft = y[i * 2 + 1]; }); (this.root.querySelector('.panel') as HTMLElement).style.animation = 'none'; } return q.flatMap((e) => [e.scrollTop, e.scrollLeft]); }

  // ------------------------------------------------------------------ quests

  private quest(q: Goal, run: Stats | null, done = false) {
    const have = done ? q.need : progress(q, this.h.save, run), e = el('div', 'quest' + (done ? ' done' : '')), a = el('span'), b = el('span', 'pay', done ? `+${q.pay}${I.light}` : `${q.pay}${I.light}`); a.textContent = pick(q.text);
    const bar = el('div', 'bar', '<i></i>'), i = bar.firstElementChild as HTMLElement; i.style.width = '0%'; requestAnimationFrame(() => requestAnimationFrame(() => { i.style.width = `${(have / q.need) * 100}%`; })); return add(e, a, b, bar);
  }
  private goals() { const l = active(this.h.save), box = el('div', 'body'); box.style.padding = '0'; box.style.overflow = 'visible'; for (const q of l) box.append(this.quest(q, null)); if (!l.length) { const p = el('p'); p.textContent = t('allDone'); box.append(p); } this.set('goals', this.panel('', t('goals'), this.purse(), box, this.backBtn())); }

  // ------------------------------------------------------------------ settings and help

  private settings() {
    const s = this.h.save.set, row = (k: Key, c: HTMLElement) => { const r = el('div', 'set'), l = el('span'); l.textContent = t(k); c.setAttribute('aria-label', t(k)); return add(r, l, c); };
    const range = (k: 'music' | 'sfx') => { const i = el('input'); i.type = 'range'; i.min = '0'; i.max = '100'; i.value = String(Math.round(s[k] * 100)); i.addEventListener('input', () => { s[k] = Number(i.value) / 100; s.mute = false; this.h.volumes(); }); i.addEventListener('change', () => { store(this.h.save); this.h.sound('ui'); }); return i; };
    const seg = <T extends string>(o: [T, string][], cur: T, fn: (v: T) => void) => { const g = el('div', 'seg'); g.setAttribute('role', 'group'); for (const [v, n] of o) { const b = btn(v === cur ? 'on' : '', n, () => { fn(v); store(this.h.save); this.h.sound('ui'); this.settings(); }); b.setAttribute('aria-pressed', String(v === cur)); g.append(b); } return g; };
    const full = canFull() ? btn('btn flat', t('full'), () => { if (document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen().catch(() => {}); }) : null;
    const q0 = this.q0 ?? (this.q0 = s.quality), changed = q0 !== s.quality; const note = el('p', 'note'); note.textContent = t('reloadNote');
    this.set('settings', this.panel('', t('settings'), full, row('music', range('music')), row('sfx', range('sfx')), row('shake', seg([['1', t('on')], ['0', t('off')]], s.shake ? '1' : '0', (v) => { s.shake = v === '1'; this.h.volumes(); })),
      row('quality', seg([['auto', t('auto')], ['low', t('low')], ['medium', t('medium')], ['high', t('high')]], s.quality, (v) => { s.quality = v; delete s.tuned; })), row('language', seg([['sv', 'Svenska'], ['en', 'English']], getLang(), (v) => { s.lang = v; setLang(v); this.h.relabel(); })),
      changed && this.from !== 'pause' ? add(el('div', 'headrow'), note, btn('btn', t('reload'), () => location.reload())) : changed ? note : null, this.backBtn()));
  }
  private q0: string | null = null;

  private help() {
    const g = el('div', 'keys'), line = (a: string, k: Key) => { const b = el('span'); b.textContent = t(k); add(g, el('span', '', a), b); };
    if (this.h.touch()) { const p = el('div', 'body'); p.style.padding = '0'; for (const k of ['hSteerT', 'hJumpT', 'hAirT', 'hBoostT', 'k8', 'hTroll'] as Key[]) { const q = el('p'); q.textContent = t(k); p.append(q); } this.set('help', this.panel('', t('how'), null, p, this.backBtn())); return; }
    line(kbd('A') + kbd('D') + kbd('←') + kbd('→'), 'k1'); line(kbd(t('space')), 'k2'); line(kbd('S') + kbd('↓'), 'k3'); line(kbd('W') + kbd('↑'), 'k4'); line(kbd(t('space')), 'k8'); line(kbd(t('shift')) + kbd('E'), 'k5'); line(kbd('C'), 'k6'); line(kbd('Esc'), 'k7'); line(kbd('R'), 'again');
    const n = el('p', 'note'); n.textContent = t('hTroll'); this.set('help', this.panel('', t('how'), null, g, n, this.backBtn()));
  }

  // ------------------------------------------------------------------ pause and results

  pause() { this.set('pause', this.panel('', t('paused'), null, this.main(btn('btn go', t('resume'), () => this.h.resume())), add(el('div', 'row'), btn('btn', t('how'), () => this.go('help')), btn('btn', t('settings'), () => this.go('settings'))), add(el('div', 'row'), btn('btn', t('again'), () => this.h.again()), btn('btn', t('quit'), () => this.h.quit())))); }

  results(r: Result, still = false) {
    this.last = r; const S = r.stats, big = el('div', 'big'), cap = el('p', 'note'), body: (HTMLElement | null)[] = []; cap.textContent = t((['c1', 'c2', 'c3', 'c4', 'c5'] as Key[])[S.score % 5]); if (still) big.textContent = num(S.score);
    const head = el('div', 'res'), h = el('h2'); h.textContent = t('caught'); add(head, h, cap, big); if (r.newBest || r.beatGhost) { const n = el('div', 'new'); n.textContent = t(r.newBest ? 'newBest' : 'beat'); head.append(n); } else if (r.best > 0) { const n = el('p', 'note'); n.textContent = `${t('best')} ${num(r.best)}`; head.append(n); }
    const f = el('div', 'facts'); for (const [v, k] of [[`${num(S.dist)} m`, 'distance'], [num(S.chain), 'bestCombo'], [`${Math.round(r.topSpeed * 3.6)} km/h`, 'topSpeed'], [`+${S.sparks}`, 'sparks']] as [string, Key][]) { const c = el('div'), b = el('b'), l = el('span'); b.textContent = v; l.textContent = t(k); f.append(add(c, b, l)); }
    body.push(head, f); for (const q of r.done) body.push(this.quest(q, null, true)); for (const q of active(this.h.save).slice(0, Math.max(1, 3 - r.done.length))) body.push(this.quest(q, S));
    const share = btn('btn', t('share'), () => this.share(r, share)), again = this.main(btn('btn go', t('again'), () => this.h.again()));
    const node = this.panel('side', '', null, ...body), foot = add(el('div', 'body'), again, add(el('div', 'row'), btn('btn', I.house + t('cabin'), () => { this.h.toTitle(); this.go('cabin'); }), btn('btn', t('menu'), () => this.h.toTitle()), share)); foot.className = 'foot'; node.classList.add('tall');
    node.querySelector('.panel')!.append(foot); this.set('results', node);
    if (!still) { const t0 = performance.now(), run = () => { const k = Math.min(1, (performance.now() - t0) / 900), e = 1 - Math.pow(1 - k, 3); big.textContent = num(S.score * e); if (k < 1) this.raf = requestAnimationFrame(run); }; run(); }
  }
  private share(r: Result, b: HTMLButtonElement) {
    const text = t(r.daily ? 'dailyLine' : 'freeLine', { date: today(), m: num(r.stats.dist), p: num(r.stats.score) }).replace(/\u2009/g, ' '); this.h.sound('ui');
    const fail = () => { const i = el('input', 'copybox'); i.value = text; i.readOnly = true; i.setAttribute('aria-label', t('copyFail')); b.replaceWith(i); i.focus(); i.select(); };
    try { navigator.clipboard.writeText(text).then(() => { b.textContent = t('copied'); }, fail); } catch { fail(); }
  }
}
