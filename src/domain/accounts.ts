import { TIPOS_PADRAO, tipoValido, type Tipo } from './tipos';
import type { Balancete, BalanceteLine, Cents, Expense, Month, Receipt } from './types';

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
/**
 * Documento accountMap/{id}: nome no Real Valor antigo, tipo e código atual ('' = pendente). `auto`: código veio do nome
 * idêntico no plano ou, em `via`, da descrição do tipo do Real Valor (não foi escolhido). `seen`: meses em que o nome apareceu e o valor no mês (contexto para escolher).
 */
export interface AccountMapEntry { name: string; kind: AccountKind; code: string; auto?: boolean; via?: string; seen?: Record<Month, Cents> }
export type AccountMap = Record<string, AccountMapEntry>;

const norm = (s: string) => s.normalize('NFKC').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
/** Id do mapeamento: tipo + nome normalizado (o mesmo nome existe em entradas e saídas, com códigos diferentes). */
export const accountKey = (kind: AccountKind, name: string) => `${kind}-${norm(name)}`;
const kindOf = (code: string): AccountKind => (code.startsWith('1.') ? 'receita' : 'despesa');

/** Plano de contas (código → nome) com as descrições dos tipos do Real Valor, usadas como apelido de conta. */
export class Chart extends Map<string, string> { aliases: { kind: AccountKind; descricao: string; code: string }[] = []; }

/**
 * Plano de contas conhecido: o padrão + linhas com código dos meses gravados (nome do mais recente vence) + contas dos
 * tipos do Real Valor (nome oficial vence). Tipo e código de tipos diferentes são ignorados.
 */
export function chartOf(extra: BalanceteLine[] = [], tipos: Tipo[] = TIPOS_PADRAO): Chart {
  const m = new Chart(DEFAULT_CHART);
  for (const l of extra) if (l.code) m.set(l.code, l.name);
  for (const t of tipos) if (tipoValido(t)) { m.set(t[2], t[3]); m.aliases.push({ kind: t[1] === 'entrada' ? 'receita' : 'despesa', descricao: t[0], code: t[2] }); }
  return m;
}

/** Contas que podem receber um nome antigo: as analíticas (nível 5 ou mais) do tipo, por código. */
export function leafAccounts(chart: Map<string, string>, kind: AccountKind): { code: string; name: string }[] {
  return [...chart].filter(([c]) => c.split('.').length >= 5 && kindOf(c) === kind).sort(([a], [b]) => a.localeCompare(b)).map(([code, name]) => ({ code, name }));
}

/** Chave de comparação: nome normalizado, sem o " Uni" final do PDF antigo e com plural/singular iguais (só o "s" final). */
const stem = (s: string, uni = false) => (uni ? norm(s).replace(/-uni$/, '') : norm(s)).split('-').map(w => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w)).join('-');

/**
 * Conta de um nome antigo, sem semelhança além de plural/singular e " Uni": nome idêntico a uma conta analítica do mesmo
 * tipo ou, senão, descrição idêntica de um tipo do Real Valor (`via` = a descrição). Mais de uma conta possível = nada.
 */
export function autoMatch(kind: AccountKind, name: string, chart: Map<string, string>): { code: string; via?: string } {
  const k = stem(name, true);
  const byName = leafAccounts(chart, kind).filter(a => stem(a.name) === k);
  if (byName.length === 1) return { code: byName[0].code };
  if (byName.length) return { code: '' };
  const hits = ((chart as Chart).aliases ?? []).filter(a => a.kind === kind && stem(a.descricao) === k);
  const codes = new Set(hits.map(a => a.code));
  return codes.size === 1 ? { code: hits[0].code, via: hits[0].descricao } : { code: '' };
}

/** Código pelo nome idêntico (ver autoMatch). */
export const defaultCode = (kind: AccountKind, name: string, chart: Map<string, string>) => autoMatch(kind, name, chart).code;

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
    const c = map[n.key]?.code || defaultCode(n.kind, n.name, chart); // escolha vale; vazio cai no automático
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

