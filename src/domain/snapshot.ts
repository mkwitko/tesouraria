import { duesRate } from './dues';
import { leafLines, monthHealth } from './health';
import { canonicalSlug } from './memberStats';
import { formatBRL } from './money';
import type {
  BalanceteLine, Cents, DuesMonthly, Expense, HealthSettings, Month, MonthSummary, PresentationSnapshotV2, Receipt, SnapCompare, SnapExpense, SnapLine, SnapResumo, SnapshotBase,
} from './types';

const MIN_GROUP = 5; // privacidade: contagens de pessoas só a partir de 5
export const PESSOA_FISICA = 'Pessoa física / não identificado';
/** Linha que junta as receitas suprimidas (menos de 5 contribuintes) de todas as contas. */
export const AGRUPADAS = '1.*';
export const AGRUPADAS_NOME = 'Outras receitas de associados (agrupadas)';

/** Dados lidos pelo gerador; nada daqui é copiado inteiro para o snapshot. */
export interface SnapshotInput {
  month: Month; months: MonthSummary[]; settings: HealthSettings; projection: SnapshotBase['projection'];
  expenses: Expense[]; contributors: number | null; prevContributors: number | null; dues?: DuesMonthly | null; now?: string;
  /** Recibos dos meses mostrados (mês, anterior, ano anterior, 12 meses): só para contar contribuintes distintos por conta. */
  receipts?: Receipt[]; aliases?: Record<string, string>;
  memberSlugs?: Iterable<string>; // além dos sócios que aparecem em memberTotals
  publicSuppliers?: string[]; // fornecedores que o tesoureiro já liberou (settings/fornecedoresPublicos)
}
/** Escolhas da revisão: observações por linha (código → texto), fornecedores com nome visível (número da despesa), pontos de atenção e próximos passos. */
export interface ReviewChoices { notes: string; lineNotes: Record<string, string>; shown: string[]; attention: string[] }

const addMonths = (m: Month, n: number): Month => {
  const t = Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1 + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};
const starts = (code: string, prefixes: string[]) => prefixes.some(p => code.startsWith(p));
const words = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const key = (s: string) => words(s).join('-');
const num = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const PARTICLES = new Set(['da', 'de', 'do', 'das', 'dos', 'e']);

/**
 * Texto cita sócio (slugs de 2+ palavras, sem acento, caixa nem partículas): nome completo, primeiro + último,
 * iniciais + sobrenome ("M. A. Silva"), ou invertido ("SILVA, Maria" / "Silva M.").
 */
export function mentionsMember(text: string, slugs: Iterable<string>): boolean {
  const t = words(text).filter(w => !PARTICLES.has(w)), joined = `-${t.join('-')}-`;
  for (const s of slugs) {
    const w = s.split('-').filter(x => x && !PARTICLES.has(x));
    if (w.length < 2) continue;
    const first = w[0], last = w[w.length - 1];
    if (joined.includes(`-${w.join('-')}-`)) return true;
    const firstOrInitial = (x: string | undefined) => x !== undefined && (x === first || x === first[0]);
    for (let i = 0; i < t.length; i++) {
      if (t[i] !== last) continue;
      if (firstOrInitial(t[i - 1]) || firstOrInitial(t[i + 1])) return true;
      let j = i - 1;
      while (j >= 0 && t[j].length === 1) j--;
      if (j + 1 < i && t[j + 1] === first[0]) return true; // "m a silva"
    }
  }
  return false;
}

