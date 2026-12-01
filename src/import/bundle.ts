import { hasLegacyPending } from '../domain/accounts';
import type { Balancete, BankTx, Expense, Month, Receipt } from '../domain/types';
import { joinPagamentos, mergePayments, type Pagamentos } from './pagamentos';

export interface ParsedFile { name: string; sha256: string; kind: 'balancete' | 'receitas' | 'despesas' | 'pagamentos' | 'mensalidades' | 'ofx' | 'anexo'; month: Month | null; data?: unknown; buf: ArrayBuffer }
export interface MonthBundle {
  month: Month; balancete?: Balancete; receipts?: Receipt[]; expenses?: Expense[];
  bank?: { accountId: string; start: string; end: string; txs: BankTx[] }; attachments: ParsedFile[]; problems: string[]; warnings: string[]; pagamentos?: Pagamentos; sources?: ParsedFile[];
}

export async function sha256(buf: ArrayBuffer): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}

const MONTHS = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function predominant(items: { month: Month }[]): Month | null {
  const n = new Map<Month, number>();
  for (const i of items) n.set(i.month, (n.get(i.month) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/** Mês no nome do arquivo: "Outubro 2026", "outubro de 2026" ou "2026-10". */
export function monthFromName(name: string): Month | null {
  const p = plain(name);
  const m = new RegExp(`(${MONTHS.join('|')})\\s+(?:de\\s+)?(\\d{4})`).exec(p);
  if (m) return `${m[2]}-${String(MONTHS.indexOf(m[1]) + 1).padStart(2, '0')}`;
  const iso = /(?:^|\D)(20\d{2})-(0[1-9]|1[0-2])(?:\D|$)/.exec(p);
  return iso ? `${iso[1]}-${iso[2]}` : null;
}

export function detectMonth(f: ParsedFile): Month | null {
  if (f.month) return f.month;
  switch (f.kind) {
    case 'balancete': return (f.data as Balancete | undefined)?.month ?? null;
    case 'pagamentos': return (f.data as Pagamentos | undefined)?.month ?? null;
    case 'mensalidades': return null;
    case 'receitas': case 'despesas': return predominant((f.data as { month: Month }[] | undefined) ?? []);
    case 'ofx': return (f.data as { start?: string } | undefined)?.start?.slice(0, 7) ?? null;
    case 'anexo': return monthFromName(f.name);
  }
}

const SLOT = { balancete: 'balancete', receitas: 'receipts', despesas: 'expenses', pagamentos: 'pagamentos', ofx: 'bank' } as const;

export function groupFilesByMonth(files: ParsedFile[]): Map<Month, MonthBundle> {
  const out = new Map<Month, MonthBundle>();
  const get = (m: Month) => out.get(m) ?? out.set(m, { month: m, attachments: [], problems: [], warnings: [] }).get(m)!;
  const orphans: ParsedFile[] = [];
  for (const f of files) {
    if (f.kind === 'mensalidades') continue; // fluxo próprio (não é pacote mensal)
    const m = detectMonth(f);
    if (!m) { orphans.push(f); continue; }
    const b = get(m);
    // mesmo relatório baixado de novo ("x (1).xlsx", "x (2).xlsx"): bytes diferentes, conteúdo igual; fica o primeiro
    if (f.kind !== 'anexo' && b.sources?.some(s => sameSlot(s, f) && JSON.stringify(s.data) === JSON.stringify(f.data))) continue;
    const joined = f.kind === 'pagamentos' && b.pagamentos ? joinPagamentos(b.pagamentos, f.data as Pagamentos) : null; // A7 + C3 do mesmo mês
    if (f.kind !== 'anexo' && !joined && b[SLOT[f.kind]]) b.problems.push(`arquivo duplicado: ${f.kind}`);
    if (f.kind !== 'anexo') (b.sources ??= []).push(f);
    if (f.kind === 'balancete') b.balancete = f.data as Balancete;
    else if (f.kind === 'receitas') b.receipts = f.data as Receipt[];
    else if (f.kind === 'despesas') b.expenses = f.data as Expense[];
    else if (f.kind === 'pagamentos') b.pagamentos = joined ?? (f.data as Pagamentos);
    else if (f.kind === 'ofx') b.bank = f.data as MonthBundle['bank'];
    else b.attachments.push(f);
  }
  for (const b of out.values()) {
    if (!b.balancete) b.problems.push('falta o Balancete');
    if (!b.receipts) b.problems.push('faltam Receitas');
    if (!b.expenses) b.problems.push('faltam Despesas');
    if (b.pagamentos) {
      const m = mergePayments(b.receipts, b.expenses, b.pagamentos);
      b.receipts = m.receipts; b.expenses = m.expenses; b.warnings.push(...m.warnings);
    }
  }
  if (orphans.length) out.set('sem-mes', { month: 'sem-mes', attachments: orphans, problems: orphans.map(o => `escolha o mês: ${o.name}`), warnings: [] });
  return out;
}

/** Forma de pagamento: A7 (receitas) e C3 (despesas) do mesmo mês ocupam o mesmo cartão, um de cada escopo. */
const scopeOf = (f: ParsedFile) => (f.kind === 'pagamentos' ? (f.data as Pagamentos | undefined)?.scope : undefined);
/** Mesmo lugar no mês (um novo substitui o outro): mesmo tipo e, em forma de pagamento, mesmo escopo (ou um deles completo). */
export const sameSlot = (a: ParsedFile, b: ParsedFile) => a.kind === b.kind && (a.kind !== 'pagamentos' || !scopeOf(a) || !scopeOf(b) || scopeOf(a) === scopeOf(b));
/** Chave do hash do arquivo em sourceHashes, por escopo: o C3 (despesas) fica sempre em 'pagamentos2'; A7 e XLSX completo em 'pagamentos'. */
export const sourceKey = (f: ParsedFile) => (scopeOf(f) === 'despesas' ? 'pagamentos2' : f.kind);

export interface StoredBase { balancete: Balancete; receipts: Receipt[]; expenses: Expense[] }
/**
 * Mês já gravado + arquivos parciais: o que não veio no pacote é tomado do gravado. Forma de pagamento sozinha
 * (ou sem receitas/despesas novas) é aplicada aos lançamentos gravados; divergências viram avisos.
 */
export function completeBundle(b: MonthBundle, base: StoredBase): MonthBundle {
  const fromR = !b.receipts, fromE = !b.expenses;
  const out: MonthBundle = { ...b, balancete: b.balancete ?? base.balancete, receipts: b.receipts ?? base.receipts, expenses: b.expenses ?? base.expenses, problems: b.problems.filter(p => !p.startsWith('falta')), warnings: [...b.warnings] };
  if (b.pagamentos && (fromR || fromE)) {
    const m = mergePayments(fromR ? out.receipts : undefined, fromE ? out.expenses : undefined, b.pagamentos);
    if (fromR) out.receipts = m.receipts;
    if (fromE) out.expenses = m.expenses;
    out.warnings.push(...m.warnings);
  }
  return out;
}

/**
 * Lançamentos que perdem a forma de pagamento gravada: sem relatório de formas no pacote, a forma antiga só é mantida
 * quando o valor não mudou (mesma regra de saveMonthBundle). Conta receitas e despesas novas cujo valor mudou.
 */
export function lostPayments(b: MonthBundle, base: Pick<StoredBase, 'receipts' | 'expenses'>): number {
  const coverR = !!b.pagamentos && b.pagamentos.scope !== 'despesas', coverE = !!b.pagamentos && b.pagamentos.scope !== 'receitas';
  const oldR = new Map(base.receipts.map(r => [r.number, r])), oldE = new Map(base.expenses.map(e => [e.number, e]));
  const r = coverR ? 0 : (b.receipts ?? []).filter(x => { const o = oldR.get(x.number); return !x.payments && !!o?.payments?.length && o.totalCents !== x.totalCents; }).length;
  const e = coverE ? 0 : (b.expenses ?? []).filter(x => { const o = oldE.get(x.number); return !x.payments && !!o?.payments?.length && o.cents !== x.cents; }).length;
  return r + e;
}

export const LEGACY_UNMAPPED = 'há contas do Real Valor antigo sem conta atual correspondente';

/** Motivos que impedem gravar o mês (lista vazia = pode importar). `parseErrors` = arquivos que falharam na leitura. */
/** `finalMonths` = meses já gravados com balancete final (um prévio só os substitui com `previoConfirmed`). */
/** `savedMonths` = meses já gravados: neles um arquivo pode entrar sozinho (o resto vem do gravado, ver completeBundle). */
export function importBlockers(b: MonthBundle, parseErrors: number, finalMonths: ReadonlySet<Month> = new Set(), savedMonths: ReadonlySet<Month> = new Set(), previoConfirmed = false): string[] {
  const out: string[] = [];
  if (b.balancete?.preliminary && finalMonths.has(b.month) && !previoConfirmed) out.push('este balancete é prévio e o mês já tem balancete final importado');
  if (b.month === 'sem-mes') out.push('escolha o mês dos anexos');
  if (!savedMonths.has(b.month)) {
    if (!b.balancete) out.push('falta o Balancete');
    if (!b.receipts) out.push('faltam Receitas');
    if (!b.expenses) out.push('faltam Despesas');
  }
  if (b.problems.some(p => p.startsWith('arquivo duplicado'))) out.push('arquivo duplicado');
  if (hasLegacyPending(b)) out.push(LEGACY_UNMAPPED); // Real Valor antigo: nome de conta (balancete, item ou despesa) sem conta atual
  if (parseErrors > 0) out.push('há arquivos com erro de leitura');
  return out;
}
