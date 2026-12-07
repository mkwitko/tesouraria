import { describe, expect, it } from 'vitest';
import { DEFAULT_AREAS } from './areas';
import { areaMonthly, monthVsBudget, swingSentence, swings, yearByArea } from './history';
import type { BalanceteLine, MonthSummary } from './types';

const L = (code: string, kind: 'receita' | 'despesa', cents: number): BalanceteLine => ({ code, name: code, level: code.split('.').length, kind, cents });
const M = (month: string, alim: number, preliminary = false): MonthSummary => ({
  month, balancete: { month, openingCents: 0, lines: [L('2.1.1.03', 'despesa', alim), L('2.1.1.03.0024', 'despesa', alim), L('1.1.1.01', 'receita', 1000), L('1.1.1.01.0001', 'receita', 1000)], totalReceitasCents: 1000, totalDespesasCents: alim, resultCents: 0, accounts: [], totalAccountsCents: 0, ...(preliminary && { preliminary }) },
  receitasByCashbox: {}, despesasByCashbox: {}, receiptCount: 0, memberTotals: {}, check: { xlsxReceitasCents: 0, xlsxDespesasCents: 0, receitasMatch: true, despesasMatch: true }, importedAt: '', sourceHashes: {},
});
const year = Array.from({ length: 12 }, (_, i) => M(`2026-${String(i + 1).padStart(2, '0')}`, i === 11 ? 200 : i === 1 ? 50 : 100));

describe('histórico', () => {
  it('área por mês, sem mês prévio nem o corrente', () => {
    const v = areaMonthly([...year, M('2027-01', 999, true)], DEFAULT_AREAS, 'alimentacao', '2027-02');
    expect(v.size).toBe(12);
    expect(v.get('2026-12')).toBe(200);
  });
  it('total por ano e área', () => {
    const [r] = yearByArea(year, DEFAULT_AREAS, '2027-01');
    expect(r).toMatchObject({ year: 2026, months: 12 });
    expect(r.byArea.alimentacao).toBe(1250);
    expect(r.byArea.mensalidades).toBe(12000);
  });
  it('meses fortes e fracos: % contra a média e frase', () => {
    const s = swings(areaMonthly(year, DEFAULT_AREAS, 'alimentacao', '2027-01'));
    expect(s[11].pct).toBe(92); // 200 / (1250/12) − 1
    expect(s[1].pct).toBe(-52);
    expect(swingSentence('Alimentação', s)).toBe('Alimentação: mais alto em dez (+92%); mais baixo em fev (−52%).');
  });
  it('pouco histórico ou tudo igual', () => {
    expect(swingSentence('Saídas', swings(new Map([['2026-01', 1]])))).toBe('Saídas: ainda há poucos meses para comparar.');
    expect(swingSentence('Entradas', swings(areaMonthly(year, DEFAULT_AREAS, 'mensalidades', '2027-01')))).toBe('Entradas: quase iguais o ano todo.');
  });
});

describe('orçado × realizado do mês', () => {
  it('saídas por área com o orçado do mês; sem orçamento, orçado nulo', () => {
    const r = monthVsBudget(year[11], DEFAULT_AREAS, { alimentacao: Array(12).fill(150) });
    expect(r).toEqual([{ id: 'alimentacao', name: 'Alimentação', orcado: 150, realizado: 200 }]);
    expect(monthVsBudget(year[11], DEFAULT_AREAS, null)[0].orcado).toBeNull();
  });
  it('5 maiores e o resto somado em Outras', () => {
    const lines = ['2.1.1.03.0001', '2.1.1.03.0006', '2.1.1.03.0018', '2.1.1.03.0024', '2.1.1.03.0026', '2.1.1.03.0029', '2.1.1.03.0039', '2.1.1.04.0002'].map((c, k) => L(c, 'despesa', 100 * (k + 1)));
    const m = { ...year[0], balancete: { ...year[0].balancete, lines } };
    const r = monthVsBudget(m, DEFAULT_AREAS, null);
    expect(r).toHaveLength(6);
    expect(r[0].id).toBe('taxas');
    expect(r[5]).toEqual({ id: 'outras', name: 'Outras 3 áreas', orcado: null, realizado: 600 });
    expect(r.reduce((t, x) => t + x.realizado, 0)).toBe(3600);
  });
});
