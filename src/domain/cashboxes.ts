import type { Cashbox, CashboxRule, Expense, Receipt } from './types';

export const DEFAULT_CASHBOXES: Cashbox[] = [
  { id: 'nucleo', name: 'Núcleo', color: '#1d4ed8', active: true, isDefault: true, openingCents: 0 },
  { id: 'jovens', name: 'Jovens', color: '#059669', active: true, isDefault: false, openingCents: 0 },
  { id: 'brecho', name: 'Brechó', color: '#b45309', active: true, isDefault: false, openingCents: 0 },
  { id: 'feirinha', name: 'Feirinha', color: '#a21caf', active: true, isDefault: false, openingCents: 0 },
];

export const DEFAULT_RULES: CashboxRule[] = [
  { id: 'r-bazar', kind: 'receita', category: 'Bazar', cashboxId: 'brecho', priority: 1 },
  { id: 'r-feirinha', kind: 'receita', category: 'Outras Receitas de Associados', complementContains: 'feirinha', cashboxId: 'feirinha', priority: 1 },
  { id: 'r-cantina', kind: 'receita', category: 'Cantina Jovens', cashboxId: 'jovens', priority: 1 },
];

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export function resolveCashbox(kind: 'receita' | 'despesa', category: string, complement: string, rules: CashboxRule[], defaultId: string): string {
  let best: CashboxRule | undefined;
  for (const r of rules) {
    if (r.kind !== kind || norm(r.category) !== norm(category)) continue;
    if (r.complementContains && !norm(complement).includes(norm(r.complementContains))) continue;
    if (!best || r.priority > best.priority) best = r;
  }
  return best?.cashboxId ?? defaultId;
}

export function applyRules(receipts: Receipt[], expenses: Expense[], rules: CashboxRule[], defaultId: string): { receipts: Receipt[]; expenses: Expense[] } {
  return {
    receipts: receipts.map(r => ({ ...r, items: r.items.map(i => (i.manualCashbox ? i : { ...i, cashboxId: resolveCashbox('receita', i.category, i.complement, rules, defaultId) })) })),
    // despesas: o complemento é a observação
    expenses: expenses.map(e => (e.manualCashbox ? e : { ...e, cashboxId: resolveCashbox('despesa', e.category, e.notes, rules, defaultId) })),
  };
}
