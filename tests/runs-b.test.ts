import { it } from 'vitest';
import { checkMountains } from './ski';

it('mountains 5, 6, 7, 8 can be skied', () => checkMountains([5, 6, 7, 8]), 60_000);
