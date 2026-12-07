import type { Area } from './areas';
import { actualByArea } from './budget';
import { currentMonth } from './memberAnalytics';
import { byCalendarMonth } from './seasonality';
import type { Cents, Month, MonthSummary } from './types';

/** Histórico por área e "meses fortes e fracos". Só meses fechados (não prévios, antes do mês corrente). */
const closed = (months: MonthSummary[], now: Month) => months.filter(m => !m.balancete.preliminary && m.month < now);
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** Valor mensal de uma área (folhas do balancete). */
export function areaMonthly(months: MonthSummary[], areas: Area[], areaId: string, now: Month = currentMonth()): Map<Month, Cents> {
  return new Map(closed(months, now).map(m => [m.month, actualByArea(m, areas).byArea[areaId] ?? 0]));
}

/** Total por ano e área (entradas e saídas), meses fechados; `months` = quantos meses fechados cada ano tem. */
export function yearByArea(months: MonthSummary[], areas: Area[], now: Month = currentMonth()) {
  const out = new Map<number, { months: number; byArea: Record<string, Cents> }>();
  for (const m of closed(months, now)) {
    const y = Number(m.month.slice(0, 4)), row = out.get(y) ?? { months: 0, byArea: {} };
    row.months++;
    for (const [id, c] of Object.entries(actualByArea(m, areas).byArea)) row.byArea[id] = (row.byArea[id] ?? 0) + c;
    out.set(y, row);
  }
  return [...out].sort(([a], [b]) => a - b).map(([year, r]) => ({ year, ...r }));
}

export interface Swing { mm: number; avg: Cents | null; pct: number | null; n: number }
/** Cada mês do ano contra a média dos meses (só meses com dado); pct arredondado. */
export function swings(v: Map<Month, Cents>): Swing[] {
  const cal = byCalendarMonth(v), known = cal.filter(c => c.avg !== null), mean = known.reduce((t, c) => t + (c.avg ?? 0), 0) / (known.length || 1);
  return cal.map(c => ({ mm: c.mm, avg: c.avg, n: c.n, pct: c.avg === null || mean <= 0 ? null : Math.round((c.avg / mean - 1) * 100) }));
}

/** "Entradas: mais alto em dez (+40%) e jul (+15%); mais baixo em fev (−20%) e mar (−10%)." Variação menor que 5% não conta. */
export function swingSentence(label: string, s: Swing[]): string {
  const k = s.filter((x): x is Swing & { pct: number } => x.pct !== null);
  if (k.filter(x => x.n > 0).length < 6) return `${label}: ainda há poucos meses para comparar.`;
  const f = (xs: (Swing & { pct: number })[]) => xs.map(x => `${MES[x.mm - 1]} (${x.pct > 0 ? '+' : '−'}${Math.abs(x.pct)}%)`).join(' e ');
  const up = [...k].filter(x => x.pct >= 5).sort((a, b) => b.pct - a.pct).slice(0, 2), down = [...k].filter(x => x.pct <= -5).sort((a, b) => a.pct - b.pct).slice(0, 2);
  if (!up.length && !down.length) return `${label}: quase iguais o ano todo.`;
  return `${label}: ${[up.length && `mais alto em ${f(up)}`, down.length && `mais baixo em ${f(down)}`].filter(Boolean).join('; ')}.`;
}


export interface AreaCompare { id: string; name: string; orcado: Cents | null; realizado: Cents }
/** Saídas do mês por área (sem fundos, obra e neutros): 5 maiores pelo realizado + "Outras" somadas; orçado null sem orçamento. */
export function monthVsBudget(m: MonthSummary, areas: Area[], months: Record<string, Cents[]> | null, top = 5): AreaCompare[] {
  const i = Number(m.month.slice(5, 7)) - 1, { byArea } = actualByArea(m, areas);
  const rows = areas.filter(a => a.side === 'saida' && (a.group === 'dia-a-dia' || a.group === 'extra'))
    .map(a => ({ id: a.id, name: a.name, orcado: months ? months[a.id]?.[i] ?? 0 : null, realizado: byArea[a.id] ?? 0 }))
    .filter(r => r.realizado > 0 || (r.orcado ?? 0) > 0)
    .sort((a, b) => b.realizado - a.realizado || (b.orcado ?? 0) - (a.orcado ?? 0));
  if (rows.length <= top + 1) return rows;
  const rest = rows.slice(top);
  return [...rows.slice(0, top), { id: 'outras', name: rest.length <= 2 ? rest.map(r => r.name).join(' e ') : `Outras ${rest.length} áreas`, orcado: months ? rest.reduce((t, r) => t + (r.orcado ?? 0), 0) : null, realizado: rest.reduce((t, r) => t + r.realizado, 0) }];
}
