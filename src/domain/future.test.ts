import { describe, expect, it } from 'vitest';
import { DEFAULT_AREAS } from './areas';
import type { BudgetData } from './budget';
import { planFuture } from './future';
import { DEFAULT_HEALTH, type BalanceteLine, type MonthSummary } from './types';

const L = (code: string, kind: 'receita' | 'despesa', cents: number): BalanceteLine => ({ code, name: code, level: code.split('.').length, kind, cents });
const M = (month: string): MonthSummary => ({
  month, balancete: { month, openingCents: 0, lines: [L('1.1.1.01.0001', 'receita', 900000), L('2.1.1.03.0001', 'despesa', 300000), L('2.1.1.03.0024', 'despesa', 200000)], totalReceitasCents: 900000, totalDespesasCents: 500000, resultCents: 400000, accounts: [], totalAccountsCents: 2000000 },
  receitasByCashbox: {}, despesasByCashbox: {}, receiptCount: 0, memberTotals: {}, check: { xlsxReceitasCents: 0, xlsxDespesasCents: 0, receitasMatch: true, despesasMatch: true }, importedAt: '', sourceHashes: {},
});
const months = ['2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10'].map(M);
const twelve = (c: number) => Array(12).fill(c);
const saved = (extra: Partial<BudgetData> = {}): BudgetData => ({ months: { mensalidades: twelve(900000), 'contas-casa': twelve(300000), alimentacao: twelve(200000) }, imprevistosPct: 10, ...extra });
const plan = (b: BudgetData | null) => planFuture({ months, settings: DEFAULT_HEALTH, areas: DEFAULT_AREAS, dues: {}, aliases: {}, budgets: { 2025: null, 2026: b, 2027: b }, now: '2026-11', horizon: 24 })!;

describe('planFuture.natureza', () => {
  it('12 meses projetados a partir do corrente e 6 realizados', () => {
    const n = plan(saved()).natureza;
    expect(n.projected).toHaveLength(12);
    expect(n.projected[0].month).toBe('2026-11');
    expect(n.projected[11].month).toBe('2027-10');
    expect(n.realized.map(r => r.month)).toEqual(months.map(m => m.month));
  });
  it('meta padrão 5 mil e a salva quando houver', () => {
    expect(plan(saved()).natureza.meta).toBe(500000);
    expect(plan(saved({ metaSobraCents: 600000 })).natureza.meta).toBe(600000);
  });
  it('sobra média = entradas normais − saídas normais; frase fala da meta', () => {
    const n = plan(saved()).natureza;
    expect(n.sobraMedia).toBe(900000 - 500000);
    expect(n.sentence).toContain('meta');
  });
});
