import { describe, expect, it } from 'vitest';
import { DEFAULT_AREAS } from './areas';
import { suggestNatures } from './suggestNature';
import type { MonthSummary } from './types';

const mk = (month: string, lines: [string, 'receita' | 'despesa', number][]): MonthSummary => ({
  month, balancete: { month, openingCents: 0, lines: lines.map(([code, kind, cents]) => ({ code, name: code, level: code.split('.').length, kind, cents })), totalReceitasCents: 0, totalDespesasCents: 0, resultCents: 0, accounts: [], totalAccountsCents: 0 },
  receitasByCashbox: {}, despesasByCashbox: {}, receiptCount: 0, memberTotals: {}, check: { xlsxReceitasCents: 0, xlsxDespesasCents: 0, receitasMatch: true, despesasMatch: true }, importedAt: '', sourceHashes: {},
});
const ms = (f: (i: number) => [string, 'receita' | 'despesa', number][]) => Array.from({ length: 12 }, (_, i) => mk(`2026-${String(i + 1).padStart(2, '0')}`, f(i)));
const NOW = '2027-01';
const by = (r: ReturnType<typeof suggestNatures>, id: string) => r.find(s => s.id === id);

describe('suggestNatures', () => {
  it('12 meses iguais -> fixo', () => {
    const areas = DEFAULT_AREAS.map(a => (a.id === 'contas-casa' ? { ...a, nature: 'recorrente' as const } : a));
    const s = by(suggestNatures(ms(() => [['2.1.1.03.0001', 'despesa', 17990]]), areas, NOW), 'contas-casa');
    expect(s).toMatchObject({ from: 'recorrente', to: 'fixo' });
    expect(s?.reason).toContain('12 de 12');
  });
  it('9 meses variando muito -> recorrente', () => {
    const s = by(suggestNatures(ms(i => (i < 9 ? [['2.1.1.03.0020', 'despesa', i % 2 ? 100000 : 5000]] : [])), DEFAULT_AREAS.map(a => (a.id === 'manutencao' ? { ...a, nature: 'imprevisto' as const } : a)), NOW), 'manutencao');
    expect(s).toMatchObject({ to: 'recorrente' });
    expect(s?.reason).toContain('9 de 12');
  });
  it('2 meses -> imprevisto', () => {
    const s = by(suggestNatures(ms(i => (i < 2 ? [['2.1.1.03.0020', 'despesa', 5000]] : [])), DEFAULT_AREAS.map(a => (a.id === 'manutencao' ? { ...a, nature: 'recorrente' as const } : a)), NOW), 'manutencao');
    expect(s).toMatchObject({ to: 'imprevisto' });
  });
  it('já com a natureza sugerida, fundos e área sem valor ficam fora; obra vira planejado', () => {
    const r = suggestNatures(ms(() => [['2.1.1.03.0001', 'despesa', 17990], ['1.1.1.02.0001', 'receita', 5000], ['1.1.1.01.0010', 'receita', 100]]), DEFAULT_AREAS, NOW);
    expect(by(r, 'contas-casa')).toBeUndefined();
    expect(by(r, 'fundos-entrada')).toBeUndefined();
    expect(by(r, 'manutencao')).toBeUndefined();
    expect(by(r, 'contrib-obra')).toBeUndefined(); // já planejado
    const r2 = suggestNatures(ms(() => [['1.1.1.01.0010', 'receita', 100]]), DEFAULT_AREAS.map(a => (a.id === 'contrib-obra' ? { ...a, nature: 'fixo' as const } : a)), NOW);
    expect(by(r2, 'contrib-obra')).toMatchObject({ to: 'planejado', reason: 'é obra ou bem' });
  });
});
