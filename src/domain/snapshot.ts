import { areaOf, type Area } from './areas';
import { DEFAULT_META_SOBRA } from './budget';
import { duesRate } from './dues';
import { leafLines, monthHealth } from './health';
import { monthVsBudget, swingSentence, swings } from './history';
import { canonicalSlug } from './memberStats';
import { formatBRL } from './money';
import { metaSentence, monthlyByNature, sobraNormal } from './nature';
import { monthlyValues } from './seasonality';
import type {
  BalanceteLine, Cents, DuesMonthly, Expense, HealthSettings, Month, MonthSummary, PresentationSnapshotV2, PresentationSnapshotV3, Receipt, SnapCompare, SnapExpense, SnapLine, SnapResumo, SnapshotBase,
} from './types';

const MIN_GROUP = 5; // privacidade: contagens de pessoas só a partir de 5
export const PESSOA_FISICA = 'Pessoa física / não identificado';
/**
 * Contribuições de sócios: contas com contagem de contribuintes (as Receitas Administrativas são vendas e aparecem
 * normalmente). ponytail: constante; vira configuração se o plano de contas mudar.
 */
export const MEMBER_REVENUE = '1.1.1.01';
/** Linha que junta, no grupo de contribuições, as contas suprimidas (menos de 5 contribuintes). */
export const AGRUPADAS = `${MEMBER_REVENUE}.*`;
export const AGRUPADAS_NOME = 'Outras receitas de associados (agrupadas)';
export const REPASSES_AGRUPADOS = 'Outros repasses (agrupados)';
export const CONTRIB_AGRUPADAS = 'Outras contribuições (agrupadas)';

/** Dados lidos pelo gerador; nada daqui é copiado inteiro para o snapshot. */
export interface SnapshotInput {
  month: Month; months: MonthSummary[]; settings: HealthSettings; projection: SnapshotBase['projection'];
  expenses: Expense[]; contributors: number | null; prevContributors: number | null; dues?: DuesMonthly | null; now?: string;
  /** Recibos de cada mês mostrado, pelo mês do pacote (bundleMonth): só para contar contribuintes distintos por conta. */
  receiptsByMonth?: Record<Month, Receipt[]>; aliases?: Record<string, string>;
  memberSlugs?: Iterable<string>; // além dos sócios que aparecem em memberTotals
  publicSuppliers?: string[]; // fornecedores que o tesoureiro já liberou (settings/fornecedoresPublicos)
  /** v3: áreas, orçamento do ano do mês (área → 12 meses; null sem orçamento salvo) e futuro já calculado. */
  areas?: Area[]; budgetMonths?: Record<string, Cents[]> | null; future?: PresentationSnapshotV3['futuro']; metaSobraCents?: Cents;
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

const COMPANY = new Set(['cia', 'companhia', 'condominio', 'supermercado', 'supermercados', 'mercado', 'atacadao', 'atacarejo', 'posto', 'comercio', 'comercial', 'industria', 'ind', 'distribuidora', 'servicos', 'associacao', 'banco', 'cooperativa', 'instituto', 'fundacao', 'farmacia', 'drogaria', 'padaria', 'papelaria', 'grafica', 'escritorio', 'loja', 'lojas', 'magazine', 'provedor', 'telecom', 'energia', 'saneamento', 'construcao', 'materiais', 'contabil', 'contabilidade', 'transportes', 'engenharia', 'empreendimentos', 'hortifruti', 'tecnologia', 'sistemas', 'prefeitura', 'secretaria', 'receita', 'federal']);
/**
 * Fornecedor com cara de empresa: sufixo LTDA, ME, MEI, EPP, EIRELI, S/A ou S.A. no texto original, CNPJ ou palavra de
 * comércio ("Supermercado", "Posto"…). "Sá" e "me" soltos não contam (sobrenome). Pessoa física não passa.
 */
export function looksLikeCompany(name: string): boolean {
  const t = name.trim();
  return /(^|[\s,.-])(LTDA|ME|MEI|EPP|EIRELI)\.?$/i.test(t) || /(^|\s)S\s?[./]\s?A\.?$/i.test(t) || /\bLTDA\b|\bEIRELI\b/i.test(t)
    || /\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}/.test(t) || words(t).some(x => COMPANY.has(x));
}

