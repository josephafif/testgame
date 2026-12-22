import type { BiomeId } from '../world/biomes';
import type { Gate, Obj, Rail, Spark } from '../world/course';

/** One finished trick, as numbers; the UI turns it into words. */
export interface Trick { flips: number; spins: number; grab: number; perfect: boolean; points: number; air: number }

export type LandQuality = 'perfect' | 'ok' | 'sketchy';

export type GameEvent =
  | { t: 'jump'; power: number }
  | { t: 'takeoff'; speed: number }
  | { t: 'land'; q: LandQuality; impact: number; air: number }
  | { t: 'trick'; trick: Trick }
  | { t: 'crash'; why: 'tree' | 'rock' | 'fall' | 'house' | 'boulder' }
  | { t: 'stumble'; obj?: Obj }
  | { t: 'burst' }
  | { t: 'spark'; spark: Spark; streak: number }
  | { t: 'near'; obj: Obj; side: number }
  | { t: 'smash'; obj: Obj }
  | { t: 'grind'; rail: Rail }
  | { t: 'grindEnd'; rail: Rail; metres: number; points: number }
  | { t: 'gate'; gate: Gate; clean: boolean }
  | { t: 'boost'; on: boolean }
  | { t: 'empty' }
  | { t: 'bank'; points: number; mult: number; pot: number }
  | { t: 'lostpot'; pot: number }
  | { t: 'biome'; id: BiomeId; index: number }
  | { t: 'throw'; obj: Obj; x: number; z: number; eta: number }
  | { t: 'boulderLand'; obj: Obj }
  | { t: 'danger'; on: boolean }
  | { t: 'chasmFail' }
  | { t: 'record' }
  | { t: 'caught' };
