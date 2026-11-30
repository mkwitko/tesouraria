import { expect, it } from 'vitest';
import { deltaText, deltaTone, niceTicks } from './format';

it('niceTicks: marcas redondas de zero até cobrir o máximo', () => {
  expect(niceTicks(17_690_000)).toEqual([0, 5_000_000, 10_000_000, 15_000_000, 20_000_000]);
  expect(niceTicks(100)).toEqual([0, 25, 50, 75, 100]);
  expect(niceTicks(0)).toEqual([0]);
});

it('deltaTone: receita subir é bom; despesa subir é ruim; zero sem cor', () => {
  expect(deltaTone('receita', 100)).toBe('ok');
  expect(deltaTone('receita', -100)).toBe('bad');
  expect(deltaTone('despesa', 100)).toBe('bad');
  expect(deltaTone('despesa', -100)).toBe('ok');
  expect(deltaTone('despesa', 0)).toBeNull();
});

it('deltaText: em reais com base perto de zero ou variação acima de 100%, senão em %', () => {
  expect(deltaText(110_000, 100_000)).toEqual({ up: true, text: '+10%' });
  expect(deltaText(50_000, 30_000)).toEqual({ up: true, text: '+R$ 200,00' }); // base < R$ 1.000
  expect(deltaText(500_000, 200_000)).toEqual({ up: true, text: '+R$ 3.000,00' }); // +150%
  expect(deltaText(90_000, 100_000)).toEqual({ up: false, text: '−10%' });
  expect(deltaText(0, 0)).toBeNull();
});
