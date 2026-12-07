import { monthShort } from '../components/format';
import { formatBRL } from './money';
import type { SimPoint } from './simulator';
import type { Cents, Month } from './types';

/** Capacidade de investimento mês a mês: reserva mínima = meses de meta × gasto médio do dia a dia; livre = saldo − reserva. */
export interface CapPoint { month: Month; balanceCents: Cents; reserveCents: Cents; livreCents: Cents }

export const capacitySeries = (pts: SimPoint[], reserveMonths: number): CapPoint[] => pts.map(p => {
  const reserveCents = Math.round(reserveMonths * p.fixedAvgCents);
  return { month: p.month, balanceCents: p.balanceCents, reserveCents, livreCents: p.balanceCents - reserveCents };
});

/** Primeiro mês com livre ≥ alvo; null se não chega no horizonte. */
export const monthReaching = (cap: CapPoint[], targetCents: Cents): Month | null => cap.find(c => c.livreCents >= targetCents)?.month ?? null;

/** Frase-resumo para leigos (Futuro, Hoje e slides usam a mesma). */
export function capacitySentence(o: { livreHoje: Cents; cap: CapPoint[]; meta?: { nome: string; cents: Cents }; sobraMensal: Cents }): string {
  const end = o.cap.at(-1);
  if (!end) return '';
  if (o.livreHoje < 0) {
    const m = monthReaching(o.cap, 0);
    return `Faltam ${formatBRL(-o.livreHoje)} para completar a reserva.${m ? ` Seguindo o orçamento, ela fica completa em ${monthShort(m)}.` : ''}`;
  }
  if (o.meta) {
    const m = o.livreHoje >= o.meta.cents ? 'hoje' : monthReaching(o.cap, o.meta.cents), head = o.meta.nome ? `Obra "${o.meta.nome}" (${formatBRL(o.meta.cents)}): ` : `Obra de ${formatBRL(o.meta.cents)}: `;
    if (m === 'hoje') return `${head}o dinheiro já está disponível, acima da reserva.`;
    return m ? `${head}dinheiro disponível em ${monthShort(m)}.` : `${head}não chega em ${o.cap.length} meses; em ${monthShort(end.month)} haverá ${formatBRL(Math.max(0, end.livreCents))} livre.`;
  }
  const tail = o.sobraMensal > 0 ? ` Dá para investir até ${formatBRL(o.sobraMensal)}/mês.` : ' O orçamento não deixa sobra para obra.';
  return `Seguindo o orçamento, em ${monthShort(end.month)} o núcleo terá ${formatBRL(Math.max(0, end.livreCents))} livre para obra.${tail}`;
}