const COMPANY = new Set(['ltda', 'me', 'eireli', 'sa', 'mei', 'epp', 'cia', 'companhia', 'condominio', 'supermercado', 'supermercados', 'mercado', 'atacadao', 'atacarejo', 'posto', 'comercio', 'comercial', 'industria', 'ind', 'distribuidora', 'servicos', 'associacao', 'banco', 'cooperativa', 'instituto', 'fundacao', 'farmacia', 'drogaria', 'padaria', 'papelaria', 'grafica', 'escritorio', 'loja', 'lojas', 'magazine', 'provedor', 'telecom', 'energia', 'saneamento', 'construcao', 'materiais', 'contabil', 'contabilidade', 'transportes', 'engenharia', 'empreendimentos', 'hortifruti', 'tecnologia', 'sistemas', 'prefeitura', 'secretaria', 'receita', 'federal']);
/** Fornecedor com cara de empresa (LTDA, ME, S/A, CNPJ, "Supermercado", "Posto"…). Pessoa física não passa. */
export function looksLikeCompany(name: string): boolean {
  const w = words(name);
  return w.some(x => COMPANY.has(x)) || / s a /.test(` ${w.join(' ')} `) || /\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}/.test(name);
}

/** Linhas próprias da tabela (nível ≥ 4, sem repasses); adiantamentos só no nível 4 (as subcontas podem ter nome de pessoa). */
function ownLines(lines: BalanceteLine[], kind: 'receita' | 'despesa', s: HealthSettings) {
  const pass = kind === 'receita' ? s.passThroughReceitaPrefixes : s.passThroughDespesaPrefixes;
  return lines.filter(l => l.kind === kind && l.level >= 4 && l.code && !starts(l.code, pass) && !(kind === 'despesa' && l.level > 4 && starts(l.code, s.advancePrefixes)))
    .sort((a, b) => a.code.localeCompare(b.code));
}

/** Conta folha pelo nome (único no mês, do tipo). */
function nameCoder(m: MonthSummary, kind: 'receita' | 'despesa') {
  const by = new Map<string, string[]>();
  for (const l of leafLines(m.balancete.lines)) if (l.kind === kind && l.code) by.set(key(l.name), [...(by.get(key(l.name)) ?? []), l.code]);
  return (name: string) => { const c = by.get(key(name)); return c && c.length === 1 ? c[0] : ''; };
}

/** Código da despesa pelo nome da conta folha do mês; adiantamento vira o nível 4; repasse e sem conta: ''. */
function expenseCoder(cur: MonthSummary, s: HealthSettings) {
  const byName = nameCoder(cur, 'despesa');
  return (e: Expense) => {
    const c = byName(e.category);
    if (!c || starts(c, s.passThroughDespesaPrefixes)) return '';
    return starts(c, s.advancePrefixes) ? c.split('.').slice(0, 4).join('.') : c;
  };
}

const memberSlugsOf = (input: SnapshotInput) => new Set([...input.months.flatMap(m => Object.keys(m.memberTotals ?? {})), ...(input.memberSlugs ?? [])]);
export const memberSlugs = (input: SnapshotInput) => memberSlugsOf(input);

/** Despesas do mês que entram no drill-down, com a conta; `advance`: o nome nunca aparece. */
export function reviewExpenses(input: SnapshotInput): { e: Expense; code: string; advance: boolean }[] {
  const code = expenseCoder(context(input).cur, input.settings);
  return input.expenses.filter(e => e.month === input.month).map(e => ({ e, code: code(e) })).filter(x => x.code)
    .map(x => ({ ...x, advance: starts(x.code, input.settings.advancePrefixes) }));
}

/** Fornecedores com nome visível por padrão: com cara de empresa ou já liberados, nunca adiantamento nem nome de sócio. */
export function defaultShown(input: SnapshotInput): string[] {
  const slugs = [...memberSlugsOf(input)], pub = new Set((input.publicSuppliers ?? []).map(key));
  return reviewExpenses(input).filter(({ e, advance }) => !advance && e.supplier.trim() && (looksLikeCompany(e.supplier) || pub.has(key(e.supplier))) && !mentionsMember(e.supplier, slugs))
    .map(x => x.e.number);
}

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

/**
 * Receitas de um mês com supressão de grupos pequenos. Átomo = conta folha própria; visível com valor 0 ou ≥ 5
 * contribuintes distintos (aliases resolvidos) nos recibos do mês. Sem recibos no mês: nada visível. Os átomos
 * ocultos (e os que não são linha da tabela) somam na linha agrupada, que só aparece com ≥ 5 contribuintes; senão
 * o menor átomo visível também é ocultado (contra subtração do total). Conta de nível 4 só tem valor se todos os
 * seus átomos estiverem visíveis. `undefined` = mês não importado.
 */
