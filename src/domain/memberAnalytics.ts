import { canonicalSlug } from './memberStats';
import type { Cents, DuesDoc, DuesItem, Month, MonthSummary, ProjectionPoint } from './types';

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
  receipts: Map<string, Map<Month, Cents>>; // canônico → mês → recibos
  dues: Map<string, Map<Month, DuesCell>>; // canônico → mês → mensalidades somadas
  names: Map<string, string>;
  months: Month[]; // meses importados (recibos), em ordem
}

export function memberIndex(months: Pick<MonthSummary, 'month' | 'memberTotals'>[], dues: Record<string, DuesDoc>, aliases: Record<string, string>, members: { slug: string; name: string }[] = []): MemberIndex {
  const receipts = new Map<string, Map<Month, Cents>>(), dm = new Map<string, Map<Month, DuesCell>>(), names = new Map<string, string>();
  for (const m of months) for (const [slug, c] of Object.entries(m.memberTotals)) {
    const k = canonicalSlug(slug, aliases), mm = receipts.get(k) ?? receipts.set(k, new Map()).get(k)!;
    mm.set(m.month, (mm.get(m.month) ?? 0) + c);
  }
  for (const [slug, d] of Object.entries(dues)) {
    const k = canonicalSlug(slug, aliases), mm = dm.get(k) ?? dm.set(k, new Map()).get(k)!;
    for (const i of d.items) {
      const c = mm.get(i.month) ?? { cents: 0, paidCents: 0, openCents: 0 };
      mm.set(i.month, { cents: c.cents + i.cents, paidCents: c.paidCents + i.paidCents, openCents: c.openCents + i.openCents });
    }
    if (k === slug || !names.has(k)) names.set(k, d.name);
  }
  for (const m of members) if (canonicalSlug(m.slug, aliases) === m.slug) names.set(m.slug, m.name);
  return { receipts, dues: dm, names, months: months.map(m => m.month).sort() };
}

const nameOf = (ix: MemberIndex, slug: string) => ix.names.get(slug) ?? slug;
const rc = (ix: MemberIndex, slug: string, m: Month) => ix.receipts.get(slug)?.get(m) ?? 0;
function lastMonth(ix: MemberIndex): Month | null {
  let last = ix.months.at(-1) ?? null;
  for (const mm of ix.dues.values()) for (const m of mm.keys()) last = maxOf(last, m);
  return last;
}
/** Último mês com recibo ou mensalidade paga. */
function lastPaid(ix: MemberIndex, slug: string): Month | null {
  let last: Month | null = null;
  for (const [m, c] of ix.receipts.get(slug) ?? []) if (c > 0) last = maxOf(last, m);
  for (const [m, c] of ix.dues.get(slug) ?? []) if (c.paidCents > 0) last = maxOf(last, m);
  return last;
}

export interface OverviewPoint { month: Month; active: number; payers: number; receiptsCents: Cents; ticketCents: Cents | null; expectedCents: Cents; paidCents: Cents; openCents: Cents | null; rateBp: number | null }
/**
 * Série mensal contínua de `n` meses até o último mês com recibo ou mensalidade.
 * Ativos: recibo nos 12 meses até o mês ou mensalidade cobrada no mês. Adimplência em pontos-base (pago/previsto).
 */
export function overview(ix: MemberIndex, n = 24): OverviewPoint[] {
  const end = lastMonth(ix);
  if (!end) return [];
  return range(end, n).map(month => {
    const from = addMonths(month, -11), active = new Set<string>();
    let payers = 0, receiptsCents = 0, expectedCents = 0, paidCents = 0, openCents = 0;
    for (const [slug, mm] of ix.receipts) {
      const c = mm.get(month) ?? 0;
      if (c > 0) { payers++; receiptsCents += c; }
      for (const [m, v] of mm) if (v > 0 && m >= from && m <= month) { active.add(slug); break; }
    }
    for (const [slug, mm] of ix.dues) {
      const c = mm.get(month);
      if (!c) continue;
      expectedCents += c.cents; paidCents += c.paidCents; openCents += c.openCents;
      if (c.cents > 0) active.add(slug);
    }
    const charged = expectedCents > 0;
    return { month, active: active.size, payers, receiptsCents, ticketCents: payers ? Math.round(receiptsCents / payers) : null, expectedCents, paidCents, openCents: charged ? openCents : null, rateBp: charged ? Math.round((paidCents * 10000) / expectedCents) : null };
  });
}

