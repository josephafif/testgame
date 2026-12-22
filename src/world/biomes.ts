export type BiomeId = 'fell' | 'forest' | 'river' | 'village' | 'trollwood' | 'ravine';

export interface BiomeDef {
  id: BiomeId;
  /** Metres of slope before the next biome takes over. */
  length: number;
  grade: number;
  /** Amplitude (as slope) and wavelength of the natural rollers. */
  roll: number; rollLen: number;
  halfW: number;
  /** Steepness of the valley sides, and the height where they level out. */
  wall: number; cap: number;
  /** Undulation of the piste surface. */
  und: number;
  ice: number;
  meander: number;
  /** Trees per m² beside the piste, and rocks per m². */
  trees: number; rocks: number;
}

export const BIOMES: Record<BiomeId, BiomeDef> = {
  fell:      { id: 'fell',      length: 620, grade: 0.36, roll: 0.15, rollLen: 86, halfW: 27, wall: 0.42, cap: 30, und: 1.0, ice: 0.0, meander: 0.8, trees: 0.0006, rocks: 0.0022 },
  forest:    { id: 'forest',    length: 900, grade: 0.35, roll: 0.13, rollLen: 74, halfW: 19, wall: 0.5,  cap: 38, und: 0.9, ice: 0.0, meander: 1.0, trees: 0.030,  rocks: 0.0014 },
  river:     { id: 'river',     length: 620, grade: 0.33, roll: 0.08, rollLen: 66, halfW: 12, wall: 0.95, cap: 26, und: 0.25, ice: 1.0, meander: 1.35, trees: 0.012, rocks: 0.0040 },
  village:   { id: 'village',   length: 820, grade: 0.34, roll: 0.12, rollLen: 80, halfW: 24, wall: 0.38, cap: 30, und: 0.7, ice: 0.0, meander: 0.8, trees: 0.010,  rocks: 0.0006 },
  trollwood: { id: 'trollwood', length: 900, grade: 0.36, roll: 0.15, rollLen: 70, halfW: 17, wall: 0.55, cap: 40, und: 1.0, ice: 0.0, meander: 1.2, trees: 0.028,  rocks: 0.0030 },
  ravine:    { id: 'ravine',    length: 760, grade: 0.37, roll: 0.12, rollLen: 78, halfW: 13, wall: 2.6,  cap: 44, und: 0.6, ice: 0.3, meander: 1.15, trees: 0.003, rocks: 0.0030 },
};

/** The first descent is a guided tour of the whole mountain; afterwards the order is shuffled. */
export const FIRST_DESCENT: BiomeId[] = ['fell', 'forest', 'river', 'village', 'trollwood', 'ravine'];
