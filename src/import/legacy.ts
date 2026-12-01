import { memberSlug } from '../domain/members';
import { parseBRL } from '../domain/money';
import type { Balancete, BalanceteLine, Cents, Expense, Receipt, ReceiptItem } from '../domain/types';
import { isPreliminary } from './emission';
import type { Pagamentos } from './pagamentos';

/**
 * Relatórios em PDF do Real Valor antigo (até meados de 2026): Balancete de verificação, Relatório de Entradas e
 * Relatório de Saídas e Entrada por forma de pagamento. Trabalham sobre as linhas de pdfToLines (itens da mesma altura unidos por dois espaços).
 */

const MONEY = String.raw`-?\d{1,3}(?:\.\d{3})*,\d{2}`;
const VALUED = new RegExp(`^(.+?)\\s+(${MONEY})$`);
const ABBR = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const words = (s: string) => s.split(/\s{2,}/).join(' ').trim();
const money = (s: string): Cents => parseBRL(s);

/** Sem cabeçalho/rodapé de página do navegador; ligaduras ("ﬁ") desfeitas. */
const HEADERS = [/Real Valor - Sistema Financeiro/i, /^https?:\/\//i, /^Operador:/i, /^\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}$/, // cabeçalho/rodapé e CNPJ
  /^Recibo\s+Tipo de Entrada\s+Valor$/i, /^Forma(\s+Tipo)?$/i, /^Pagamento(\s+Docto\.?)?$/i, /^Tipo de Despesa\s+Data\b/i, /^Recibo\s+Data\s+Nome do S[óo]cio/i]; // cabeçalho das colunas
const clean = (input: string[]) => input.map(l => l.normalize('NFKC').trim()).filter(l => l && !HEADERS.some(h => h.test(l)));

export type LegacyKind = 'balancete' | 'receitas' | 'despesas' | 'pagamentos';
/** Tipo do relatório antigo pelo título; null se não é do Real Valor antigo. */
export function legacyKind(lines: string[]): LegacyKind | null {
  const top = lines.slice(0, 15).map(x => x.trim());
  if (top.some(l => /^Receitas\s*-\s*m[eê]s:/i.test(l)) && top.some(l => /Nome do S[óo]cio Pagante/i.test(l))) return 'pagamentos'; // mesmo título das Entradas
  if (top.some(l => /^Despesas\s*-\s*m[eê]s:/i.test(l)) && top.some(l => /^Forma(\s+Tipo)?$/i.test(l))) return 'pagamentos'; // Saída por forma de pagamento (C3): mesmo título das Saídas
  for (const l of top) {
    if (/^BALANCETE\b.*DE VERIFICA[ÇC][ÃA]O\s*-\s*M[ÊE]S:/i.test(l)) return 'balancete';
    if (/^Receitas\s*-\s*m[eê]s:\s*\d{2}\/\d{4}/i.test(l)) return 'receitas';
    if (/^Despesas\s*-\s*m[eê]s:\s*\d{2}\/\d{4}/i.test(l)) return 'despesas';
  }
  return null;
}

/** Mês do título ("Receitas/Despesas - mes: 05/2025"): o relatório é do mês do título mesmo com lançamentos datados no mês seguinte. */
export function legacyTitleMonth(lines: string[]): string | null {
  const m = lines.slice(0, 15).map(l => /^(?:Receitas|Despesas)\s*-\s*m[eê]s:\s*(\d{2})\/(\d{4})/i.exec(l.trim())).find(Boolean);
  return m ? `${m[2]}-${m[1]}` : null;
}

/**
 * Balancete antigo: linhas só com o nome da conta (code '' e level 0) até o mapeamento de contas dar o código
 * (ver resolveLegacy em domain/accounts). Prévio pela data de impressão do cabeçalho (ver isPreliminary).
 */
