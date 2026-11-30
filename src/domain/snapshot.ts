import { duesRate } from './dues';
import { leafLines, monthHealth } from './health';
import type { Cashbox, DuesMonthly, HealthSettings, Month, MonthSummary, PresentationSnapshot } from './types';

const MIN_GROUP = 5; // privacidade: contagens de pessoas só a partir de 5
const TOP = 8;

/**
 * Monta o snapshot campo a campo, só com agregados. Nunca copia MonthSummary
 * (memberTotals, receipts, pagadores, fornecedores ficam de fora).
 * `settings` = configuração de saúde (meta de reserva); `contributorsCount` = só a contagem.
 */
export function buildSnapshot(
  month: Month, months: MonthSummary[], settings: HealthSettings, projection: PresentationSnapshot['projection'],
  notes: string, contributorsCount: number | null, cashboxes: Cashbox[], now = new Date().toISOString(), dues?: DuesMonthly | null,
): PresentationSnapshot {
  const sorted = [...months].sort((a, b) => a.month.localeCompare(b.month));
  const cur = sorted.find(m => m.month === month);
  if (!cur) throw new Error(`Mês ${month} não importado`);
  const hist = sorted.filter(m => m.month <= month);
  const h = monthHealth(cur, hist, settings);
  const top = (kind: 'receita' | 'despesa') => leafLines(cur.balancete.lines).filter(l => l.kind === kind && l.cents > 0 && l.code && !settings.advancePrefixes.some(p => l.code.startsWith(p)))
    .sort((a, b) => b.cents - a.cents).slice(0, TOP).map(l => ({ name: l.name, kind, cents: l.cents }));
  return {
    month, createdAt: now,
    summary: {
      receitaCents: cur.balancete.totalReceitasCents, despesaCents: cur.balancete.totalDespesasCents,
      ownReceitaCents: h.ownReceitaCents, ownDespesaCents: h.ownDespesaCents, surplusCents: h.surplusCents,
      accountsCents: cur.balancete.totalAccountsCents,
    },
    byCashbox: cashboxes
      .map(c => ({ name: c.name, color: c.color, receitaCents: cur.receitasByCashbox[c.id] ?? 0, despesaCents: cur.despesasByCashbox[c.id] ?? 0 }))
      .filter(c => c.receitaCents || c.despesaCents),
    topCategories: [...top('receita'), ...top('despesa')],
    series: hist.slice(-12).map(m => {
      const x = monthHealth(m, hist, settings);
      return { month: m.month, ownReceitaCents: x.ownReceitaCents, ownDespesaCents: x.ownDespesaCents, accountsCents: m.balancete.totalAccountsCents };
    }),
    health: { status: h.status, reserveMonths: h.reserveMonths, goalMonths: settings.reserveMonths, ...(h.fixedAvgCents > 0 && { goalCents: Math.round(settings.reserveMonths * h.fixedAvgCents) }) },
    projection: {
      conservador: projection.conservador.map(p => ({ ...p })), base: projection.base.map(p => ({ ...p })), otimista: projection.otimista.map(p => ({ ...p })),
    },
    contributorsCount: contributorsCount !== null && contributorsCount >= MIN_GROUP ? contributorsCount : null,
    notes,
    // mensalidades: só taxa e total em aberto; some se houver 1–4 devedores (reidentificável)
    ...(dues && dues.expectedCents > 0 && (dues.membersWithOpen === 0 || dues.membersWithOpen >= MIN_GROUP) && { dues: { month: dues.month, rate: duesRate(dues), openCents: dues.openCents } }),
  };
}
