import { canonicalSlug } from './memberStats';
import type { Tipo } from './tipos';
import type { Cents, DuesDoc, DuesItem, Month, MonthSummary, ReceiptItem } from './types';

/** Análise de sócios (admin). Tudo no slug canônico (aliases resolvidos); nada daqui entra em snapshot. */

const addMonths = (m: Month, n: number): Month => {
  const t = Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1 + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};
const idx = (m: Month) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7));
const range = (end: Month, n: number): Month[] => Array.from({ length: n }, (_, k) => addMonths(end, k - n + 1));
const maxOf = (a: Month | null, b: Month | null) => (!a ? b : !b ? a : a > b ? a : b);

export interface DuesCell { cents: Cents; paidCents: Cents; openCents: Cents }
export interface MemberIndex {
  receipts: Map<string, Map<Month, Cents>>; // canônico → mês importado → recibos
  dues: Map<string, Map<Month, DuesCell>>; // canônico → mês (até `ref`) → mensalidades somadas
  names: Map<string, string>;
  months: Month[]; // meses importados (recibos), em ordem
  imported: Set<Month>;
  ref: Month | null; // mês de referência: último importado, limitado ao mês corrente
  now: Month; // mês corrente (em andamento: fora das taxas)
  futureItems: number; // itens de mensalidade do mês em andamento ou depois de `ref` (parcelas futuras), ignorados
}

/** Mês corrente no fuso local (não UTC: às 21h do último dia em Brasília o UTC já está no mês seguinte). */
export const currentMonth = (d = new Date()): Month => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
/** Mês de referência: último mês importado, nunca depois do mês corrente. */
export const refMonth = (imported: Month[], now: Month): Month | null => { const last = [...imported].sort().at(-1); return last ? (last > now ? now : last) : null; };

/**
 * Índice por sócio canônico. Meses não importados são desconhecidos (não zero). Mensalidades do mês em andamento
 * (ainda não venceu para todos) e de meses depois da referência (parcelas futuras, mês não importado) ficam fora de tudo.
 */
export function memberIndex(months: Pick<MonthSummary, 'month' | 'memberTotals'>[], dues: Record<string, DuesDoc>, aliases: Record<string, string>, members: { slug: string; name: string }[] = [], now: Month = currentMonth()): MemberIndex {
  const receipts = new Map<string, Map<Month, Cents>>(), dm = new Map<string, Map<Month, DuesCell>>(), names = new Map<string, string>();
  const imported = months.map(m => m.month).sort(), ref = refMonth(imported, now);
  let futureItems = 0;
  for (const m of months) for (const [slug, c] of Object.entries(m.memberTotals)) {
    const k = canonicalSlug(slug, aliases), mm = receipts.get(k) ?? receipts.set(k, new Map()).get(k)!;
    mm.set(m.month, (mm.get(m.month) ?? 0) + c);
  }
  for (const [slug, d] of Object.entries(dues)) {
    const k = canonicalSlug(slug, aliases);
    for (const i of d.items) {
      if (!ref || i.month > ref || i.month >= now) { futureItems++; continue; }
      const mm = dm.get(k) ?? dm.set(k, new Map()).get(k)!, c = mm.get(i.month) ?? { cents: 0, paidCents: 0, openCents: 0 };
      mm.set(i.month, { cents: c.cents + i.cents, paidCents: c.paidCents + i.paidCents, openCents: c.openCents + i.openCents });
    }
    if (k === slug || !names.has(k)) names.set(k, d.name);
  }
  for (const m of members) if (canonicalSlug(m.slug, aliases) === m.slug) names.set(m.slug, m.name);
  return { receipts, dues: dm, names, months: imported, imported: new Set(imported), ref, now, futureItems };
}

const nameOf = (ix: MemberIndex, slug: string) => ix.names.get(slug) ?? slug;
const rc = (ix: MemberIndex, slug: string, m: Month) => ix.receipts.get(slug)?.get(m) ?? 0;
/** Último mês com recibo ou mensalidade paga. */
function lastPaid(ix: MemberIndex, slug: string): Month | null {
  let last: Month | null = null;
  for (const [m, c] of ix.receipts.get(slug) ?? []) if (c > 0) last = maxOf(last, m);
  for (const [m, c] of ix.dues.get(slug) ?? []) if (c.paidCents > 0) last = maxOf(last, m);
  return last;
}

export interface OverviewPoint { month: Month; imported: boolean; active: number | null; payers: number | null; receiptsCents: Cents | null; ticketCents: Cents | null; expectedCents: Cents; paidCents: Cents; openCents: Cents | null; rateBp: number | null }
/**
 * Série mensal contínua de `n` meses até a referência. Mês não importado: recibos, pagantes, ticket e ativos nulos (lacuna).
 * Ativos: recibo nos meses importados dos 12 até o mês, ou mensalidade cobrada no mês. Adimplência (pontos-base) fica
 * nula no mês em andamento.
 */
