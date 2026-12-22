import './ui/style.css';
import { Sound } from './audio/sound';
import { active, progress, statsOf } from './core/goals';
import { BIOME_NAMES, num, pick, setLang, t, type Key } from './core/i18n';
import { Input, type Action } from './core/input';
import { clamp } from './core/math';
import { hashString } from './core/rng';
import { load, store, today } from './core/save';
import type { Quality } from './render/view';
import { View } from './render/view';
import type { GameEvent } from './sim/events';
import { DT, Game } from './sim/game';
import { GhostRecorder } from './sim/ghost';
import type { Controls } from './sim/player';
import { Hud, trickName } from './ui/hud';
import { kbd, Menus, type Result } from './ui/menus';

type State = 'title' | 'run' | 'paused' | 'caught' | 'results';
const $ = (id: string) => document.getElementById(id)!;
const IDLE: Controls = { x: 0, y: 0, jump: false, boost: false };
/** The first mountain anyone meets is always the same friendly one. */
const FIRST_SEED = 7;

/** What this machine can draw at a good pace. A guess; the frame clock corrects it. */
function guessQuality(): Quality {
  const g = document.createElement('canvas').getContext('webgl2'); if (!g) throw new Error('webgl2');
  const x = g.getExtension('WEBGL_debug_renderer_info'), name = String(x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : ''); g.getExtension('WEBGL_lose_context')?.loseContext();
  if (/swiftshader|llvmpipe|software|basic render/i.test(name)) return 'low';
  if (matchMedia('(pointer: coarse)').matches) return 'medium';
  return /intel|uhd|iris|mali|adreno|powervr/i.test(name) ? 'medium' : 'high';
}

class App {
  state: State = 'title'; game!: Game; readonly save = load(); readonly view: View; readonly hud: Hud; readonly menus: Menus; readonly input: Input; sound: Sound | null = null;
  private acc = 0; private last = 0; private prev = { x: 0, y: 0, z: 0 }; private slow = 1; private slowT = 0; private daily = false; private ghost = new GhostRecorder(); private after = 0; private result: Result | null = null; private dirty = true; private feelT = 0; private startBest = 0;
  private frames = 0; private spent = 0; private slowRuns = 0; private hintT = 0; private hintNow: Key | null = null; private steerT = 0; private paid = false;
  /** Tests drive the game through this instead of the keyboard. */
  pilot: ((g: Game) => Controls) | null = null;

