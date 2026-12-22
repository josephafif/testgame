import { describe, expect, it } from 'vitest';
import * as G from '../src/render/geo';

const all: Record<string, () => { getAttribute(n: string): { array: ArrayLike<number> } }> = {
  spruce0: () => G.spruce(11, 0), spruce1: () => G.spruce(11, 1), spruce2: () => G.spruce(11, 2), pine0: () => G.pine(4, 0), pine1: () => G.pine(4, 1), pine2: () => G.pine(4, 2),
  birch0: () => G.birch(3, 0), birch1: () => G.birch(3, 1), birch2: () => G.birch(3, 2), mushroom1: () => G.mushroom(1), snag: () => G.snag(6), rock: () => G.rock(1), icicle: G.icicle, arch: G.arch, cairn: G.cairn,
  rune: G.rune, cabin: () => G.cabin(), woodpile: G.woodpile, lantern: G.lanternPost, torch: G.torch, snowman: G.snowman, mushroom: G.mushroom, flag: G.flag, deer: G.deer, boulder: G.boulder,
};
describe('models', () => {
  for (const [name, make] of Object.entries(all)) it(`${name} is clean geometry`, () => {
    const g = make();
    for (const a of ['position', 'normal', 'color', 'aX']) expect(Array.from(g.getAttribute(a).array).every(Number.isFinite), a).toBe(true);
  });
});
