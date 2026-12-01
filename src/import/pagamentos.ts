import { fromNumber } from '../domain/money';
import type { Cents, Expense, Month, Payment, Receipt } from '../domain/types';

const MONTHS = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const text = (v: unknown) => (v === undefined || v === null ? '' : String(v).trim());
const isoDate = (v: unknown) => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text(v)); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; };

export interface PagamentoReceita { number: string; method: string; cents: Cents }
export interface PagamentoDespesa { date: string; supplier: string; category: string; method: string; cents: Cents }
/** `receitasOnly`: relatório só de receitas (Real Valor antigo); as despesas não são conferidas. */
export interface Pagamentos { month: Month; receitas: PagamentoReceita[]; despesas: PagamentoDespesa[]; receitasOnly?: boolean }

/** Relatório por forma de pagamento: seções RECEITAS / DESPESAS, cada uma com blocos por forma (PIX, Dinheiro…). */
export function parsePagamentosSheet(rows: unknown[][]): Pagamentos {
  const mm = rows.slice(0, 10).map(r => /^(\S+)\s*\/\s*(\d{4})$/.exec(text(r[0]))).find(m => m && MONTHS.includes(plain(m[1])));
  if (!mm) throw new Error('Forma de pagamento: mês não encontrado no título');
  const month = `${mm[2]}-${String(MONTHS.indexOf(plain(mm[1])) + 1).padStart(2, '0')}`;
  const out: Pagamentos = { month, receitas: [], despesas: [] };
  let section: 'receitas' | 'despesas' | null = null, method = '';
  for (const r of rows) {
    const a = text(r[0]);
    if (a === 'RECEITAS') { section = 'receitas'; method = ''; continue; }
    if (a === 'DESPESAS') { section = 'despesas'; method = ''; continue; }
    if (!section || !a || a === 'Data' || /^(Subtotal|TOTAL)/i.test(a)) continue;
    if (!isoDate(a)) { if (text(r[1]) === '' && text(r[4]) === '') { method = a; continue; } throw new Error(`Forma de pagamento: data inválida "${a}"`); } // cabeçalho de forma
    if (!method) throw new Error('Forma de pagamento: linha sem forma de pagamento');
    if (typeof r[4] !== 'number') throw new Error(`Forma de pagamento: valor inválido "${text(r[4])}"`);
    const cents = fromNumber(r[4]);
    if (section === 'receitas') out.receitas.push({ number: text(r[1]), method, cents });
    else out.despesas.push({ date: isoDate(a), supplier: text(r[2]), category: text(r[3]), method, cents });
  }
  return out;
}

const addTo = (list: Payment[], method: string, cents: Cents) => { const p = list.find(x => x.method === method); if (p) p.cents += cents; else list.push({ method, cents }); };

/** Anexa `payments` a recibos (por número) e despesas (por data+fornecedor+categoria). Devolve cópias e avisos (nunca bloqueia). */
export function mergePayments(receipts: Receipt[] | undefined, expenses: Expense[] | undefined, p: Pagamentos): { receipts?: Receipt[]; expenses?: Expense[]; warnings: string[] } {
  const warnings: string[] = [];
  let outR: Receipt[] | undefined, outE: Expense[] | undefined;
  if (receipts) {
    const by = new Map<string, Payment[]>();
    for (const x of p.receitas) addTo(by.get(x.number) ?? by.set(x.number, []).get(x.number)!, x.method, x.cents);
    outR = receipts.map(r => {
      const pay = by.get(r.number);
      if (!pay) { warnings.push(`forma de pagamento: recibo ${r.number} ausente no relatório`); return r; }
      const sum = pay.reduce((s, x) => s + x.cents, 0);
      if (sum !== r.totalCents) warnings.push(`forma de pagamento: recibo ${r.number} soma ${sum} ≠ total ${r.totalCents} (centavos)`);
      return { ...r, payments: pay.map(x => ({ ...x })) };
    });
    const known = new Set(receipts.map(r => r.number));
    for (const n of by.keys()) if (!known.has(n)) warnings.push(`forma de pagamento: recibo ${n} não existe nas Receitas`);
  }
  if (expenses && p.receitasOnly) outE = expenses; // relatório só de receitas: despesas seguem como vieram
  else if (expenses) {
    const key = (d: string, s: string, c: string) => `${d}|${plain(s)}|${plain(c)}`;
    const by = new Map<string, Payment[]>();
    for (const x of p.despesas) addTo(by.get(key(x.date, x.supplier, x.category)) ?? by.set(key(x.date, x.supplier, x.category), []).get(key(x.date, x.supplier, x.category))!, x.method, x.cents);
    const groups = new Map<string, number>();
    for (const e of expenses) groups.set(key(e.date, e.supplier, e.category), (groups.get(key(e.date, e.supplier, e.category)) ?? 0) + 1);
    // despesa dividida em várias categorias: sem chave exata, as linhas do relatório com mesma data e fornecedor, ainda não usadas, que somam o valor
    const used = new Set(expenses.map(e => key(e.date, e.supplier, e.category)).filter(k => by.has(k)));
    const split = (e: Expense): Payment[] | undefined => {
      const rowsOf = p.despesas.filter(x => x.date === e.date && plain(x.supplier) === plain(e.supplier) && !used.has(key(x.date, x.supplier, x.category)));
      if (!rowsOf.length || rowsOf.reduce((s, x) => s + x.cents, 0) !== e.cents) return undefined;
      const pay: Payment[] = [];
      for (const x of rowsOf) { addTo(pay, x.method, x.cents); used.add(key(x.date, x.supplier, x.category)); }
      return pay;
    };
    outE = expenses.map(e => {
      const k = key(e.date, e.supplier, e.category);
      const pay = by.get(k) ?? split(e);
      if (!pay) { warnings.push(`forma de pagamento: despesa ${e.number} ausente no relatório`); return e; }
      if (by.has(k) && (groups.get(k) ?? 0) > 1) {
        // lançamentos idênticos na chave: desempata pelo valor, se for único entre eles e na linha do relatório
        const peers = expenses.filter(x => key(x.date, x.supplier, x.category) === k), rowsOf = p.despesas.filter(x => key(x.date, x.supplier, x.category) === k);
        const mine = rowsOf.filter(x => x.cents === e.cents);
        if (peers.filter(x => x.cents === e.cents).length === 1 && mine.length === 1) return { ...e, payments: [{ method: mine[0].method, cents: mine[0].cents }] };
        warnings.push(`forma de pagamento: despesa ${e.number} ambígua (mesma data, fornecedor e categoria)`); return e; } // ponytail: sem desempate de lançamentos idênticos
      const sum = pay.reduce((s, x) => s + x.cents, 0);
      if (sum !== e.cents) warnings.push(`forma de pagamento: despesa ${e.number} soma ${sum} ≠ valor ${e.cents} (centavos)`);
      return { ...e, payments: pay.map(x => ({ ...x })) };
    });
  }
  return { receipts: outR, expenses: outE, warnings };
}
