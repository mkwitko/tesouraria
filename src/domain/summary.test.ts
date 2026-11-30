import { describe, expect, it } from 'vitest';
import { buildMonthSummary } from './summary';
import type { Balancete, Expense, Receipt } from './types';

const bal = (r: number, d: number): Balancete => ({ month: '2026-10', openingCents: 0, lines: [], totalReceitasCents: r, totalDespesasCents: d, resultCents: r - d, accounts: [], totalAccountsCents: 0 });
const it_ = (slug: string, cents: number, cashboxId: string) => ({ beneficiary: slug, memberSlug: slug, description: '', category: 'M', complement: '', cents, cashboxId });
const receipts: Receipt[] = [
  { number: '1', date: '2026-10-01', month: '2026-10', payer: 'a', totalCents: 300, memberSlugs: ['a', 'b'], items: [it_('a', 100, 'nucleo'), it_('b', 150, 'brecho'), it_('a', 50, 'nucleo')] },
  { number: '2', date: '2026-10-02', month: '2026-10', payer: 'a', totalCents: 70, memberSlugs: ['a'], items: [it_('a', 70, 'jovens')] },
];
const expenses: Expense[] = [{ number: 'D1', date: '2026-10-03', month: '2026-10', category: 'T', docType: '', docNumber: '', supplier: '', cents: 90, notes: '', cashboxId: 'nucleo' }];

describe('buildMonthSummary', () => {
  it('soma por caixa e sócio e confere com o balancete', () => {
    const s = buildMonthSummary(bal(370, 90), receipts, expenses, { a: 'h' }, '2026-11-30T00:00:00Z');
    expect(s.receitasByCashbox).toEqual({ nucleo: 150, brecho: 150, jovens: 70 });
    expect(s.despesasByCashbox).toEqual({ nucleo: 90 });
    expect(s.memberTotals).toEqual({ a: 220, b: 150 });
    expect(s.receiptCount).toBe(2);
    expect(s.check).toEqual({ xlsxReceitasCents: 370, xlsxDespesasCents: 90, receitasMatch: true, despesasMatch: true });
    expect(s.sourceHashes).toEqual({ a: 'h' });
  });
  it('detecta divergência', () => {
    const s = buildMonthSummary(bal(371, 91), receipts, expenses, {}, 'x');
    expect(s.check).toMatchObject({ receitasMatch: false, despesasMatch: false });
  });
  it('soma por forma de pagamento quando há pagamentos', () => {
    const rs = [{ ...receipts[0], payments: [{ method: 'PIX', cents: 200 }, { method: 'Dinheiro', cents: 100 }] }, receipts[1]];
    const es = [{ ...expenses[0], payments: [{ method: 'PIX', cents: 90 }] }];
    const s = buildMonthSummary(bal(370, 90), rs, es, {}, 'x');
    expect(s.receitasByMethod).toEqual({ PIX: 200, Dinheiro: 100 });
    expect(s.despesasByMethod).toEqual({ PIX: 90 });
    expect(buildMonthSummary(bal(370, 90), receipts, expenses, {}, 'x').receitasByMethod).toBeUndefined();
  });
});
