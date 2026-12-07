import { areaOf, budgeted, type Area } from './areas';
import type { BudgetData } from './budget';
import { leafLines, monthHealth, type HealthStatus } from './health';
import { currentMonth } from './memberAnalytics';
import type { BalanceteLine, Cents, HealthSettings, Month, MonthSummary, Scenario, ScenarioAdjustment, ScenarioItem } from './types';

/**
 * Simulador "e se" (admin): base "como está hoje" por categoria do plano de contas + ajustes do cenário.
 * Só receita e despesa próprias: repasses (pares neutros) e adiantamentos ficam fora, como na saúde financeira.
 * Saúde, reserva e despesa fixa de cada mês simulado vêm de monthHealth, sem mudar a fórmula.
 */

export const addMonths = (m: Month, n: number): Month => {
  const t = Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1 + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};
const starts = (code: string, prefixes: string[]) => prefixes.some(p => code.startsWith(p));
/** Linha excluída do "próprio": repasse (receita ou despesa) ou adiantamento. */
export const isNeutral = (code: string, s: HealthSettings) => starts(code, [...s.passThroughReceitaPrefixes, ...s.passThroughDespesaPrefixes, ...s.advancePrefixes]);
/** Código pertence à categoria (ela mesma ou uma filha). */
export const under = (code: string, cat: string) => code === cat || code.startsWith(cat + '.');

type Account = { kind: BalanceteLine['kind']; name: string; level: number };
export interface Baseline {
  start: MonthSummary; // último mês fechado (não prévio, antes do mês corrente)
  startCents: Cents; // saldo em contas dele
  closed: MonthSummary[]; // meses fechados importados, em ordem
  used: Month[]; // meses da média (últimos 12 fechados)
  seasonal: boolean; // ≥ 24 meses fechados
  codes: Map<string, Account>; // contas folha próprias que aparecem na média
  valueAt: (code: string, m: Month) => Cents; // valor base projetado da conta no mês
}

const ownLeaves = (m: MonthSummary, s: HealthSettings) => leafLines(m.balancete.lines).filter(l => l.code && !isNeutral(l.code, s));

export function baseline(months: MonthSummary[], s: HealthSettings, now: Month = currentMonth()): Baseline | null {
  const closed = months.filter(m => !m.balancete.preliminary && m.month < now).sort((a, b) => a.month.localeCompare(b.month));
  const start = closed.at(-1);
  if (!start) return null;
  const recent = closed.slice(-12);
  const vals = new Map<Month, Map<string, Cents>>(closed.map(m => [m.month, new Map(ownLeaves(m, s).map(l => [l.code, l.cents]))]));
  const codes = new Map<string, Account>();
  for (const m of recent) for (const l of ownLeaves(m, s)) codes.set(l.code, { kind: l.kind, name: l.name, level: l.level });
  const avg = (c: string, ms: MonthSummary[]) => ms.reduce((t, m) => t + (vals.get(m.month)!.get(c) ?? 0), 0) / ms.length;
  const mean = new Map([...codes.keys()].map(c => [c, avg(c, recent)]));
  const seasonal = closed.length >= 24;
  // fator do mês do ano: média da conta nesse mês do ano, só se ele se repete (2+ anos, maior ≤ 2× menor; senão foi
  // pontual e não vira padrão), dividida pela média desses meses (os 12 fatores ficam com média 1 no ano)
  const factor = new Map<string, number[]>();
  if (seasonal) for (const c of codes.keys()) {
    const raw = Array.from({ length: 12 }, (_, k) => {
      const xs = closed.filter(m => Number(m.month.slice(5, 7)) === k + 1).map(m => vals.get(m.month)!.get(c) ?? 0);
      return xs.length >= 2 && Math.max(...xs) <= 2 * Math.min(...xs) ? xs.reduce((t, x) => t + x, 0) / xs.length : null;
    });
    const known = raw.filter((x): x is number => x !== null), norm = known.reduce((t, x) => t + x, 0) / (known.length || 1);
    factor.set(c, raw.map(x => (x === null || norm <= 0 ? 1 : x / norm)));
  }
  const valueAt = (c: string, m: Month) => Math.round((mean.get(c) ?? 0) * (factor.get(c)?.[Number(m.slice(5, 7)) - 1] ?? 1));
  return { start, startCents: start.balancete.totalAccountsCents, closed, used: recent.map(m => m.month), seasonal, codes, valueAt };
}

/** `cappedCents`: redução em R$ pedida no mês que não coube (maior que o total da categoria). */
export interface SimPoint { month: Month; ownReceitaCents: Cents; ownDespesaCents: Cents; surplusCents: Cents; balanceCents: Cents; fixedAvgCents: Cents; reserveMonths: number | null; status: HealthStatus; cappedCents: Cents }
/** Orçamento como base da projeção: `byYear` = salvos; `fallback` = sugestão; `scale` = "e se" por área (ex.: 0.9). */
export interface BudgetInput { areas: Area[]; byYear: Record<number, BudgetData>; fallback: BudgetData; scale?: Record<string, number> }
export interface ScenarioInput { adjustments: ScenarioAdjustment[]; items: ScenarioItem[]; budget?: BudgetInput }

