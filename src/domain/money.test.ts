import { describe, expect, it } from 'vitest';
import { assertCents, formatBRL, fromNumber, parseBRL } from './money';

describe('money', () => {
  it('converte texto e números em centavos', () => {
    expect(parseBRL('R$ 1.437,31')).toBe(143731);
    expect(parseBRL('-R$ 52,42')).toBe(-5242);
    expect(parseBRL('+R$ 23,50')).toBe(2350);
    expect(parseBRL('3.490,96')).toBe(349096);
    expect(fromNumber(62.8)).toBe(6280);
    expect(fromNumber(0.1 + 0.2)).toBe(30);
    expect(formatBRL(143731)).toBe('R$ 1.437,31');
    expect(() => parseBRL('abc')).toThrow();
    expect(() => assertCents(1.5)).toThrow();
  });
});
