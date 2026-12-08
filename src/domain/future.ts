import { budgeted, type Area } from './areas';
import { DEFAULT_IMPREVISTOS_PCT, DEFAULT_META_SOBRA, avgMonthly, budgetTotals, duesSuggestion, splitSavedBudget, suggestBudget, type BudgetData } from './budget';
import { capacitySeries, type CapPoint } from './capacity';
import { monthHealth } from './health';
import { budgetByNature, metaSentence, monthlyByNature, sobraNormal, type NatureMonth, type NatureTotals } from './nature';
import { addMonths, baseline, budgetFor, simulate, type BudgetInput } from './simulator';
import type { Cents, DuesDoc, HealthSettings, Month, MonthSummary } from './types';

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
    if (!saved) return { months: s, imprevistosPct: DEFAULT_IMPREVISTOS_PCT };
    const split = splitSavedBudget(saved, areas, months, now);
    return { ...split, months: { ...s, ...split.months } };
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
  // 6 últimos meses fechados + 12 meses a partir do corrente, cada um pelo orçamento do seu ano
  const realized = monthlyByNature(b.closed, areas).slice(-6);
  const projected = Array.from({ length: 12 }, (_, k) => { const m = addMonths(now, k); return { month: m, ...budgetByNature(budgetFor(byYear, input.fallback, Number(m.slice(0, 4))), areas, Number(m.slice(5, 7)) - 1) }; });
  const sobraMedia = Math.round(projected.reduce((t, p) => t + sobraNormal(p), 0) / projected.length);
  const metaCents = budget.metaSobraCents ?? DEFAULT_META_SOBRA;
  const natureza: { realized: NatureMonth[]; projected: (NatureTotals & { month: Month })[]; sobraMedia: Cents; meta: Cents; sentence: string } = { realized, projected, sobraMedia, meta: metaCents, sentence: metaSentence(sobraMedia, metaCents) };
  return { natureza, budget, today, cap: run(), run, cuttable, saved: !!(o.budgets[year] || o.budgets[year + 1]), sobra: budgetTotals(budget, areas).sobra, history: b.used.length };
}
