import { budgeted, natureOf, type Area, type Nature } from './areas';
import { actualByArea, type BudgetData } from './budget';
import { formatBRL } from './money';
import type { Cents, Month, MonthSummary } from './types';

/** Somas por natureza (fixo, recorrente, planejado, imprevisto); fundos à parte e áreas neutras fora de tudo. */
export type BySide = Record<Nature, Cents>;
export interface NatureTotals { entrada: BySide; saida: BySide; fundosEntrada: Cents; fundosSaida: Cents }
export interface NatureMonth extends NatureTotals { month: Month; preliminary: boolean }

const zero = (): BySide => ({ fixo: 0, recorrente: 0, planejado: 0, imprevisto: 0 });

function totalsOf(value: (a: Area) => Cents, areas: Area[]): NatureTotals {
  const t: NatureTotals = { entrada: zero(), saida: zero(), fundosEntrada: 0, fundosSaida: 0 };
  for (const a of areas) {
    const c = value(a);
    if (!c) continue;
    if (a.group === 'fundos') { if (a.side === 'entrada') t.fundosEntrada += c; else t.fundosSaida += c; continue; }
    const n = natureOf(a);
    if (n) (a.side === 'entrada' ? t.entrada : t.saida)[n] += c;
  }
  return t;
}

export const natureTotals = (byArea: Record<string, Cents>, areas: Area[]): NatureTotals => totalsOf(a => byArea[a.id] ?? 0, areas);

/** Todos os meses, em ordem, já somados por natureza. */
export const monthlyByNature = (months: MonthSummary[], areas: Area[]): NatureMonth[] =>
  [...months].sort((a, b) => a.month.localeCompare(b.month)).map(m => ({ month: m.month, preliminary: !!m.balancete.preliminary, ...natureTotals(actualByArea(m, areas).byArea, areas) }));

export const sumOf = (s: BySide, sel: Nature[]): Cents => sel.reduce((t, n) => t + s[n], 0);
const NORMAL: Nature[] = ['fixo', 'recorrente'];
/** Sobra normal: o que entra de fixo e recorrente menos o que sai de fixo e recorrente. */
export const sobraNormal = (t: NatureTotals): Cents => sumOf(t.entrada, NORMAL) - sumOf(t.saida, NORMAL);

/** Orçamento do mês por natureza; imprevisto = o maior entre o orçado nas áreas imprevisto e a reserva % sobre fixo+recorrente. */
export function budgetByNature(b: BudgetData, areas: Area[], monthIdx: number): NatureTotals {
  const t = totalsOf(a => (budgeted(a) ? b.months[a.id]?.[monthIdx] ?? 0 : 0), areas);
  t.saida.imprevisto = Math.max(t.saida.imprevisto, Math.round(sumOf(t.saida, NORMAL) * b.imprevistosPct / 100));
  return t;
}

export function metaSentence(sobraMediaCents: Cents, metaCents: Cents, kind: 'projetada' | 'realizada' = 'projetada', meses = 12): string {
  const base = kind === 'projetada' ? `Sobra normal projetada de ${formatBRL(sobraMediaCents)} por mês; ` : `Sobra normal média de ${formatBRL(sobraMediaCents)} por mês nos últimos ${meses} meses; `;
  return sobraMediaCents < metaCents ? `${base}faltam ${formatBRL(metaCents - sobraMediaCents)} para a meta de ${formatBRL(metaCents)}.` : `${base}${formatBRL(sobraMediaCents - metaCents)} acima da meta de ${formatBRL(metaCents)}.`;
}
