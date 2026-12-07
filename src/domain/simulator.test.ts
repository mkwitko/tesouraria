import { describe, expect, it } from 'vitest';
import { DEFAULT_AREAS } from './areas';
import { budgetTotals, type BudgetData } from './budget';
import { baseline, budgetFor, compareRuns, duesDeltaCents, goalEvents, parseScenario, resolveDues, simulate } from './simulator';
import { DEFAULT_HEALTH, type BalanceteLine, type MonthSummary } from './types';

const L = (code: string, kind: 'receita' | 'despesa', cents: number): BalanceteLine => ({ code, name: `Conta ${code}`, level: code.split('.').length, kind, cents });
/** Mês com Mensalidades (receita), repasse (par neutro), Energia (fixa), Alimentação (fixa excluída) e adiantamento. */
const month = (m: string, o: { rec?: number; energia?: number; alim?: number; pass?: number; adv?: number; accounts?: number; preliminary?: boolean } = {}): MonthSummary => {
  const { rec = 100000, energia = 30000, alim = 20000, pass = 50000, adv = 0, accounts = 300000, preliminary } = o;
  const lines = [
    L('1.1.1.01', 'receita', rec), L('1.1.1.01.0001', 'receita', rec),
    L('1.1.1.02', 'receita', pass), L('1.1.1.02.0001', 'receita', pass),
    L('2.1.1.02', 'despesa', pass), L('2.1.1.02.0001', 'despesa', pass),
    L('2.1.1.03', 'despesa', energia + alim), L('2.1.1.03.0001', 'despesa', energia), L('2.1.1.03.0024', 'despesa', alim),
    ...(adv ? [L('2.1.1.05', 'despesa', adv), L('2.1.1.05.0003', 'despesa', adv)] : []),
  ];
  const r = rec + pass, d = pass + energia + alim + adv;
  return {
    month: m, balancete: { month: m, openingCents: 0, lines, totalReceitasCents: r, totalDespesasCents: d, resultCents: r - d, accounts: [], totalAccountsCents: accounts, ...(preliminary && { preliminary }) },
    receitasByCashbox: {}, despesasByCashbox: {}, receiptCount: 0, memberTotals: {}, check: { xlsxReceitasCents: 0, xlsxDespesasCents: 0, receitasMatch: true, despesasMatch: true }, importedAt: '', sourceHashes: {},
  };
};
const ym = (i: number) => `${2024 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
const S = DEFAULT_HEALTH;
const NOW = '2027-06';

describe('baseline', () => {
  it('parte do saldo do último mês fechado (prévio e mês corrente ficam fora)', () => {
    const h = [month('2026-08', { accounts: 1000 }), month('2026-09', { accounts: 2000 }), month('2026-10', { accounts: 9999, preliminary: true }), month('2026-11', { accounts: 7777 })];
    const b = baseline(h, S, '2026-11')!;
    expect(b.start.month).toBe('2026-09');
    expect(b.startCents).toBe(2000);
    expect(b.closed.map(m => m.month)).toEqual(['2026-08', '2026-09']);
  });
  it('sem mês fechado → nulo', () => {
    expect(baseline([month('2026-10', { preliminary: true })], S, NOW)).toBeNull();
  });
  it('média dos últimos 12 meses importados; mês não importado não conta como zero', () => {
    // 13 meses com lacuna: o mais antigo fica fora; a lacuna não entra na média
    const h = Array.from({ length: 14 }, (_, i) => month(ym(i), { rec: i === 0 ? 1 : 100000 + (i % 2) * 20000 })).filter(m => m.month !== ym(5));
    const b = baseline(h, S, NOW)!;
    expect(b.seasonal).toBe(false);
    expect(b.used).toHaveLength(12);
    expect(b.used).not.toContain(ym(0));
    const rec = h.filter(m => b.used.includes(m.month)).reduce((s, m) => s + m.balancete.lines[1].cents, 0) / 12;
    expect(b.valueAt('1.1.1.01.0001', '2027-01')).toBe(Math.round(rec));
  });
  it('repasses e adiantamentos ficam fora (neutros)', () => {
    const b = baseline([month('2026-09', { adv: 5000 })], S, NOW)!;
    expect([...b.codes.keys()].sort()).toEqual(['1.1.1.01.0001', '2.1.1.03.0001', '2.1.1.03.0024']);
  });
  it('com 24+ meses aplica fator sazonal por mês do ano', () => {
    const h = Array.from({ length: 24 }, (_, i) => month(ym(i), { alim: i % 12 === 11 ? 40000 : 20000 })); // dezembro dobrado
    const b = baseline(h, S, NOW)!;
    expect(b.seasonal).toBe(true);
    const dez = b.valueAt('2.1.1.03.0024', '2026-12'), jan = b.valueAt('2.1.1.03.0024', '2027-01');
    expect(dez / jan).toBeCloseTo(2, 5);
    expect(Number.isInteger(dez)).toBe(true);
  });
});

describe('fator sazonal', () => {
  it('pico pontual (um só ano) não vira padrão; os fatores têm média 1 no ano', () => {
    // 27 meses (jul a set aparecem 3 vezes); energia sobe em jan nos dois anos; alimentação tem pico só em jun/25
    const h = Array.from({ length: 27 }, (_, i) => month(ym(i), { energia: i % 12 === 0 ? 45000 : 30000, alim: ym(i) === '2025-06' ? 200000 : 20000 }));
    const b = baseline(h, S, NOW)!;
    const year = Array.from({ length: 12 }, (_, k) => `2027-${String(k + 1).padStart(2, '0')}`);
    expect(b.valueAt('2.1.1.03.0024', '2027-06')).toBe(b.valueAt('2.1.1.03.0024', '2027-05'));
    expect(b.valueAt('2.1.1.03.0001', '2027-01') / b.valueAt('2.1.1.03.0001', '2027-02')).toBeCloseTo(1.5, 5);
    // total do ano = 12 × média dos últimos 12 (±arredondamento)
    const mean12 = h.slice(-12).reduce((t, m) => t + m.balancete.lines.find(l => l.code === '2.1.1.03.0001')!.cents, 0) / 12;
    expect(Math.abs(year.reduce((t, m) => t + b.valueAt('2.1.1.03.0001', m), 0) - 12 * mean12)).toBeLessThanOrEqual(12);
  });
});

describe('simulate', () => {
  const h = Array.from({ length: 12 }, (_, i) => month(ym(i)));
  const b = baseline(h, S, NOW)!;
  it('mantendo como está: superávit constante soma ao saldo; saúde pelas funções existentes', () => {
    const p = simulate(b, S, { adjustments: [], items: [] }, 12);
    expect(p).toHaveLength(12);
    expect(p[0]).toMatchObject({ month: '2025-01', ownReceitaCents: 100000, ownDespesaCents: 50000, surplusCents: 50000, balanceCents: 350000 });
    expect(p[11].balanceCents).toBe(300000 + 12 * 50000);
    // reserva = Energia + Alimentação = 50000 → reserva = saldo / 50000
    expect(p[0].fixedAvgCents).toBe(50000);
    expect(p[0].reserveMonths).toBeCloseTo(350000 / 50000);
    expect(p[0].status).toBe('saudavel');
  });
  it('Alimentação −10% reduz a despesa só nessa categoria', () => {
    const p = simulate(b, S, { adjustments: [{ code: '2.1.1.03.0024', kind: 'despesa', mode: 'pct', value: -10 }], items: [] }, 12);
    expect(p[0].ownDespesaCents).toBe(50000 - 2000);
    expect(p[11].balanceCents).toBe(300000 + 12 * 52000);
  });
  it('ajuste por grupo (prefixo), em R$/mês, com período', () => {
    const p = simulate(b, S, { adjustments: [{ code: '2.1.1.03', kind: 'despesa', mode: 'cents', value: 10000, startMonth: '2025-03', endMonth: '2025-04' }], items: [] }, 6);
    expect(p.map(x => x.ownDespesaCents)).toEqual([50000, 50000, 60000, 60000, 50000, 50000]);
  });
  it('ajuste nunca deixa a categoria negativa; categoria nova vira linha própria', () => {
    const p = simulate(b, S, { adjustments: [{ code: '2.1.1.03.0024', kind: 'despesa', mode: 'cents', value: -999999 }, { code: '1.1.1.03.0001', kind: 'receita', mode: 'cents', value: 7000 }], items: [] }, 1);
    expect(p[0].ownDespesaCents).toBe(30000);
    expect(p[0].cappedCents).toBe(999999 - 20000);
    expect(p[0].ownReceitaCents).toBe(107000);
  });
  it('R$/mês num grupo reparte na proporção da base (não só na primeira conta)', () => {
    // 2.1.1.03 = Energia 30000 + Alimentação 20000; −40000 é maior que a primeira conta
    const p = simulate(b, S, { adjustments: [{ code: '2.1.1.03', kind: 'despesa', mode: 'cents', value: -40000 }], items: [] }, 1);
    expect(p[0].ownDespesaCents).toBe(10000);
    expect(p[0].cappedCents).toBe(0);
    expect(p[0].fixedAvgCents).toBeLessThan(50000); // a redução cai no gasto do dia a dia
  });
  it('redução maior que o total do grupo é limitada ao total e registrada', () => {
    const p = simulate(b, S, { adjustments: [{ code: '2.1.1.03', kind: 'despesa', mode: 'cents', value: -70000 }], items: [] }, 2);
    expect(p[0].ownDespesaCents).toBe(0);
    expect(p.map(x => x.cappedCents)).toEqual([20000, 20000]);
  });
  it('item pontual entra só no mês', () => {
    const p = simulate(b, S, { adjustments: [], items: [{ month: '2025-02', kind: 'despesa', cents: 100000, description: 'Obra' }] }, 3);
    expect(p.map(x => x.surplusCents)).toEqual([50000, -50000, 50000]);
    expect(p[1].status).toBe('atencao'); // déficit no mês, reserva ainda ≥ 3
  });
  it('valores sempre em centavos inteiros', () => {
    const p = simulate(b, S, { adjustments: [{ code: '2.1.1.03.0001', kind: 'despesa', mode: 'pct', value: -3.3 }], items: [] }, 12);
    for (const x of p) for (const v of [x.ownReceitaCents, x.ownDespesaCents, x.balanceCents]) expect(Number.isInteger(v)).toBe(true);
  });
});

describe('goalEvents e compareRuns', () => {
  const pt = (month: string, balanceCents: number, reserveMonths: number | null) => ({ month, balanceCents, reserveMonths, ownReceitaCents: 0, ownDespesaCents: 0, surplusCents: 0, fixedAvgCents: 0, status: 'atencao' as const, cappedCents: 0 });
  it('meta atingida e perdida', () => {
    expect(goalEvents(2, [pt('2025-01', 0, 2.5), pt('2025-02', 0, 3), pt('2025-03', 0, 2.9), pt('2025-04', 0, null)], 3)).toEqual([{ month: '2025-02', kind: 'reached' }, { month: '2025-03', kind: 'lost' }]);
    expect(goalEvents(4, [pt('2025-01', 0, 3.5)], 3)).toEqual([]);
  });
  it('diferença contra a base por mês e no fim', () => {
    const c = compareRuns([pt('2025-01', 100, 1), pt('2025-02', 200, 2)], [pt('2025-01', 150, 1.5), pt('2025-02', 300, 2.5)]);
    expect(c.byMonth).toEqual([50, 100]);
    expect(c.endCents).toBe(100);
    expect(c.endReserve).toBeCloseTo(0.5);
  });
});

describe('mensalidades e leitura', () => {
  it('atalho de mensalidades guarda a taxa e recalcula o valor', () => {
    expect(duesDeltaCents({ expectedCents: 100000, rateBp: 8000 }, 9500)).toBe(15000);
    expect(duesDeltaCents(null, 9500)).toBe(0);
    const sc = resolveDues({ adjustments: [{ code: '1.1.1.01.0001', kind: 'receita', mode: 'cents', value: 1, duesTargetBp: 9000 }], items: [] }, { expectedCents: 200000, rateBp: 8500 });
    expect(sc.adjustments[0].value).toBe(10000);
  });
  it('cenário malformado é recusado na leitura', () => {
    const ok = { id: 'a', name: 'A', adjustments: [{ code: '2.1.1.03.0024', kind: 'despesa', mode: 'pct', value: -10 }], items: [{ month: '2027-01', kind: 'receita', cents: 500, description: 'x' }], horizon: 99, updatedAt: '' };
    expect(parseScenario(ok)).toMatchObject({ id: 'a', horizon: 12 });
    expect(parseScenario({ ...ok, adjustments: [{ ...ok.adjustments[0], value: '-10' }] })).toBeNull();
    expect(parseScenario({ ...ok, items: [{ ...ok.items[0], cents: 1.5 }] })).toBeNull();
    expect(parseScenario({ ...ok, adjustments: [{ ...ok.adjustments[0], startMonth: '2027-13' }] })).toBeNull();
    expect(parseScenario(null)).toBeNull();
  });
});

describe('simulate com orçamento', () => {
  const hist = Array.from({ length: 12 }, (_, i) => month(ym(24 + i))); // 2026-01..12
  const b = baseline(hist, S, '2027-01')!;
  const bud = (alim: number, rec: number): BudgetData => ({ imprevistosPct: 10, months: { mensalidades: Array(12).fill(rec), alimentacao: Array(12).fill(alim), 'contas-casa': Array(12).fill(30000) } });
  const run = (o: Partial<NonNullable<Parameters<typeof simulate>[2]['budget']>> = {}, h = 1, base = b) =>
    simulate(base, S, { adjustments: [], items: [], budget: { areas: DEFAULT_AREAS, byYear: { 2027: bud(10000, 200000) }, fallback: bud(0, 0), ...o } }, h);
  it('cada área vale o orçado; imprevistos sobre o dia a dia', () => {
    const p = run()[0];
    expect(p.ownReceitaCents).toBe(200000);
    expect(p.ownDespesaCents).toBe(10000 + 30000 + 4000);
    expect(p.balanceCents).toBe(300000 + 200000 - 44000);
  });
  it('ano sem orçamento usa o ano anterior salvo', () => {
    const pts = run({}, 13);
    expect(pts[12].month).toBe('2028-01');
    expect(pts[12].ownReceitaCents).toBe(200000);
  });
  it('gasto recente em obra não é projetado', () => {
    const h2 = hist.map(m => ({ ...m, balancete: { ...m.balancete, lines: [...m.balancete.lines, L('2.1.1.07', 'despesa', 99999), L('2.1.1.07.0001', 'despesa', 99999)] } }));
    expect(run({}, 1, baseline(h2, S, '2027-01')!)[0].ownDespesaCents).toBe(44000);
  });
  it('scale reduz só a área (e os imprevistos dela)', () => {
    expect(run({ scale: { alimentacao: 0.8 } })[0].ownDespesaCents).toBe(8000 + 30000 + 3800);
  });
  it('área sem base vira linha própria', () => {
    const p = run({ byYear: { 2027: { imprevistosPct: 0, months: { manutencao: Array(12).fill(5000) } } } })[0];
    expect(p.ownDespesaCents).toBe(5000);
    expect(p.ownReceitaCents).toBe(0);
  });
  it('área sem base cujo prefixo cobre outras contas vira folha e conta na reserva', () => {
    const p = run({ byYear: { 2027: { imprevistosPct: 0, months: { 'outras-saidas': Array(12).fill(6000), 'contas-casa': Array(12).fill(30000) } } } })[0];
    expect(p.ownDespesaCents).toBe(36000);
    expect(p.fixedAvgCents).toBe(Math.round((11 * 50000 + 36000) / 12));
  });
  it('um mês de projeção cresce o mesmo que a sobra do orçamento', () => {
    const bd = { ...bud(10000, 200000), months: { ...bud(10000, 200000).months, 'fundos-entrada': Array(12).fill(5000), 'fundos-saida': Array(12).fill(4000) } };
    const p = run({ byYear: { 2027: bd } })[0];
    expect(p.balanceCents - 300000).toBe(budgetTotals(bd, DEFAULT_AREAS, 0).sobra);
  });
  it('budgetFor: exato, anterior, posterior, fallback', () => {
    const x = bud(1, 1), y = bud(2, 2), f = bud(3, 3);
    expect(budgetFor({ 2027: x, 2029: y }, f, 2029)).toBe(y);
    expect(budgetFor({ 2027: x, 2029: y }, f, 2028)).toBe(x);
    expect(budgetFor({ 2029: y }, f, 2027)).toBe(y);
    expect(budgetFor({}, f, 2027)).toBe(f);
  });
});
