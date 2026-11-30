import { monthFromName, type MonthBundle, type ParsedFile } from './bundle';
import type { Month } from '../domain/types';

export type DocKey = 'balancete' | 'receitas' | 'despesas' | 'ofx' | 'pagamentos';
export interface DocStatus { key: DocKey; label: string; level: 'obrigatório' | 'recomendado'; state: 'recebido' | 'faltando' | 'erro'; detail?: string }
/** Arquivo que falhou na leitura; `kind`/`month` vêm do conteúdo (ou do nome, como reserva) quando dá para determinar. */
export interface ReadError { name: string; message: string; kind?: DocKey | 'mensalidades' | null; month?: Month | null }

const DOCS: { key: DocKey; label: string; level: DocStatus['level'] }[] = [
  { key: 'balancete', label: 'Balancete (PDF ou XLSX)', level: 'obrigatório' },
  { key: 'receitas', label: 'Receitas (XLSX)', level: 'obrigatório' },
  { key: 'despesas', label: 'Despesas (XLSX)', level: 'obrigatório' },
  { key: 'ofx', label: 'Extrato (OFX)', level: 'recomendado' },
  { key: 'pagamentos', label: 'Forma de pagamento (XLSX)', level: 'recomendado' },
];

/** Tipo pelo nome do arquivo (reserva): "forma de pagamento" vence "receitas". */
export const guessKind = (name: string): DocKey | 'mensalidades' | null =>
  /pagamento/i.test(name) ? 'pagamentos' : /mensalidade/i.test(name) ? 'mensalidades' : /balancete/i.test(name) ? 'balancete' : /receita/i.test(name) ? 'receitas' : /despesa/i.test(name) ? 'despesas' : /\.ofx$|extrato/i.test(name) ? 'ofx' : null;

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

export const STATE_TEXT = { recebido: '✓ recebido', faltando: '✗ faltando', erro: '⚠ erro de leitura' } as const;
export { monthFromName };
