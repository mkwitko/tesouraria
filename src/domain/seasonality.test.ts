import { describe, expect, it } from 'vitest';
import { byCalendarMonth, categoryVariation, heatmap, monthlyValues, yearOverYear, yoyPct } from './seasonality';
import { DEFAULT_HEALTH, type BalanceteLine, type MonthSummary } from './types';

const L = (code: string, kind: 'receita' | 'despesa', cents: number): BalanceteLine => ({ code, name: `Conta ${code}`, level: code.split('.').length, kind, cents });
const month = (m: string, rec: number, alim: number, energia = 1000, preliminary = false): MonthSummary => ({
  month: m, balancete: {
    month: m, openingCents: 0, accounts: [], totalAccountsCents: 0, resultCents: 0, ...(preliminary && { preliminary }),
    lines: [L('1.1.1.01', 'receita', rec), L('1.1.1.01.0001', 'receita', rec), L('1.1.1.02', 'receita', 500), L('1.1.1.02.0001', 'receita', 500), L('2.1.1.02', 'despesa', 500), L('2.1.1.02.0001', 'despesa', 500),
      L('2.1.1.03', 'despesa', alim + energia), L('2.1.1.03.0001', 'despesa', energia), L('2.1.1.03.0024', 'despesa', alim)],
    totalReceitasCents: rec + 500, totalDespesasCents: 500 + alim + energia,
  },
  receitasByCashbox: {}, despesasByCashbox: {}, receiptCount: 0, memberTotals: {}, check: { xlsxReceitasCents: 0, xlsxDespesasCents: 0, receitasMatch: true, despesasMatch: true }, importedAt: '', sourceHashes: {},
});
const S = DEFAULT_HEALTH, NOW = '2027-01';
// 2025-01..2026-06 com lacuna em 2025-03 e prévio em 2026-06; dezembro gasta o triplo em Alimentação
const ms = Array.from({ length: 18 }, (_, i) => {
  const m = `${2025 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
  return month(m, 10000 + i * 100, i % 12 === 11 ? 3000 : 1000, 1000, m === '2026-06');
}).filter(m => m.month !== '2025-03');

describe('sazonalidade', () => {
  it('valores próprios por mês fechado; repasse fora; prévio e não importado ausentes', () => {
    const d = monthlyValues(ms, S, 'despesa', NOW);
    expect(d.get('2025-12')).toBe(4000);
    expect(d.get('2025-01')).toBe(2000);
    expect(d.has('2025-03')).toBe(false);
    expect(d.has('2026-06')).toBe(false);
    expect(monthlyValues(ms, S, 'receita', NOW).get('2025-01')).toBe(10000);
    expect(monthlyValues(ms, S, '2.1.1.03.0024', NOW).get('2025-12')).toBe(3000);
  });
  it('mês em andamento fica fora, mesmo importado como final', () => {
    const v = monthlyValues(ms, S, 'despesa', '2026-05');
    expect(v.has('2026-05')).toBe(false);
    expect(v.has('2026-04')).toBe(true);
  });
  it('mapa de calor ano × mês com nulo para não importado', () => {
    const h = heatmap(monthlyValues(ms, S, 'despesa', NOW));
    expect(h.map(r => r.year)).toEqual([2025, 2026]);
    expect(h[0].cells[2]).toBeNull();
    expect(h[0].cells[11]).toBe(4000);
    expect(h[1].cells[6]).toBeNull();
  });
  it('média por mês do ano com mínimo e máximo; meses sem dado ficam com n = 0', () => {
    const r = byCalendarMonth(monthlyValues(ms, S, 'receita', NOW));
    expect(r[0]).toEqual({ mm: 1, avg: 10600, min: 10000, max: 11200, n: 2 });
    expect(r[2]).toMatchObject({ mm: 3, avg: 11400, n: 1 }); // mar/25 não importado: só mar/26
    expect(byCalendarMonth(new Map([['2025-01', 100]]))[1]).toEqual({ mm: 2, avg: null, min: null, max: null, n: 0 });
    expect(r[11].n).toBe(1);
  });
  it('ano contra ano nos meses comuns aos dois anos', () => {
    const y = yearOverYear(monthlyValues(ms, S, 'receita', NOW))!;
    // 2026: jan, fev, mar, abr, mai fechados; 2025 não tem mar → comuns jan, fev, abr, mai
    expect(y).toMatchObject({ year: 2026, prevYear: 2025, months: [1, 2, 4, 5] });
    expect(y.cents).toBe(11200 + 11300 + 11500 + 11600);
    expect(y.prevCents).toBe(10000 + 10100 + 10300 + 10400);
    expect(yoyPct(monthlyValues(ms, S, 'receita', NOW), '2026-01')).toBeCloseTo(12);
    expect(yoyPct(monthlyValues(ms, S, 'receita', NOW), '2026-03')).toBeNull();
  });
  it('categorias com maior variação entre meses do ano', () => {
    const v = categoryVariation(ms, S, 'despesa', 5, NOW);
    expect(v[0]).toMatchObject({ code: '2.1.1.03.0024', highMm: 12, highCents: 3000, lowCents: 1000, amplitudeCents: 2000 });
    expect(v.find(x => x.code === '2.1.1.02.0001')).toBeUndefined(); // repasse fora
  });
});
