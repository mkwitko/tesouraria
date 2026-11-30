import { leafLines } from './health';
import type { Cents, ForecastItem, Month, MonthSummary, ProjectionPoint } from './types';

export type { ProjectionPoint };
export interface ScenarioParams { name: 'conservador' | 'base' | 'otimista'; receitaPct: number; despesaPct: number }
export const DEFAULT_SCENARIOS: ScenarioParams[] = [
  { name: 'conservador', receitaPct: -10, despesaPct: 10 },
  { name: 'base', receitaPct: 0, despesaPct: 0 },
  { name: 'otimista', receitaPct: 10, despesaPct: -5 },
];

const addMonths = (m: Month, n: number): Month => {
  const t = Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1 + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};

const active = (i: ForecastItem, m: Month) => (i.recurring ? m >= i.startMonth && (!i.endMonth || m <= i.endMonth) : m === i.startMonth);

export function project(history: MonthSummary[], items: ForecastItem[], sc: ScenarioParams, horizon = 12): ProjectionPoint[] {
  const h = [...history].sort((a, b) => a.month.localeCompare(b.month));
  if (!h.length) return [];
  const last = h[h.length - 1];
  const recent = h.slice(-12);
  // valores por código folha, por mês
  const leaves = new Map<Month, Map<string, { kind: 'receita' | 'despesa'; cents: Cents }>>();
  for (const m of h) leaves.set(m.month, new Map(leafLines(m.balancete.lines).map(l => [l.code, { kind: l.kind, cents: l.cents }])));
  const codes = new Map<string, 'receita' | 'despesa'>();
  for (const m of recent) for (const [c, v] of leaves.get(m.month)!) codes.set(c, v.kind);
  const val = (c: string, m: Month) => leaves.get(m)?.get(c)?.cents ?? 0;
  const avg = (c: string, ms: Month[]) => ms.reduce((s, m) => s + val(c, m), 0) / ms.length;
  const recentMonths = recent.map(m => m.month);
  const seasonal = h.length >= 24;
  // ponytail: sazonalidade só de linhas folha; ano de referência = ano civil do mesmo mês do ano anterior

  let saldo = last.balancete.totalAccountsCents;
  const out: ProjectionPoint[] = [];
  for (let k = 1; k <= horizon; k++) {
    const m = addMonths(last.month, k);
    const prev = addMonths(m, -12);
    const yearMonths = h.map(x => x.month).filter(x => x.slice(0, 4) === prev.slice(0, 4));
    let receita = 0, despesa = 0;
    for (const [c, kind] of codes) {
      let v = avg(c, recentMonths);
      if (seasonal && leaves.has(prev)) {
        const ya = avg(c, yearMonths);
        if (ya > 0) v *= val(c, prev) / ya;
      }
      if (kind === 'receita') receita += Math.round(v * (1 + sc.receitaPct / 100));
      else despesa += Math.round(v * (1 + sc.despesaPct / 100));
    }
    for (const i of items) if (i.scenarios.includes(sc.name) && active(i, m)) {
      if (i.kind === 'receita') receita += i.cents; else despesa += i.cents;
    }
    saldo += receita - despesa;
    out.push({ month: m, receitaCents: receita, despesaCents: despesa, saldoCents: saldo });
  }
  return out;
}

export function monthsToGoal(points: ProjectionPoint[], fixedAvgCents: Cents, reserveMonths: number): Month | null {
  if (fixedAvgCents <= 0) return null;
  return points.find(p => p.saldoCents >= fixedAvgCents * reserveMonths)?.month ?? null;
}

export type GoalStatus = { kind: 'met' } | { kind: 'hit'; month: Month } | { kind: 'miss' } | { kind: 'na' };
/** Situação da meta de reserva para o texto da tela: já atingida pelo saldo atual, mês em que a projeção chega lá, ou não atingida. */
export function goalStatus(startCents: Cents, points: ProjectionPoint[], fixedAvgCents: Cents, reserveMonths: number): GoalStatus {
  if (fixedAvgCents <= 0) return { kind: 'na' };
  if (startCents >= fixedAvgCents * reserveMonths) return { kind: 'met' };
  const month = monthsToGoal(points, fixedAvgCents, reserveMonths);
  return month ? { kind: 'hit', month } : { kind: 'miss' };
}