export function overview(ix: MemberIndex, n = 24): OverviewPoint[] {
  if (!ix.ref) return [];
  return range(ix.ref, n).map(month => {
    const from = addMonths(month, -11), active = new Set<string>(), imp = ix.imported.has(month);
    let payers = 0, receiptsCents = 0, expectedCents = 0, paidCents = 0, openCents = 0;
    if (imp) for (const [slug, mm] of ix.receipts) {
      const c = mm.get(month) ?? 0;
      if (c > 0) { payers++; receiptsCents += c; }
      for (const [m, v] of mm) if (v > 0 && m >= from && m <= month) { active.add(slug); break; }
    }
    for (const [slug, mm] of ix.dues) {
      const c = mm.get(month);
      if (!c) continue;
      expectedCents += c.cents; paidCents += c.paidCents; openCents += c.openCents;
      if (imp && c.cents > 0) active.add(slug);
    }
    const charged = expectedCents > 0;
    return {
      month, imported: imp, active: imp ? active.size : null, payers: imp ? payers : null, receiptsCents: imp ? receiptsCents : null, ticketCents: imp && payers ? Math.round(receiptsCents / payers) : null,
      expectedCents, paidCents, openCents: charged ? openCents : null, rateBp: charged && month < ix.now ? Math.round((paidCents * 10000) / expectedCents) : null,
    };
  });
}

export type Bucket = '1' | '2-3' | '4-6' | '7+';
export const BUCKETS: Bucket[] = ['1', '2-3', '4-6', '7+'];
export const BUCKET_LABEL: Record<Bucket, string> = { '1': '1 mês', '2-3': '2–3 meses', '4-6': '4–6 meses', '7+': '7+ meses' };
const bucketOf = (n: number): Bucket => (n >= 7 ? '7+' : n >= 4 ? '4-6' : n >= 2 ? '2-3' : '1');
export interface AgingRow { slug: string; name: string; bucket: Bucket; since: Month; openMonths: number; openCents: Cents; lastPaid: Month | null }

/** Devedores por faixa de atraso: meses do mês em aberto mais antigo até o último mês fechado (inclusive). Do maior valor ao menor. */
export function aging(ix: MemberIndex): { rows: AgingRow[]; buckets: { bucket: Bucket; count: number; cents: Cents }[] } {
  const rows: AgingRow[] = [];
  // atraso contado até o último mês fechado: a referência, ou o mês anterior se a referência é o mês em andamento
  const closed = ix.ref && ix.ref >= ix.now ? addMonths(ix.now, -1) : ix.ref;
  if (closed) for (const [slug, mm] of ix.dues) {
    const open = [...mm].filter(([, c]) => c.openCents > 0).sort(([a], [b]) => a.localeCompare(b));
    if (!open.length) continue;
    const since = open[0][0];
    rows.push({ slug, name: nameOf(ix, slug), bucket: bucketOf(idx(closed) - idx(since) + 1), since, openMonths: open.length, openCents: open.reduce((s, [, c]) => s + c.openCents, 0), lastPaid: lastPaid(ix, slug) });
  }
  rows.sort((a, b) => b.openCents - a.openCents || a.name.localeCompare(b.name, 'pt-BR'));
  return { rows, buckets: BUCKETS.map(bucket => { const r = rows.filter(x => x.bucket === bucket); return { bucket, count: r.length, cents: r.reduce((s, x) => s + x.openCents, 0) }; }) };
}

/** Adimplência média dos últimos `n` meses cobrados (pago/previsto ponderado), em pontos-base; nulo sem cobrança. */
export function duesRateBp(series: { month?: Month; expectedCents: Cents; paidCents: Cents }[], n = 6): number | null {
  const s = series.filter(p => p.expectedCents > 0).slice(-n);
  const exp = s.reduce((t, p) => t + p.expectedCents, 0);
  return exp > 0 ? Math.round((s.reduce((t, p) => t + p.paidCents, 0) * 10000) / exp) : null;
}

/** Base da projeção de mensalidades: previsto do último mês cobrado e fechado e adimplência média de 6 meses; nulo sem cobrança. */
export function duesBasis(series: OverviewPoint[]): { month: Month; expectedCents: Cents; rateBp: number } | null {
  const closed = series.filter(p => p.rateBp !== null), last = closed.at(-1), rateBp = duesRateBp(closed);
  return last && rateBp !== null ? { month: last.month, expectedCents: last.expectedCents, rateBp } : null;
}

/**
 * % de meses pagos: pelas mensalidades (mês cobrado e fechado — até `ref` e antes de `now` — sem nada em aberto) ou, sem elas,
 * pelos meses com recibo (`byMonth` só com meses importados).
 */
