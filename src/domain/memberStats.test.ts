import { expect, it } from 'vitest';
import { canonicalSlug, contributorsCount, memberStats } from './memberStats';
import type { Receipt } from './types';

const item = (memberSlug: string, category: string, cents: number) => ({ beneficiary: memberSlug, memberSlug, description: 'x', category, complement: '', cents });
const rec = (number: string, date: string, ...items: ReturnType<typeof item>[]): Receipt => ({
  number, date, month: date.slice(0, 7), payer: 'Pagador', totalCents: items.reduce((s, i) => s + i.cents, 0), items, memberSlugs: [...new Set(items.map(i => i.memberSlug))],
});
const months = ['2026-01', '2026-02', '2026-03'];

it('soma por mês e categoria, lista meses sem contribuição e última data', () => {
  const s = memberStats([
    rec('1', '2026-01-05', item('ana', 'Mensalidade', 5000)),
    rec('2', '2026-03-10', item('ana', 'Mensalidade', 5000), item('ana', 'Bazar', 1234)),
  ], 'ana', months);
  expect(s.totalCents).toBe(11234);
  expect(s.byMonth).toEqual({ '2026-01': 5000, '2026-02': 0, '2026-03': 6234 });
  expect(s.byCategory).toEqual({ Mensalidade: 10000, Bazar: 1234 });
  expect(s.monthsWithout).toEqual(['2026-02']);
  expect(s.lastDate).toBe('2026-03-10');
});

it('ignora itens de outros beneficiários do mesmo recibo', () => {
  const s = memberStats([rec('1', '2026-02-01', item('ana', 'Mensalidade', 5000), item('bia', 'Mensalidade', 7000))], 'ana', months);
  expect(s.totalCents).toBe(5000);
  expect(s.byCategory).toEqual({ Mensalidade: 5000 });
});

it('sem contribuições: tudo vazio, todos os meses sem, lastDate nulo; ignora meses fora da janela', () => {
  const s = memberStats([rec('1', '2025-12-01', item('ana', 'Mensalidade', 100))], 'ana', months);
  expect(s).toEqual({ totalCents: 0, byMonth: { '2026-01': 0, '2026-02': 0, '2026-03': 0 }, byCategory: {}, monthsWithout: months, lastDate: null });
});

it('resolve alias em cadeia e protege contra ciclo', () => {
  expect(canonicalSlug('a', { a: 'b', b: 'c' })).toBe('c');
  expect(canonicalSlug('a', { a: 'b', b: 'a' })).toBe('a');
  expect(canonicalSlug('x', {})).toBe('x');
});

it('contributorsCount conta sócios distintos após resolver aliases e ignora totais zerados', () => {
  expect(contributorsCount({ a: 10, 'a-b': 5, c: 0, d: 7 }, { 'a-b': 'a' })).toBe(2);
});
