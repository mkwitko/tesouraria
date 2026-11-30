import * as XLSX from 'xlsx';
import { fromNumber } from '../domain/money';
import { memberSlug } from '../domain/members';
import type { DuesImport } from '../domain/dues';
import type { Month } from '../domain/types';

const ABBR = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const FULL = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const text = (v: unknown) => (v === undefined || v === null ? '' : String(v).trim());
const num = (v: unknown) => { if (typeof v !== 'number') throw new Error(`Mensalidades: valor inválido "${text(v)}"`); return fromNumber(v); };
const ym = (y: string, i: number): Month => `${y}-${String(i + 1).padStart(2, '0')}`;

function monthOf(v: unknown): Month {
  const m = /^(\p{L}{3})\/(\d{4})$/u.exec(text(v));
  const i = m ? ABBR.indexOf(plain(m[1])) : -1;
  if (!m || i < 0) throw new Error(`Mensalidades: mês inválido "${text(v)}"`);
  return ym(m[2], i);
}

/** Texto "Janeiro a Novembro de 2026" → meses do período. */
function periodOf(summary: unknown[][]): Month[] | null {
  for (const r of summary.slice(0, 10)) {
    const m = /^(\p{L}+)\s+a\s+(\p{L}+)\s+de\s+(\d{4})$/u.exec(text(r[0]));
    const a = m ? FULL.indexOf(plain(m[1])) : -1, b = m ? FULL.indexOf(plain(m[2])) : -1;
    if (m && a >= 0 && b >= a) return Array.from({ length: b - a + 1 }, (_, k) => ym(m[3], a + k));
  }
  return null;
}

export const isDuesWorkbook = (wb: XLSX.WorkBook) => !!wb.Sheets['Composição'];

/** Planilha de mensalidades (Composição + RESUMO da Visão mensal). Divergência entre RESUMO e Composição = erro. */
export function parseDuesWorkbook(wb: XLSX.WorkBook): DuesImport {
  const grid = (n: string) => XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[n], { header: 1, defval: '', raw: true });
  if (!wb.Sheets['Composição']) throw new Error('Mensalidades: aba Composição ausente');
  const comp = grid('Composição').slice(1).filter(r => text(r[0]));
  const members: DuesImport['members'] = new Map();
  const seen = new Set<Month>();
  const totals = { expectedCents: 0, paidCents: 0, openCents: 0 };
  for (const r of comp) {
    const name = text(r[0]), slug = memberSlug(name), month = monthOf(r[1]);
    const item = { month, charge: text(r[2]), origin: text(r[3]), installment: text(r[4]), cents: num(r[5]), paidCents: num(r[6]), openCents: num(r[7]), status: text(r[8]) };
    (members.get(slug) ?? members.set(slug, { name, items: [] }).get(slug)!).items.push(item);
    seen.add(month);
    totals.expectedCents += item.cents; totals.paidCents += item.paidCents; totals.openCents += item.openCents;
  }
  if (!comp.length) throw new Error('Mensalidades: Composição vazia');

  const vm = wb.Sheets['Visão mensal'] ? grid('Visão mensal') : [];
  const res = (label: string) => { const r = vm.find(x => text(x[0]) === label); return r ? num(r[1]) : null; };
  const resumo = { expectedCents: res('Previsto no período:'), paidCents: res('Recebido:'), openCents: res('Em aberto:') };
  if (resumo.expectedCents === null || resumo.paidCents === null || resumo.openCents === null) throw new Error('Mensalidades: RESUMO (Previsto/Recebido/Em aberto) não encontrado na Visão mensal');
  for (const [k, label] of [['expectedCents', 'Previsto'], ['paidCents', 'Recebido'], ['openCents', 'Em aberto']] as const) {
    if (resumo[k] !== totals[k]) throw new Error(`Mensalidades: ${label} do RESUMO (${resumo[k]}) difere da soma da Composição (${totals[k]})`);
  }
  const months = periodOf(vm) ?? [...seen].sort();
  for (const m of seen) if (!months.includes(m)) months.push(m);
  return { months: months.sort(), members, totals };
}
