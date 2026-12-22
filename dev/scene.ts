// Development only: renders the game at an exact moment, driven by the bot, for visual checks.
import { Bot } from '../src/sim/bot';
import { DT, Game } from '../src/sim/game';
import { View, type Shot } from '../src/render/view';

const canvas = document.getElementById('c') as HTMLCanvasElement;
const view = new View(canvas, 'medium');
view.resize(innerWidth, innerHeight, 1);
const api = {
  view, game: null as Game | null,
  load(seed: number) { const g = new Game(seed); api.game = g; view.start(g, 0); },
  /** Simulate to a distance without drawing, then draw `frames` frames. */
  go(d: number, frames = 30, shot: Shot = 'chase', dt = 1 / 30) {
    const g = api.game!, bot = new Bot(); let prev = { ...g.player.pos };
    while (g.player.d < d && !g.over) { prev = { ...g.player.pos }; g.step(bot.control(g)); g.events.length = 0; }
    if (view.shot !== shot) view.cut(shot);
    view.snap();
    for (let i = 0; i < frames; i++) {
      if (shot !== 'title') for (let k = 0; k < dt / DT; k++) { prev = { ...g.player.pos }; g.step(bot.control(g)); for (const e of g.events) view.handle(e); g.events.length = 0; }
      view.frame(dt, prev, 1);
    }
    return { d: g.player.d, mode: g.player.mode, gap: g.troll.gap, calls: view.ren.info.render.calls, tris: view.ren.info.render.triangles };
  },
};
(window as unknown as { api: typeof api }).api = api;
document.title = 'ready';
