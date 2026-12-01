import { addMonths } from '../components/format';
import type { Month, MonthSummary } from '../domain/types';
import { detectMonth, sourceKey, type MonthBundle, type ParsedFile } from './bundle';
import { DOCS, guessKind, type DocKey, type ReadError } from './checklist';

/**
 * Arquivos do pacote que trocam um arquivo já gravado do mesmo tipo (hash diferente). Obrigatório sem hash conta como
 * troca: o mês foi gravado antes do registro dos arquivos. Usado na confirmação da tela e na guarda do repositório.
 */
export function replacedSources(sources: ParsedFile[] | undefined, saved: Record<string, string> | undefined): ParsedFile[] {
  return (sources ?? []).filter(f => {
    const d = DOCS.find(x => x.key === f.kind);
    if (!d) return false;
    const old = saved?.[sourceKey(f)];
    if (f.kind === 'pagamentos' && !(f.data as { scope?: string } | undefined)?.scope && saved?.pagamentos2) return true; // XLSX completo também cobre o C3 gravado
    return old ? old !== f.sha256 : d.level === 'obrigatório';
  });
}

export type OverrideReason ='previo-sobre-final' | 'substitui-arquivo' | 'nao-confere';
export interface Confirmation { kind: DocKey; reason: OverrideReason; text: string }
type Saved = Pick<MonthSummary, 'sourceHashes' | 'balancete' | 'check'>;

/**
 * O que a importação vai sobrescrever num mês já gravado e que exige "Substituir mesmo assim":
 * balancete prévio sobre final, troca de um arquivo já importado e troca parcial que deixa de conferir com o balancete.
 * Erros de leitura não entram aqui: esses nunca são liberados.
 */
export function confirmations(b: MonthBundle, cur: Saved | null | undefined, docs: Record<string, StoredDoc>, brl: (cents: number) => string): Confirmation[] {
  if (!cur) return [];
  const out: Confirmation[] = [];
  const title = (k: DocKey) => DOCS.find(d => d.key === k)!.title;
  if (b.balancete?.preliminary && !cur.balancete.preliminary) out.push({ kind: 'balancete', reason: 'previo-sobre-final', text: 'O balancete escolhido é prévio e substitui o balancete final já gravado; os totais do mês passam a ser os do prévio.' });
  for (const f of replacedSources(b.sources, cur.sourceHashes)) {
    const k = f.kind as DocKey, old = cur.sourceHashes?.[sourceKey(f)];
    if (out.some(o => o.kind === k)) continue;
    const name = old ? docs[old]?.name : undefined;
    out.push({ kind: k, reason: 'substitui-arquivo', text: `${title(k)}: o arquivo já importado${name ? ` (${name})` : ''} será substituído por ${f.name}.` });
  }
  const partial = !b.balancete || !b.receipts || !b.expenses;
  if (partial && (b.balancete || b.receipts || b.expenses)) {
    const bal = b.balancete ?? cur.balancete;
    const xr = b.receipts ? b.receipts.reduce((s, r) => s + r.items.reduce((t, i) => t + i.cents, 0), 0) : cur.check.xlsxReceitasCents;
    const xd = b.expenses ? b.expenses.reduce((s, e) => s + e.cents, 0) : cur.check.xlsxDespesasCents;
    const kind: DocKey = b.balancete ? 'balancete' : b.receipts ? 'receitas' : 'despesas';
    if (xr !== bal.totalReceitasCents) out.push({ kind, reason: 'nao-confere', text: `Depois da troca, as receitas (${brl(xr)}) não conferem com o balancete (${brl(bal.totalReceitasCents)}).` });
    if (xd !== bal.totalDespesasCents) out.push({ kind, reason: 'nao-confere', text: `Depois da troca, as despesas (${brl(xd)}) não conferem com o balancete (${brl(bal.totalDespesasCents)}).` });
  }
  return out;
}

/** Primeiro mês da série a preencher. */
export const FIRST_MONTH: Month = '2024-01';
export const isMonth = (s: string | null | undefined): s is Month => !!s && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
import { currentMonth } from '../domain/memberAnalytics';
export { currentMonth };

/** Meses de `from` a `to`, inclusive, em ordem. */
export function monthRange(from: Month = FIRST_MONTH, to: Month = currentMonth()): Month[] {
  const out: Month[] = [];
  for (let m = from; m <= to; m = addMonths(m, 1)) out.push(m);
  return out;
}

export type MonthStatus = 'completo' | 'obrigatorios' | 'parcial' | 'previo' | 'vazio';
export const MONTH_STATUS_TEXT: Record<MonthStatus, string> = { completo: 'Completo', obrigatorios: 'Obrigatórios ok', parcial: 'Parcial', previo: 'Prévio', vazio: 'Vazio' };
type Stored = Pick<MonthSummary, 'sourceHashes' | 'importedAt'> & Partial<Pick<MonthSummary, 'importedAtByKind' | 'receitasByMethod' | 'despesasByMethod' | 'check' | 'paymentsScope'>> & { balancete: { preliminary?: boolean } };