export function regularity(items: DuesItem[], byMonth: Record<Month, Cents>, ref: Month | null, now: Month) {
  const due = items.filter(i => ref && i.month <= ref && i.month < now);
  if (due.length) {
    const open = new Map<Month, Cents>();
    for (const i of due) if (i.cents > 0) open.set(i.month, (open.get(i.month) ?? 0) + i.openCents);
    const paid = [...open.values()].filter(c => c <= 0).length, of = open.size;
    return { pct: of ? Math.round((paid * 100) / of) : null, paid, of, basis: 'mensalidades' as const };
  }
  const v = Object.values(byMonth), paid = v.filter(c => c > 0).length;
  return { pct: v.length ? Math.round((paid * 100) / v.length) : null, paid, of: v.length, basis: 'recibos' as const };
}

/** Contas de doação do sócio: Doações, Dízimos e Contribuições com destino (1.1.1.01.0002–0007 e 0010). */
const DONATION_CODES = new Set(['0002', '0003', '0004', '0005', '0006', '0007', '0010'].map(c => `1.1.1.01.${c}`));
const norm = (s: string) => s.trim().toLowerCase();
/** A categoria do item de recibo é doação? Categoria → conta pelos tipos do Real Valor (descrição ou nome). Reembolso não é doação. */
export function isDonation(tipos: Tipo[]): (category: string) => boolean {
  const codeOf = new Map<string, string>();
  for (const [descricao, , code, nome] of tipos) { codeOf.set(norm(descricao), code); if (!codeOf.has(norm(nome))) codeOf.set(norm(nome), code); }
  return category => norm(category) !== 'reembolso' && DONATION_CODES.has(codeOf.get(norm(category)) ?? '');
}
/** Doações por sócio canônico nos recibos de `from` em diante. */
export function donationsByMember(receipts: { month: Month; items: Pick<ReceiptItem, 'memberSlug' | 'category' | 'cents'>[] }[], donation: (category: string) => boolean, aliases: Record<string, string>, from: Month): Map<string, Cents> {
  const out = new Map<string, Cents>();
  for (const r of receipts) if (r.month >= from) for (const i of r.items) if (i.memberSlug && donation(i.category)) {
    const k = canonicalSlug(i.memberSlug, aliases);
    out.set(k, (out.get(k) ?? 0) + i.cents);
  }
  return out;
}

export interface MemberRow { slug: string; name: string; late: number | null; regPct: number | null; donatedCents: Cents; last: Month | null }
/**
 * Uma linha por sócio: meses em atraso pela planilha de Mensalidades (nulo sem planilha), regularidade nos 12 meses até o
 * último mês fechado (mensalidades quitadas, ou meses importados com recibo), doações e último pagamento. Ordem por nome.
 */
export function memberRows(ix: MemberIndex, donated: Map<string, Cents>): MemberRow[] {
  const late = new Map(aging(ix).rows.map(r => [r.slug, r.openMonths]));
  const closed = ix.ref && ix.ref >= ix.now ? addMonths(ix.now, -1) : ix.ref;
  const win = closed ? new Set(range(closed, 12)) : new Set<Month>();
  const slugs = new Set([...ix.names.keys(), ...ix.receipts.keys(), ...ix.dues.keys()]);
  return [...slugs].map(slug => {
    const charged = [...(ix.dues.get(slug) ?? [])].filter(([m, c]) => win.has(m) && c.cents > 0);
    const imp = [...win].filter(m => ix.imported.has(m));
    const [paid, of] = charged.length ? [charged.filter(([, c]) => c.openCents <= 0).length, charged.length] : [imp.filter(m => rc(ix, slug, m) > 0).length, imp.length];
    return { slug, name: nameOf(ix, slug), late: ix.dues.has(slug) ? (late.get(slug) ?? 0) : null, regPct: of ? Math.round((paid * 100) / of) : null, donatedCents: donated.get(slug) ?? 0, last: lastPaid(ix, slug) };
  }).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true, sensitivity: 'base' }));
}

const csvCell = (s: string) => {
  const t = /^\s*[=+\-@]|^[\t\r]/.test(s) ? `'${s}` : s; // célula não vira fórmula na planilha (nem depois de espaços)
  return /[;"\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};
const csvMoney = (c: Cents) => `${c < 0 ? '-' : ''}${Math.trunc(Math.abs(c) / 100)},${String(Math.abs(c) % 100).padStart(2, '0')}`;
/** CSV da inadimplência (Excel pt-BR: BOM, `;`, vírgula decimal). */
export function agingCsv(rows: AgingRow[]): string {
  const lines = [['Nome', 'Em atraso desde', 'Faixa', 'Meses em aberto', 'Em aberto (R$)', 'Último pagamento'], ...rows.map(r => [r.name, r.since, BUCKET_LABEL[r.bucket], String(r.openMonths), csvMoney(r.openCents), r.lastPaid ?? ''])];
  return `\uFEFF${lines.map(l => l.map(csvCell).join(';')).join('\r\n')}\r\n`;
}
