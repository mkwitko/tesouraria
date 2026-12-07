import { monthHealth } from './health';
import { currentMonth } from './memberAnalytics';
import type { Cents, HealthSettings, Month, MonthSummary } from './types';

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

/** Média, mínimo e máximo de cada mês do ano (1–12), sobre os anos em que o mês foi importado. */
export function byCalendarMonth(v: Map<Month, Cents>) {
  return Array.from({ length: 12 }, (_, k) => {
    const xs = [...v].filter(([m]) => mmOf(m) === k + 1).map(([, c]) => c);
    return xs.length
      ? { mm: k + 1, avg: Math.round(xs.reduce((t, c) => t + c, 0) / xs.length) as Cents | null, min: Math.min(...xs) as Cents | null, max: Math.max(...xs) as Cents | null, n: xs.length }
      : { mm: k + 1, avg: null, min: null, max: null, n: 0 };
  });
}