export interface LegacyName { key: string; name: string; kind: AccountKind }
type Parts = { balancete?: Balancete; receipts?: Receipt[]; expenses?: Expense[] };

/** O pacote ainda tem nome do Real Valor antigo sem conta atual (linha do balancete, item de recibo ou despesa). */
export const hasLegacyPending = (b: Parts) => !!b.balancete?.lines?.some(l => !l.code) || !!b.receipts?.some(r => r.items?.some(i => i.legacyCategory !== undefined)) || !!b.expenses?.some(e => e.legacyCategory !== undefined);

/** Nomes antigos do pacote com o valor no mês: o do balancete quando o nome está nele; senão a soma dos itens/despesas. */
export function legacyEntries(b: Parts): (LegacyName & { cents: Cents })[] {
  const bal = new Map<string, LegacyName & { cents: Cents }>(), rest = new Map<string, LegacyName & { cents: Cents }>();
  const add = (m: typeof bal, kind: AccountKind, name: string, cents: Cents) => { const key = accountKey(kind, name), o = m.get(key); if (o) o.cents += cents; else m.set(key, { key, name, kind, cents }); };
  for (const l of b.balancete?.lines ?? []) if (!l.code) add(bal, l.kind, l.name, l.cents);
  for (const r of b.receipts ?? []) for (const i of r.items) if (i.legacyCategory !== undefined) add(rest, 'receita', i.legacyCategory, i.cents);
  for (const e of b.expenses ?? []) if (e.legacyCategory !== undefined) add(rest, 'despesa', e.legacyCategory, e.cents);
  for (const [k, v] of rest) if (!bal.has(k)) bal.set(k, v);
  return [...bal.values()];
}

/**
 * Real Valor antigo, pacote inteiro: balancete (resolveLegacy), itens de recibo (tipo receita) e despesas (tipo despesa)
 * ganham a conta atual. Item/despesa mapeado: category = nome atual da conta (as regras de caixa valem), nome antigo em
 * complement (item) ou no início de notes (despesa). Cada parte só muda com todos os seus nomes mapeados.
 */
export function resolveLegacyBundle<B extends Parts>(b: B, map: AccountMap, chart: Map<string, string>): { bundle: B; unmapped: LegacyName[] } {
  const codeOf = (kind: AccountKind, name: string) => {
    const key = accountKey(kind, name), c = map[key]?.code || defaultCode(kind, name, chart);
    return c && kindOf(c) === kind && c.split('.').length >= 5 ? c : '';
  };
  const unmapped = new Map<string, LegacyName>();
  const miss = (kind: AccountKind, name: string) => { const c = codeOf(kind, name); if (!c) unmapped.set(accountKey(kind, name), { key: accountKey(kind, name), name, kind }); return c; };
  const out: B = { ...b };
  if (b.balancete) { const r = resolveLegacy(b.balancete, map, chart); out.balancete = r.balancete; r.unmapped.forEach(u => unmapped.set(u.key, u)); }
  if (b.receipts?.some(r => r.items.some(i => i.legacyCategory !== undefined))) {
    const ok = b.receipts.flatMap(r => r.items).map(i => i.legacyCategory === undefined || !!miss('receita', i.legacyCategory)).every(Boolean);
    if (ok) out.receipts = b.receipts.map(r => ({ ...r, items: r.items.map(({ legacyCategory, ...i }) => (legacyCategory === undefined ? i : { ...i, category: chart.get(codeOf('receita', legacyCategory))!, complement: legacyCategory })) }));
  }
  if (b.expenses?.some(e => e.legacyCategory !== undefined)) {
    const ok = b.expenses.map(e => e.legacyCategory === undefined || !!miss('despesa', e.legacyCategory)).every(Boolean);
    if (ok) out.expenses = b.expenses.map(({ legacyCategory, ...e }) => (legacyCategory === undefined ? e : { ...e, category: chart.get(codeOf('despesa', legacyCategory))!, notes: [`Real Valor antigo: ${legacyCategory}`, e.notes].filter(Boolean).join(' · ') }));
  }
  return { bundle: out, unmapped: [...unmapped.values()] };
}
