import { duesRate } from './dues';
import { leafLines, monthHealth } from './health';
import { formatBRL } from './money';
import type {
  BalanceteLine, Cents, DuesMonthly, Expense, HealthSettings, Month, MonthSummary, PresentationSnapshotV2, SnapCompare, SnapExpense, SnapLine, SnapResumo, SnapshotBase,
} from './types';

const MIN_GROUP = 5; // privacidade: contagens de pessoas só a partir de 5
export const PESSOA_FISICA = 'Pessoa física';

/** Dados lidos pelo gerador; nada daqui é copiado inteiro para o snapshot. */
export interface SnapshotInput {
  month: Month; months: MonthSummary[]; settings: HealthSettings; projection: SnapshotBase['projection'];
  expenses: Expense[]; contributors: number | null; prevContributors: number | null; dues?: DuesMonthly | null; now?: string;
  memberSlugs?: Iterable<string>; // além dos sócios que aparecem em memberTotals
}
/** Escolhas da revisão: observações por linha (código → texto), fornecedores ocultos (número da despesa), pontos de atenção e próximos passos. */
export interface ReviewChoices { notes: string; lineNotes: Record<string, string>; hidden: string[]; attention: string[] }

const addMonths = (m: Month, n: number): Month => {
  const t = Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1 + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};
const starts = (code: string, prefixes: string[]) => prefixes.some(p => code.startsWith(p));
const words = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const num = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

/** Texto cita sócio: nome completo ou primeiro + último nome (slugs de 2+ palavras), sem acento nem caixa. */
export function mentionsMember(text: string, slugs: Iterable<string>): boolean {
  const t = `-${words(text).join('-')}-`;
  for (const s of slugs) {
    const w = s.split('-').filter(Boolean);
    if (w.length < 2) continue;
    if (t.includes(`-${w.join('-')}-`) || t.includes(`-${w[0]}-${w[w.length - 1]}-`)) return true;
  }
  return false;
}

/** Linhas próprias da tabela (nível ≥ 4, sem repasses); adiantamentos só no nível 4 (as subcontas podem ter nome de pessoa). */
function ownLines(lines: BalanceteLine[], kind: 'receita' | 'despesa', s: HealthSettings) {
  const pass = kind === 'receita' ? s.passThroughReceitaPrefixes : s.passThroughDespesaPrefixes;
  return lines.filter(l => l.kind === kind && l.level >= 4 && l.code && !starts(l.code, pass) && !(kind === 'despesa' && l.level > 4 && starts(l.code, s.advancePrefixes)))
    .sort((a, b) => a.code.localeCompare(b.code));
}

/** Código da despesa pelo nome da conta folha do mês (nome único); adiantamento vira o nível 4; repasse e sem conta: ''. */
function expenseCoder(cur: MonthSummary, s: HealthSettings) {
  const by = new Map<string, string[]>();
  for (const l of leafLines(cur.balancete.lines)) if (l.kind === 'despesa' && l.code) by.set(words(l.name).join('-'), [...(by.get(words(l.name).join('-')) ?? []), l.code]);
  return (e: Expense) => {
    const c = by.get(words(e.category).join('-'));
    if (!c || c.length !== 1 || starts(c[0], s.passThroughDespesaPrefixes)) return '';
    return starts(c[0], s.advancePrefixes) ? c[0].split('.').slice(0, 4).join('.') : c[0];
  };
}

const memberSlugsOf = (input: SnapshotInput) => new Set([...input.months.flatMap(m => Object.keys(m.memberTotals ?? {})), ...(input.memberSlugs ?? [])]);

/** Despesas que começam com o nome oculto: adiantamentos (sempre) e fornecedor com nome de sócio. */
export function suggestHidden(expenses: Expense[], cur: MonthSummary, s: HealthSettings, slugs: Iterable<string>): string[] {
  const code = expenseCoder(cur, s), list = [...slugs];
  return expenses.filter(e => starts(code(e), s.advancePrefixes) || mentionsMember(e.supplier, list)).map(e => e.number);
}
/** Despesas do mês que entram no drill-down, com a conta; `advance`: o nome nunca aparece (a revisão não deixa mostrar). */
export function reviewExpenses(input: SnapshotInput): { e: Expense; code: string; advance: boolean }[] {
  const code = expenseCoder(context(input).cur, input.settings);
  return input.expenses.filter(e => e.month === input.month).map(e => ({ e, code: code(e) })).filter(x => x.code)
    .map(x => ({ ...x, advance: starts(x.code, input.settings.advancePrefixes) }));
}
export const memberSlugs = (input: SnapshotInput) => memberSlugsOf(input);