export function parseLegacyBalancete(input: string[]): Balancete {
  const lines = clean(input);
  const t = lines.map(l => /^BALANCETE\b.*M[ÊE]S:\s*(\p{L}{3})\/(\d{4})/iu.exec(l)).find(Boolean);
  const mi = t ? ABBR.indexOf(plain(t[1])) : -1;
  if (!t || mi < 0) throw new Error('Balancete antigo: mês não encontrado no título');
  const month = `${t[2]}-${String(mi + 1).padStart(2, '0')}`;
  // sem "Emitido em": a data de impressão do cabeçalho ("06/02/2024, 18:21") faz o papel, com a mesma regra (até o fim do mês = prévio)
  const printed = input.map(l => /^(\d{2})\/(\d{2})\/(\d{4}),\s*\d{1,2}:\d{2}/.exec(l.trim())).find(Boolean);
  const preliminary = isPreliminary(month, printed ? [`Emitido em: ${printed[1]}/${printed[2]}/${printed[3]}`] : []);
  let section: 'anterior' | 'receita' | 'despesa' | null = null, pending = '';
  const v: Record<'caixaAnt' | 'bancoAnt' | 'opening' | 'totalR' | 'totalD' | 'result' | 'caixa' | 'banco' | 'total', Cents | null> =
    { caixaAnt: null, bancoAnt: null, opening: null, totalR: null, totalD: null, result: null, caixa: null, banco: null, total: null };
  const out: BalanceteLine[] = [];
  for (const l of lines) {
    if (/^SALDO ANTERIOR\s+VALOR$/i.test(l)) { section = 'anterior'; continue; }
    if (/^ENTRADAS\s+VALOR$/i.test(l)) { section = 'receita'; pending = ''; continue; }
    if (/^SA[ÍI]DAS\s+VALOR$/i.test(l)) { section = 'despesa'; pending = ''; continue; }
    const m = VALUED.exec(l);
    if (!m) { if (section === 'receita' || section === 'despesa') pending = `${pending} ${words(l)}`.trim(); continue; } // nome quebrado em duas linhas
    const label = words(m[1]), c = money(m[2]);
    if (section === 'anterior' && /^Saldo em caixa$/i.test(label)) v.caixaAnt = c;
    else if (section === 'anterior' && /^Saldo em banco$/i.test(label)) v.bancoAnt = c;
    else if (/^Saldo Total Anterior$/i.test(label)) { v.opening = c; section = null; }
    else if (/^Total Entradas$/i.test(label)) { v.totalR = c; section = null; }
    else if (/^Total Sa[íi]das$/i.test(label)) { v.totalD = c; section = null; }
    else if (/^Entradas do M[êe]s - Sa[íi]das do M[êe]s$/i.test(label)) v.result = c;
    else if (/^SALDO CAIXA\b/i.test(label)) v.caixa = c;
    else if (/^SALDO BANCO$/i.test(label)) v.banco = c;
    else if (/^Saldo Total em:/i.test(label)) v.total = c;
    else if (section === 'receita' || section === 'despesa') { out.push({ code: '', name: `${pending} ${label}`.trim(), level: 0, kind: section, cents: c }); pending = ''; }
  }
  const miss = Object.entries(v).filter(([k, x]) => x === null && k !== 'caixaAnt' && k !== 'bancoAnt').map(([k]) => k);
  if (miss.length) throw new Error(`Balancete antigo: campos obrigatórios ausentes (${miss.join(', ')})`);
  const n = v as Record<keyof typeof v, Cents>;
  const sum = (k: BalanceteLine['kind']) => out.filter(l => l.kind === k).reduce((s, l) => s + l.cents, 0);
  if (sum('receita') !== n.totalR) throw new Error(`Balancete antigo: soma das entradas (${sum('receita')}) difere do total (${n.totalR})`);
  if (sum('despesa') !== n.totalD) throw new Error(`Balancete antigo: soma das saídas (${sum('despesa')}) difere do total (${n.totalD})`);
  if (v.caixaAnt !== null && v.bancoAnt !== null && v.caixaAnt + v.bancoAnt !== n.opening) throw new Error('Balancete antigo: caixa + banco anteriores difere do saldo total anterior');
  if (n.totalR - n.totalD !== n.result) throw new Error(`Balancete antigo: entradas - saídas (${n.totalR - n.totalD}) difere do resultado (${n.result})`);
  if (n.opening + n.result !== n.total) throw new Error(`Balancete antigo: saldo anterior + resultado (${n.opening + n.result}) difere do saldo total (${n.total})`);
  if (n.caixa + n.banco !== n.total) throw new Error(`Balancete antigo: caixa + banco (${n.caixa + n.banco}) difere do saldo total (${n.total})`);
  return {
    month, openingCents: n.opening, lines: out, totalReceitasCents: n.totalR, totalDespesasCents: n.totalD, resultCents: n.result,
    accounts: [{ name: 'Caixa (valor em mãos)', cents: n.caixa }, { name: 'Banco', cents: n.banco }], totalAccountsCents: n.total, ...(preliminary && { preliminary }),
  };
}

