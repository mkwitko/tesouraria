import { describe, expect, it } from 'vitest';
import { DEFAULT_CASHBOXES, DEFAULT_RULES, applyRules, cashboxBalances, matchRule, resolveCashbox } from './cashboxes';
import type { Expense, Receipt } from './types';

const r = (cat: string, comp = '') => resolveCashbox('receita', cat, comp, DEFAULT_RULES, 'nucleo');

describe('resolveCashbox', () => {
  it('aplica regras iniciais', () => {
    expect(r('Bazar')).toBe('brecho');
    expect(r('Outras Receitas de Associados', 'feirinha ( Comissão)')).toBe('feirinha');
    expect(r('Outras Receitas de Associados')).toBe('nucleo');
    expect(r('Cantina Jovens')).toBe('jovens');
    expect(r('Cantina jóvens')).toBe('jovens');
  });
  it('maior prioridade vence; empate = primeira', () => {
    const rules = [
      { id: 'a', kind: 'receita' as const, category: 'x', cashboxId: 'A', priority: 1 },
      { id: 'b', kind: 'receita' as const, category: 'x', cashboxId: 'B', priority: 2 },
      { id: 'c', kind: 'receita' as const, category: 'x', cashboxId: 'C', priority: 2 },
    ];
    expect(resolveCashbox('receita', 'X', '', rules, 'd')).toBe('B');
  });
  it('só considera regras do mesmo tipo', () => {
    expect(resolveCashbox('despesa', 'Bazar', '', DEFAULT_RULES, 'nucleo')).toBe('nucleo');
  });
});

describe('applyRules', () => {
  it('preserva manualCashbox e define caixa nos demais', () => {
    const item = (category: string, extra = {}) => ({ beneficiary: 'A', memberSlug: 'a', description: category, category, complement: '', cents: 100, ...extra });
    const receipts: Receipt[] = [{ number: '1', date: '2026-10-01', month: '2026-10', payer: 'A', totalCents: 200, memberSlugs: ['a'], items: [item('Bazar'), item('Bazar', { cashboxId: 'jovens', manualCashbox: true })] }];
    const expenses: Expense[] = [{ number: 'D1', date: '2026-10-01', month: '2026-10', category: 'Taxas', docType: '', docNumber: '', supplier: '', cents: 5, notes: '' }];
    const out = applyRules(receipts, expenses, DEFAULT_RULES, 'nucleo');
    expect(out.receipts[0].items.map(i => i.cashboxId)).toEqual(['brecho', 'jovens']);
    expect(out.expenses[0].cashboxId).toBe('nucleo');
    expect(receipts[0].items[0].cashboxId).toBeUndefined();
  });
  it('caixas padrão: nucleo é o padrão', () => {
    expect(DEFAULT_CASHBOXES.filter(c => c.isDefault).map(c => c.id)).toEqual(['nucleo']);
    expect(DEFAULT_CASHBOXES.map(c => c.id)).toEqual(['nucleo', 'jovens', 'brecho', 'feirinha']);
  });
});

it('matchRule devolve a regra vencedora por prioridade', () => {
  const rules = [
    { id: 'a', kind: 'receita' as const, category: 'Bazar', cashboxId: 'brecho', priority: 1 },
    { id: 'b', kind: 'receita' as const, category: 'bazar', complementContains: 'feirinha', cashboxId: 'feirinha', priority: 2 },
  ];
  expect(matchRule('receita', 'Bazar', 'Feirinha de Natal', rules)?.id).toBe('b');
  expect(matchRule('receita', 'Bazar', '', rules)?.id).toBe('a');
  expect(matchRule('despesa', 'Bazar', '', rules)).toBeUndefined();
});

it('cashboxBalances: abertura + receitas − despesas; caixa sem cadastro aparece à parte', () => {
  const m = (r: Record<string, number>, d: Record<string, number>) => ({ receitasByCashbox: r, despesasByCashbox: d }) as never;
  const boxes = [{ ...DEFAULT_CASHBOXES[0], openingCents: 1000 }, DEFAULT_CASHBOXES[1]];
  const rows = cashboxBalances([m({ nucleo: 500, jovens: 200, 'sem-caixa': 50 }, { nucleo: 300 }), m({ jovens: 100 }, { jovens: 400 })], boxes);
  expect(rows.map(x => [x.id, x.balanceCents])).toEqual([['nucleo', 1200], ['jovens', -100], ['sem-caixa', 50]]);
});