/** Orçamento do ano: o salvo; senão o salvo anterior mais próximo; senão o posterior mais próximo; senão o fallback. */
export function budgetFor(byYear: Record<number, BudgetData>, fallback: BudgetData, year: number): BudgetData {
  const ys = Object.keys(byYear).map(Number).sort((a, c) => a - c);
  const y = ys.includes(year) ? year : ys.filter(x => x < year).at(-1) ?? ys.find(x => x > year);
  return y === undefined ? fallback : byYear[y];
}

/** Troca a base de cada conta pelo orçado da área (repartido na proporção da base); obra/neutro = 0; soma imprevistos. */
function applyBudget(lines: BalanceteLine[], bi: BudgetInput, m: Month): void {
  const bud = budgetFor(bi.byYear, bi.fallback, Number(m.slice(0, 4))), i = Number(m.slice(5, 7)) - 1;
  const byArea = new Map<string, BalanceteLine[]>();
  for (const l of lines) {
    const a = areaOf(l.code, l.kind, bi.areas);
    if (!budgeted(a)) l.cents = 0;
    else byArea.set(a.id, [...(byArea.get(a.id) ?? []), l]);
  }
  let diaADia = 0;
  for (const a of bi.areas) {
    if (!budgeted(a) || a.group === 'fundos') continue;
    const v = Math.max(0, Math.round((bud.months[a.id]?.[i] ?? 0) * (bi.scale?.[a.id] ?? 1)));
    if (a.group === 'dia-a-dia') diaADia += v; // imprevistos só sobre o dia a dia (extras ficam fora)
    const group = byArea.get(a.id) ?? [];
    const total = group.reduce((t, l) => t + Math.max(0, l.cents), 0);
    const p = a.prefixes[0], code = !p ? `area.${a.id}` : lines.some(l => l.code.startsWith(p + '.')) ? `${p}.orcado` : p; // folha, para contar na reserva
    if (!group.length) { if (v) lines.push({ code, name: a.name, level: 5, kind: a.side === 'entrada' ? 'receita' : 'despesa', cents: v }); continue; }
    let left = v;
    group.forEach((l, n) => { const share = n === group.length - 1 ? left : total > 0 ? Math.round((v * Math.max(0, l.cents)) / total) : 0; left -= share; l.cents = share; });
  }
  const imp = Math.round((diaADia * bud.imprevistosPct) / 100);
  if (imp) lines.push({ code: 'imprevistos', name: 'Imprevistos', level: 1, kind: 'despesa', cents: imp });
}

const inPeriod = (a: ScenarioAdjustment, m: Month) => (!a.startMonth || m >= a.startMonth) && (!a.endMonth || m <= a.endMonth);

function synthMonth(month: Month, lines: BalanceteLine[], opening: Cents): MonthSummary {
  const r = lines.filter(l => l.kind === 'receita').reduce((t, l) => t + l.cents, 0), d = lines.filter(l => l.kind === 'despesa').reduce((t, l) => t + l.cents, 0);
  return {
    month, balancete: { month, openingCents: opening, lines, totalReceitasCents: r, totalDespesasCents: d, resultCents: r - d, accounts: [], totalAccountsCents: opening + r - d },
    receitasByCashbox: {}, despesasByCashbox: {}, receiptCount: 0, memberTotals: {}, check: { xlsxReceitasCents: 0, xlsxDespesasCents: 0, receitasMatch: true, despesasMatch: true }, importedAt: '', sourceHashes: {},
  };
}

/** Mês a mês a partir do mês seguinte ao último fechado. Sem ajustes nem itens = base "como está hoje". */
export function simulate(b: Baseline, s: HealthSettings, sc: ScenarioInput, horizon = 12): SimPoint[] {
  const hist = [...b.closed];
  const out: SimPoint[] = [];
  let balance = b.startCents;
  const sorted = [...b.codes].sort(([a], [c]) => a.localeCompare(c));
  for (let k = 1; k <= horizon; k++) {
    const m = addMonths(b.start.month, k);
    const lines: BalanceteLine[] = sorted.map(([code, a]) => ({ code, name: a.name, level: a.level, kind: a.kind, cents: b.valueAt(code, m) }));
    if (sc.budget) applyBudget(lines, sc.budget, m);
    const adj = sc.adjustments.filter(a => inPeriod(a, m));
    for (const a of adj) if (a.mode === 'pct') for (const l of lines) if (l.kind === a.kind && under(l.code, a.code)) l.cents = Math.max(0, Math.round(l.cents * (1 + a.value / 100)));
    let capped = 0;
    for (const a of adj) if (a.mode === 'cents') {
      // R$/mês: repartido entre as contas da categoria na proporção da base; redução limitada ao total da categoria
      const group = lines.filter(x => x.kind === a.kind && under(x.code, a.code));
      const total = group.reduce((t, x) => t + x.cents, 0);
      let v = Math.round(a.value);
      if (v < 0 && -v > total) { capped += -v - total; v = -total; }
      if (total <= 0) { // sem base: só conta única (o editor exige); cria a linha se não existir
        const l = group[0] ?? lines[lines.push({ code: a.code, name: a.code, level: a.code.split('.').length, kind: a.kind, cents: 0 }) - 1];
        l.cents += Math.max(0, v);
        continue;
      }
      let left = v;
      group.forEach((l, n) => { const share = n === group.length - 1 ? left : Math.round((v * l.cents) / total); left -= share; l.cents = Math.max(0, l.cents + share); });
    }
    sc.items.forEach((i, n) => { if (i.month === m) lines.push({ code: `pontual.${n}`, name: i.description, level: 1, kind: i.kind, cents: i.cents }); });
    const sm = synthMonth(m, lines, balance);
    const h = monthHealth(sm, hist, s);
    balance = sm.balancete.totalAccountsCents;
    hist.push(sm);
    out.push({ month: m, ownReceitaCents: h.ownReceitaCents, ownDespesaCents: h.ownDespesaCents, surplusCents: h.surplusCents, balanceCents: balance, fixedAvgCents: h.fixedAvgCents, reserveMonths: h.reserveMonths, status: h.status, cappedCents: capped });
  }
  return out;
}