  constructor(canvas: HTMLCanvasElement) {
    const s = this.save.set; setLang(s.lang); const auto = s.quality === 'auto';
    this.view = new View(canvas, auto ? s.tuned ?? guessQuality() : (s.quality as Quality)); this.view.shakeOn = s.shake;
    const ui = $('ui'); this.hud = new Hud(ui, () => this.action('pause')); this.input = new Input($('touch'), this.hud.candle);
    const held = (on: boolean) => () => { this.holdLook = on; }; this.hud.look.style.pointerEvents = 'auto'; this.hud.look.style.touchAction = 'none'; this.hud.look.addEventListener('pointerdown', held(true)); for (const e of ['pointerup', 'pointercancel']) addEventListener(e, held(false));
    this.menus = new Menus(ui, {
      save: this.save, touch: () => this.input.touch, play: (d) => this.play(d, true), resume: () => this.resume(), quit: () => { this.finish(); this.toTitle(); }, again: () => { this.finish(); this.play(this.daily, false); }, toTitle: () => this.toTitle(),
      wear: (h, k) => this.view.wear(h, k), cabin: (on) => { this.view.cabin = on ? 1 : 0; this.frame2(); }, volumes: () => this.volumes(), sound: (k) => { const q = this.sound; if (q) { if (k === 'buy') q.buy(); else q.ui(k === 'ui'); } }, toggleMute: () => this.action('mute'), relabel: () => { this.hud.touch(this.input.touch); this.dirty = true; },
    });
    this.input.onAction = (a) => this.action(a); this.input.onTouchMode = () => { this.hud.touch(this.input.touch); this.hintNow = null; }; this.input.onStick = (q) => this.hud.thumb(this.state === 'run' ? q : null); this.hud.touch(this.input.touch);
    this.view.onSlam = (k) => this.sound?.slam(k); this.view.wear(this.save.hat, this.save.skis);
    const wake = () => this.unlock(); for (const e of ['pointerdown', 'pointerup', 'keydown', 'touchend']) addEventListener(e, wake, { passive: true });
    addEventListener('resize', () => this.resize()); document.addEventListener('visibilitychange', () => { if (document.hidden) { if (this.state === 'run') this.pause(); void (this.sound?.ctx as AudioContext | undefined)?.suspend(); } else { this.last = 0; void (this.sound?.ctx as AudioContext | undefined)?.resume(); } });
    addEventListener('blur', () => { if (this.state === 'run' && !this.pilot) this.pause(); });
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (this.state === 'run') this.finish(); location.reload(); });
    this.resize(); this.toTitle(true);
  }
  private holdLook = false;

  // -------------------------------------------------------------- plumbing

  private resize() { this.view.resize(innerWidth, innerHeight, devicePixelRatio || 1); this.dirty = true; this.frame2(); }
  /** Slide the picture away from whatever panel is open. */
  private frame2() {
    const a = innerWidth / innerHeight, o = this.menus?.open, side = this.state === 'title' || this.state === 'results', f = this.view.focus; f.x = f.y = 0;
    if (a > 1) { if (side) f.x = this.view.cabin ? -clamp(270 / innerWidth, 0.1, 0.33) : this.state === 'title' ? -0.06 : -clamp(290 / innerWidth, 0.1, 0.24); } else if (this.view.cabin) f.y = -0.25; else if (this.state === 'title') f.y = -0.055; else if (this.state === 'results' && o) f.y = -0.3;
  }
  private unlock() {
    if (!this.sound) { const C = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext; if (!C) return; try { this.sound = new Sound(new C({ latencyHint: 'interactive' })); this.sound.music.start(); this.volumes(); } catch { return; } }
    const c = this.sound.ctx as AudioContext; if (c.state !== 'running' && !document.hidden) void c.resume();
  }
  private volumes() { const s = this.save.set; this.sound?.setVolumes(s.mute ? 0 : s.sfx, s.mute ? 0 : s.music); this.view.shakeOn = s.shake; }

  private action(a: Action) {
    if (a === 'mute') { this.save.set.mute = !this.save.set.mute; store(this.save); this.volumes(); return; }
    if (a === 'pause') { if (this.state === 'run') this.pause(); else this.menus.back(); return; }
    if (a === 'restart') { if (this.state === 'run' || this.state === 'results' || this.state === 'caught') { this.finish(); this.play(this.daily, false); } return; }
    if (this.state === 'caught') { if (this.after > 0.5) this.showResults(); } else if (this.state !== 'run') { if (this.state === 'results' && this.after < 0.45) return; this.menus.confirm(); }
  }

  // ----------------------------------------------------------------- states

  toTitle(first = false) {
    const seed = this.save.runs ? (Math.random() * 2 ** 31) | 0 : FIRST_SEED; this.load(seed, false); this.view.cabin = 0; this.state = 'title'; this.frame2(); this.view.jumpTo('title'); this.view.troll.awake = 0; if (!first) this.view.fade = 0.8;
    this.input.enabled = false; this.hud.show(false); this.menus.title();
  }
  private load(seed: number, daily: boolean) {
    const s = this.save; this.daily = daily; if (daily && s.daily.date !== today()) s.daily = { date: today(), score: 0, dist: 0, ghost: [] };
    const best = daily ? s.daily.dist : s.bestDist; this.startBest = daily ? s.daily.score : s.bestScore; this.game = new Game(seed, best, s.runs < 3); this.view.start(this.game, best, daily ? s.daily.ghost : undefined); this.prev = { ...this.game.player.pos }; this.ghost = new GhostRecorder(); this.acc = 0; this.paid = false; this.result = null; this.slow = 1; this.slowT = 0;
  }
  private play(daily: boolean, intro: boolean) {
    if (daily) this.load(hashString('trollskred ' + today()), true); else if (!intro || this.daily) this.load((Math.random() * 2 ** 31) | 0, false);
    this.view.cabin = 0; this.menus.close(); this.state = 'run'; this.frame2(); this.hud.reset(); this.hud.show(!intro); this.input.enabled = true; this.input.reset(); this.hintT = 0; this.hintNow = null; this.steerT = 0; this.after = 0;
    if (intro) { this.view.cut('intro'); this.sound?.roar(0.75, 1.5); this.view.roarNow(1.1); } else { this.view.jumpTo('chase'); this.view.snap(); this.view.fade = 0.7; this.view.troll.awake = 1; }
    if (daily) this.hud.call(t('daily'), today(), 'minor');
  }
  private pause() { if (this.state !== 'run') return; this.state = 'paused'; this.input.enabled = false; this.input.reset(); this.hud.thumb(null); this.hud.show(false); this.menus.pause(); this.sound?.ui(false); this.dirty = true; }
  private resume() { if (this.state !== 'paused') return; this.menus.close(); this.state = 'run'; this.input.enabled = true; this.input.reset(); this.hud.show(true); this.last = 0; this.slow = 0.35; this.slowT = 0.5; this.sound?.ui(); }

  /** Settle accounts for a run: light, quests, records. Safe to call twice. */
  private finish() {
    const g = this.game, s = this.save; if (this.paid || g.time < 1 || this.state === 'title') return; this.paid = true;
    const st = statsOf(g), was = active(s), done = was.filter((q) => progress(q, s, st) >= q.need), pay = done.reduce((a, q) => a + q.pay, 0);
    for (const k of ['sparks', 'flips', 'dist'] as const) s.totals[k] = (s.totals[k] ?? 0) + st[k]; s.goals.done.push(...done.map((q) => q.id)); s.sparks += st.sparks + pay; s.runs++;
    const best = this.startBest, newBest = st.score > best && best > 0; let beatGhost = false; s.bestScore = Math.max(s.bestScore, st.score); s.bestDist = Math.max(s.bestDist, st.dist);
    if (this.daily) { const d = s.daily; beatGhost = d.dist > 0 && st.dist > d.dist; d.score = Math.max(d.score, st.score); if (st.dist > d.dist) { d.dist = st.dist; d.ghost = this.ghost.data; } }
    store(s); this.result = { daily: this.daily, stats: st, topSpeed: g.player.topSpeed, newBest, beatGhost, done, pay, best };
  }
  private showResults() { if (this.state !== 'caught' || !this.result) return; this.state = 'results'; this.after = 0; this.menus.results(this.result); this.frame2(); if (this.result.newBest || this.result.beatGhost) this.sound?.record(); else if (this.result.done.length) this.sound?.goal(); }

  // ----------------------------------------------------------------- events

  private hold(k: number, s: number) { this.slow = k; this.slowT = s; }
  private on(e: GameEvent) {
    const g = this.game, p = g.player, S = this.sound, H = this.hud; this.view.handle(e);
    switch (e.t) {
      case 'jump': S?.jump(e.power); this.learn('hJump'); break;
      case 'land': S?.land(e.impact, e.q === 'perfect' && e.air > 0.9); break;
      case 'trick': { if (!e.trick.points) break; const m = g.score.mult; S?.trick(e.trick.points, m); H.call(trickName(e.trick), `${e.trick.perfect ? t('perfect') + ' ' : ''}+${num(e.trick.points)}`, e.trick.points > 420 ? 'gold' : ''); if (e.trick.points > 420) this.hold(0.45, 0.16); if (e.trick.flips || e.trick.spins) this.learn('hAir'); break; }
      case 'crash': S?.crash(e.why === 'fall'); this.hold(0.22, 0.2); break;
      case 'stumble': S?.stumble(); break;
      case 'burst': S?.pop(); break;
      case 'spark': S?.spark(e.streak, !!e.spark.big); break;
      case 'near': S?.near(e.side); H.call(t('near'), '', 'minor'); break;
      case 'smash': S?.smash(); H.call(t('smash'), '', 'minor'); break;
      case 'grind': S?.grind(); break;
      case 'grindEnd': if (e.points) { S?.trick(e.points, g.score.mult); H.call(t(e.rail.kind === 'log' ? 'log' : 'fence'), `${Math.round(e.metres)} m +${num(e.points)}`, 'minor'); } break;
      case 'gate': if (!e.clean) { this.gates = 0; break; } this.gates = e.gate.chain === 1 ? 1 : this.gates + 1; { const full = e.gate.last && this.gates === e.gate.chain; S?.gate(this.gates, full); if (full) H.call(t('gates'), '', 'gold minor'); } break;
      case 'boost': S?.boost(e.on); if (e.on) this.learn('hBoost'); break;
      case 'bank': S?.bank(e.points); if (e.mult > 1) H.call(`+${num(e.points)}`, '', e.points > 3000 ? 'gold minor' : 'minor'); break;
      case 'lostpot': S?.lost(); H.call(t('chained'), `−${num(e.pot)}`, 'bad minor'); break;
      case 'biome': if (g.time > 1) { S?.biome(); H.call(pick(BIOME_NAMES[e.id]), `${num(Math.floor(p.d / 10) * 10)} m`, 'minor'); } break;
      case 'throw': S?.roar(0.5, 0.8); S?.whistle(); break;
      case 'boulderLand': S?.boulder(clamp(1 - Math.hypot(e.obj.x - p.pos.x, e.obj.z - p.pos.z) / 90, 0.12, 1)); break;
      case 'danger': if (e.on && g.time > 4) S?.roar(0.7, 1.2); break;
      case 'record': S?.record(); H.call(t('record'), `${num(g.bestDistance)} m`, 'gold'); break;
      case 'caught': this.state = 'caught'; this.after = 0; this.finish(); this.input.enabled = false; H.hint(null); H.thumb(null); H.show(false); S?.caught(); this.view.cut('caught'); this.view.roarNow(2); this.hold(0.4, 0.5); break;
    }
  }
  private gates = 0;

  // -------------------------------------------------------------- first runs

  private known(k: Key) { return this.save.hints.includes(k); }
  private learn(k: Key) { if (this.known(k)) return; this.save.hints.push(k); store(this.save); if (this.hintNow === k) { this.hintNow = null; this.hintT = 0.4; this.hud.hint(null); } }
  private teach(dt: number, c: Controls) {
    const g = this.game, p = g.player; if (Math.abs(c.x) > 0.3) { this.steerT += dt; if (this.steerT > 0.7) this.learn('hSteer'); }
    this.hintT -= dt; if (this.hintNow && this.hintT <= 0) { if (this.hintNow === 'hTroll') this.learn('hTroll'); this.hintNow = null; this.hud.hint(null); this.hintT = 1.2; }
    if (this.hintNow || this.hintT > 0 || g.time < 1.4 || g.over) return;
    let k: Key | null = null;
    if (!this.known('hSteer')) k = 'hSteer'; else if (!this.known('hJump')) k = 'hJump'; else if (!this.known('hAir')) k = p.mode === 'air' || g.time > 14 ? 'hAir' : null; else if (!this.known('hBoost')) k = g.glow > 30 ? 'hBoost' : null; else if (!this.known('hTroll')) k = g.troll.danger ? 'hTroll' : null; else if (!this.known('hLook')) k = g.troll.gap < 80 ? 'hLook' : null;
    if (!k) return; const touch = this.input.touch, tk = (k === 'hTroll' ? k : touch ? k + 'T' : k) as Key;
    this.hintNow = k; this.hintT = k === 'hTroll' ? 4 : 7; this.hud.hint(t(tk, { l: kbd('A'), r: kbd('D'), sp: kbd(t('space')), d: kbd('S'), sh: kbd(t('shift')), c: kbd('C') }));
  }

  // ------------------------------------------------------------------- loop

  private step() {
    const g = this.game, c = this.pilot ? this.pilot(g) : this.input.read(), p = g.player.pos; this.prev.x = p.x; this.prev.y = p.y; this.prev.z = p.z; g.step(c);
    if (this.daily) this.ghost.sample(g.time, g.player); const ev = g.events; g.events = []; for (const e of ev) this.on(e); return c;
  }
  tick(now: number) {
    const raw = this.last ? (now - this.last) / 1000 : 1 / 60; this.last = now; const real = Math.min(raw, 0.05); this.after += Math.min(raw, 0.25);
    if (this.state === 'paused') { this.input.read(); if (this.dirty) { this.view.frame(0, this.prev, 1); this.dirty = false; } this.feel(real); return; }
    this.slowT -= real; if (this.slowT <= 0) this.slow += (1 - this.slow) * Math.min(1, real * 9); const dt = real * this.slow;
    if (this.state === 'run') {
      this.acc += dt; let c = IDLE; while (this.acc >= DT && this.state === 'run') { this.acc -= DT; c = this.step(); }
      if (this.state === 'run') { this.view.lookBack = this.input.lookBack || this.holdLook; if (this.view.lookBack) this.learn('hLook');
        this.hud.show(this.view.shot === 'chase'); this.hud.update(this.game, real); this.teach(real, c); }
    } else { this.input.read(); if (this.state === 'caught' && this.after > 2) this.showResults(); }
    this.view.frame(dt, this.prev, this.state === 'run' ? this.acc / DT : 1); this.feel(real); this.pace(raw);
  }
  private feel(dt: number) {
    this.feelT -= dt; const S = this.sound; if (!S || this.feelT > 0) return; this.feelT = 0.03; const g = this.game, p = g.player, run = this.state === 'run', title = this.state === 'title' || this.state === 'results';
    S.update({ speed: run ? p.speed : 0, slip: p.slip, mode: run ? p.mode : 'caught', ice: p.ice, boost: run && p.boosting, gap: run ? g.troll.gap : 999, heat: run ? g.troll.heat : 0, drive: clamp((p.speed - 14) / 26) * 0.7 + clamp((g.score.mult - 1) / 6) * 0.4, title, paused: this.state === 'paused' });
  }
  /** Watch the clock; trade pixels for pace when a device cannot keep up. */
  private pace(raw: number) {
    if (raw > 0.25 || document.hidden) return; this.frames++; this.spent += raw; if (this.spent < 1.2 || this.frames < 12) return; const ms = (this.spent / this.frames) * 1000; this.frames = 0; this.spent = 0;
    if (ms < 21) { this.slowRuns = 0; return; } if (++this.slowRuns < 2) return; this.slowRuns = 0; const k = this.view.scale;
    if (k > 0.62) this.view.setScale(Math.max(0.6, k * (ms > 32 ? 0.72 : 0.85)), innerWidth, innerHeight, devicePixelRatio || 1);
    else if (ms > 26 && this.save.set.quality === 'auto' && this.view.quality !== 'low') { this.save.set.tuned = this.view.quality === 'high' ? 'medium' : 'low'; store(this.save); }
  }
}

function boot() {
  const save = load(); setLang(save.set.lang); $('bootmsg').textContent = t('waking');
  // Give the browser one frame to show the waiting eye before the heavy sculpting begins.
  requestAnimationFrame(() => setTimeout(() => {
    try {
      const app = new App($('view') as HTMLCanvasElement); (window as unknown as { trollskred: App }).trollskred = app;
      const loop = (n: number) => { app.tick(n); requestAnimationFrame(loop); }; requestAnimationFrame((n) => { loop(n); $('boot').classList.add('gone'); setTimeout(() => $('boot').remove(), 800); });
    } catch (e) { console.error(e); $('bootmsg').textContent = t('noGl'); }
  }, 30));
}
boot();

