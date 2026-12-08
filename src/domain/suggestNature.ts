import { natureOf, type Area, type Nature } from './areas';
import { areaMonthly } from './history';
import type { Month, MonthSummary } from './types';

export interface NatureSuggestion { id: string; name: string; from: Nature | null; to: Nature; reason: string }

/** Natureza sugerida pelos 12 últimos meses fechados de cada área; só devolve áreas cuja natureza muda. Fundos e neutras nunca. */
export function suggestNatures(months: MonthSummary[], areas: Area[], now: Month): NatureSuggestion[] {
  const out: NatureSuggestion[] = [];
  for (const a of areas) {
    const from = natureOf(a);
    if (!from) continue;
    const vals = [...areaMonthly(months, areas, a.id, now)].sort(([x], [y]) => x.localeCompare(y)).slice(-12).map(([, c]) => c).filter(c => c !== 0);
    const n = vals.length;
    let to: Nature, reason: string;
    if (a.group === 'investimento' || a.id === 'contrib-obra') [to, reason] = ['planejado', 'é obra ou bem'];
    else if (n === 0) continue;
    else {
      const mean = vals.reduce((t, v) => t + v, 0) / n, cv = Math.sqrt(vals.reduce((t, v) => t + (v - mean) ** 2, 0) / n) / Math.abs(mean || 1);
      if (n >= 10 && cv <= 0.25) [to, reason] = ['fixo', `quase o mesmo valor em ${n} de 12 meses`];
      else if (n >= 8) [to, reason] = ['recorrente', `aparece em ${n} de 12 meses`];
      else [to, reason] = ['imprevisto', `apareceu em só ${n} de 12 meses`];
    }
    if (to !== from) out.push({ id: a.id, name: a.name, from, to, reason });
  }
  return out;
}