export type Bucket = '1' | '2-3' | '4-6' | '7+';
export const BUCKETS: Bucket[] = ['1', '2-3', '4-6', '7+'];
export const BUCKET_LABEL: Record<Bucket, string> = { '1': '1 mês', '2-3': '2–3 meses', '4-6': '4–6 meses', '7+': '7+ meses' };
const bucketOf = (n: number): Bucket => (n >= 7 ? '7+' : n >= 4 ? '4-6' : n >= 2 ? '2-3' : '1');
export interface AgingRow { slug: string; name: string; bucket: Bucket; openMonths: number; openCents: Cents; lastPaid: Month | null }

/** Devedores por faixa de meses com valor em aberto (planilha de Mensalidades), do maior valor ao menor. */
export function aging(ix: MemberIndex): { rows: AgingRow[]; buckets: { bucket: Bucket; count: number; cents: Cents }[] } {
  const rows: AgingRow[] = [];
  for (const [slug, mm] of ix.dues) {
    const open = [...mm.values()].filter(c => c.openCents > 0);
    if (!open.length) continue;
    rows.push({ slug, name: nameOf(ix, slug), bucket: bucketOf(open.length), openMonths: open.length, openCents: open.reduce((s, c) => s + c.openCents, 0), lastPaid: lastPaid(ix, slug) });
  }
  rows.sort((a, b) => b.openCents - a.openCents || a.name.localeCompare(b.name, 'pt-BR'));
  return { rows, buckets: BUCKETS.map(bucket => { const r = rows.filter(x => x.bucket === bucket); return { bucket, count: r.length, cents: r.reduce((s, x) => s + x.openCents, 0) }; }) };
}

export interface MovementPoint { month: Month; newCount: number; stopped: number; reactivated: number }
/**
 * Movimento pelos recibos, nos meses importados: novo = primeiro recibo (o primeiro mês importado não conta);
 * parou = completa `gap` meses sem recibo; reativado = recibo depois de `gap`+ meses sem.
 * ponytail: mês não importado conta como mês sem recibo; importar meses com buraco infla "parou".
 */
export function movement(ix: MemberIndex, gap = 3) {
  const first = ix.months[0], last = ix.months.at(-1);
  if (!first || !last) return { series: [] as MovementPoint[], stoppedNow: [] as { slug: string; name: string; lastMonth: Month }[], recent: [] as { slug: string; name: string; kind: 'novo' | 'reativado'; month: Month }[] };
  const months = range(last, idx(last) - idx(first) + 1);
  const series: MovementPoint[] = months.map(month => ({ month, newCount: 0, stopped: 0, reactivated: 0 }));
  const at = new Map(series.map(p => [p.month, p]));
  const stoppedNow: { slug: string; name: string; lastMonth: Month }[] = [], recent: { slug: string; name: string; kind: 'novo' | 'reativado'; month: Month }[] = [];
  const recentFrom = addMonths(last, -(gap - 1));
  for (const [slug, mm] of ix.receipts) {
    const paid = months.filter(m => (mm.get(m) ?? 0) > 0);
    if (!paid.length) continue;
    if (paid[0] > first) { at.get(paid[0])!.newCount++; if (paid[0] >= recentFrom) recent.push({ slug, name: nameOf(ix, slug), kind: 'novo', month: paid[0] }); }
    paid.forEach((m, k) => {
      const next = paid[k + 1], stopAt = addMonths(m, gap);
      if ((!next || next > stopAt) && stopAt <= last) at.get(stopAt)!.stopped++;
      if (k > 0 && m > addMonths(paid[k - 1], gap)) { at.get(m)!.reactivated++; if (m >= recentFrom) recent.push({ slug, name: nameOf(ix, slug), kind: 'reativado', month: m }); }
    });
    const lp = paid.at(-1)!;
    if (lp <= addMonths(last, -gap)) stoppedNow.push({ slug, name: nameOf(ix, slug), lastMonth: lp });
  }
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'pt-BR');
  return { series, stoppedNow: stoppedNow.sort((a, b) => b.lastMonth.localeCompare(a.lastMonth) || byName(a, b)), recent: recent.sort((a, b) => b.month.localeCompare(a.month) || byName(a, b)) };
}