/** Forma de pagamento gravada só com C3 (chave 'pagamentos2') também conta como 'pagamentos'. */
const eff = (h: Record<string, string> | undefined) => (h?.pagamentos2 && !h.pagamentos ? { ...h, pagamentos: h.pagamentos2 } : h);
const total = (r: Record<string, number> | undefined) => Object.values(r ?? {}).reduce((s, c) => s + c, 0);
/** Forma de pagamento importada que não cobre mais receitas/despesas do mês (ex.: Receitas trocadas sozinhas mudaram totais). */
export function paymentsPartial(s: Stored): boolean {
  if (!eff(s.sourceHashes)?.pagamentos || !s.check) return false;
  return (s.paymentsScope !== 'despesas' && total(s.receitasByMethod) !== s.check.xlsxReceitasCents) || (s.paymentsScope !== 'receitas' && total(s.despesasByMethod) !== s.check.xlsxDespesasCents); // relatório parcial só confere o que cobre
}

/** Relatório antigo que cobre só um lado do mês: o que falta para a forma de pagamento ficar completa (null = completa ou ausente). */
export function paymentsGap(s: Pick<Stored, 'sourceHashes' | 'paymentsScope'>): string | null {
  if (!eff(s.sourceHashes)?.pagamentos) return null;
  return s.paymentsScope === 'receitas' ? 'Saída por forma de pagamento (C3)' : s.paymentsScope === 'despesas' ? 'Entrada por forma de pagamento (A7)' : null;
}

/** Situação do mês gravado. Um mês gravado sempre teve os obrigatórios (saveMonthBundle exige); "completo" pede também os recomendados. */
export function monthStatus(s: Stored | null | undefined): MonthStatus {
  if (!s) return 'vazio';
  if (s.balancete.preliminary) return 'previo';
  if (paymentsPartial(s)) return 'parcial'; // forma de pagamento gravada não cobre mais os totais: não conta como completo
  return DOCS.every(d => eff(s.sourceHashes)?.[d.key]) && !paymentsGap(s) ? 'completo' : 'obrigatorios';
}

/** Mais antigo mês vazio da série (ou null se todos têm dados). */
export const nextToFill = (months: Month[], stored: ReadonlyMap<Month, Stored>) => months.find(m => !stored.has(m)) ?? null;

export type CardState = 'importado' | 'previo' | 'parcial' | 'faltando' | 'selecionado' | 'erro';
export interface FileCard { key: DocKey; title: string; format: string; accept: string; level: 'obrigatório' | 'recomendado'; hint?: string; state: CardState; name?: string; date?: string; message?: string }
export interface StoredDoc { name?: string; importedAt?: string }
export interface Rejection { name: string; message: string }

/**
 * Situação de cada arquivo esperado do mês. Prioridade: erro (recusa no cartão ou erro de leitura) > selecionado
 * (na fila, aguardando confirmação) > importado/prévio (gravado) > faltando.
 */
export function fileCards(month: Month, stored: Stored | null | undefined, docs: Record<string, StoredDoc>, queued: ParsedFile[], errors: ReadError[], rejected: Partial<Record<DocKey, Rejection>> = {}): FileCard[] {
  return DOCS.map(({ key, title, format, accept, level, hint }) => {
    const base = { key, title, format, accept, level, hint };
    const r = rejected[key] ?? errors.find(e => e.month === month && (e.kind ?? guessKind(e.name)) === key);
    if (r) return { ...base, state: 'erro', name: r.name, message: r.message };
    const q = queued.find(f => f.kind === key && detectMonth(f) === month);
    if (q) return { ...base, state: 'selecionado', name: q.name };
    const h = eff(stored?.sourceHashes), sha = h?.[key];
    if (stored && (sha || level === 'obrigatório')) {
      const d = sha ? docs[sha] : undefined;
      const names = key === 'pagamentos' ? [stored.sourceHashes.pagamentos, stored.sourceHashes.pagamentos2].filter(Boolean).map(x => docs[x!]?.name).filter(Boolean).join(' + ') : d?.name;
      const state: CardState = key === 'balancete' && stored.balancete.preliminary ? 'previo' : key === 'pagamentos' && paymentsPartial(stored) ? 'parcial' : 'importado';
      const gap = key === 'pagamentos' && state === 'importado' ? paymentsGap(stored) : null;
      return { ...base, state, name: names || undefined, ...(gap && { message: `falta ${gap}` }), date: (stored.importedAtByKind?.[key] ?? d?.importedAt ?? stored.importedAt)?.slice(0, 10) };
    }
    return { ...base, state: 'faltando' };
  });
}

