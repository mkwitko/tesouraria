import type { Balancete, Cents, Expense, MonthSummary, Receipt } from './types';

const SEM_CAIXA = 'sem-caixa';

function add(rec: Record<string, Cents>, k: string, c: Cents) {
  rec[k] = (rec[k] ?? 0) + c;
}

export function buildMonthSummary(b: Balancete, receipts: Receipt[], expenses: Expense[], hashes: Record<string, string>, now: string): MonthSummary {
  const receitasByCashbox: Record<string, Cents> = {}, despesasByCashbox: Record<string, Cents> = {}, memberTotals: Record<string, Cents> = {};
  const rm: Record<string, Cents> = {}, dm: Record<string, Cents> = {};
  let xr = 0, xd = 0;
  for (const r of receipts) for (const p of r.payments ?? []) add(rm, p.method, p.cents);
  for (const e of expenses) for (const p of e.payments ?? []) add(dm, p.method, p.cents);
  for (const r of receipts) for (const i of r.items) {
    add(receitasByCashbox, i.cashboxId ?? SEM_CAIXA, i.cents);
    add(memberTotals, i.memberSlug, i.cents);
    xr += i.cents;
  }
  for (const e of expenses) { add(despesasByCashbox, e.cashboxId ?? SEM_CAIXA, e.cents); xd += e.cents; }
  return {
    ...(Object.keys(rm).length && { receitasByMethod: rm }), ...(Object.keys(dm).length && { despesasByMethod: dm }),
    month: b.month, balancete: b, receitasByCashbox, despesasByCashbox, receiptCount: receipts.length, memberTotals,
    check: { xlsxReceitasCents: xr, xlsxDespesasCents: xd, receitasMatch: xr === b.totalReceitasCents, despesasMatch: xd === b.totalDespesasCents },
    importedAt: now, sourceHashes: hashes,
  };
}