export interface RiskRow { slug: string; name: string; openMonths: number; openCents: Cents; recentCents: Cents; previousCents: Cents; trendPct: number | null; lastPaid: Month | null }
/** 2+ meses em aberto e recibos dos últimos 3 meses importados abaixo dos 3 anteriores. */
export function risk(ix: MemberIndex): RiskRow[] {
  const last = ix.months.at(-1);
  if (!last) return [];
  const recentM = range(last, 3), prevM = range(addMonths(last, -3), 3);
  return aging(ix).rows.filter(r => r.openMonths >= 2).flatMap(r => {
    const recentCents = recentM.reduce((s, m) => s + rc(ix, r.slug, m), 0), previousCents = prevM.reduce((s, m) => s + rc(ix, r.slug, m), 0);
    if (recentCents >= previousCents) return [];
    return [{ slug: r.slug, name: r.name, openMonths: r.openMonths, openCents: r.openCents, recentCents, previousCents, trendPct: previousCents > 0 ? Math.round(((recentCents - previousCents) * 100) / previousCents) : null, lastPaid: r.lastPaid }];
  });
}

/** Adimplência média dos últimos `n` meses cobrados (pago/previsto ponderado), em pontos-base; nulo sem cobrança. */
export function duesRateBp(series: { month?: Month; expectedCents: Cents; paidCents: Cents }[], n = 6): number | null {
  const s = series.filter(p => p.expectedCents > 0).slice(-n);
  const exp = s.reduce((t, p) => t + p.expectedCents, 0);
  return exp > 0 ? Math.round((s.reduce((t, p) => t + p.paidCents, 0) * 10000) / exp) : null;
}

/** Base da projeção de mensalidades: previsto do último mês cobrado e adimplência média de 6 meses; nulo sem cobrança. */
export function duesBasis(series: OverviewPoint[]): { month: Month; expectedCents: Cents; rateBp: number } | null {
  const last = series.filter(p => p.expectedCents > 0).at(-1), rateBp = duesRateBp(series);
  return last && rateBp !== null ? { month: last.month, expectedCents: last.expectedCents, rateBp } : null;
}

const atRate = (cents: Cents, bp: number) => Math.round((cents * bp) / 10000);
/** Mensalidades dos próximos `horizon` meses: previsto constante × taxa (pontos-base). */
export function duesProjection(expectedCents: Cents, rateBp: number, start: Month, horizon = 12) {
  return Array.from({ length: horizon }, (_, k) => ({ month: addMonths(start, k), expectedCents, receivedCents: atRate(expectedCents, rateBp) }));
}

/**
 * Cenário adicional sobre uma projeção existente, sem mexer na fórmula dela: a média histórica já contém as mensalidades
 * na taxa atual, então só entra a diferença (taxa do cenário − taxa atual) × previsto, acumulada no saldo.
 */
export function withDuesScenario(base: ProjectionPoint[], expectedCents: Cents, baseBp: number, scenarioBp: number): ProjectionPoint[] {
  const d = atRate(expectedCents, scenarioBp) - atRate(expectedCents, baseBp);
  return base.map((p, k) => ({ ...p, receitaCents: p.receitaCents + d, saldoCents: p.saldoCents + d * (k + 1) }));
}

/** % de meses pagos: pelas mensalidades (mês cobrado sem nada em aberto) ou, sem elas, pelos meses com recibo na janela. */
export function regularity(items: DuesItem[], byMonth: Record<Month, Cents>) {
  if (items.length) {
    const open = new Map<Month, Cents>();
    for (const i of items) if (i.cents > 0) open.set(i.month, (open.get(i.month) ?? 0) + i.openCents);
    const paid = [...open.values()].filter(c => c <= 0).length, of = open.size;
    return { pct: of ? Math.round((paid * 100) / of) : null, paid, of, basis: 'mensalidades' as const };
  }
  const v = Object.values(byMonth), paid = v.filter(c => c > 0).length;
  return { pct: v.length ? Math.round((paid * 100) / v.length) : null, paid, of: v.length, basis: 'recibos' as const };
}

const csvCell = (s: string) => {
  const t = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; // célula não vira fórmula na planilha
  return /[;"\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};
const csvMoney = (c: Cents) => `${c < 0 ? '-' : ''}${Math.trunc(Math.abs(c) / 100)},${String(Math.abs(c) % 100).padStart(2, '0')}`;
/** CSV da inadimplência (Excel pt-BR: BOM, `;`, vírgula decimal). */
export function agingCsv(rows: AgingRow[]): string {
  const lines = [['Nome', 'Faixa', 'Meses em aberto', 'Em aberto (R$)', 'Último pagamento'], ...rows.map(r => [r.name, BUCKET_LABEL[r.bucket], String(r.openMonths), csvMoney(r.openCents), r.lastPaid ?? ''])];
  return `\uFEFF${lines.map(l => l.map(csvCell).join(';')).join('\r\n')}\r\n`;
}
