import { describe, expect, it } from 'vitest';
import * as G from '../src/render/geo';

const all: Record<string, () => { getAttribute(n: string): { array: ArrayLike<number> } }> = {
  spruceNear: () => G.spruce(11, true), spruceFar: () => G.spruce(11, false), pineNear: () => G.pine(4, true), pineFar: () => G.pine(4, false),
  birchNear: () => G.birch(3, true), birchFar: () => G.birch(3, false), snag: () => G.snag(6), rock: () => G.rock(1), icicle: G.icicle, arch: G.arch, cairn: G.cairn,
  rune: G.rune, cabin: () => G.cabin(), woodpile: G.woodpile, lantern: G.lanternPost, torch: G.torch, snowman: G.snowman, mushroom: G.mushroom, flag: G.flag, deer: G.deer, boulder: G.boulder,
};
describe('models', () => {
  for (const [name, make] of Object.entries(all)) it(`${name} is clean geometry`, () => {
    const g = make();
    for (const a of ['position', 'normal', 'color', 'aX']) expect(Array.from(g.getAttribute(a).array).every(Number.isFinite), a).toBe(true);
  });
});
