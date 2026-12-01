import type { Balancete, BalanceteLine } from './types';

/**
 * Plano de contas do Real Valor atual (código + nome), extraído dos balancetes de outubro e novembro de 2026.
 * Os relatórios do Real Valor antigo trazem só o nome da conta; o código vem daqui (nome idêntico) ou do mapeamento.
 */
export const DEFAULT_CHART: [code: string, name: string][] = [
  ['1.1.1.01', 'Receitas de Associados'], ['1.1.1.01.0001', 'Mensalidades'], ['1.1.1.01.0002', 'Doações'], ['1.1.1.01.0003', 'Dízimos'],
  ['1.1.1.01.0004', 'Contribuição Plantio'], ['1.1.1.01.0005', 'Contribuição Festividades'], ['1.1.1.01.0007', 'Contribuição Preparo'],
  ['1.1.1.01.0009', 'Outras Receitas de Associados'],
  ['1.1.1.02', 'Receitas de Contribuições'], ['1.1.1.02.0001', 'Fundo Participação'], ['1.1.1.02.0002', 'Fundo de Saúde'], ['1.1.1.02.0003', 'Fundo Ambiental'],
  ['1.1.1.02.0004', 'Fundo Beneficente'], ['1.1.1.02.0005', 'Fundo Regional'], ['1.1.1.02.0006', 'Mensalidades Novo Encanto'], ['1.1.1.02.0007', 'Mensalidades Casa da União'],
  ['1.1.1.03', 'Receitas Administrativas'], ['1.1.1.03.0001', 'Bazar'], ['1.1.1.03.0003', 'Encontros'], ['1.1.1.03.0004', 'Promoções'], ['1.1.1.03.0005', 'Cantina'],
  ['2.1.1.02', 'Despesas com Contribuições'], ['2.1.1.02.0001', 'Fundo Participação'], ['2.1.1.02.0002', 'Fundo de Saúde'], ['2.1.1.02.0003', 'Fundo Ambiental'],
  ['2.1.1.02.0004', 'Fundo Beneficente'], ['2.1.1.02.0005', 'Fundo Regional'], ['2.1.1.02.0006', 'Mensalidades Novo Encanto'], ['2.1.1.02.0007', 'Mensalidades Casa da União'],
  ['2.1.1.02.0012', 'Departamentos'],
  ['2.1.1.03', 'Despesas Administrativas'], ['2.1.1.03.0001', 'Energia Elétrica'], ['2.1.1.03.0005', 'Internet'], ['2.1.1.03.0006', 'Combustível e Lubrificantes'],
  ['2.1.1.03.0014', 'Honorários Contábeis'], ['2.1.1.03.0018', 'Manutenção Predial'], ['2.1.1.03.0019', 'Manutenção de Sistemas'], ['2.1.1.03.0022', 'Material Uso e Consumo'],
  ['2.1.1.03.0023', 'Material de Limpeza e Conservação'], ['2.1.1.03.0024', 'Alimentação'], ['2.1.1.03.0029', 'Festividades'], ['2.1.1.03.0039', 'Outras Despesas Administrativas'],
  ['2.1.1.04', 'Despesas Financeiras'], ['2.1.1.04.0001', 'Taxas Diversas'], ['2.1.1.04.0002', 'Tarifas Bancárias'],
  ['2.1.1.05', 'Adiantamentos'], ['2.1.1.05.0003', 'Adiantamento Organ'],
];

export type AccountKind = BalanceteLine['kind'];
/** Documento accountMap/{id}: nome no Real Valor antigo, tipo e código atual ('' = pendente). */
export interface AccountMapEntry { name: string; kind: AccountKind; code: string }
export type AccountMap = Record<string, AccountMapEntry>;

const norm = (s: string) => s.normalize('NFKC').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
/** Id do mapeamento: tipo + nome normalizado (o mesmo nome existe em entradas e saídas, com códigos diferentes). */
export const accountKey = (kind: AccountKind, name: string) => `${kind}-${norm(name)}`;
const kindOf = (code: string): AccountKind => (code.startsWith('1.') ? 'receita' : 'despesa');

/** Plano de contas conhecido: o padrão + linhas com código dos meses gravados (nome do mais recente vence). */
export function chartOf(extra: BalanceteLine[] = []): Map<string, string> {
  const m = new Map(DEFAULT_CHART);
  for (const l of extra) if (l.code) m.set(l.code, l.name);
  return m;
}

/** Contas que podem receber um nome antigo: as analíticas (nível 5 ou mais) do tipo, por código. */
export function leafAccounts(chart: Map<string, string>, kind: AccountKind): { code: string; name: string }[] {
  return [...chart].filter(([c]) => c.split('.').length >= 5 && kindOf(c) === kind).sort(([a], [b]) => a.localeCompare(b)).map(([code, name]) => ({ code, name }));
}

/** Código pelo nome idêntico (após normalização) a uma conta analítica do mesmo tipo; nunca por semelhança. */
export function defaultCode(kind: AccountKind, name: string, chart: Map<string, string>): string {
  const hits = leafAccounts(chart, kind).filter(a => norm(a.name) === norm(name));
  return hits.length === 1 ? hits[0].code : '';
}

/** Nomes do balancete antigo ainda sem código (linhas com code ''), com o id do mapeamento. */
export const legacyNames = (b: Balancete | undefined) => (b?.lines ?? []).filter(l => !l.code).map(l => ({ key: accountKey(l.kind, l.name), name: l.name, kind: l.kind }));

/**
 * Dá código às linhas do balancete antigo pelo mapeamento (ou, sem documento, pelo nome idêntico no plano). Com tudo
 * mapeado, devolve as linhas analíticas (somadas por código) e as sintéticas de nível 4, como no balancete atual, para
 * as regras de saúde valerem igual. Com nome pendente, devolve o balancete como veio e a lista de pendentes.
 */
export function resolveLegacy(b: Balancete, map: AccountMap, chart: Map<string, string>): { balancete: Balancete; unmapped: { key: string; name: string; kind: AccountKind }[] } {
  const names = legacyNames(b);
  if (!names.length) return { balancete: b, unmapped: [] };
  const codeOf = (n: (typeof names)[number]) => {
    const c = map[n.key] ? map[n.key].code : defaultCode(n.kind, n.name, chart);
    return c && kindOf(c) === n.kind && c.split('.').length >= 5 ? c : '';
  };
  const unmapped = names.filter(n => !codeOf(n)).filter((n, i, a) => a.findIndex(x => x.key === n.key) === i);
  if (unmapped.length) return { balancete: b, unmapped };
  const by = new Map<string, BalanceteLine>();
  const add = (code: string, kind: AccountKind, cents: number) => {
    const o = by.get(code);
    if (o) o.cents += cents;
    else by.set(code, { code, name: chart.get(code) ?? code, level: code.split('.').length, kind, cents });
  };
  for (const l of b.lines) {
    if (l.code) { add(l.code, l.kind, l.cents); continue; } // (o balancete antigo só traz linhas sem código)
    const c = codeOf({ key: accountKey(l.kind, l.name), name: l.name, kind: l.kind });
    add(c, l.kind, l.cents); add(c.split('.').slice(0, 4).join('.'), l.kind, l.cents);
  }
  return { balancete: { ...b, lines: [...by.values()].sort((x, y) => x.code.localeCompare(y.code)) }, unmapped: [] };
}
