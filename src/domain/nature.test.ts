import { describe, expect, it } from 'vitest';
import { DEFAULT_AREAS } from './areas';
import { actualByArea } from './budget';
import { leafLines } from './health';
import { budgetByNature, metaSentence, monthlyByNature, natureTotals, sobraNormal, sumOf } from './nature';
import type { BalanceteLine, MonthSummary } from './types';

const A = DEFAULT_AREAS;
const L = (code: string, kind: 'receita' | 'despesa', cents: number): BalanceteLine => ({ code, name: code, level: code ? code.split('.').length : 0, kind, cents });
const M = (month: string, lines: BalanceteLine[], preliminary = false): MonthSummary => ({
  month, balancete: { month, openingCents: 0, lines, totalReceitasCents: 0, totalDespesasCents: 0, resultCents: 0, accounts: [], totalAccountsCents: 0, ...(preliminary && { preliminary }) },
  receitasByCashbox: {}, despesasByCashbox: {}, receiptCount: 0, memberTotals: {}, check: { xlsxReceitasCents: 0, xlsxDespesasCents: 0, receitasMatch: true, despesasMatch: true }, importedAt: '', sourceHashes: {},
});
const lines = [
  L('1.1.1.01.0001', 'receita', 730392), L('1.1.1.02.0001', 'receita', 161022),
  L('2.1.1.03.0001', 'despesa', 61481), L('2.1.1.04.0001', 'despesa', 143731), L('2.1.1.02.0001', 'despesa', 161022),
  L('2.1.1.05.0001', 'despesa', 7777), L('', 'despesa', 500),
];

describe('natureTotals', () => {
  const m = M('2026-10', lines), by = actualByArea(m, A).byArea, t = natureTotals(by, A);
  it('separa por natureza e põe fundos à parte', () => {
    expect(t.entrada.fixo).toBe(730392);
    expect(t.saida.fixo).toBe(61481);
    expect(t.saida.planejado).toBe(143731);
    expect(t.fundosEntrada).toBe(161022);
    expect(t.fundosSaida).toBe(161022);
  });
  it('tudo fecha com o total das linhas folha (neutras à parte; sem código = imprevisto)', () => {
    const nat = [...Object.values(t.entrada), ...Object.values(t.saida)].reduce((a, b) => a + b, 0) + t.fundosEntrada + t.fundosSaida + (by.adiantamentos ?? 0);
    expect(nat).toBe(leafLines(m.balancete.lines).reduce((a, l) => a + l.cents, 0));
    expect(t.saida.imprevisto).toBe(500);
    expect(by.adiantamentos).toBe(7777);
  });
  it('sobraNormal e sumOf', () => {
    expect(sumOf(t.saida, ['fixo', 'recorrente'])).toBe(61481);
    expect(sobraNormal(t)).toBe(730392 - 61481);
  });
  it('monthlyByNature: todos os meses em ordem, prévio marcado', () => {
    const r = monthlyByNature([M('2026-11', lines, true), M('2026-10', lines)], A);
    expect(r.map(x => [x.month, x.preliminary])).toEqual([['2026-10', false], ['2026-11', true]]);
    expect(r[0].entrada.fixo).toBe(730392);
  });
});

describe('budgetByNature', () => {
  const months = (predial: number) => ({ mensalidades: Array(12).fill(500000), 'contas-casa': Array(12).fill(60000), alimentacao: Array(12).fill(40000), 'manutencao-predial': Array(12).fill(predial) });
  it('imprevisto = maior entre orçado e % de fixo+recorrente', () => {
    expect(budgetByNature({ months: months(10000), imprevistosPct: 10 }, A, 3).saida.imprevisto).toBe(10000);
    expect(budgetByNature({ months: months(5000), imprevistosPct: 10 }, A, 3).saida.imprevisto).toBe(10000);
    expect(budgetByNature({ months: months(20000), imprevistosPct: 10 }, A, 3).saida.imprevisto).toBe(20000);
  });
});

describe('metaSentence', () => {
  it('faltam e acima', () => {
    const s = metaSentence(401323, 500000);
    expect(s).toContain('faltam R$ 986,77');
    expect(s).toContain('R$ 5.000,00');
    expect(metaSentence(600000, 500000)).toContain('R$ 1.000,00 acima da meta');
    const r = metaSentence(401323, 500000, 'realizada', 12);
    expect(r).toContain('Sobra normal média de R$ 4.013,23 por mês nos últimos 12 meses');
    expect(r).toContain('meta');
  });
});
