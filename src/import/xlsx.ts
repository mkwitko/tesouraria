import * as XLSX from 'xlsx';
import { fromNumber, parseBRL } from '../domain/money';
import { memberSlug } from '../domain/members';
import type { Cents, Expense, Receipt, ReceiptItem } from '../domain/types';

const str = (v: unknown): string => (v === undefined || v === null ? '' : String(v).trim());
const blank = (v: unknown): boolean => str(v) === '';

function toCents(v: unknown): Cents {
  return typeof v === 'number' ? fromNumber(v) : parseBRL(str(v));
}

function toIsoDate(v: unknown): string {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(str(v));
  if (!m) throw new Error(`Data inválida: "${str(v)}"`);
  return `${m[3]}-${m[2]}-${m[1]}`;
}

export function splitDescription(d: string): { category: string; complement: string } {
  const i = d.indexOf(' - ');
  return i < 0 ? { category: d.trim(), complement: '' } : { category: d.slice(0, i).trim(), complement: d.slice(i + 3).trim() };
}

export function parseReceitasSheet(rows: unknown[][]): Receipt[] {
  const out: Receipt[] = [];
  let cur: Receipt | null = null;
  let beneficiary = '';
  const close = () => {
    if (!cur) return;
    const sum = cur.items.reduce((s, i) => s + i.cents, 0);
    if (sum !== cur.totalCents) throw new Error(`Recibo ${cur.number}: soma dos itens (${sum}) difere do total (${cur.totalCents})`);
    cur.memberSlugs = [...new Set(cur.items.map(i => i.memberSlug))];
    out.push(cur);
    cur = null;
  };
  for (const r of rows.slice(1)) {
    const [data, numero, nome, desc, valor] = r;
    if (!blank(data) && str(desc) === 'Total') {
      close();
      const date = toIsoDate(data);
      cur = { number: str(numero), date, month: date.slice(0, 7), payer: str(nome), totalCents: toCents(valor), items: [], memberSlugs: [] };
      beneficiary = cur.payer;
    } else if (!cur) {
      continue;
    } else if (blank(desc) && blank(valor)) {
      if (blank(nome)) close();
      else beneficiary = str(nome);
    } else if (blank(valor)) {
      continue; // linha de descrição complementar sem valor (layout real do Real Valor)
    } else {
      const { category, complement } = splitDescription(str(desc));
      const item: ReceiptItem = { beneficiary, memberSlug: memberSlug(beneficiary), description: str(desc), category, complement, cents: toCents(valor) };
      cur.items.push(item);
    }
  }
  close();
  return out;
}

export function parseDespesasSheet(rows: unknown[][]): Expense[] {
  const dash = (v: unknown) => (str(v) === '-' ? '' : str(v));
  return rows.slice(1)
    // cada documento anexo extra vira uma linha só com o número e "Abrir (n)"; não é outra despesa
    .filter(r => !blank(r[0]) && !(blank(r[1]) && blank(r[2]) && blank(r[6])))
    .map(r => {
    const date = toIsoDate(r[1]);
    // o Real Valor repete o número ao juntar uma despesa dividida em várias categorias ("D1 / D1 / D1")
    return { number: [...new Set(str(r[0]).split(' / '))].join(' / '), date, month: date.slice(0, 7), category: str(r[2]), docType: dash(r[3]), docNumber: dash(r[4]), supplier: dash(r[5]), cents: toCents(r[6]), notes: dash(r[8]) };
  });
}

export function readWorkbook(buf: ArrayBuffer): { kind: 'receitas' | 'despesas'; rows: unknown[][] } {
  const wb = XLSX.read(buf, { type: 'array' });
  for (const [name, kind] of [['Receitas', 'receitas'], ['Despesas', 'despesas']] as const) {
    if (wb.Sheets[name]) return { kind, rows: XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, defval: '', raw: true }) };
  }
  throw new Error('Planilha sem aba Receitas ou Despesas');
}
