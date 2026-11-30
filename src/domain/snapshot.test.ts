import { describe, expect, it } from 'vitest';
import { monthHealth } from './health';
import { buildSnapshot } from './snapshot';
import { DEFAULT_HEALTH, type BalanceteLine, type Cashbox, type MonthSummary, type ProjectionPoint } from './types';

const L = (code: string, name: string, kind: 'receita' | 'despesa', cents: number): BalanceteLine => ({ code, name, level: code.split('.').length, kind, cents });
const mk = (m: string, lines: BalanceteLine[]): MonthSummary => ({
  month: m,
  balancete: { month: m, openingCents: 0, lines, totalReceitasCents: 100000, totalDespesasCents: 60000, resultCents: 40000, accounts: [{ name: 'Conta Corrente', cents: 500000 }], totalAccountsCents: 500000 },
  receitasByCashbox: { nucleo: 100000, 'sem-caixa': 0 }, despesasByCashbox: { nucleo: 60000 },
  receiptCount: 9, memberTotals: { 'maria-silva': 5000, 'joao-souza': 7000 },
  check: { xlsxReceitasCents: 0, xlsxDespesasCents: 0, receitasMatch: true, despesasMatch: true }, importedAt: '', sourceHashes: {},
});
const cats = (n: number, kind: 'receita' | 'despesa') => Array.from({ length: n }, (_, i) => L(`${kind === 'receita' ? 1 : 2}.1.1.0${i + 1}.000${i + 1}`, `Cat ${kind} ${i}`, kind, 1000 * (i + 1)));
const months = [mk('2026-09', cats(10, 'receita')), mk('2026-10', [...cats(10, 'receita'), ...cats(10, 'despesa')])];
const boxes: Cashbox[] = [{ id: 'nucleo', name: 'Núcleo', color: '#0f766e', active: true, isDefault: true, openingCents: 0 }];
const pt: ProjectionPoint[] = [{ month: '2026-11', receitaCents: 1, despesaCents: 1, saldoCents: 500000 }];
const proj = { conservador: pt, base: pt, otimista: pt };
const build = (count: number) => buildSnapshot('2026-10', months, DEFAULT_HEALTH, proj, 'Próximos passos', count, boxes);

describe('buildSnapshot', () => {
  it('não vaza sócios, pagadores, beneficiários nem fornecedores', () => {
    const dirty = months.map(m => ({ ...m, payer: 'Fulano Pagador', supplier: 'Fornecedor Ltda', beneficiary: 'Beltrano' }));
    const json = JSON.stringify(buildSnapshot('2026-10', dirty, DEFAULT_HEALTH, proj, 'ok', 12, boxes));
    for (const s of ['maria-silva', 'joao-souza', 'memberTotals', 'payer', 'Fulano', 'supplier', 'Fornecedor', 'beneficiary', 'Beltrano']) expect(json).not.toContain(s);
  });
  it('adiantamentos (nomes de pessoas) não entram em topCategories', () => {
    const adv = [L('2.1.1.05.0001', 'Adiantamento Zeferino Pessoa', 'despesa', 999999), ...cats(3, 'despesa')];
    const json = JSON.stringify(buildSnapshot('2026-10', [mk('2026-10', adv)], DEFAULT_HEALTH, proj, 'ok', 12, boxes));
    expect(json).not.toContain('Zeferino');
    expect(json).toContain('Cat despesa 0');
  });
  it('contribuintes < 5 viram null', () => {
    expect(build(4).contributorsCount).toBeNull();
    expect(build(12).contributorsCount).toBe(12);
  });
  it('topCategories limitado a 8 por tipo, ordenado', () => {
    const t = build(12).topCategories;
    expect(t.filter(c => c.kind === 'receita')).toHaveLength(8);
    expect(t.filter(c => c.kind === 'despesa')).toHaveLength(8);
    expect(t[0].cents).toBeGreaterThanOrEqual(t[1].cents);
  });
  it('agregados do mês', () => {
    const s = build(12);
    expect(s.month).toBe('2026-10');
    expect(s.summary).toMatchObject({ receitaCents: 100000, despesaCents: 60000, accountsCents: 500000 });
    expect(s.byCashbox).toEqual([{ name: 'Núcleo', color: '#0f766e', receitaCents: 100000, despesaCents: 60000 }]);
    expect(s.series.map(x => x.month)).toEqual(['2026-09', '2026-10']);
    expect(s.health.goalMonths).toBe(3);
    const fixed = monthHealth(months[1], months, DEFAULT_HEALTH).fixedAvgCents;
    expect(fixed).toBeGreaterThan(0);
    expect(s.health.goalCents).toBe(3 * fixed); // meta (agregado) para a linha tracejada do slide de projeção
    expect(s.notes).toBe('Próximos passos');
  });
});

describe('dues no snapshot', () => {
  const d = (membersWithOpen: number) => ({ month: '2026-10', expectedCents: 100000, paidCents: 95000, openCents: 5000, membersWithOpen, chargedCount: 50 });
  const snap = (x?: ReturnType<typeof d> | null) => buildSnapshot('2026-10', months, DEFAULT_HEALTH, proj, 'n', 12, boxes, 'now', x);
  it('inclui só taxa e total em aberto', () => {
    const s = snap(d(7));
    expect(s.dues).toEqual({ month: '2026-10', rate: 95, openCents: 5000 });
    expect(JSON.stringify(s)).not.toContain('membersWithOpen');
  });
  it('suprime com 1 a 4 devedores, mantém com 0 e ≥5', () => {
    expect(snap(d(1)).dues).toBeUndefined();
    expect(snap(d(4)).dues).toBeUndefined();
    expect(snap(d(5)).dues).toBeDefined();
    expect(snap({ ...d(0), paidCents: 100000, openCents: 0 }).dues).toEqual({ month: '2026-10', rate: 100, openCents: 0 });
    expect(snap(null).dues).toBeUndefined();
  });
});
