import type { MonthBundle, ParsedFile } from './bundle';

export type DocKey = 'balancete' | 'receitas' | 'despesas' | 'ofx' | 'pagamentos';
export interface DocStatus { key: DocKey; label: string; level: 'obrigatório' | 'recomendado'; state: 'recebido' | 'faltando' | 'erro'; detail?: string }

const DOCS: { key: DocKey; label: string; level: DocStatus['level'] }[] = [
  { key: 'balancete', label: 'Balancete (PDF ou XLSX)', level: 'obrigatório' },
  { key: 'receitas', label: 'Receitas (XLSX)', level: 'obrigatório' },
  { key: 'despesas', label: 'Despesas (XLSX)', level: 'obrigatório' },
  { key: 'ofx', label: 'Extrato (OFX)', level: 'recomendado' },
  { key: 'pagamentos', label: 'Forma de pagamento (XLSX)', level: 'recomendado' },
];

/** Palpite do tipo pelo nome do arquivo (arquivos com erro de leitura não têm tipo detectado). */
const guess = (name: string): DocKey | null =>
  /balancete/i.test(name) ? 'balancete' : /receita/i.test(name) ? 'receitas' : /despesa/i.test(name) ? 'despesas' : /pagamento/i.test(name) ? 'pagamentos' : /\.ofx$|extrato/i.test(name) ? 'ofx' : null;

/** Situação de cada documento esperado do mês. `readErrors` = {name, message} dos arquivos que falharam na leitura. */
export function bundleChecklist(b: Pick<MonthBundle, 'sources'>, readErrors: { name: string; message: string }[] = []): DocStatus[] {
  const got = (k: DocKey): ParsedFile | undefined => b.sources?.find(f => f.kind === k);
  return DOCS.map(d => {
    const f = got(d.key);
    if (f) return { ...d, state: 'recebido', detail: f.name };
    const e = readErrors.find(x => guess(x.name) === d.key);
    return e ? { ...d, state: 'erro', detail: `${e.name}: ${e.message}` } : { ...d, state: 'faltando' };
  });
}

export const STATE_TEXT = { recebido: '✓ recebido', faltando: '✗ faltando', erro: '⚠ erro de leitura' } as const;