function receitaColumn(m: MonthSummary | undefined, rowCodes: string[], s: HealthSettings, receipts: Receipt[], aliases: Record<string, string>): Map<string, Cents | null> {
  const out = new Map<string, Cents | null>();
  if (!m) { for (const c of [...rowCodes, AGRUPADAS]) out.set(c, null); return out; }
  const own = ownLines(m.balancete.lines, 'receita', s), atoms = leafLines(own);
  const mine = receipts.filter(r => r.month === m.month), byName = nameCoder(m, 'receita');
  const payers = new Map<string, Set<string>>();
  for (const r of mine) for (const i of r.items) {
    const c = byName(i.category);
    if (c && i.memberSlug) payers.set(c, (payers.get(c) ?? new Set()).add(canonicalSlug(i.memberSlug, aliases)));
  }
  const rows = new Set(rowCodes);
  const vis = new Set(atoms.filter(a => a.cents === 0 || (rows.has(a.code) && mine.length > 0 && (payers.get(a.code)?.size ?? 0) >= MIN_GROUP)).map(a => a.code));
  const hid = () => atoms.filter(a => !vis.has(a.code));
  const union = () => new Set(hid().flatMap(a => [...(payers.get(a.code) ?? [])]));
  if (hid().length && union().size < MIN_GROUP) {
    const small = atoms.filter(a => vis.has(a.code) && a.cents !== 0).sort((a, b) => a.cents - b.cents)[0];
    if (small) vis.delete(small.code);
  }
  const shown = hid().length === 0 || union().size >= MIN_GROUP;
  out.set(AGRUPADAS, hid().length === 0 ? 0 : shown ? hid().reduce((t, a) => t + a.cents, 0) : null);
  for (const c of rowCodes) {
    const l = own.find(x => x.code === c);
    if (!l) { out.set(c, 0); continue; }
    const under = atoms.filter(a => a.code === c || a.code.startsWith(c + '.'));
    out.set(c, under.every(a => vis.has(a.code)) ? l.cents : null);
  }
  return out;
}