/** Meses em que a reserva cruza a meta: atingida (passa a ≥ meta) ou perdida (cai abaixo). */
export function goalEvents(startReserve: number | null, pts: SimPoint[], goal: number): { month: Month; kind: 'reached' | 'lost' }[] {
  const ok = (r: number | null) => r !== null && r >= goal;
  let prev = ok(startReserve);
  const ev: { month: Month; kind: 'reached' | 'lost' }[] = [];
  for (const p of pts) {
    const cur = ok(p.reserveMonths);
    if (cur !== prev) ev.push({ month: p.month, kind: cur ? 'reached' : 'lost' });
    prev = cur;
  }
  return ev;
}

/** Diferença do cenário contra a base: saldo por mês, no fim, e meses de reserva no fim. */
export function compareRuns(base: SimPoint[], sc: SimPoint[]) {
  const byMonth = sc.map((p, k) => p.balanceCents - (base[k]?.balanceCents ?? 0));
  const a = base.at(-1)?.reserveMonths, z = sc.at(-1)?.reserveMonths;
  return { byMonth, endCents: byMonth.at(-1) ?? 0, endReserve: a != null && z != null ? z - a : null };
}

/** Diferença mensal das mensalidades numa adimplência alvo contra a taxa atual (mesma conta de withDuesScenario). */
export const duesDeltaCents = (basis: { expectedCents: Cents; rateBp: number } | null, targetBp: number): Cents =>
  basis ? Math.max(0, Math.round((basis.expectedCents * targetBp) / 10000) - Math.round((basis.expectedCents * basis.rateBp) / 10000)) : 0;
/** Ajustes de mensalidade guardam a taxa alvo; o valor em R$ é recalculado com a base atual a cada abertura. */
export const resolveDues = (sc: ScenarioInput, basis: { expectedCents: Cents; rateBp: number } | null): ScenarioInput =>
  ({ ...sc, adjustments: sc.adjustments.map(a => (a.duesTargetBp === undefined ? a : { ...a, value: duesDeltaCents(basis, a.duesTargetBp) })) });

const isMonth = (m: unknown): m is Month => typeof m === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
const isKind = (k: unknown) => k === 'receita' || k === 'despesa';
/** Documento lido do Firestore: devolve o cenário só se a forma estiver certa (o curinga de admin não valida). */
export function parseScenario(raw: unknown): Scenario | null {
  const r = raw as Partial<Record<keyof Scenario, unknown>> | null;
  if (!r || typeof r.id !== 'string' || typeof r.name !== 'string' || !Array.isArray(r.adjustments) || !Array.isArray(r.items)) return null;
  const adjOk = r.adjustments.every((a: Partial<ScenarioAdjustment>) => a && typeof a.code === 'string' && isKind(a.kind) && (a.mode === 'pct' || a.mode === 'cents') && Number.isFinite(a.value)
    && (a.startMonth === undefined || isMonth(a.startMonth)) && (a.endMonth === undefined || isMonth(a.endMonth)) && (a.duesTargetBp === undefined || Number.isInteger(a.duesTargetBp)));
  const itemsOk = r.items.every((i: Partial<ScenarioItem>) => i && isMonth(i.month) && isKind(i.kind) && Number.isSafeInteger(i.cents) && (i.cents as number) > 0 && typeof i.description === 'string');
  if (!adjOk || !itemsOk) return null;
  const horizon = Number.isInteger(r.horizon) && (r.horizon as number) >= 6 && (r.horizon as number) <= 36 ? (r.horizon as number) : 12;
  return { id: r.id, name: r.name, adjustments: r.adjustments as ScenarioAdjustment[], items: r.items as ScenarioItem[], horizon, updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : '' };
}
