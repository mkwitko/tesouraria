import { budgeted, type Area } from './areas';
import { DEFAULT_IMPREVISTOS_PCT, avgMonthly, budgetTotals, duesSuggestion, suggestBudget, type BudgetData } from './budget';
import { capacitySeries, type CapPoint } from './capacity';
import { monthHealth } from './health';
import { baseline, budgetFor, simulate, type BudgetInput } from './simulator';
import type { DuesDoc, HealthSettings, Month, MonthSummary } from './types';

/**
 * Futuro pelo orçamento: orçamentos salvos do ano anterior, do ano e do seguinte (sugestão preenche o que falta), saldo
 * projetado com reserva mínima e livre para obra. `run(scale)` refaz com cortes por área (fração 0–1). Mesma conta na
 * tela Futuro e no slide "Para onde vamos".
 */
export function planFuture(o: { months: MonthSummary[]; settings: HealthSettings; areas: Area[]; dues: Record<string, DuesDoc>; aliases: Record<string, string>; budgets: Record<number, BudgetData | null>; now: Month; horizon: number }) {
  const { months, settings, areas, now, horizon } = o, year = Number(now.slice(0, 4));
  const b = baseline(months, settings, now);
  if (!b) return null;
  const dues = duesSuggestion(months, o.dues, o.aliases);
  const withSuggestion = (y: number, saved: BudgetData | null): BudgetData => {
    const s = suggestBudget(months, settings, areas, y, now, dues);
    return saved ? { ...saved, months: { ...s, ...saved.months } } : { months: s, imprevistosPct: DEFAULT_IMPREVISTOS_PCT };
  };
  const byYear: Record<number, BudgetData> = {};
  for (const y of [year - 1, year, year + 1]) { const saved = o.budgets[y]; if (saved) byYear[y] = withSuggestion(y, saved); }
  const input: BudgetInput = { areas, byYear, fallback: withSuggestion(year, null) };
  const budget = budgetFor(byYear, input.fallback, year);
  const h = monthHealth(b.start, b.closed, settings);
  const reserveHoje = Math.round(settings.reserveMonths * h.fixedAvgCents);
  const today: CapPoint = { month: b.start.month, balanceCents: b.startCents, reserveCents: reserveHoje, livreCents: b.startCents - reserveHoje };
  const run = (scale?: Record<string, number>) => capacitySeries(simulate(b, settings, { adjustments: [], items: [], budget: { ...input, scale } }, horizon), settings.reserveMonths);
  const cuttable = areas.filter(a => budgeted(a) && a.side === 'saida' && (a.group === 'dia-a-dia' || a.group === 'extra') && avgMonthly(budget.months[a.id] ?? []) > 0);
  return { budget, today, cap: run(), run, cuttable, saved: !!(o.budgets[year] || o.budgets[year + 1]), sobra: budgetTotals(budget, areas).sobra, history: b.used.length };
}