/** Linhas próprias da tabela (nível ≥ 4, sem repasses); adiantamentos só no nível 4 (as subcontas podem ter nome de pessoa). */
function ownLines(lines: BalanceteLine[], kind: 'receita' | 'despesa', s: HealthSettings) {
  const pass = kind === 'receita' ? s.passThroughReceitaPrefixes : s.passThroughDespesaPrefixes;
  // repasse pode ser só parte de um grupo (ex.: fundos dentro de 2.1.1.02): o grupo mostra só o resto, e some se zerar
  const passLeaves = leafLines(lines).filter(l => l.kind === kind && l.code && starts(l.code, pass));
  return lines.filter(l => l.kind === kind && l.level >= 4 && l.code && !starts(l.code, pass) && !(kind === 'despesa' && l.level > 4 && starts(l.code, s.advancePrefixes)))
    .map(l => { const inner = passLeaves.filter(p => p.code.startsWith(l.code + '.')).reduce((t, p) => t + p.cents, 0); return inner ? { ...l, cents: l.cents - inner } : l; })
    .filter(l => l.cents !== 0 || !passLeaves.some(p => p.code.startsWith(l.code + '.')))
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

/** Doações e repasses próprios (saída): podem identificar quem recebeu; na apresentação, só o total da conta. */
const AGGREGATE_ONLY = ['2.1.1.02.0008', '2.1.1.02.0009'];
const nameless = (code: string, s: HealthSettings) => starts(code, s.advancePrefixes) || starts(code, AGGREGATE_ONLY);

/** Despesas do mês que entram no drill-down, com a conta; `advance`: o nome nunca aparece (adiantamentos e doações). */
export function reviewExpenses(input: SnapshotInput): { e: Expense; code: string; advance: boolean }[] {
  const code = expenseCoder(context(input).cur, input.settings);
  return input.expenses.filter(e => e.month === input.month).map(e => ({ e, code: code(e) })).filter(x => x.code)
    .map(x => ({ ...x, advance: nameless(x.code, input.settings) }));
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

type Payers = Map<string, Set<string>> | null; // conta folha → contribuintes (canônicos); null = mês sem recibos

/** Contribuintes por conta folha de receita no mês (itens pelo nome da conta), aliases resolvidos. */
function payersOf(m: MonthSummary, input: SnapshotInput): Payers {
  const rs = input.receiptsByMonth?.[m.month] ?? [];
  if (!rs.length) return null;
  const byName = nameCoder(m, 'receita'), out = new Map<string, Set<string>>();
  for (const r of rs) for (const i of r.items) {
    const c = byName(i.category);
    if (c && i.memberSlug) out.set(c, (out.get(c) ?? new Set()).add(canonicalSlug(i.memberSlug, input.aliases ?? {})));
  }
  return out;
}
/** Contribuintes distintos no mês, em todas as receitas (M6). */
function monthPayers(m: MonthSummary, input: SnapshotInput): number {
  return new Set((input.receiptsByMonth?.[m.month] ?? []).flatMap(r => r.items.filter(i => i.memberSlug).map(i => canonicalSlug(i.memberSlug, input.aliases ?? {})))).size;
}

/**
 * Supressão de um grupo: átomo visível com valor 0 ou ≥ 5 contribuintes (e linha da tabela). Os ocultos somam no
 * agrupado, que só aparece com ≥ 5 contribuintes; senão o menor visível também entra (contra subtração do pai).
 * agg: 0 = nada oculto; null = agrupado suprimido.
 */
function suppress(atoms: { code: string; cents: Cents; row: boolean; forceHidden?: boolean }[], payers: Payers) {
  const size = (c: string) => payers?.get(c)?.size ?? 0;
  const vis = new Set(atoms.filter(a => !a.forceHidden && (a.cents === 0 || (a.row && payers !== null && size(a.code) >= MIN_GROUP))).map(a => a.code));
  const hidden = () => atoms.filter(a => !vis.has(a.code));
  const union = () => new Set(hidden().flatMap(a => [...(payers?.get(a.code) ?? [])])).size;
  if (hidden().length && union() < MIN_GROUP) {
    const small = atoms.filter(a => vis.has(a.code) && a.cents !== 0).sort((a, b) => a.cents - b.cents)[0];
    if (small) vis.delete(small.code);
  }
  const h = hidden();
  return { vis, hidden: h, shown: h.length === 0 || union() >= MIN_GROUP };
}

/**
 * Pares de repasse. Um fundo só aparece sozinho com os dois lados zerados, ou com ≥ 5 contribuintes no mês e saída ≤
 * entrada; fora disso (1–4 contribuintes, ou saída de dinheiro de meses anteriores) vai, entrada e saída, para
 * "Outros repasses (agrupados)".
 */
function repassesOf(cur: MonthSummary, input: SnapshotInput) {
  const s = input.settings, leaves = leafLines(cur.balancete.lines);
  const side = (kind: 'receita' | 'despesa', prefixes: string[]) => leaves.filter(l => l.kind === kind && l.code && starts(l.code, prefixes))
    .map(l => ({ key: l.code.split('.').slice(4).join('.'), l })); // par pelo número do fundo (1.1.1.02.0001 ↔ 2.1.1.02.0001)
  const r = side('receita', s.passThroughReceitaPrefixes), d = side('despesa', s.passThroughDespesaPrefixes);
  const funds = [...new Set([...r, ...d].map(x => x.key))].sort().map(k => {
    const a = r.find(x => x.key === k)?.l, b = d.find(x => x.key === k)?.l;
    return { code: a?.code ?? `d${k}`, name: (a ?? b)!.name, receitaCents: a?.cents ?? 0, despesaCents: b?.cents ?? 0 };
  });
  const forward = (f: (typeof funds)[number]) => f.despesaCents > f.receitaCents; // repassa mais do que arrecadou no mês
  const { vis, hidden, shown } = suppress(funds.map(f => ({ code: f.code, cents: f.receitaCents, row: true, forceHidden: forward(f) })), payersOf(cur, input));
  const out: { name: string; receitaCents: Cents | null; despesaCents: Cents | null }[] = funds.filter(f => vis.has(f.code)).map(({ name, receitaCents, despesaCents }) => ({ name, receitaCents, despesaCents }));
  const hid = funds.filter(f => hidden.some(h => h.code === f.code));
  if (hid.length) out.push({ name: REPASSES_AGRUPADOS, receitaCents: shown ? hid.reduce((t, f) => t + f.receitaCents, 0) : null, despesaCents: shown ? hid.reduce((t, f) => t + f.despesaCents, 0) : null });
  return { out, hiddenDiff: hid.some(f => f.receitaCents > f.despesaCents), hiddenForward: hid.some(forward) };
}

/**
 * Receitas de um mês: contribuições (MEMBER_REVENUE) com supressão de grupos < 5 (suppress) e linha agrupada; o grupo
 * só tem valor quando o agrupado aparece. Demais receitas próprias (vendas) aparecem normalmente. `undefined` = mês não importado.
 */
function receitaColumn(m: MonthSummary | undefined, rowCodes: string[], input: SnapshotInput): Map<string, Cents | null> {
  const out = new Map<string, Cents | null>();
  if (!m) { for (const c of [...rowCodes, AGRUPADAS]) out.set(c, null); return out; }
  const own = ownLines(m.balancete.lines, 'receita', input.settings), rows = new Set(rowCodes);
  const atoms = leafLines(own).filter(a => a.code.startsWith(MEMBER_REVENUE + '.') || a.code === MEMBER_REVENUE);
  const { vis, hidden, shown } = suppress(atoms.map(a => ({ code: a.code, cents: a.cents, row: rows.has(a.code) })), payersOf(m, input));
  out.set(AGRUPADAS, hidden.length === 0 ? 0 : shown ? hidden.reduce((t, a) => t + a.cents, 0) : null);
  for (const c of rowCodes) {
    const l = own.find(x => x.code === c);
    if (!l) out.set(c, 0);
    else if (c === MEMBER_REVENUE && atoms.some(a => a.code !== c)) out.set(c, shown ? l.cents : null);
    else if (atoms.some(a => a.code === c)) out.set(c, vis.has(c) ? l.cents : null);
    else out.set(c, l.cents);
  }
  return out;
}

/** Pontos de atenção por regras; o tesoureiro edita antes de gerar. */
export function attentionPoints(input: SnapshotInput): string[] {
  const { cur, hist, h } = context(input), s = input.settings, out: string[] = [];
  if (cur.balancete.preliminary) out.push('Mês prévio: o balancete ainda pode mudar no fechamento.');
  if (h.reserveMonths !== null && h.reserveMonths < s.reserveMonths)
    out.push(`Reserva de ${num(h.reserveMonths)} ${h.reserveMonths >= 2 ? 'meses' : 'mês'} de gasto do dia a dia, abaixo da meta de ${num(s.reserveMonths)} meses.`);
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
  const rep = repassesOf(cur, input);
  for (const r of rep.out) {
    if (r.name === REPASSES_AGRUPADOS || r.receitaCents === null || r.despesaCents === null) continue;
    const d = r.receitaCents - r.despesaCents;
    if (d !== 0) out.push(`Repasse ${r.name}: entrou ${formatBRL(r.receitaCents)} e saiu ${formatBRL(r.despesaCents)} (diferença de ${formatBRL(Math.abs(d))}).`);
  }
  // sem valores: fundo com menos de 5 contribuintes ou repasse de dinheiro de meses anteriores
  if (rep.hiddenForward) out.push('Repasse de meses anteriores entre os repasses agrupados.');
  if (rep.hiddenDiff) out.push('Repasse agrupado com diferença entre entrada e saída.');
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
  const codes = recRows.map(l => l.code);
  const col = new Map<string, Map<string, Cents | null>>();
  const colOf = (m: MonthSummary | undefined, tag: string) => col.get(tag) ?? col.set(tag, receitaColumn(m, codes, input)).get(tag)!;
  const curC = colOf(cur, cur.month), prevC = colOf(prev, 'prev'), yoyC = colOf(yoy, 'yoy'), trendC = window.map(m => colOf(m, m.month));
  const recLine = (code: string, name: string, level: number): SnapLine => ({
    code, name, level, cents: curC.get(code)!, prevCents: prevC.get(code)!, yoyCents: yoyC.get(code)!, trend: trendC.map(c => c.get(code)!), ...noteOf(code),
  });
  // conta suprimida no mês sai da lista (o valor está na linha agrupada); o grupo fica, com valor ou "suprimido"
  const receitas = recRows.map(l => recLine(l.code, l.name, l.level)).filter(l => l.cents !== null || l.level <= 4);
  const agg = recLine(AGRUPADAS, AGRUPADAS_NOME, 5);
  const real = [agg.cents, ...(prev ? [agg.prevCents] : []), ...(yoy ? [agg.yoyCents] : []), ...agg.trend]; // meses importados
  if (real.some(v => v !== 0)) { // no fim do grupo de contribuições
    const end = receitas.reduce((k, l, i) => (l.code.startsWith(MEMBER_REVENUE) || l.code < MEMBER_REVENUE ? i + 1 : k), 0);
    receitas.splice(end, 0, agg);
  }

  const code = expenseCoder(cur, s), shown = new Set(choices.shown), slugs = memberSlugsOf(input);
  const mapped = input.expenses.filter(e => e.month === month).map(e => ({ e, c: code(e) })).filter(x => x.c);
  const visible = mapped.filter(({ e, c }) => shown.has(e.number) && !nameless(c, s) && e.supplier.trim());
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
  const few = (m: MonthSummary) => monthPayers(m, input) < MIN_GROUP; // M6: receita própria de menos de 5 pessoas não sai
  const cmp = (m: MonthSummary): SnapCompare => {
    const x = monthHealth(m, hist, s); // a janela de 12 meses é recortada pelo próprio monthHealth
    return { month: m.month, ownReceitaCents: few(m) ? null : x.ownReceitaCents, ownDespesaCents: x.ownDespesaCents, surplusCents: few(m) ? null : x.surplusCents, accountsCents: m.balancete.totalAccountsCents, ...pre(m) };
  };
  const { dues } = input;
  return {
    version: 2, month, createdAt: input.now ?? new Date().toISOString(), preliminary: !!cur.balancete.preliminary, trendMonths,
    summary: {
      receitaCents: cur.balancete.totalReceitasCents, despesaCents: cur.balancete.totalDespesasCents,
      ownReceitaCents: h.ownReceitaCents, ownDespesaCents: h.ownDespesaCents, surplusCents: h.surplusCents, accountsCents: cur.balancete.totalAccountsCents,
    },
    resumo: { cur: resumo(cur), ...(prev && { prev: resumo(prev) }) },
    receitas, despesas, expenses, repasses: repassesOf(cur, input).out,
    compare: { cur: cmp(cur), ...(prev && { prev: cmp(prev) }), ...(yoy && { yoy: cmp(yoy) }) },
    series: window.map(m => {
      const x = monthHealth(m, hist, s);
      return { month: m.month, ownReceitaCents: few(m) ? null : x.ownReceitaCents, ownDespesaCents: x.ownDespesaCents, accountsCents: m.balancete.totalAccountsCents };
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

/**
 * Entradas e saídas do mês por área. Áreas com contribuição de sócio (1.1.1.01) seguem a supressão de grupos < 5 (suppress)
 * e vão para "Outras contribuições (agrupadas)"; os fundos só aparecem em total, e somem se algum repasse foi suprimido.
 */
function fluxoOf(cur: MonthSummary, input: SnapshotInput, areas: Area[], repasses: { receitaCents: Cents | null; despesaCents: Cents | null }[]): PresentationSnapshotV3['fluxo'] {
  const by = new Map<string, { area: Area; cents: Cents; member: Set<string> }>();
  for (const l of leafLines(cur.balancete.lines)) {
    const a = areaOf(l.code, l.kind, areas), x = by.get(a.id) ?? by.set(a.id, { area: a, cents: 0, member: new Set() }).get(a.id)!;
    x.cents += l.cents;
    if (l.code.startsWith(MEMBER_REVENUE + '.')) x.member.add(l.code);
  }
  const all = [...by.values()], desc = (a: { cents: Cents | null }, b: { cents: Cents | null }) => (b.cents ?? 0) - (a.cents ?? 0);
  const ent = all.filter(x => x.area.side === 'entrada' && x.area.group !== 'fundos' && x.cents !== 0), payers = payersOf(cur, input);
  const members = ent.filter(x => x.member.size), areaPayers: Payers = payers && new Map(members.map(x => [x.area.id, new Set([...x.member].flatMap(c => [...(payers.get(c) ?? [])]))]));
  const { vis, hidden, shown } = suppress(members.map(x => ({ code: x.area.id, cents: x.cents, row: true })), areaPayers);
  const entradas = [...ent.filter(x => !x.member.size || vis.has(x.area.id)).map(x => ({ name: x.area.name, cents: x.cents as Cents | null })).sort(desc),
    ...(hidden.length ? [{ name: CONTRIB_AGRUPADAS, cents: shown ? hidden.reduce((t, h) => t + h.cents, 0) : null }] : [])];
  const saidas = all.filter(x => x.area.side === 'saida' && x.area.group !== 'fundos' && x.cents !== 0).map(x => ({ name: x.area.name, cents: x.cents as Cents | null })).sort(desc);
  const fundos = (side: 'entrada' | 'saida') => all.filter(x => x.area.side === side && x.area.group === 'fundos').reduce((t, x) => t + x.cents, 0);
  const ok = repasses.every(r => r.receitaCents !== null && r.despesaCents !== null);
  return { entradas, saidas, fundosEntradaCents: ok ? fundos('entrada') : null, fundosSaidaCents: ok ? fundos('saida') : null };
}

/** Snapshot v3: tudo da v2 (drill-down) e um slide por pergunta, só com agregados. */
export function buildSnapshotV3(input: SnapshotInput, choices: ReviewChoices): PresentationSnapshotV3 {
  const v2 = buildSnapshot(input, choices), { cur, hist, h } = context(input), s = input.settings, areas = input.areas ?? [];
  const reserva = Math.round(s.reserveMonths * h.fixedAvgCents), saldo = cur.balancete.totalAccountsCents;
  const now = addMonths(input.month, 1); // meses fechados até o mês da apresentação
  const nat = monthlyByNature(input.months.filter(m => m.month <= input.month), areas).slice(-12);
  const sobraMedia = nat.length ? Math.round(nat.reduce((t, m) => t + sobraNormal(m), 0) / nat.length) : 0;
  return {
    ...v2, version: 3,
    ...(areas.length && nat.length && { natureza: { months: nat.map(m => ({ month: m.month, saidas: m.saida })), sentence: metaSentence(sobraMedia, input.metaSobraCents ?? DEFAULT_META_SOBRA, 'realizada', nat.length) } }),
    onde: { saldoCents: saldo, reservaCents: reserva, livreCents: saldo - reserva },
    fluxo: fluxoOf(cur, input, areas, v2.repasses),
    sazonal: [swingSentence('Entradas', swings(monthlyValues(hist, s, 'receita', now))), swingSentence('Saídas', swings(monthlyValues(hist, s, 'despesa', now)))],
    orcamento: monthVsBudget(cur, areas, input.budgetMonths ?? null).map(r => ({ name: r.name, orcadoCents: r.orcado, realizadoCents: r.realizado })),
    futuro: input.future ?? null,
  };
}
