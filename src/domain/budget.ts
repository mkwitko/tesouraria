import { areaOf, budgeted, type Area } from './areas';
import { leafLines } from './health';
import { duesBasis, memberIndex, overview } from './memberAnalytics';
import { baseline } from './simulator';
import type { Cents, HealthSettings, Month, MonthSummary } from './types';

/** Valores por área, 12 por ano (jan..dez), em centavos. */
export interface BudgetData { months: Record<string, Cents[]>; imprevistosPct: number; metaObra?: { nome: string; cents: Cents }; metaSobraCents?: Cents }
/** Documento budgets/{ano}; `previous` guarda só a versão anterior (desfazer um passo). */
export interface Budget extends BudgetData { year: number; updatedAt: string; updatedBy: string; previous?: BudgetData & { updatedAt: string; updatedBy: string } }
export const DEFAULT_IMPREVISTOS_PCT = 10;
export const DEFAULT_META_SOBRA = 500000;

const sum = (xs: number[]) => xs.reduce((t, x) => t + x, 0);
const monthsOf = (year: number): Month[] => Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
export const avgMonthly = (arr: Cents[]): Cents => Math.round(sum(arr) / 12);

/** Realizado do mês por área (folhas); `unmapped` = linhas de mês antigo sem código resolvido (caem em Outras). */
export function actualByArea(m: MonthSummary, areas: Area[]): { byArea: Record<string, Cents>; unmapped: number } {
  const byArea: Record<string, Cents> = {};
  let unmapped = 0;
  for (const l of leafLines(m.balancete.lines)) {
    if (!l.code) unmapped++;
    const id = areaOf(l.code, l.kind, areas).id;
    byArea[id] = (byArea[id] ?? 0) + l.cents;
  }
  return { byArea, unmapped };
}

/** Mensalidades sugeridas pela planilha (previsto × adimplência), quando houver; mesma conta no Orçamento e no Futuro. */
export function duesSuggestion(...a: Parameters<typeof memberIndex>): { mensalidadesCents?: Cents } {
  const basis = duesBasis(overview(memberIndex(...a), 24));
  return basis ? { mensalidadesCents: Math.round((basis.expectedCents * basis.rateBp) / 10000) } : {};
}

/** Sugestão: média dos 12 meses fechados (com fator sazonal a partir de 24 meses), fundos incluídos, por área orçável. */
export function suggestBudget(months: MonthSummary[], s: HealthSettings, areas: Area[], year: number, now: Month, opts: { mensalidadesCents?: Cents } = {}): Record<string, Cents[]> {
  const out: Record<string, Cents[]> = Object.fromEntries(areas.filter(budgeted).map(a => [a.id, Array(12).fill(0) as Cents[]]));
  const b = baseline(months, { ...s, passThroughReceitaPrefixes: [], passThroughDespesaPrefixes: [] }, now);
  if (b) monthsOf(year).forEach((m, i) => {
    for (const [code, acc] of b.codes) {
      const id = areaOf(code, acc.kind, areas).id;
      if (out[id]) out[id][i] += b.valueAt(code, m);
    }
  });
  if (b) { // linhas de mês antigo sem código resolvido: média nos meses usados, em Outras do lado (nunca somem)
    const used = months.filter(m => b.used.includes(m.month));
    const loose = { receita: 0, despesa: 0 };
    for (const m of used) for (const l of leafLines(m.balancete.lines)) if (!l.code) loose[l.kind] += l.cents;
    for (const kind of ['receita', 'despesa'] as const) {
      const id = areaOf('', kind, areas).id, avg = Math.round(loose[kind] / (used.length || 1));
      if (avg && out[id]) out[id] = out[id].map(x => x + avg);
    }
  }
  if (opts.mensalidadesCents !== undefined && out.mensalidades) out.mensalidades = Array(12).fill(opts.mensalidadesCents);
  for (const id of Object.keys(out)) out[id] = out[id].map(x => Math.max(0, x)); // estorno não vira orçamento negativo
  return out;
}

/** Novo valor mensal médio mantendo a proporção entre os meses; tudo zero distribui igual; resto vai para dezembro. */
export function scaleMonths(arr: Cents[], monthlyAvg: Cents): Cents[] {
  const pos = arr.map(x => Math.max(0, x)), target = Math.max(0, Math.round(monthlyAvg)) * 12, total = sum(pos);
  const out = pos.map(x => (total > 0 ? Math.floor((x * target) / total) : Math.floor(target / 12)));
  out[11] += target - sum(out);
  return out;
}

export interface BudgetTotals { entradas: Cents; fundosEntrada: Cents; fundosSaida: Cents; recorrente: Cents; naoRecorrente: Cents; extras: Cents; imprevistos: Cents; sobra: Cents }

/** Totais de um mês (`monthIdx` 0..11) ou da média mensal do ano. Sobra = entradas − fundos recebidos (só passam, inteiros) − dia a dia − extras − imprevistos (só sobre o dia a dia);
 * recebido e ainda não repassado é devido, não sobra (mesma regra da projeção, onde fundos são neutros). */
