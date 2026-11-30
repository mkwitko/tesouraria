import { expect, it } from 'vitest';
import { niceTicks } from './format';

it('niceTicks: marcas redondas de zero até cobrir o máximo', () => {
  expect(niceTicks(17_690_000)).toEqual([0, 5_000_000, 10_000_000, 15_000_000, 20_000_000]);
  expect(niceTicks(100)).toEqual([0, 25, 50, 75, 100]);
  expect(niceTicks(0)).toEqual([0]);
});