/** Pontos de atenção por regras; o tesoureiro edita antes de gerar. */
export function attentionPoints(input: SnapshotInput): string[] {
  const { cur, hist, h } = context(input), s = input.settings, out: string[] = [];
  if (cur.balancete.preliminary) out.push('Mês prévio: o balancete ainda pode mudar no fechamento.');
  if (h.reserveMonths !== null && h.reserveMonths < s.reserveMonths)
    out.push(`Reserva de ${num(h.reserveMonths)} ${h.reserveMonths >= 2 ? 'meses' : 'mês'} de despesa fixa, abaixo da meta de ${num(s.reserveMonths)} meses.`);
  const before = hist.filter(m => m.month < input.month && !m.balancete.preliminary).slice(-12); // prévio não entra na média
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
 * Snapshot v2, campo a campo, só agregados: receitas com supressão de grupos < 5 (receitaColumn), despesas de empresas
 * com data e valor e o resto somado por conta como "Pessoa física / não identificado". Nunca copia MonthSummary nem
 * recibos. Recusa gerar se um texto livre ou fornecedor visível citar sócio.
 */
export function buildSnapshot(input: SnapshotInput, choices: ReviewChoices): PresentationSnapshotV2 {
  const { month, settings: s } = input;
  const { cur, hist, prev, yoy, h } = context(input);
  const window = hist.slice(-12), trendMonths = window.map(m => m.month);
  const noteOf = (code: string) => { const n = (choices.lineNotes[code] ?? '').trim().slice(0, 120); return n ? { note: n } : {}; };

  const valueIn = (m: MonthSummary | undefined, code: string): Cents | null => (m ? (m.balancete.lines.find(l => l.code === code)?.cents ?? 0) : null);
  const despesas: SnapLine[] = ownLines(cur.balancete.lines, 'despesa', s).map(l => ({
    code: l.code, name: l.name, level: l.level, cents: l.cents, prevCents: valueIn(prev, l.code), yoyCents: valueIn(yoy, l.code), trend: window.map(m => valueIn(m, l.code)!), ...noteOf(l.code),
  }));

  const recRows = ownLines(cur.balancete.lines, 'receita', s);
  const codes = recRows.map(l => l.code), receipts = input.receipts ?? [], aliases = input.aliases ?? {};
  const col = new Map<string, Map<string, Cents | null>>();
  const colOf = (m: MonthSummary | undefined, tag: string) => col.get(tag) ?? col.set(tag, receitaColumn(m, codes, s, receipts, aliases)).get(tag)!;
  const curC = colOf(cur, cur.month), prevC = colOf(prev, 'prev'), yoyC = colOf(yoy, 'yoy'), trendC = window.map(m => colOf(m, m.month));
  const recLine = (code: string, name: string, level: number): SnapLine => ({
    code, name, level, cents: curC.get(code)!, prevCents: prevC.get(code)!, yoyCents: yoyC.get(code)!, trend: trendC.map(c => c.get(code)!), ...noteOf(code),
  });
  const receitas = recRows.map(l => recLine(l.code, l.name, l.level));
  const agg = recLine(AGRUPADAS, AGRUPADAS_NOME, 4);
  const real = [agg.cents, ...(prev ? [agg.prevCents] : []), ...(yoy ? [agg.yoyCents] : []), ...agg.trend]; // meses importados
  if (real.some(v => v !== 0)) receitas.push(agg);

  const code = expenseCoder(cur, s), shown = new Set(choices.shown), slugs = memberSlugsOf(input);
  const mapped = input.expenses.filter(e => e.month === month).map(e => ({ e, c: code(e) })).filter(x => x.c);
  const visible = mapped.filter(({ e, c }) => shown.has(e.number) && !starts(c, s.advancePrefixes) && e.supplier.trim());
  const hiddenBy = new Map<string, Cents>();
  for (const { e, c } of mapped) if (!visible.some(v => v.e === e)) hiddenBy.set(c, (hiddenBy.get(c) ?? 0) + e.cents);
  const expenses: SnapExpense[] = [
    ...visible.map(({ e, c }) => ({ code: c, date: e.date, supplier: e.supplier.trim(), cents: e.cents })),
    ...[...hiddenBy].map(([c, cents]) => ({ code: c, date: '', supplier: PESSOA_FISICA, cents })), // M1: só o total por conta
  ];

  const attention = choices.attention.map(a => a.trim()).filter(Boolean);
  const texts = [choices.notes, ...attention, ...[...receitas, ...despesas].map(l => l.note ?? ''), ...visible.map(v => v.e.supplier)];
  if (texts.some(t => mentionsMember(t, slugs))) throw new Error('Há nome de sócio em uma observação, ponto de atenção, próximos passos ou fornecedor visível. Remova ou oculte antes de gerar.');

  const pre = (m: MonthSummary) => (m.balancete.preliminary ? { preliminary: true as const } : {});
  const resumo = (m: MonthSummary): SnapResumo => ({
    month: m.month, openingCents: m.balancete.openingCents, receitaCents: m.balancete.totalReceitasCents, despesaCents: m.balancete.totalDespesasCents,
    resultCents: m.balancete.resultCents, accounts: m.balancete.accounts.map(a => ({ name: a.name, cents: a.cents })), totalAccountsCents: m.balancete.totalAccountsCents, ...pre(m),
  });
  const cmp = (m: MonthSummary): SnapCompare => {
    const x = monthHealth(m, hist, s); // a janela de 12 meses é recortada pelo próprio monthHealth
    return { month: m.month, ownReceitaCents: x.ownReceitaCents, ownDespesaCents: x.ownDespesaCents, surplusCents: x.surplusCents, accountsCents: m.balancete.totalAccountsCents, ...pre(m) };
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
