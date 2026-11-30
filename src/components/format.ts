import type { Cents, Month } from '../domain/types';

const ABBR = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const FULL = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
/** 2026-03 → mar/26 */
export const monthShort = (m: Month) => `${ABBR[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`;
/** 2026-03 → março de 2026 */
export const monthLong = (m: Month) => `${FULL[Number(m.slice(5, 7)) - 1]} de ${m.slice(0, 4)}`;
/** 2026-03-09 → 09/03/2026 */
export const dateBR = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
export const addMonths = (m: Month, n: number): Month => {
  const t = Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1 + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};
export const num = (n: number, d = 1) => n.toLocaleString('pt-BR', { maximumFractionDigits: d });

const compact = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', notation: 'compact', maximumFractionDigits: 1 });
/** Rótulo de eixo (só exibição): R$ 12 mil */
export const tickBRL = (c: Cents) => compact.format(c / 100).replace(/\s/g, ' ');

/** Marcas de eixo redondas a partir de zero (só exibição): niceTicks(17_690_000) → 0, 5 mil… 20 mil em centavos. */
export function niceTicks(maxCents: number, n = 4): number[] {
  if (maxCents <= 0) return [0];
  const raw = maxCents / n, p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(k => k * p).find(s => s >= raw)!;
  return Array.from({ length: Math.ceil(maxCents / step) + 1 }, (_, i) => i * step);
}
