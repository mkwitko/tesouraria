import { addMonths } from '../components/format';
import type { Month, MonthSummary } from '../domain/types';
import { detectMonth, type ParsedFile } from './bundle';
import { DOCS, guessKind, type DocKey, type ReadError } from './checklist';

/** Primeiro mês da série a preencher. */
export const FIRST_MONTH: Month = '2024-01';
export const isMonth = (s: string | null | undefined): s is Month => !!s && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
export const currentMonth = (d = new Date()): Month => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

/** Meses de `from` a `to`, inclusive, em ordem. */
export function monthRange(from: Month = FIRST_MONTH, to: Month = currentMonth()): Month[] {
  const out: Month[] = [];
  for (let m = from; m <= to; m = addMonths(m, 1)) out.push(m);
  return out;
}

export type MonthStatus = 'completo' | 'obrigatorios' | 'previo' | 'vazio';
export const MONTH_STATUS_TEXT: Record<MonthStatus, string> = { completo: 'Completo', obrigatorios: 'Obrigatórios ok', previo: 'Prévio', vazio: 'Vazio' };
type Stored = Pick<MonthSummary, 'sourceHashes' | 'importedAt'> & { balancete: { preliminary?: boolean } };

/** Situação do mês gravado. Um mês gravado sempre teve os obrigatórios (saveMonthBundle exige); "completo" pede também os recomendados. */
export function monthStatus(s: Stored | null | undefined): MonthStatus {
  if (!s) return 'vazio';
  if (s.balancete.preliminary) return 'previo';
  return DOCS.every(d => s.sourceHashes?.[d.key]) ? 'completo' : 'obrigatorios';
}

/** Mais antigo mês vazio da série (ou null se todos têm dados). */
export const nextToFill = (months: Month[], stored: ReadonlyMap<Month, Stored>) => months.find(m => !stored.has(m)) ?? null;

export type CardState = 'importado' | 'previo' | 'faltando' | 'selecionado' | 'erro';
export interface FileCard { key: DocKey; title: string; format: string; accept: string; level: 'obrigatório' | 'recomendado'; state: CardState; name?: string; date?: string; message?: string }
export interface StoredDoc { name?: string; importedAt?: string }
export interface Rejection { name: string; message: string }

/**
 * Situação de cada arquivo esperado do mês. Prioridade: erro (recusa no cartão ou erro de leitura) > selecionado
 * (na fila, aguardando confirmação) > importado/prévio (gravado) > faltando.
 */
export function fileCards(month: Month, stored: Stored | null | undefined, docs: Record<string, StoredDoc>, queued: ParsedFile[], errors: ReadError[], rejected: Partial<Record<DocKey, Rejection>> = {}): FileCard[] {
  return DOCS.map(({ key, title, format, accept, level }) => {
    const base = { key, title, format, accept, level };
    const r = rejected[key] ?? errors.find(e => e.month === month && (e.kind ?? guessKind(e.name)) === key);
    if (r) return { ...base, state: 'erro', name: r.name, message: r.message };
    const q = queued.find(f => f.kind === key && detectMonth(f) === month);
    if (q) return { ...base, state: 'selecionado', name: q.name };
    const sha = stored?.sourceHashes?.[key];
    if (stored && (sha || level === 'obrigatório')) {
      const d = sha ? docs[sha] : undefined;
      return { ...base, state: key === 'balancete' && stored.balancete.preliminary ? 'previo' : 'importado', name: d?.name, date: (d?.importedAt ?? stored.importedAt)?.slice(0, 10) };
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
