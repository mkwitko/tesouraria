import { monthFromName, type MonthBundle, type ParsedFile } from './bundle';
import type { Month } from '../domain/types';

export type DocKey = 'balancete' | 'receitas' | 'despesas' | 'ofx' | 'pagamentos';
export interface DocStatus { key: DocKey; label: string; level: 'obrigatório' | 'recomendado'; state: 'recebido' | 'faltando' | 'erro'; detail?: string }
/** Arquivo que falhou na leitura; `kind`/`month` vêm do conteúdo (ou do nome, como reserva) quando dá para determinar. */
export interface ReadError { name: string; message: string; kind?: DocKey | 'mensalidades' | null; month?: Month | null }

// hint: o PDF do Real Valor antigo que o cartão também aceita
export const DOCS: { key: DocKey; label: string; title: string; format: string; accept: string; level: DocStatus['level']; hint?: string }[] = [
  { key: 'balancete', label: 'Balancete (PDF ou XLSX)', title: 'Balancete', format: 'PDF ou XLSX', accept: '.pdf,.xlsx', level: 'obrigatório', hint: 'PDF antigo: Balancete de verificação' },
  { key: 'receitas', label: 'Receitas (XLSX ou PDF)', title: 'Receitas', format: 'XLSX ou PDF', accept: '.xlsx,.pdf', level: 'obrigatório', hint: 'PDF antigo: Relatório de Entradas' },
  { key: 'despesas', label: 'Despesas (XLSX ou PDF)', title: 'Despesas', format: 'XLSX ou PDF', accept: '.xlsx,.pdf', level: 'obrigatório', hint: 'PDF antigo: Relatório de Saídas' },
  { key: 'ofx', label: 'Extrato (OFX)', title: 'Extrato', format: 'OFX', accept: '.ofx', level: 'recomendado' },
  { key: 'pagamentos', label: 'Forma de pagamento (XLSX ou PDF)', title: 'Forma de pagamento', format: 'XLSX ou PDF', accept: '.xlsx,.pdf', level: 'recomendado', hint: 'PDF antigo: Entrada (A7) e Saída (C3) por forma de pagamento' },
];

/** Tipo pelo nome do arquivo (reserva): "forma de pagamento" vence "receitas". */
export const guessKind = (name: string): DocKey | 'mensalidades' | null =>
  /pagamento/i.test(name) ? 'pagamentos' : /mensalidade/i.test(name) ? 'mensalidades' : /balancete/i.test(name) ? 'balancete' : /receita|entradas/i.test(name) ? 'receitas' : /despesa|sa[ií]das/i.test(name.normalize('NFC')) ? 'despesas' : /\.ofx$|extrato/i.test(name) ? 'ofx' : null;

/** Erros que pertencem a um mês (mês conhecido) e os sem mês, que ficam na lista de arquivos não reconhecidos. */
export const splitErrors = (errors: ReadError[]) => ({ withMonth: errors.filter(e => e.month), unplaced: errors.filter(e => !e.month) });

/** Situação de cada documento esperado do mês; um erro só entra no mês a que pertence. */
export function bundleChecklist(b: Pick<MonthBundle, 'sources' | 'month'>, readErrors: ReadError[] = []): DocStatus[] {
  const got = (k: DocKey): ParsedFile | undefined => b.sources?.find(f => f.kind === k);
  return DOCS.map(d => {
    const f = got(d.key);
    if (f) return { ...d, state: 'recebido', detail: f.name };
    const e = readErrors.find(x => x.month === b.month && (x.kind ?? guessKind(x.name)) === d.key);
    return e ? { ...d, state: 'erro', detail: `${e.name}: ${e.message}` } : { ...d, state: 'faltando' };
  });
}

export const STATE_TEXT = { recebido: 'recebido', faltando: 'faltando', erro: 'erro de leitura' } as const;
export { monthFromName };
