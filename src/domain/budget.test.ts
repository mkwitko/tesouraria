import { describe, expect, it } from 'vitest';
import { DEFAULT_AREAS } from './areas';
import { actualByArea, avgMonthly, budgetTotals, parseBudget, scaleMonths, splitSavedBudget, suggestBudget, withPrevious, ytd, type Budget, type BudgetData } from './budget';
import { DEFAULT_HEALTH, type BalanceteLine, type MonthSummary } from './types';

const L = (code: string, kind: 'receita' | 'despesa', cents: number): BalanceteLine => ({ code, name: `Conta ${code}`, level: code ? code.split('.').length : 0, kind, cents });
const month = (m: string, o: { rec?: number; energia?: number; alim?: number; pass?: number; eventos?: number; extra?: BalanceteLine[]; preliminary?: boolean } = {}): MonthSummary => {
  const { rec = 100000, energia = 30000, alim = 20000, pass = 50000, eventos = 0, extra = [], preliminary } = o;
  const lines = [
    L('1.1.1.01', 'receita', rec), L('1.1.1.01.0001', 'receita', rec),
    L('1.1.1.02', 'receita', pass), L('1.1.1.02.0001', 'receita', pass),
    L('2.1.1.02', 'despesa', pass + eventos), L('2.1.1.02.0001', 'despesa', pass), ...(eventos ? [L('2.1.1.02.0011', 'despesa', eventos)] : []),
    L('2.1.1.03', 'despesa', energia + alim), L('2.1.1.03.0001', 'despesa', energia), L('2.1.1.03.0024', 'despesa', alim),
    ...extra,
  ];
  const r = rec + pass, d = pass + eventos + energia + alim;
  return {
    month: m, balancete: { month: m, openingCents: 0, lines, totalReceitasCents: r, totalDespesasCents: d, resultCents: r - d, accounts: [], totalAccountsCents: 300000, ...(preliminary && { preliminary }) },
    receitasByCashbox: {}, despesasByCashbox: {}, receiptCount: 0, memberTotals: {}, check: { xlsxReceitasCents: 0, xlsxDespesasCents: 0, receitasMatch: true, despesasMatch: true }, importedAt: '', sourceHashes: {},
  };
};
const A = DEFAULT_AREAS;
const twelve = (v: number) => Array(12).fill(v) as number[];
const year2026 = Array.from({ length: 12 }, (_, i) => month(`2026-${String(i + 1).padStart(2, '0')}`));

describe('scaleMonths', () => {
  it('mantém a proporção e fecha a soma exata', () => {
    const r = scaleMonths([100, 100, 200, 100, 100, 100, 100, 100, 100, 100, 100, 100], 325);
    expect(r.reduce((t, x) => t + x, 0)).toBe(3900);
    expect(r[2]).toBe(r[0] * 2);
  });
  it('tudo zero distribui igual; resto em dezembro', () => {
    const r = scaleMonths(twelve(0), 1000);
    expect(r.slice(0, 11)).toEqual(Array(11).fill(1000));
    expect(r.reduce((t, x) => t + x, 0)).toBe(12000);
    expect(scaleMonths([5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5], 0)).toEqual(twelve(0));
  });
  it('arredondamento não deixa a soma escapar', () => {
    const r = scaleMonths([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], 333);
    expect(r.reduce((t, x) => t + x, 0)).toBe(333 * 12);
    expect(r.every(x => Number.isInteger(x) && x >= 0)).toBe(true);
  });
});

describe('budgetTotals', () => {
  it('fundos dos dois lados; eventos fora do dia a dia (sem imprevistos); sobra', () => {
    const b: BudgetData = { imprevistosPct: 10, months: { mensalidades: twelve(7000), 'fundos-entrada': twelve(3000), 'fundos-saida': twelve(3000), alimentacao: twelve(2000), eventos: twelve(1000) } };
    expect(budgetTotals(b, A)).toEqual({ entradas: 10000, fundosEntrada: 3000, fundosSaida: 3000, recorrente: 2000, naoRecorrente: 0, extras: 1000, imprevistos: 200, sobra: 3800 });
    expect(budgetTotals(b, A, 0).sobra).toBe(3800);
    // recebido e ainda não repassado não vira sobra
    expect(budgetTotals({ ...b, months: { ...b.months, 'fundos-entrada': twelve(5000) } }, A).sobra).toBe(3800);
  });
});

