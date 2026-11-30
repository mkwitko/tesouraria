import type { Cents, Month } from '../domain/types';
import { formatBRL } from '../domain/money';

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

/** Cor da variação conforme a natureza da conta: receita subir é bom; despesa subir é ruim. */
export const deltaTone = (kind: 'receita' | 'despesa', d: number): 'ok' | 'bad' | null =>
  d === 0 ? null : (d > 0) === (kind === 'receita') ? 'ok' : 'bad';

/** Variação contra o mês anterior: em reais quando |anterior| < R$ 1.000 ou |Δ%| > 100% (percentual enganaria); senão em %. */
export function deltaText(cur: Cents, prev: Cents): { up: boolean; text: string } | null {
  const d = cur - prev;
  if (d === 0) return null;
  const sign = d > 0 ? '+' : '−';
  const pct = prev !== 0 ? (d / Math.abs(prev)) * 100 : Infinity;
  if (Math.abs(prev) < 100_000 || Math.abs(pct) > 100) return { up: d > 0, text: `${sign}${formatBRL(Math.abs(d))}` };
  return { up: d > 0, text: `${sign}${num(Math.abs(pct))}%` };
}
