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

export interface AccountGap { name: string; balanceteCents: Cents; planilhaCents: Cents }

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

/** Onde a planilha de despesas difere do balancete: compara cada conta-folha pelo nome com a soma das despesas daquela categoria. */
export function expenseGaps(b: Balancete, expenses: Expense[]): AccountGap[] {
  const lines = b.lines.filter(l => l.kind === 'despesa');
  const leaves = lines.filter(l => !lines.some(o => o.code.startsWith(l.code + '.')));
  const rows = new Map<string, AccountGap>();
  for (const l of leaves) rows.set(norm(l.name), { name: l.name, balanceteCents: l.cents, planilhaCents: 0 });
  for (const e of expenses) {
    const k = norm(e.category);
    const r = rows.get(k) ?? { name: e.category, balanceteCents: 0, planilhaCents: 0 };
    r.planilhaCents += e.cents;
    rows.set(k, r);
  }
  return [...rows.values()].filter(r => r.balanceteCents !== r.planilhaCents)
    .sort((a, b) => Math.abs(b.balanceteCents - b.planilhaCents) - Math.abs(a.balanceteCents - a.planilhaCents));
}
