import { fromNumber } from '../domain/money';
import { isPreliminary } from './emission';
import type { Balancete, BalanceteLine, Cents } from '../domain/types';

const MONTHS = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const text = (v: unknown) => (v === undefined || v === null ? '' : String(v));
const cents = (v: unknown): Cents => {
  if (typeof v !== 'number') throw new Error(`Balancete: valor inválido "${text(v)}"`);
  return fromNumber(v);
};

/** Balancete exportado em XLSX (mesmo resultado do parser de PDF). Prévio = emitido com o mês ainda aberto (ver `isPreliminary`). */
export function parseBalanceteSheet(rows: unknown[][]): Balancete {
  const hi = rows.findIndex(r => /^BALANCETE/i.test(text(r[0]).trim()));
  const mm = hi >= 0 ? /^(\S+)\s*\/\s*(\d{4})$/.exec(text(rows[hi + 1]?.[0]).trim()) : null;
  const mi = mm ? MONTHS.indexOf(plain(mm[1])) : -1;
  if (!mm || mi < 0) throw new Error('Balancete: mês não encontrado no título');
  const month = `${mm[2]}-${String(mi + 1).padStart(2, '0')}`;
  const preliminary = isPreliminary(month, rows.map(r => text(r[0])));

  let opening: Cents | null = null, totalR: Cents | null = null, totalD: Cents | null = null, result: Cents | null = null, total: Cents | null = null;
  const bal: BalanceteLine[] = [];
  const accounts: { name: string; cents: Cents }[] = [];
  let inAccounts = false, invest = 0;

  for (const r of rows.slice(hi + 2)) {
    const raw = text(r[0]), label = raw.trim();
    if (!label) continue;
    if (/^SALDO FINAL EM CONTAS/i.test(label)) { inAccounts = true; continue; }
    if (inAccounts) {
      if (label === 'TOTAL') { total = cents(r[1]); inAccounts = false; }
      else if (/^\s/.test(raw) && r[1] !== '') accounts.push({ name: label.split('\n')[0].trim(), cents: cents(r[1]) }); // linhas recuadas = contas; não recuadas = grupos
      continue;
    }
    if (/^SALDO ANTERIOR/i.test(label)) opening = cents(r[1]);
    else if (/^RECEITAS OPERACIONAIS$/i.test(label)) totalR = cents(r[1]);
    else if (label === 'DESPESAS') totalD = cents(r[1]);
    else if (/^INVESTIMENTOS\b/.test(label)) invest += cents(r[1]); // grupo 2.1.1.07: saída fora do total "DESPESAS"
    else if (/^RESULTADO DO PER[ÍI]ODO/i.test(label)) result = cents(r[1]);
    else {
      const m = /^(\d(?:\.\d+)+)\s+(.+)$/.exec(label);
      if (m && r[1] !== '') bal.push({ code: m[1], name: m[2].trim(), level: m[1].split('.').length, kind: m[1].startsWith('1.') ? 'receita' : 'despesa', cents: cents(r[1]) });
    }
  }

  if (opening === null || totalR === null || totalD === null || result === null || total === null) throw new Error('Balancete: campos obrigatórios ausentes (saldo anterior, totais, resultado ou TOTAL)');
  totalD += invest; // saídas = despesas + investimentos, como a planilha de despesas e o "Saídas" do resultado
  const sum = (k: 'receita' | 'despesa') => bal.filter(b => b.level === 4 && b.kind === k).reduce((s, b) => s + b.cents, 0);
  if (sum('receita') !== totalR) throw new Error(`Balancete: soma das receitas (${sum('receita')}) difere do total (${totalR})`);
  if (sum('despesa') !== totalD) throw new Error(`Balancete: soma das despesas (${sum('despesa')}) difere do total (${totalD})`);
  if (opening + result !== total) throw new Error(`Balancete: saldo anterior + resultado (${opening + result}) difere do total (${total})`);
  const accSum = accounts.reduce((s, a) => s + a.cents, 0);
  if (accSum !== total) throw new Error(`Balancete: soma das contas (${accSum}) difere do total (${total})`);

  return { month, openingCents: opening, lines: bal, totalReceitasCents: totalR, totalDespesasCents: totalD, resultCents: result, accounts, totalAccountsCents: total, ...(preliminary && { preliminary }) };
}