/** Relatório de Entradas: um recibo por "Nº: 0001/2024 <sócio>"; cancelados e reservados ficam de fora. */
export function parseLegacyEntradas(input: string[]): Receipt[] {
  const out: Receipt[] = [];
  let cur: { number: string; payer: string; items: ReceiptItem[]; pending: string; needPayer: boolean } | null = null;
  let total: Cents | null = null;
  const noTotal = () => { if (cur?.items.length) throw new Error(`Recibo ${cur.number}: sem a linha "Em:" com o total do recibo`); };
  for (const l of clean(input)) {
    let m: RegExpExecArray | null;
    if ((m = /^N[º°o]\.?:?\s*(\d+)\/(\d{4})\b\s*(.*)$/i.exec(l))) {
      noTotal();
      const payer = words(m[3]); // mesmo formato do Real Valor atual (0001-2024)
      cur = { number: `${m[1]}-${m[2]}`, payer, items: [], pending: '', needPayer: !payer };
    } else if ((m = new RegExp(`^Total Geral:\\s*(${MONEY})$`, 'i').exec(l))) {
      noTotal(); total = money(m[1]); cur = null;
    } else if (!cur) {
      continue; // cabeçalho, observação do recibo ou "Cancelado por"
    } else if (/^\(RECIBO (CANCELADO|RESERVADO)\)/i.test(l)) {
      cur = null;
    } else if ((m = new RegExp(`^Em:\\s*(\\d{2})/(\\d{2})/(\\d{4}).*Total do Recibo:\\s*(${MONEY})$`, 'i').exec(l))) {
      const date = `${m[3]}-${m[2]}-${m[1]}`, totalCents = money(m[4]);
      const sum = cur.items.reduce((s, i) => s + i.cents, 0);
      if (sum !== totalCents) throw new Error(`Recibo ${cur.number}: soma dos itens (${sum}) difere do total (${totalCents})`);
      const payer = cur.payer || 'Não identificado'; // recibo impresso sem sócio (ex.: dízimo anônimo): slug vazio quebraria o id
      const items = cur.items.map(i => (i.beneficiary ? i : { ...i, beneficiary: payer, memberSlug: memberSlug(payer) }));
      out.push({ number: cur.number, date, month: date.slice(0, 7), payer, totalCents, items, memberSlugs: [...new Set(items.map(i => i.memberSlug))] });
      cur = null;
    } else if (cur.needPayer && !VALUED.test(l)) {
      cur.payer = words(l); cur.needPayer = false; // pdf.js às vezes põe o sócio na linha abaixo do "Nº:"
    } else if ((m = VALUED.exec(l))) {
      cur.needPayer = false;
      const name = `${cur.pending} ${words(m[1])}`.trim(); // categoria atual vem do mapeamento de contas (resolveLegacyBundle)
      cur.items.push({ beneficiary: cur.payer, memberSlug: memberSlug(cur.payer), description: name, category: '', complement: '', cents: money(m[2]), legacyCategory: name });
      cur.pending = '';
    } else {
      cur.pending = `${cur.pending} ${words(l)}`.trim(); // tipo de entrada quebrado em duas linhas
    }
  }
  noTotal();
  if (total === null) throw new Error('Relatório de Entradas: "Total Geral" não encontrado');
  const sum = out.reduce((s, r) => s + r.totalCents, 0);
  if (sum !== total) throw new Error(`Relatório de Entradas: soma dos recibos (${sum}) difere do Total Geral (${total})`);
  return out;
}