describe('suggestBudget', () => {
  it('média dos 12 meses fechados por área, com fundos', () => {
    const s = suggestBudget(year2026, DEFAULT_HEALTH, A, 2027, '2027-01');
    expect(s.mensalidades).toEqual(twelve(100000));
    expect(s.alimentacao).toEqual(twelve(20000));
    expect(s['contas-casa']).toEqual(twelve(30000));
    expect(s['fundos-saida']).toEqual(twelve(50000));
    expect(s['fundos-entrada']).toEqual(twelve(50000));
    expect(s.investimento).toBeUndefined();
    expect(s.adiantamentos).toBeUndefined();
  });
  it('sem histórico: zeros em todas as áreas orçáveis', () => {
    const s = suggestBudget([], DEFAULT_HEALTH, A, 2027, '2027-01');
    expect(s.alimentacao).toEqual(twelve(0));
    expect(Object.keys(s).length).toBe(A.filter(a => a.group !== 'investimento' && a.group !== 'neutro').length);
  });
  it('mensalidades pela planilha quando informada', () => {
    expect(suggestBudget(year2026, DEFAULT_HEALTH, A, 2027, '2027-01', { mensalidadesCents: 777 }).mensalidades).toEqual(twelve(777));
  });
});

describe('actualByArea', () => {
  it('linha antiga sem código vai para Outras e é contada', () => {
    const r = actualByArea(month('2026-01', { extra: [L('', 'despesa', 500)] }), A);
    expect(r.byArea['outras-saidas']).toBe(500);
    expect(r.unmapped).toBe(1);
    expect(r.byArea.alimentacao).toBe(20000);
    expect(r.byArea['fundos-saida']).toBe(50000);
  });
});

describe('ytd', () => {
  it('orçado × realizado só nos meses fechados importados do ano', () => {
    const ms = [month('2027-01'), month('2027-02'), month('2027-03', { preliminary: true })];
    const r = ytd(ms, { imprevistosPct: 10, months: { alimentacao: twelve(2000) } }, A, 2027);
    expect(r.alimentacao).toEqual({ orcado: 4000, realizado: 40000 });
  });
});

describe('parseBudget / withPrevious', () => {
  const ok: Budget = { year: 2027, months: { alimentacao: twelve(2000) }, imprevistosPct: 10, updatedAt: '2026-12-07T00:00:00Z', updatedBy: 'a@b' };
  it('valida inteiros e 12 meses', () => {
    expect(parseBudget({ ...ok, months: { a: [1.5] } })).toBeNull();
    expect(parseBudget(ok)).toEqual(ok);
  });
  it('guarda um nível de versão anterior', () => {
    const b2 = { ...ok, imprevistosPct: 5 };
    const r = withPrevious(withPrevious(null, ok), b2);
    expect(r.previous).toEqual({ months: ok.months, imprevistosPct: 10, updatedAt: ok.updatedAt, updatedBy: ok.updatedBy });
    expect(withPrevious(null, b2).previous).toBeUndefined();
  });
});

it('avgMonthly arredonda a média', () => {
  expect(avgMonthly([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])).toBe(7);
});

