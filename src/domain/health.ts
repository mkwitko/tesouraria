import { FUND_DESPESA_CODES, SPENT_ADVANCE_CODES, type BalanceteLine, type Cents, type HealthSettings, type MonthSummary } from './types';

const starts = (code: string, prefixes: string[]) => prefixes.some(p => code.startsWith(p));
/** Soma das folhas com o prefixo (folha: pai e filha nunca contam duas vezes, e prefixo de nível 5 funciona). */
const sumLeaves = (lines: BalanceteLine[], kind: BalanceteLine['kind'], prefixes: string[], except: string[] = []) =>
  leafLines(lines).filter(l => l.kind === kind && l.code && starts(l.code, prefixes) && !except.includes(l.code)).reduce((s, l) => s + l.cents, 0);
/** Adiantamento que fica fora da despesa própria (os de SPENT_ADVANCE_CODES contam como gasto). */
export const isAdvance = (code: string, s: HealthSettings) => starts(code, s.advancePrefixes) && !SPENT_ADVANCE_CODES.includes(code);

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
  const ownDespesaCents = totalDespesasCents - sumLeaves(lines, 'despesa', s.passThroughDespesaPrefixes) - sumLeaves(lines, 'despesa', s.advancePrefixes, SPENT_ADVANCE_CODES);
  const surplusCents = ownReceitaCents - ownDespesaCents;
  const window = [...history, m].filter((h, i, a) => h.month <= m.month && a.findIndex(x => x.month === h.month) === i)
    .sort((a, b) => a.month.localeCompare(b.month)).slice(-12);
  const fixedAvgCents = Math.round(window.reduce((t, h) => t + fixedCents(h, s), 0) / window.length);
  const reserveMonths = fixedAvgCents > 0 ? totalAccountsCents / fixedAvgCents : null;
  const score = Number(surplusCents > 0) + Number(reserveMonths !== null && reserveMonths >= s.reserveMonths);
  const status: HealthStatus = score === 2 ? 'saudavel' : score === 1 ? 'atencao' : 'critico';
  return { ownReceitaCents, ownDespesaCents, surplusCents, fixedAvgCents, reserveMonths, status };
}

const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
/** Uma vez cada, só sobre o padrão antigo (valor personalizado fica):
 * repasse = grupo 2.1.1.02 inteiro vira só os fundos; reserva sem Alimentação passa a incluí-la (eventos seguem fora). */
export function migrateHealth(s: HealthSettings): { settings: HealthSettings; changed: boolean } {
  let out = s;
  if (same(s.passThroughDespesaPrefixes, ['2.1.1.02'])) out = { ...out, passThroughDespesaPrefixes: [...FUND_DESPESA_CODES] };
  if (same(s.fixedExcludeCodes, ['2.1.1.03.0024', '2.1.1.03.0029'])) out = { ...out, fixedExcludeCodes: ['2.1.1.03.0029', '2.1.1.03.0030'] };
  if (same(s.fixedPrefixes, ['2.1.1.03', '2.1.1.04'])) out = { ...out, fixedPrefixes: ['2.1.1.03', '2.1.1.04', ...SPENT_ADVANCE_CODES] };
  return { settings: out, changed: out !== s };
}