const dash = (s: string) => (s.trim() === '-' ? '' : words(s));
const DATE = /^(\d{2})\/(\d{2})\/(\d{4})$/;
const isMoney = (s: string | undefined) => !!s && new RegExp(`^${MONEY}$`).test(s);
interface Row { i: number; cat: string; date: string; docType: string; docNumber: string; supplier: string; cents: Cents }

/** Linha de despesa: "[Tipo de Despesa]  data  Tipo Docto  Número  [Fornecedor]  Valor" (o que falta veio quebrado acima e abaixo). */
function rowOf(l: string, i: number): Row | null {
  const t = l.split(/\s{2,}/);
  const d = t.findIndex(x => DATE.test(x));
  const numOnly = t.length - d - 1 === 2 && /^\d+$/.test(t[d + 1] ?? ''); // tipo de documento e fornecedor quebrados: só o número
  if (d < 0 || d > 1 || !isMoney(t[t.length - 1]) || (t.length - d - 1 < 3 && !numOnly)) return null;
  const after = t.slice(d + 1), cents = money(after.pop()!);
  if (numOnly) after.push('');
  const [, dd, mm, yy] = DATE.exec(t[d])!;
  if (after.length === 2 && /^(\d+|-)$/.test(after[0]) && !/^(\d+|-)$/.test(after[1])) after.unshift(''); // tipo de documento quebrado ("Nota" acima, "Fiscal" abaixo): só número e fornecedor
  return { i, cat: d === 1 ? t[0] : '', date: `${yy}-${mm}-${dd}`, docType: after[0], docNumber: after[1], supplier: after.slice(2).join(' '), cents };
}

/**
 * Relatório de Saídas, agrupado por tipo de despesa ("Total do Grupo:"). Uma célula longa (tipo ou fornecedor) quebra
 * em duas linhas centradas na linha do lançamento: metade na linha de cima, metade na de baixo. A linha seguinte
 * (que não é lançamento nem total) é a observação. Sem número no relatório: o id é L<mês>-<ordem>.
 */