describe('revisão final', () => {
  it('linha antiga sem código entra em Outras na sugestão (média do ano)', () => {
    const ms = Array.from({ length: 12 }, (_, i) => month(`2026-${String(i + 1).padStart(2, '0')}`, i === 0 ? { extra: [L('', 'despesa', 1200)] } : {}));
    expect(suggestBudget(ms, DEFAULT_HEALTH, A, 2027, '2027-01')['outras-saidas']).toEqual(twelve(100));
  });
  it('sugestão nunca negativa', () => {
    const ms = Array.from({ length: 12 }, (_, i) => month(`2026-${String(i + 1).padStart(2, '0')}`, { extra: [L('2.1.1.03.0039', 'despesa', -5000)] }));
    expect(suggestBudget(ms, DEFAULT_HEALTH, A, 2027, '2027-01')['outras-saidas'].every(x => x >= 0)).toBe(true);
  });
  it('scaleMonths com mês negativo não gera negativo', () => {
    const r = scaleMonths([-100, 300, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 100);
    expect(r.every(x => x >= 0)).toBe(true);
    expect(r.reduce((t, x) => t + x, 0)).toBe(1200);
  });
});

describe('splitSavedBudget e metaSobra', () => {
  // 25% das doações no histórico: 1.1.1.01.0002 = 250, 1.1.1.01.0003 = 750 por mês
  const hist = Array.from({ length: 12 }, (_, i) => month(`2026-${String(i + 1).padStart(2, '0')}`, { extra: [L('1.1.1.01.0002', 'receita', 250), L('1.1.1.01.0003', 'receita', 750)] }));
  const base = (months: Record<string, number[]>): BudgetData => ({ months, imprevistosPct: 10 });
  it('divide a origem pela participação realizada', () => {
    const r = splitSavedBudget(base({ 'doacoes-dizimos': twelve(1000) }), A, hist, '2027-01');
    expect(r.months.doacoes).toEqual(twelve(250));
    expect(r.months['doacoes-dizimos']).toEqual(twelve(750));
  });
  it('sem histórico a origem fica inteira; destino já orçado não muda', () => {
    expect(splitSavedBudget(base({ 'doacoes-dizimos': twelve(1000) }), A, [], '2027-01').months.doacoes).toEqual(twelve(0));
    const b = base({ 'doacoes-dizimos': twelve(1000), doacoes: twelve(5) });
    expect(splitSavedBudget(b, A, hist, '2027-01')).toEqual(b);
  });
  it('duas áreas novas da mesma origem: 60/30/10', () => {
    const h = Array.from({ length: 12 }, (_, i) => month(`2026-${String(i + 1).padStart(2, '0')}`, { extra: [L('2.1.1.04.0002', 'despesa', 6000), L('2.1.1.04.0001', 'despesa', 3000), L('2.1.1.04.0003', 'despesa', 1000)] }));
    const r = splitSavedBudget(base({ taxas: twelve(10000) }), A, h, '2027-01');
    expect(r.months.taxas).toEqual(twelve(6000));
    expect(r.months.cartao).toEqual(twelve(3000));
    expect(r.months['taxas-municipais']).toEqual(twelve(1000));
  });
  it('parseBudget aceita metaSobraCents válida e rejeita negativa', () => {
    const b = { year: 2026, months: { x: twelve(1) }, imprevistosPct: 10, updatedAt: 'a', updatedBy: 'b' };
    expect(parseBudget({ ...b, metaSobraCents: 500000 })!.metaSobraCents).toBe(500000);
    expect(parseBudget({ ...b, metaSobraCents: -1 })).toBeNull();
  });
  it('divisão nunca gera centavos negativos e conserva o total, mesmo com origem líquida negativa', () => {
    const hist = Array.from({ length: 12 }, (_, i) => month(`2026-${String(i + 1).padStart(2, '0')}`, { extra: [L('2.1.1.04.0002', 'despesa', -500), L('2.1.1.04.0001', 'despesa', 100), L('2.1.1.04.0003', 'despesa', 100)] }));
    const saved = base({ taxas: twelve(1) });
    const r = splitSavedBudget(saved, A, hist, '2027-01');
    for (const id of ['taxas', 'cartao', 'taxas-municipais']) expect(r.months[id].every(x => x >= 0 && Number.isInteger(x))).toBe(true);
    expect(['taxas', 'cartao', 'taxas-municipais'].reduce((t, id) => t + r.months[id][0], 0)).toBe(1);
  });
  it('cartão em orçamento pré-divisão: sem dupla contagem', () => {
    const hist = Array.from({ length: 12 }, (_, i) => month(`2026-${String(i + 1).padStart(2, '0')}`, { extra: [L('2.1.1.04.0001', 'despesa', 3000), L('2.1.1.04.0002', 'despesa', 1000)] }));
    const r = splitSavedBudget(base({ taxas: twelve(4000) }), A, hist, '2027-01');
    expect(r.months.cartao[0] + r.months.taxas[0] + r.months['taxas-municipais'][0]).toBe(4000);
  });
});
