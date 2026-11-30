import type { BalanceteLine, Cents, HealthSettings, MonthSummary } from './types';

const starts = (code: string, prefixes: string[]) => prefixes.some(p => code.startsWith(p));
const sumLevel4 = (lines: BalanceteLine[], kind: BalanceteLine['kind'], prefixes: string[]) =>
  lines.filter(l => l.kind === kind && l.level === 4 && starts(l.code, prefixes)).reduce((s, l) => s + l.cents, 0);

/** Linhas folha: sem filhas no mesmo balancete (maior nível de cada ramo). */
export function leafLines(lines: BalanceteLine[]): BalanceteLine[] {
  return lines.filter(l => !lines.some(o => o.code.startsWith(l.code + '.')));
}

export function fixedCents(m: MonthSummary, s: HealthSettings): Cents {
  return leafLines(m.balancete.lines)
    .filter(l => l.kind === 'despesa' && starts(l.code, s.fixedPrefixes) && !s.fixedExcludeCodes.includes(l.code))
    .reduce((t, l) => t + l.cents, 0);
}

export type HealthStatus = 'saudavel' | 'atencao' | 'critico';

/**
 * Status: saudavel = superávit >= 0 e reserva >= meta; critico = reserva < 1 mês (com custo fixo) ou
 * (superávit < 0 e reserva abaixo da meta); atencao = demais casos.
 */
export function monthHealth(m: MonthSummary, history: MonthSummary[], s: HealthSettings) {
  const { lines, totalReceitasCents, totalDespesasCents, totalAccountsCents } = m.balancete;
  const ownReceitaCents = totalReceitasCents - sumLevel4(lines, 'receita', s.passThroughReceitaPrefixes);
  const ownDespesaCents = totalDespesasCents - sumLevel4(lines, 'despesa', s.passThroughDespesaPrefixes) - sumLevel4(lines, 'despesa', s.advancePrefixes);
  const surplusCents = ownReceitaCents - ownDespesaCents;
  const window = [...history, m].filter((h, i, a) => h.month <= m.month && a.findIndex(x => x.month === h.month) === i)
    .sort((a, b) => a.month.localeCompare(b.month)).slice(-12);
  const fixedAvgCents = Math.round(window.reduce((t, h) => t + fixedCents(h, s), 0) / window.length);
  const reserveMonths = fixedAvgCents > 0 ? totalAccountsCents / fixedAvgCents : null;
  const metGoal = reserveMonths === null || reserveMonths >= s.reserveMonths;
  const status: HealthStatus = surplusCents >= 0 && metGoal ? 'saudavel'
    : (reserveMonths !== null && reserveMonths < 1) || (surplusCents < 0 && !metGoal) ? 'critico' : 'atencao';
  return { ownReceitaCents, ownDespesaCents, surplusCents, fixedAvgCents, reserveMonths, status };
}