function context(input: SnapshotInput) {
  const sorted = [...input.months].sort((a, b) => a.month.localeCompare(b.month));
  const cur = sorted.find(m => m.month === input.month);
  if (!cur) throw new Error(`Mês ${input.month} não importado`);
  const hist = sorted.filter(m => m.month <= input.month);
  const at = (m: Month) => sorted.find(x => x.month === m);
  return { cur, hist, prev: at(addMonths(input.month, -1)), yoy: at(addMonths(input.month, -12)), h: monthHealth(cur, hist, input.settings) };
}

function repassesOf(cur: MonthSummary, s: HealthSettings) {
  const leaves = leafLines(cur.balancete.lines);
  const side = (kind: 'receita' | 'despesa', prefixes: string[]) => leaves.filter(l => l.kind === kind && l.code && starts(l.code, prefixes))
    .map(l => ({ key: l.code.slice(prefixes.find(p => l.code.startsWith(p))!.length), l }));
  const r = side('receita', s.passThroughReceitaPrefixes), d = side('despesa', s.passThroughDespesaPrefixes);
  const keys = [...new Set([...r, ...d].map(x => x.key))].sort();
  return keys.map(k => {
    const a = r.find(x => x.key === k)?.l, b = d.find(x => x.key === k)?.l;
    return { name: (a ?? b)!.name, receitaCents: a?.cents ?? 0, despesaCents: b?.cents ?? 0 };
  });
}

/** Pontos de atenção por regras; o tesoureiro edita antes de gerar. */
export function attentionPoints(input: SnapshotInput): string[] {
  const { cur, hist, h } = context(input), s = input.settings, out: string[] = [];
  if (cur.balancete.preliminary) out.push('Mês prévio: o balancete ainda pode mudar no fechamento.');
  if (h.reserveMonths !== null && h.reserveMonths < s.reserveMonths)
    out.push(`Reserva de ${num(h.reserveMonths)} ${h.reserveMonths >= 2 ? 'meses' : 'mês'} de despesa fixa, abaixo da meta de ${num(s.reserveMonths)} meses.`);
  const before = hist.filter(m => m.month < input.month).slice(-12);
  if (before.length >= 3) {
    for (const l of leafLines(ownLines(cur.balancete.lines, 'despesa', s))) {
      if (l.level < 5 || starts(l.code, s.advancePrefixes)) continue;
      const avg = Math.round(before.reduce((t, m) => t + (m.balancete.lines.find(x => x.code === l.code)?.cents ?? 0), 0) / before.length);
      if (avg > 0 && l.cents > 2 * avg) out.push(`${l.name}: ${formatBRL(l.cents)}, mais que o dobro da média dos meses anteriores (${formatBRL(avg)}).`);
    }
  }
  const { contributors: c, prevContributors: p } = input;
  if (c !== null && p !== null && c >= MIN_GROUP && p >= MIN_GROUP && c < p * 0.9) out.push(`Contribuintes no mês caíram de ${p} para ${c} (−${Math.round(((p - c) / p) * 100)}%).`);
  for (const r of repassesOf(cur, s)) {
    const d = r.receitaCents - r.despesaCents;
    if (d !== 0) out.push(`Repasse ${r.name}: entrou ${formatBRL(r.receitaCents)} e saiu ${formatBRL(r.despesaCents)} (diferença de ${formatBRL(Math.abs(d))}).`);
  }
  return out;
}

/**
 * Snapshot v2, campo a campo, só agregados e despesas de fornecedores (data, nome ou "Pessoa física", valor). Nunca copia
 * MonthSummary (memberTotals, recibos, pagadores ficam de fora). Recusa gerar se um texto livre ou fornecedor visível citar sócio.
 */