export function parseLegacySaidas(input: string[]): Expense[] {
  const lines = clean(input);
  const h = lines.findIndex(l => /^Despesas\s*-\s*m[eê]s:/i.test(l));
  const hm = h >= 0 ? /(\d{2})\/(\d{4})/.exec(lines[h]) : null;
  if (!hm) throw new Error('Relatório de Saídas: mês não encontrado no título');
  const used = new Set<number>(), out: Expense[] = [];
  const rows = new Map<number, Row>();
  lines.forEach((l, i) => { const r = i > h ? rowOf(l, i) : null; if (r) rows.set(i, r); });
  const total = (l: string, label: string) => { const m = new RegExp(`^${label}:\\s*(${MONEY})$`, 'i').exec(l); return m ? money(m[1]) : null; };
  const free = (i: number) => i > h && i < lines.length && !rows.has(i) && !used.has(i) && total(lines[i], 'Total (?:do Grupo|Geral)') === null;
  let group: Expense[] = [], grand: Cents | null = null, seq = 0;
  for (let i = h + 1; i < lines.length; i++) {
    const r = rows.get(i);
    if (r) {
      const missing = [!r.cat && 'cat', !r.docType && 'docType', !r.supplier && 'supplier'].filter(Boolean) as ('cat' | 'docType' | 'supplier')[]; // ordem das colunas
      if (missing.length) {
        const parts = [i - 1, i + 1].map(j => (free(j) ? lines[j].split(/\s{2,}/) : null));
        if (parts.some(p => p?.length !== missing.length)) throw new Error(`Relatório de Saídas: não consegui ler a linha de ${lines[i]}`);
        missing.forEach((k, n) => { r[k] = `${parts[0]![n]} ${parts[1]![n]}`; });
        used.add(i - 1); used.add(i + 1);
      }
      const notes: string[] = [];
      const wrapped = (j: number) => { const n = rows.get(j); return !!n && (!n.cat || !n.docType || !n.supplier); };
      for (let j = used.has(i + 1) ? i + 2 : i + 1; free(j) && !wrapped(j + 1); j++) { notes.push(words(lines[j])); used.add(j); }
      group.push({ number: `L${hm[2]}-${hm[1]}-${String(++seq).padStart(3, '0')}`, date: r.date, month: r.date.slice(0, 7), category: '', legacyCategory: words(r.cat), docType: dash(r.docType), docNumber: dash(r.docNumber), supplier: dash(r.supplier), cents: r.cents, notes: notes.join(' ') });
      continue;
    }
    const g = total(lines[i], 'Total do Grupo');
    if (g !== null) {
      const s = group.reduce((t, e) => t + e.cents, 0);
      if (s !== g) throw new Error(`Relatório de Saídas: soma do grupo ${group[0]?.legacyCategory ?? ''} (${s}) difere do total do grupo (${g})`);
      out.push(...group); group = [];
      continue;
    }
    const gg = total(lines[i], 'Total Geral');
    if (gg !== null) grand = gg;
  }
  if (group.length) throw new Error('Relatório de Saídas: grupo sem "Total do Grupo"');
  if (grand === null) throw new Error('Relatório de Saídas: "Total Geral" não encontrado');
  const sum = out.reduce((t, e) => t + e.cents, 0);
  if (sum !== grand) throw new Error(`Relatório de Saídas: soma das despesas (${sum}) difere do Total Geral (${grand})`);
  return out;
}

/**
 * Entrada por forma de pagamento: "<Forma>  <Recibo 0053/2024>  <Data>  <Sócio>  <Valor>", "Total <Forma>:" por forma e
 * "Total Geral:". Só receitas (scope 'receitas': as despesas do mês não são conferidas por este relatório).
 * Com o título de Despesas (Saída por forma de pagamento, C3) lê só despesas (ver parseLegacySaidaPagamentos).
 */
export function parseLegacyPagamentos(input: string[]): Pagamentos {
  if (input.slice(0, 15).some(l => /^Despesas\s*-\s*m[eê]s:/i.test(l.trim()))) return parseLegacySaidaPagamentos(input);
  const lines = clean(input);
  const hm = lines.map(l => /^Receitas\s*-\s*m[eê]s:\s*(\d{2})\/(\d{4})/i.exec(l)).find(Boolean);
  if (!hm) throw new Error('Entrada por forma de pagamento: mês não encontrado no título');
  const out: Pagamentos = { month: `${hm[2]}-${hm[1]}`, receitas: [], despesas: [], scope: 'receitas' };
  const row = new RegExp(`^(.+?)\\s{2,}(\\d+)/(\\d{4})\\s{2,}\\d{2}/\\d{2}/\\d{4}\\b.*?\\s(${MONEY})$`);
  const byMethod = new Map<string, Cents>();
  let grand: Cents | null = null;
  for (const l of lines) {
    let m: RegExpExecArray | null;
    if ((m = row.exec(l))) {
      const method = words(m[1]), cents = money(m[4]);
      out.receitas.push({ number: `${m[2]}-${m[3]}`, method, cents }); // mesmo número do Relatório de Entradas
      byMethod.set(method, (byMethod.get(method) ?? 0) + cents);
    } else if ((m = new RegExp(`^Total Geral:\\s*(${MONEY})$`, 'i').exec(l))) grand = money(m[1]);
    else if ((m = new RegExp(`^Total (.+?):\\s*(${MONEY})$`, 'i').exec(l))) {
      const s = byMethod.get(m[1].trim()) ?? 0;
      if (s !== money(m[2])) throw new Error(`Entrada por forma de pagamento: soma de ${m[1].trim()} (${s}) difere do total (${money(m[2])})`);
    }
  }
  if (grand === null) throw new Error('Entrada por forma de pagamento: "Total Geral" não encontrado');
  const sum = out.receitas.reduce((s, r) => s + r.cents, 0);
  if (sum !== grand) throw new Error(`Entrada por forma de pagamento: soma das linhas (${sum}) difere do Total Geral (${grand})`);
  return out;
}

