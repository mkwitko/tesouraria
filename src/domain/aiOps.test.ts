import { describe, expect, it } from 'vitest';
import { DEFAULT_AREAS } from './areas';
import { aiContext, applyOps, type AiState } from './aiOps';
import type { MonthSummary } from './types';

const NOW = '2026-10';
const state = (): AiState => ({ areas: DEFAULT_AREAS, budgets: { 2026: { months: { cartao: Array(12).fill(10000), alimentacao: Array(12).fill(500) }, imprevistosPct: 10 } } });
const mk = (month: string): MonthSummary => ({
  month, balancete: { month, openingCents: 0, lines: [{ code: '2.1.1.03.0024', name: 'Compras de alimentação', level: 5, kind: 'despesa', cents: 12000 }], totalReceitasCents: 0, totalDespesasCents: 0, resultCents: 0, accounts: [], totalAccountsCents: 0 },
  receitasByCashbox: {}, despesasByCashbox: {}, receiptCount: 3, memberTotals: { 'Maria Aparecida Souza': 9900 }, check: { xlsxReceitasCents: 0, xlsxDespesasCents: 0, receitasMatch: true, despesasMatch: true }, importedAt: '', sourceHashes: {},
});

describe('applyOps', () => {
  it('set_budget altera só os meses pedidos', () => {
    const r = applyOps(state(), [{ op: 'set_budget', year: 2026, areaId: 'cartao', fromMonth: 11, toMonth: 12, cents: 63000 }], undefined, NOW);
    if (!r.ok) throw new Error(r.error);
    const m = r.state.budgets[2026].months.cartao;
    expect(m.slice(0, 10).every(v => v === 10000)).toBe(true);
    expect(m.slice(10)).toEqual([63000, 63000]);
    expect(r.touchedYears).toEqual([2026]);
    expect(r.areasChanged).toBe(false);
  });
  it('ano sem orçamento parte da sugestão', () => {
    const r = applyOps(state(), [{ op: 'set_budget', year: 2027, areaId: 'cartao', fromMonth: 1, toMonth: 7, cents: 1 }], () => ({ cartao: Array(12).fill(200), alimentacao: Array(12).fill(300) }), NOW);
    if (!r.ok) throw new Error(r.error);
    expect(r.state.budgets[2027].months.cartao).toEqual([1, 1, 1, 1, 1, 1, 1, 200, 200, 200, 200, 200]);
    expect(r.state.budgets[2027].months.alimentacao[0]).toBe(300);
    expect(r.touchedYears).toEqual([2027]);
  });
  it('lote com op inválida não aplica nada', () => {
    const s = state(), snap = JSON.stringify(s);
    const r = applyOps(s, [{ op: 'set_nature', areaId: 'cartao', nature: 'fixo' }, { op: 'set_budget', year: 2026, areaId: 'cartao', fromMonth: 13, toMonth: 13, cents: 1 }], undefined, NOW);
    expect(r.ok).toBe(false);
    expect(JSON.stringify(s)).toBe(snap);
  });
  it.each([
    [{ op: 'create_area', id: 'cartao', name: 'X', side: 'saida', nature: 'fixo' }],
    [{ op: 'create_area', id: 'Ruim Id', name: 'X', side: 'saida', nature: 'fixo' }],
    [{ op: 'set_nature', areaId: 'cartao', nature: 'x' }],
    [{ op: 'set_nature', areaId: 'fundos-entrada', nature: 'fixo' }],
    [{ op: 'set_budget', year: 2030, areaId: 'cartao', fromMonth: 1, toMonth: 1, cents: 1 }],
    [{ op: 'set_budget', year: 2026, areaId: 'cartao', fromMonth: 1, toMonth: 1, cents: 1.5 }],
    [{ op: 'set_imprevistos_pct', year: 2026, pct: 80 }],
    [{ op: 'move_account', code: '2.1.1.03.0024', kind: 'despesa', areaId: 'mensalidades' }],
    [{ op: 'rename_area', areaId: 'nao-existe', name: 'Z' }],
  ] as const)('rejeita %j', o => {
    expect(applyOps(state(), [o as never], undefined, NOW).ok).toBe(false);
  });
  it('move_account rejeita código fora das contas conhecidas', () => {
    const op = { op: 'move_account', code: '2.1.1.03.0777', kind: 'despesa', areaId: 'cartao' } as const;
    expect(applyOps({ ...state(), codes: ['2.1.1.03.0024'] }, [op], undefined, NOW).ok).toBe(false);
    expect(applyOps({ ...state(), codes: ['2.1.1.03.0777'] }, [op], undefined, NOW).ok).toBe(true);
  });
  it('ano salvo sem a chave da área parte da sugestão, não de zeros', () => {
    const r = applyOps(state(), [{ op: 'set_budget', year: 2026, areaId: 'taxas', fromMonth: 11, toMonth: 12, cents: 63000 }], () => ({ taxas: Array(12).fill(700) }), NOW);
    if (!r.ok) throw new Error(r.error);
    expect(r.state.budgets[2026].months.taxas).toEqual([...Array(10).fill(700), 63000, 63000]);
  });
  it('mais de 50 operações -> rejeita', () => {
    const op = { op: 'set_imprevistos_pct', year: 2026, pct: 5 } as const;
    expect(applyOps(state(), Array(51).fill(op), undefined, NOW).ok).toBe(false);
    expect(applyOps(state(), Array(50).fill(op), undefined, NOW).ok).toBe(true);
  });
  it('cria área, move conta e renomeia em sequência', () => {
    const r = applyOps(state(), [
      { op: 'create_area', id: 'seguro', name: 'Seguro', side: 'saida', nature: 'fixo' },
      { op: 'move_account', code: '2.1.1.03.0099', kind: 'despesa', areaId: 'seguro' },
      { op: 'rename_area', areaId: 'seguro', name: 'Seguros' },
      { op: 'set_budget', year: 2026, areaId: 'seguro', fromMonth: 1, toMonth: 12, cents: 5000 },
    ], undefined, NOW);
    if (!r.ok) throw new Error(r.error);
    expect(r.state.areas.find(a => a.id === 'seguro')).toMatchObject({ name: 'Seguros', nature: 'fixo', prefixes: ['2.1.1.03.0099'] });
    expect(r.areasChanged).toBe(true);
  });
});

describe('aiContext', () => {
  it('só agregados: sem nome de sócio nem recibos', () => {
    const months = Array.from({ length: 12 }, (_, i) => mk(`2025-${String(i + 1).padStart(2, '0')}`));
    const json = JSON.stringify(aiContext(DEFAULT_AREAS, months, state().budgets, NOW));
    expect(json).not.toContain('Maria');
    expect(json).not.toContain('9900');
    expect(json).toContain('2.1.1.03.0024');
    expect(json).toContain('"mediaMensalCents":');
    expect(JSON.stringify(aiContext(DEFAULT_AREAS, months.slice(0, 4), state().budgets, NOW))).toContain('"mediaMensalCents":12000');
  });
});
