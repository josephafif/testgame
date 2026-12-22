import { it } from 'vitest';
import { checkMountains } from './ski';

it('mountains 9, 10, 11, 12 can be skied', () => checkMountains([9, 10, 11, 12]), 60_000);