/**
 * Saída por forma de pagamento (C3): "<Forma>  [Tipo de Despesa]  <Data>  [Tipo Docto]  <Número>  <Fornecedor>  <Valor>",
 * observação na linha seguinte, "Total do Grupo:" por forma e "Total Geral:". Tipo de despesa quebrado em duas linhas
 * (metade acima, metade abaixo da linha do lançamento) é recomposto; tipo de documento e fornecedor não são necessários
 * para casar com as despesas (ver mergePayments), então só a categoria é lida por melhor esforço.
 */
export function parseLegacySaidaPagamentos(input: string[]): Pagamentos {
  const lines = clean(input);
  const hm = lines.map(l => /^Despesas\s*-\s*m[eê]s:\s*(\d{2})\/(\d{4})/i.exec(l)).find(Boolean);
  if (!hm) throw new Error('Saída por forma de pagamento: mês não encontrado no título');
  const out: Pagamentos = { month: `${hm[2]}-${hm[1]}`, receitas: [], despesas: [], scope: 'despesas' };
  const rowOf = (l: string) => {
    const t = l.split(/\s{2,}/), d = t.findIndex(x => DATE.test(x));
    if (d < 1 || d > 2 || !isMoney(t[t.length - 1])) return null;
    const after = t.slice(d + 1, -1), [, dd, mm, yy] = DATE.exec(t[d])!;
    return { method: t[0], cat: d === 2 ? t[1] : '', date: `${yy}-${mm}-${dd}`, supplier: after.length >= 3 ? after.slice(2).join(' ') : after.length === 2 ? after[1] : (after[0] ?? ''), cents: money(t[t.length - 1]) };
  };
  const total = (l: string, label: string) => { const m = new RegExp(`^${label}:\\s*(${MONEY})$`, 'i').exec(l); return m ? money(m[1]) : null; };
  const head = (j: number) => { const l = lines[j]; return l !== undefined && !rowOf(l) && total(l, 'Total (?:do Grupo|Geral)') === null ? l.split(/\s{2,}/)[0] : ''; };
  let group: number[] = [], grand: Cents | null = null;
  lines.forEach((l, i) => {
    const r = rowOf(l);
    if (r) {
      const cat = r.cat || `${head(i - 1)} ${head(i + 1)}`.trim(); // categoria quebrada: a linha do lançamento só traz a forma
      out.despesas.push({ date: r.date, supplier: dash(r.supplier), category: words(cat), method: words(r.method), cents: r.cents });
      group.push(out.despesas.length - 1);
      return;
    }
    const g = total(l, 'Total do Grupo');
    if (g !== null) {
      const s = group.reduce((t, j) => t + out.despesas[j].cents, 0);
      if (s !== g) throw new Error(`Saída por forma de pagamento: soma do grupo ${out.despesas[group[0]]?.method ?? ''} (${s}) difere do total do grupo (${g})`);
      group = [];
    } else grand = total(l, 'Total Geral') ?? grand;
  });
  if (group.length) throw new Error('Saída por forma de pagamento: grupo sem "Total do Grupo"');
  if (grand === null) throw new Error('Saída por forma de pagamento: "Total Geral" não encontrado');
  const sum = out.despesas.reduce((s, d) => s + d.cents, 0);
  if (sum !== grand) throw new Error(`Saída por forma de pagamento: soma das linhas (${sum}) difere do Total Geral (${grand})`);
  return out;
}
