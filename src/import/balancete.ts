import { parseBRL } from '../domain/money';
import { isPreliminary } from './emission';
import type { Balancete, BalanceteLine, Cents } from '../domain/types';

const MONTHS = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const GROUPS = ['contas bancarias', 'conta transitoria', 'carteira'];
const VALUE = String.raw`(-?\s*R\$\s*[\d.,]+)\s*$`;

const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

function valueOf(line: string, label: RegExp): Cents | null {
  const m = new RegExp(`^\\s*${label.source}\\s+${VALUE}`, 'i').exec(line);
  return m ? parseBRL(m[1].replace(/\s+/g, '')) : null;
}

export function parseBalanceteText(input: string[]): Balancete {
  const clean = input.map(l => l.trim()).filter(l => l && !/^P[áa]gina \d+ de \d+$/i.test(l) && !/^Emitido em/i.test(l));
  // o PDF real às vezes quebra "rótulo" e "R$ valor" em linhas separadas: junta-os
  const lines: string[] = [];
  for (const l of clean) {
    if (/^-?\s*R\$\s*[\d.,]+$/.test(l) && lines.length && !/R\$/.test(lines[lines.length - 1])) lines[lines.length - 1] += `  ${l}`;
    else lines.push(l);
  }
  const hi = lines.findIndex(l => /^BALANCETE/i.test(l));
  const mm = hi >= 0 ? /^(\S+)\s+de\s+(\d{4})$/i.exec(lines[hi + 1] ?? '') : null;
  const mi = mm ? MONTHS.indexOf(plain(mm[1])) : -1;
  if (!mm || mi < 0) throw new Error('Balancete: mês não encontrado no título');
  const month = `${mm[2]}-${String(mi + 1).padStart(2, '0')}`;
  const preliminary = isPreliminary(month, input);

  let opening: Cents | null = null, totalR: Cents | null = null, totalD: Cents | null = null, result: Cents | null = null, total: Cents | null = null;
  const bal: BalanceteLine[] = [];
  const accounts: { name: string; cents: Cents }[] = [];
  const seenGroup = new Set<string>();
  let inAccounts = false, invest = 0;

  for (const l of lines) {
    if (/^SALDO FINAL EM CONTAS/i.test(l)) { inAccounts = true; continue; }
    if (inAccounts) {
      const t = valueOf(l, /TOTAL/);
      if (t !== null) { total = t; inAccounts = false; continue; }
      const m = new RegExp(`^(.+?)\\s+${VALUE}`).exec(l);
      if (!m) continue; // linha descritiva sem valor
      const name = m[1].trim(), key = plain(name);
      // grupo = primeira ocorrência do nome; "Contas Bancárias" nunca é conta (o detalhe é o banco)
      if (GROUPS.includes(key) && (key === 'contas bancarias' || !seenGroup.has(key))) { seenGroup.add(key); continue; }
      accounts.push({ name, cents: parseBRL(m[2].replace(/\s+/g, '')) });
      continue;
    }
    let v: Cents | null;
    if ((v = valueOf(l, /SALDO ANTERIOR/)) !== null) opening = v;
    else if ((v = valueOf(l, /RECEITAS OPERACIONAIS/)) !== null) totalR = v;
    else if ((v = valueOf(l, /DESPESAS/)) !== null && /^DESPESAS\b/.test(l)) totalD = v;
    else if (/^INVESTIMENTOS\b/.test(l) && (v = valueOf(l, /INVESTIMENTOS[^R]*/)) !== null) invest += v; // grupo 2.1.1.07: saída fora do total "DESPESAS"
    else if ((v = valueOf(l, /RESULTADO DO PER[ÍI]ODO/)) !== null) result = v;
    else {
      const m = new RegExp(`^(\\d(?:\\.\\d+)+)\\s+(.+?)\\s+${VALUE}`).exec(l);
      if (m) bal.push({ code: m[1], name: m[2], level: m[1].split('.').length, kind: m[1].startsWith('1.') ? 'receita' : 'despesa', cents: parseBRL(m[3].replace(/\s+/g, '')) });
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
