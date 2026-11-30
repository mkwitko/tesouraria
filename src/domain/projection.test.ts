import { describe, expect, it } from 'vitest';
import { DEFAULT_SCENARIOS, goalStatus, monthsToGoal, project } from './projection';
import type { BalanceteLine, ForecastItem, MonthSummary } from './types';

const L = (code: string, kind: 'receita' | 'despesa', cents: number): BalanceteLine => ({ code, name: code, level: code.split('.').length, kind, cents });
const month = (m: string, r: number, d: number, accounts = 0): MonthSummary => ({
  month: m, balancete: { month: m, openingCents: 0, lines: [L('1.1.1.01', 'receita', r), L('2.1.1.03', 'despesa', d)], totalReceitasCents: r, totalDespesasCents: d, resultCents: r - d, accounts: [], totalAccountsCents: accounts },
  receitasByCashbox: {}, despesasByCashbox: {}, receiptCount: 0, memberTotals: {}, check: { xlsxReceitasCents: 0, xlsxDespesasCents: 0, receitasMatch: true, despesasMatch: true }, importedAt: '', sourceHashes: {},
});
const ym = (i: number) => `${2025 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
const series = (n: number, f: (i: number) => [number, number]) => Array.from({ length: n }, (_, i) => month(ym(i), ...f(i), 100000));
const [cons, base] = DEFAULT_SCENARIOS;

describe('project', () => {
  it('histórico de 3 meses usa média disponível, sem sazonal', () => {
    const h = series(3, i => [[1000, 2000, 3000][i], 500]);
    const p = project(h, [], base);
    expect(p).toHaveLength(12);
    expect(p[0]).toMatchObject({ month: '2025-04', receitaCents: 2000, despesaCents: 500, saldoCents: 100000 + 1500 });
    expect(p[11].receitaCents).toBe(2000);
  });
  it('24 meses com dezembro dobrado → dezembro projetado ≈ 2× base', () => {
    const h = series(24, i => [i % 12 === 11 ? 20000 : 10000, 5000]); // termina em 2026-12
    const p = project(h, [], base);
    const dez = p.find(x => x.month === '2027-12')!, jan = p.find(x => x.month === '2027-01')!;
    expect(dez.receitaCents / jan.receitaCents).toBeGreaterThan(1.8);
    expect(dez.receitaCents / jan.receitaCents).toBeLessThan(2.2);
  });
  it('cenário conservador reduz receita 10% e aumenta despesa 10%', () => {
    const h = series(12, () => [10000, 5000]);
    const p = project(h, [], cons);
    expect(p[0]).toMatchObject({ receitaCents: 9000, despesaCents: 5500 });
  });
  it('item manual recorrente aparece em todos os meses do intervalo', () => {
    const h = series(12, () => [10000, 5000]);
    const item: ForecastItem = { id: 'i', description: 'x', kind: 'despesa', cents: 50000, startMonth: '2026-02', endMonth: '2026-04', recurring: true, scenarios: ['base'] };
    const p = project(h, [item], base);
    const extra = p.map(x => x.despesaCents - 5000);
    expect(extra).toEqual([0, 50000, 50000, 50000, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(project(h, [item], cons)[1].despesaCents).toBe(5500); // fora do cenário
  });
  it('histórico vazio não quebra', () => {
    expect(project([], [], base)).toEqual([]);
  });
});

describe('monthsToGoal', () => {
  const pts = [{ month: '2026-01', receitaCents: 0, despesaCents: 0, saldoCents: 100 }, { month: '2026-02', receitaCents: 0, despesaCents: 0, saldoCents: 400 }];
  it('primeiro mês que atinge a meta', () => expect(monthsToGoal(pts, 100, 3)).toBe('2026-02'));
  it('null se não atinge ou sem média fixa', () => {
    expect(monthsToGoal(pts, 1000, 3)).toBeNull();
    expect(monthsToGoal(pts, 0, 3)).toBeNull();
  });
});

describe('goalStatus', () => {
  const pts = [{ month: '2026-11', receitaCents: 0, despesaCents: 0, saldoCents: 50_000 }, { month: '2026-12', receitaCents: 0, despesaCents: 0, saldoCents: 90_000 }];
  it('meta já atingida quando o saldo atual cobre a meta (não aponta mês futuro)', () => {
    expect(goalStatus(100_000, pts, 10_000, 3)).toEqual({ kind: 'met' });
  });
  it('mês em que a projeção alcança a meta quando o saldo atual não cobre', () => {
    expect(goalStatus(10_000, pts, 20_000, 3)).toEqual({ kind: 'hit', month: '2026-12' });
  });
  it('não atingida no horizonte', () => {
    expect(goalStatus(10_000, pts, 50_000, 3)).toEqual({ kind: 'miss' });
  });
  it('sem despesa fixa não há meta', () => {
    expect(goalStatus(10_000, pts, 0, 3)).toEqual({ kind: 'na' });
  });
});
