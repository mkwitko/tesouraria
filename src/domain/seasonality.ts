import { leafLines, monthHealth } from './health';
import { currentMonth } from './memberAnalytics';
import { addMonths, isNeutral } from './simulator';
import type { BalanceteLine, Cents, HealthSettings, Month, MonthSummary } from './types';

/**
 * Sazonalidade do histórico (admin). Só meses fechados (não prévios); mês não importado é desconhecido: fica fora do
 * mapa, das médias e das comparações, nunca vira zero.
 */

/** Fechados: nem prévio nem o mês em andamento (fuso local). */
const closedOf = (months: MonthSummary[], now: Month) => months.filter(m => !m.balancete.preliminary && m.month < now);
const mmOf = (m: Month) => Number(m.slice(5, 7));

/** Receita própria, despesa própria (fórmulas da saúde) ou uma conta do plano (código, qualquer nível). */
export function monthlyValues(months: MonthSummary[], s: HealthSettings, key: 'receita' | 'despesa' | string, now: Month = currentMonth()): Map<Month, Cents> {
  return new Map(closedOf(months, now).map(m => {
    if (key === 'receita' || key === 'despesa') {
      const h = monthHealth(m, [], s);
      return [m.month, key === 'receita' ? h.ownReceitaCents : h.ownDespesaCents];
    }
    return [m.month, m.balancete.lines.find(l => l.code === key)?.cents ?? 0];
  }));
}

/** Linhas ano × 12 meses; nulo = não importado (ou prévio). */
export function heatmap(v: Map<Month, Cents>): { year: number; cells: (Cents | null)[] }[] {
  const years = [...new Set([...v.keys()].map(m => Number(m.slice(0, 4))))].sort();
  return years.map(year => ({ year, cells: Array.from({ length: 12 }, (_, k) => v.get(`${year}-${String(k + 1).padStart(2, '0')}`) ?? null) }));
}

/** Média, mínimo e máximo de cada mês do ano (1–12), sobre os anos em que o mês foi importado. */
export function byCalendarMonth(v: Map<Month, Cents>) {
  return Array.from({ length: 12 }, (_, k) => {
    const xs = [...v].filter(([m]) => mmOf(m) === k + 1).map(([, c]) => c);
    return xs.length
      ? { mm: k + 1, avg: Math.round(xs.reduce((t, c) => t + c, 0) / xs.length) as Cents | null, min: Math.min(...xs) as Cents | null, max: Math.max(...xs) as Cents | null, n: xs.length }
      : { mm: k + 1, avg: null, min: null, max: null, n: 0 };
  });
}

/** Variação % contra o mesmo mês do ano anterior; nulo se algum dos dois não foi importado ou o anterior é zero. */
export function yoyPct(v: Map<Month, Cents>, m: Month): number | null {
  const a = v.get(m), p = v.get(addMonths(m, -12));
  return a === undefined || p === undefined || p === 0 ? null : (a / p - 1) * 100;
}

/** Último ano contra o anterior, somando só os meses do ano importados nos dois (comparação justa). */
export function yearOverYear(v: Map<Month, Cents>) {
  const year = Math.max(...[...v.keys()].map(m => Number(m.slice(0, 4))));
  const key = (y: number, mm: number) => `${y}-${String(mm).padStart(2, '0')}`;
  const months = Array.from({ length: 12 }, (_, k) => k + 1).filter(mm => v.has(key(year, mm)) && v.has(key(year - 1, mm)));
  if (!months.length) return null;
  const sum = (y: number) => months.reduce((t, mm) => t + v.get(key(y, mm))!, 0);
  return { year, prevYear: year - 1, months, cents: sum(year), prevCents: sum(year - 1) };
}

/** Contas folha próprias do tipo com maior amplitude entre as médias dos meses do ano (mais alto − mais baixo). */
export function categoryVariation(months: MonthSummary[], s: HealthSettings, kind: BalanceteLine['kind'], top = 5, now: Month = currentMonth()) {
  const closed = closedOf(months, now);
  const names = new Map<string, string>();
  for (const m of closed) for (const l of leafLines(m.balancete.lines)) if (l.kind === kind && l.code && !isNeutral(l.code, s)) names.set(l.code, l.name);
  return [...names].map(([code, name]) => {
    const cal = byCalendarMonth(monthlyValues(closed, s, code, now)).filter(c => c.n > 0);
    const hi = cal.reduce((a, b) => (b.avg! > a.avg! ? b : a)), lo = cal.reduce((a, b) => (b.avg! < a.avg! ? b : a));
    return { code, name, highMm: hi.mm, highCents: hi.avg!, lowMm: lo.mm, lowCents: lo.avg!, amplitudeCents: hi.avg! - lo.avg!, calendarMonths: cal.length };
  }).filter(x => x.calendarMonths >= 2 && x.amplitudeCents > 0).sort((a, b) => b.amplitudeCents - a.amplitudeCents).slice(0, top);
}
