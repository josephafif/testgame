import { it } from 'vitest';
import { checkMountains } from './ski';

it('mountains 1, 2, 3, 4 can be skied', () => checkMountains([1, 2, 3, 4]), 60_000);
