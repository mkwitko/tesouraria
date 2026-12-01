import { leafLines, monthHealth, type HealthStatus } from './health';
import { currentMonth } from './memberAnalytics';
import type { BalanceteLine, Cents, HealthSettings, Month, MonthSummary, ScenarioAdjustment, ScenarioItem } from './types';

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
  // fator do mês do ano = média da conta nesse mês do ano / média da conta em todo o histórico fechado
  const factor = new Map<string, number[]>();
  if (seasonal) for (const c of codes.keys()) {
    const all = avg(c, closed);
    factor.set(c, Array.from({ length: 12 }, (_, k) => {
      const same = closed.filter(m => Number(m.month.slice(5, 7)) === k + 1);
      return all > 0 && same.length ? avg(c, same) / all : 1;
    }));
  }
  const valueAt = (c: string, m: Month) => Math.round((mean.get(c) ?? 0) * (factor.get(c)?.[Number(m.slice(5, 7)) - 1] ?? 1));
  return { start, startCents: start.balancete.totalAccountsCents, closed, used: recent.map(m => m.month), seasonal, codes, valueAt };
}

export interface SimPoint { month: Month; ownReceitaCents: Cents; ownDespesaCents: Cents; surplusCents: Cents; balanceCents: Cents; fixedAvgCents: Cents; reserveMonths: number | null; status: HealthStatus }
export interface ScenarioInput { adjustments: ScenarioAdjustment[]; items: ScenarioItem[] }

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
    const adj = sc.adjustments.filter(a => inPeriod(a, m));
    for (const a of adj) if (a.mode === 'pct') for (const l of lines) if (l.kind === a.kind && under(l.code, a.code)) l.cents = Math.max(0, Math.round(l.cents * (1 + a.value / 100)));
    for (const a of adj) if (a.mode === 'cents') {
      // R$/mês: soma na primeira conta da categoria (ou cria a linha, se a categoria não tem histórico)
      const l = lines.find(x => x.kind === a.kind && under(x.code, a.code)) ?? lines[lines.push({ code: a.code, name: a.code, level: a.code.split('.').length, kind: a.kind, cents: 0 }) - 1];
      l.cents = Math.max(0, l.cents + Math.round(a.value));
    }
    sc.items.forEach((i, n) => { if (i.month === m) lines.push({ code: `pontual.${n}`, name: i.description, level: 1, kind: i.kind, cents: i.cents }); });
    const sm = synthMonth(m, lines, balance);
    const h = monthHealth(sm, hist, s);
    balance = sm.balancete.totalAccountsCents;
    hist.push(sm);
    out.push({ month: m, ownReceitaCents: h.ownReceitaCents, ownDespesaCents: h.ownDespesaCents, surplusCents: h.surplusCents, balanceCents: balance, fixedAvgCents: h.fixedAvgCents, reserveMonths: h.reserveMonths, status: h.status });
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
