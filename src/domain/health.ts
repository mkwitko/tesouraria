import { FUND_DESPESA_CODES, type BalanceteLine, type Cents, type HealthSettings, type MonthSummary } from './types';

const starts = (code: string, prefixes: string[]) => prefixes.some(p => code.startsWith(p));
/** Soma das folhas com o prefixo (folha: pai e filha nunca contam duas vezes, e prefixo de nível 5 funciona). */
const sumLeaves = (lines: BalanceteLine[], kind: BalanceteLine['kind'], prefixes: string[]) =>
  leafLines(lines).filter(l => l.kind === kind && l.code && starts(l.code, prefixes)).reduce((s, l) => s + l.cents, 0);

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

/** Status: conta (superávit > 0) + (reserva >= meta); 2 = saudavel, 1 = atencao, 0 = critico. */
export function monthHealth(m: MonthSummary, history: MonthSummary[], s: HealthSettings) {
  const { lines, totalReceitasCents, totalDespesasCents, totalAccountsCents } = m.balancete;
  const ownReceitaCents = totalReceitasCents - sumLeaves(lines, 'receita', s.passThroughReceitaPrefixes);
  const ownDespesaCents = totalDespesasCents - sumLeaves(lines, 'despesa', s.passThroughDespesaPrefixes) - sumLeaves(lines, 'despesa', s.advancePrefixes);
  const surplusCents = ownReceitaCents - ownDespesaCents;
  const window = [...history, m].filter((h, i, a) => h.month <= m.month && a.findIndex(x => x.month === h.month) === i)
    .sort((a, b) => a.month.localeCompare(b.month)).slice(-12);
  const fixedAvgCents = Math.round(window.reduce((t, h) => t + fixedCents(h, s), 0) / window.length);
  const reserveMonths = fixedAvgCents > 0 ? totalAccountsCents / fixedAvgCents : null;
  const score = Number(surplusCents > 0) + Number(reserveMonths !== null && reserveMonths >= s.reserveMonths);
  const status: HealthStatus = score === 2 ? 'saudavel' : score === 1 ? 'atencao' : 'critico';
  return { ownReceitaCents, ownDespesaCents, surplusCents, fixedAvgCents, reserveMonths, status };
}

/** Uma vez: o padrão antigo (grupo 2.1.1.02 inteiro como repasse) vira só os fundos; valor personalizado fica. */
export function migrateHealth(s: HealthSettings): { settings: HealthSettings; changed: boolean } {
  const old = s.passThroughDespesaPrefixes.length === 1 && s.passThroughDespesaPrefixes[0] === '2.1.1.02';
  return old ? { settings: { ...s, passThroughDespesaPrefixes: [...FUND_DESPESA_CODES] }, changed: true } : { settings: s, changed: false };
}