export function buildSnapshot(input: SnapshotInput, choices: ReviewChoices): PresentationSnapshotV2 {
  const { month, settings: s } = input;
  const { cur, hist, prev, yoy, h } = context(input);
  const window = hist.slice(-12), trendMonths = window.map(m => m.month);
  const valueIn = (m: MonthSummary | undefined, code: string): Cents | null => (m ? (m.balancete.lines.find(l => l.code === code)?.cents ?? 0) : null);
  const table = (kind: 'receita' | 'despesa'): SnapLine[] => ownLines(cur.balancete.lines, kind, s).map(l => {
    const note = (choices.lineNotes[l.code] ?? '').trim().slice(0, 120);
    return { code: l.code, name: l.name, level: l.level, cents: l.cents, prevCents: valueIn(prev, l.code), yoyCents: valueIn(yoy, l.code), trend: window.map(m => valueIn(m, l.code)!), ...(note && { note }) };
  });
  const receitas = table('receita'), despesas = table('despesa');

  const code = expenseCoder(cur, s), hidden = new Set(choices.hidden);
  const expenses: SnapExpense[] = input.expenses.filter(e => e.month === month).map(e => ({ e, c: code(e) })).filter(x => x.c)
    .map(({ e, c }) => ({ code: c, date: e.date, supplier: hidden.has(e.number) || starts(c, s.advancePrefixes) ? PESSOA_FISICA : e.supplier.trim(), cents: e.cents }));

  const attention = choices.attention.map(a => a.trim()).filter(Boolean);
  const slugs = memberSlugsOf(input);
  const texts = [choices.notes, ...attention, ...[...receitas, ...despesas].map(l => l.note ?? ''), ...expenses.map(e => e.supplier)];
  if (texts.some(t => mentionsMember(t, slugs))) throw new Error('Há nome de sócio em uma observação, ponto de atenção, próximos passos ou fornecedor visível. Remova ou oculte antes de gerar.');

  const resumo = (m: MonthSummary): SnapResumo => ({
    month: m.month, openingCents: m.balancete.openingCents, receitaCents: m.balancete.totalReceitasCents, despesaCents: m.balancete.totalDespesasCents,
    resultCents: m.balancete.resultCents, accounts: m.balancete.accounts.map(a => ({ name: a.name, cents: a.cents })), totalAccountsCents: m.balancete.totalAccountsCents,
  });
  const cmp = (m: MonthSummary): SnapCompare => {
    const x = monthHealth(m, hist, s); // a janela de 12 meses é recortada pelo próprio monthHealth
    return { month: m.month, ownReceitaCents: x.ownReceitaCents, ownDespesaCents: x.ownDespesaCents, surplusCents: x.surplusCents, accountsCents: m.balancete.totalAccountsCents };
  };
  const { dues } = input;
  return {
    version: 2, month, createdAt: input.now ?? new Date().toISOString(), preliminary: !!cur.balancete.preliminary, trendMonths,
    summary: {
      receitaCents: cur.balancete.totalReceitasCents, despesaCents: cur.balancete.totalDespesasCents,
      ownReceitaCents: h.ownReceitaCents, ownDespesaCents: h.ownDespesaCents, surplusCents: h.surplusCents, accountsCents: cur.balancete.totalAccountsCents,
    },
    resumo: { cur: resumo(cur), ...(prev && { prev: resumo(prev) }) },
    receitas, despesas, expenses, repasses: repassesOf(cur, s),
    compare: { cur: cmp(cur), ...(prev && { prev: cmp(prev) }), ...(yoy && { yoy: cmp(yoy) }) },
    series: window.map(m => {
      const x = monthHealth(m, hist, s);
      return { month: m.month, ownReceitaCents: x.ownReceitaCents, ownDespesaCents: x.ownDespesaCents, accountsCents: m.balancete.totalAccountsCents };
    }),
    health: { status: h.status, reserveMonths: h.reserveMonths, goalMonths: s.reserveMonths, ...(h.fixedAvgCents > 0 && { goalCents: Math.round(s.reserveMonths * h.fixedAvgCents) }) },
    projection: {
      conservador: input.projection.conservador.map(p => ({ ...p })), base: input.projection.base.map(p => ({ ...p })), otimista: input.projection.otimista.map(p => ({ ...p })),
    },
    contributorsCount: input.contributors !== null && input.contributors >= MIN_GROUP ? input.contributors : null,
    notes: choices.notes.trim(), attention,
    // mensalidades: só taxa e total em aberto; some se houver 1–4 devedores (reidentificável)
    ...(dues && dues.expectedCents > 0 && (dues.membersWithOpen === 0 || dues.membersWithOpen >= MIN_GROUP) && { dues: { month: dues.month, rate: duesRate(dues), openCents: dues.openCents } }),
  };
}