const KIND_TEXT: Record<ParsedFile['kind'], string> = { balancete: 'um Balancete', receitas: 'uma planilha de Receitas', despesas: 'uma planilha de Despesas', ofx: 'um extrato OFX', pagamentos: 'uma planilha de Forma de pagamento', mensalidades: 'a planilha de Mensalidades', anexo: 'um arquivo que não é do Real Valor' };

/** Motivo para recusar um arquivo solto num cartão (outro tipo ou outro mês); null = serve. */
export function cardMismatch(card: { key: DocKey; title: string }, month: Month, found: { kind?: ParsedFile['kind'] | null; month?: Month | null }, monthLabel: (m: Month) => string): string | null {
  if (found.kind && found.kind !== card.key) return `É ${KIND_TEXT[found.kind]}${found.month ? ` de ${monthLabel(found.month)}` : ''}; este cartão espera ${card.title} de ${monthLabel(month)}. O arquivo não foi usado.`;
  if (found.month && found.month !== month) return `É de ${monthLabel(found.month)}; este cartão espera ${card.title} de ${monthLabel(month)}. O arquivo não foi usado.`;
  return null;
}

const SHORT: Partial<Record<DocKey, string>> = { ofx: 'Extrato', pagamentos: 'Forma de pag.' };
/** Recomendados que faltam num mês gravado, em texto curto ("falta Extrato"); null se nada falta. */
export function missingLine(s: Stored | null | undefined): string | null {
  if (!s) return null;
  const miss = DOCS.filter(d => d.level === 'recomendado' && !eff(s.sourceHashes)?.[d.key]).map(d => SHORT[d.key]!);
  const gap = paymentsGap(s);
  if (gap) miss.push(gap.includes('C3') ? 'C3' : 'A7');
  return miss.length === 0 ? null : miss.length === 1 ? `falta ${miss[0]}` : `faltam ${miss.length} recomendados`;
}

const FIELD: Record<string, string> = { DTPOSTED: 'data', TRNAMT: 'valor', FITID: 'identificador' };
const AGAIN = 'Exporte de novo no Real Valor, sem editar o arquivo, e escolha-o outra vez.';
/** Erro do leitor em linguagem do tesoureiro: o que houve e como resolver. A mensagem técnica fica à parte. */
export function readableError(message: string): { text: string; fix: string } {
  const ofx = /OFX inválido: transação sem (\w+)/.exec(message);
  if (ofx) return { text: `Uma transação do extrato está sem ${FIELD[ofx[1]] ?? ofx[1]}.`, fix: 'Baixe o OFX de novo no site do banco, sem abrir nem editar o arquivo.' };
  if (/exportado com filtros/.test(message)) return { text: 'A planilha foi exportada com filtros.', fix: 'Exporte de novo sem filtros, apenas com o período.' };
  if (/mês (não encontrado|inválido)/.test(message)) return { text: 'O título do relatório não traz o mês.', fix: AGAIN };
  if (/difere/.test(message)) return { text: 'Os totais do arquivo não fecham entre si.', fix: `${AGAIN} Se continuar, confira o relatório no Real Valor.` };
  if (/campos obrigatórios ausentes|RESUMO|Composição/.test(message)) return { text: 'Faltam partes do relatório (saldos, totais ou resumo).', fix: AGAIN };
  if (/inválid/.test(message)) return { text: 'Há uma data ou um valor fora do formato esperado.', fix: AGAIN };
  if (/não reconhecida|sem aba/.test(message)) return { text: 'Esta planilha não parece um relatório do Real Valor.', fix: 'Confira se escolheu o arquivo certo.' };
  return { text: 'Não foi possível ler o arquivo.', fix: AGAIN };
}

/** Aviso da forma de pagamento em linguagem do tesoureiro, com valores em reais (os avisos do leitor vêm em centavos). */
export function readableWarning(w: string, brl: (cents: number) => string): string {
  const t = w.replace(/^forma de pagamento: /, '');
  const sum = /^(recibo|despesa) (\S+) soma (-?\d+) ≠ (?:total|valor) (-?\d+) \(centavos\)$/.exec(t);
  if (sum) return `${sum[1] === 'recibo' ? 'Recibo' : 'Despesa'} ${sum[2]}: as formas somam ${brl(Number(sum[3]))}, mas o ${sum[1] === 'recibo' ? 'total' : 'valor'} é ${brl(Number(sum[4]))}.`;
  return t.charAt(0).toUpperCase() + t.slice(1) + '.';
}

/** Motivo de falha de leitura do Firestore sem jargão (a mensagem técnica não vai para a tela). */
export const readableLoadError = (message: string) => (/permission|insufficient/i.test(message) ? 'esta conta não tem permissão de leitura' : 'verifique a conexão e tente de novo');