export function budgetTotals(b: BudgetData, areas: Area[], monthIdx?: number): BudgetTotals {
  const v = (id: string) => { const arr = b.months[id]; return arr ? (monthIdx === undefined ? avgMonthly(arr) : arr[monthIdx] ?? 0) : 0; };
  const t = { entradas: 0, fundosEntrada: 0, fundosSaida: 0, recorrente: 0, naoRecorrente: 0, extras: 0 };
  for (const a of areas) {
    if (!budgeted(a)) continue;
    const c = v(a.id);
    if (a.side === 'entrada') { t.entradas += c; if (a.group === 'fundos') t.fundosEntrada += c; }
    else if (a.group === 'fundos') t.fundosSaida += c;
    else if (a.group === 'extra') t.extras += c;
    else if (a.recorrente) t.recorrente += c;
    else t.naoRecorrente += c;
  }
  const imprevistos = Math.round(((t.recorrente + t.naoRecorrente) * b.imprevistosPct) / 100);
  return { ...t, imprevistos, sobra: t.entradas - t.fundosEntrada - t.recorrente - t.naoRecorrente - t.extras - imprevistos };
}

/** Orçado × realizado acumulado no ano, só com os meses fechados (não prévios) importados. */
export function ytd(months: MonthSummary[], b: BudgetData, areas: Area[], year: number): Record<string, { orcado: Cents; realizado: Cents }> {
  const out: Record<string, { orcado: Cents; realizado: Cents }> = {};
  for (const m of months) {
    if (m.balancete.preliminary || !m.month.startsWith(`${year}-`)) continue;
    const i = Number(m.month.slice(5, 7)) - 1, { byArea } = actualByArea(m, areas);
    for (const a of areas.filter(budgeted)) {
      const r = (out[a.id] ??= { orcado: 0, realizado: 0 });
      r.orcado += b.months[a.id]?.[i] ?? 0;
      r.realizado += byArea[a.id] ?? 0;
    }
  }
  return out;
}

const isCents = (x: unknown): x is Cents => Number.isInteger(x) && (x as number) >= 0;
function parseData(r: Record<string, unknown>): BudgetData | null {
  if (!r.months || typeof r.months !== 'object' || !Number.isFinite(r.imprevistosPct)) return null;
  const months: Record<string, Cents[]> = {};
  for (const [k, v] of Object.entries(r.months as Record<string, unknown>)) {
    if (!Array.isArray(v) || v.length !== 12 || !v.every(isCents)) return null;
    months[k] = [...v];
  }
  const meta = r.metaObra as { nome?: unknown; cents?: unknown } | undefined;
  if (meta !== undefined && (typeof meta?.nome !== 'string' || !isCents(meta.cents))) return null;
  if (r.metaSobraCents !== undefined && !isCents(r.metaSobraCents)) return null;
  return { months, imprevistosPct: r.imprevistosPct as number, ...(r.metaSobraCents !== undefined && { metaSobraCents: r.metaSobraCents as Cents }), ...(meta && { metaObra: { nome: meta.nome as string, cents: meta.cents as Cents } }) };
}

/** Valida budgets/{ano}; inválido → null. */
export function parseBudget(raw: unknown): Budget | null {
  const r = raw as Record<string, unknown> | null;
  if (!r || !Number.isInteger(r.year) || typeof r.updatedAt !== 'string' || typeof r.updatedBy !== 'string') return null;
  const d = parseData(r);
  if (!d) return null;
  let previous: Budget['previous'];
  if (r.previous !== undefined) {
    const p = r.previous as Record<string, unknown>, pd = parseData(p);
    if (!pd || typeof p.updatedAt !== 'string' || typeof p.updatedBy !== 'string') return null;
    previous = { ...pd, updatedAt: p.updatedAt, updatedBy: p.updatedBy };
  }
  return { year: r.year as number, ...d, updatedAt: r.updatedAt, updatedBy: r.updatedBy, ...(previous && { previous }) };
}

/** Nova versão guardando a atual como anterior (um nível). */
export function withPrevious(old: Budget | null, next: Omit<Budget, 'previous'>): Budget {
  if (!old) return { ...next };
  const { previous: _drop, year: _y, ...prev } = old;
  void _drop; void _y;
  return { ...next, previous: prev };
}

/** Áreas que nasceram da divisão de outra: orçamento salvo antes da divisão repassa a parte do destino pela proporção realizada. */
const SPLITS = [['doacoes-dizimos', 'doacoes'], ['eventos-vendas', 'promocoes-entrada'], ['taxas', 'cartao'], ['taxas', 'taxas-municipais'], ['manutencao', 'manutencao-predial'], ['eventos', 'promocoes-saida']] as const;

/** Divide o orçamento salvo: destino = origem × participação do destino nos últimos 12 meses fechados (sem histórico, 0); a origem fica com o resto. */
export function splitSavedBudget(saved: BudgetData, areas: Area[], months: MonthSummary[], now: Month): BudgetData {
  const closed = months.filter(m => m.month < now && !m.balancete.preliminary).sort((a, b) => a.month.localeCompare(b.month)).slice(-12);
  const tot: Record<string, Cents> = {};
  for (const m of closed) for (const [id, c] of Object.entries(actualByArea(m, areas).byArea)) tot[id] = (tot[id] ?? 0) + c;
  const out = { ...saved, months: { ...saved.months } };
  for (const from of new Set(SPLITS.map(([f]) => f))) {
    const orig = saved.months[from];
    const tos = SPLITS.filter(([f, t]) => f === from && !saved.months[t]).map(([, t]) => t);
    if (!orig || !tos.length) continue;
    const den = Math.max(0, tot[from] ?? 0) + tos.reduce((t, id) => t + Math.max(0, tot[id] ?? 0), 0);
    const dests = tos.map(id => orig.map(x => (den > 0 ? Math.floor(x * Math.max(0, tot[id] ?? 0) / den) : 0)));
    tos.forEach((id, k) => { out.months[id] = dests[k]; });
    out.months[from] = orig.map((x, i) => x - dests.reduce((t, d) => t + d[i], 0));
  }
  return out;
}
