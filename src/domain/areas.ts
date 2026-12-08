/** Áreas do orçamento: agrupam contas folha do plano do Real Valor por prefixo de código. */
export type AreaSide = 'entrada' | 'saida';
/** `extra`: gasto orçado fora do dia a dia (eventos arrecadam, departamentos investem, doação é beneficência): sem imprevistos e fora da reserva. */
export type AreaGroup = 'fundos' | 'receita' | 'dia-a-dia' | 'extra' | 'investimento' | 'neutro';
/** `linkedTo`: contribuição com destino aponta para a área de saída que ela ajuda a pagar. */
export interface Area { id: string; name: string; side: AreaSide; group: AreaGroup; recorrente?: boolean; prefixes: string[]; linkedTo?: string; nature?: Nature }

export const OUTRAS_ENTRADAS = 'outras-entradas', OUTRAS_SAIDAS = 'outras-saidas';

/** Natureza do valor: fixo e recorrente formam a sobra normal; planejado e imprevisto ficam fora dela. */
export type Nature = 'fixo' | 'recorrente' | 'planejado' | 'imprevisto';
export const NATURES: Nature[] = ['fixo', 'recorrente', 'planejado', 'imprevisto'];
export const NATURE_LABEL: Record<Nature, string> = { fixo: 'Fixo', recorrente: 'Recorrente', planejado: 'Planejado', imprevisto: 'Imprevisto' };
export const AREAS_VERSION = 2;

const DEFAULT_NATURE: Record<string, Nature> = {
  mensalidades: 'fixo', 'doacoes-dizimos': 'recorrente', doacoes: 'imprevisto', 'outras-associados': 'recorrente',
  'contrib-alimentacao': 'recorrente', 'contrib-festividades': 'recorrente', 'contrib-preparo': 'recorrente', 'contrib-obra': 'planejado',
  'eventos-vendas': 'recorrente', 'promocoes-entrada': 'planejado', [OUTRAS_ENTRADAS]: 'recorrente',
  alimentacao: 'recorrente', 'contas-casa': 'fixo', 'limpeza-consumo': 'recorrente', taxas: 'fixo', cartao: 'planejado', 'taxas-municipais': 'imprevisto',
  preparo: 'recorrente', manutencao: 'recorrente', 'manutencao-predial': 'imprevisto', eventos: 'recorrente', 'promocoes-saida': 'planejado',
  departamentos: 'recorrente', 'doacoes-saida': 'imprevisto', [OUTRAS_SAIDAS]: 'imprevisto', investimento: 'planejado',
};
const GROUP_NATURE: Record<AreaGroup, Nature | null> = { fundos: null, neutro: null, investimento: 'planejado', extra: 'imprevisto', 'dia-a-dia': 'recorrente', receita: 'recorrente' };

/** Natureza da área (a escolhida, a padrão do id ou a do grupo); fundos e neutras não têm (null). */
export function natureOf(a: Area): Nature | null {
  if (a.group === 'fundos' || a.group === 'neutro') return null;
  return a.nature ?? DEFAULT_NATURE[a.id] ?? GROUP_NATURE[a.group];
}

const ent = (id: string, name: string, prefixes: string[], group: AreaGroup = 'receita', linkedTo?: string): Area => ({ id, name, side: 'entrada', group, prefixes, ...(linkedTo && { linkedTo }) });
const extra = (id: string, name: string, prefixes: string[]): Area => ({ id, name, side: 'saida', group: 'extra', prefixes });
const dia = (id: string, name: string, recorrente: boolean, prefixes: string[]): Area => ({ id, name, side: 'saida', group: 'dia-a-dia', recorrente, prefixes });

export const DEFAULT_AREAS: Area[] = [
  ent('fundos-entrada', 'Fundos e repasses', ['1.1.1.02'], 'fundos'),
  ent('mensalidades', 'Mensalidades', ['1.1.1.01.0001']),
  ent('doacoes-dizimos', 'Dízimos', ['1.1.1.01.0003']),
  ent('doacoes', 'Doações', ['1.1.1.01.0002']),
  ent('outras-associados', 'Outras de associados', ['1.1.1.01.0009']),
  ent('contrib-alimentacao', 'Contribuição Alimentação', ['1.1.1.01.0006'], 'receita', 'alimentacao'),
  ent('contrib-festividades', 'Contribuição Festividades', ['1.1.1.01.0005'], 'receita', 'eventos'),
  ent('contrib-preparo', 'Contribuição Preparo e Plantio', ['1.1.1.01.0004', '1.1.1.01.0007'], 'receita', 'preparo'),
  ent('contrib-obra', 'Contribuição Obra', ['1.1.1.01.0010'], 'receita', 'investimento'),
  ent('promocoes-entrada', 'Promoções (cotas)', ['1.1.1.03.0004']),
  ent('eventos-vendas', 'Eventos e vendas', ['1.1.1.03']),
  ent(OUTRAS_ENTRADAS, 'Outras entradas', []),
  { id: 'fundos-saida', name: 'Fundos e repasses', side: 'saida', group: 'fundos', prefixes: ['0001', '0002', '0003', '0004', '0005', '0006', '0007'].map(n => `2.1.1.02.${n}`) },
  dia('alimentacao', 'Alimentação', true, ['2.1.1.03.0024', '2.1.1.03.0036', '2.1.1.05.0003']), // 2.1.1.05.0003 Adiantamento Organ = compra de alimentação
  dia('contas-casa', 'Contas da casa', true, ['2.1.1.03.0001', '2.1.1.03.0005', '2.1.1.03.0012', '2.1.1.03.0014', '2.1.1.03.0019']),
  dia('limpeza-consumo', 'Limpeza e consumo', true, ['2.1.1.03.0006', '2.1.1.03.0007', '2.1.1.03.0022', '2.1.1.03.0023']),
  dia('taxas', 'Tarifas bancárias', true, ['2.1.1.04']),
  dia('cartao', 'Cartão de crédito (sorteio/obra)', false, ['2.1.1.04.0001']),
  dia('taxas-municipais', 'Taxas municipais', false, ['2.1.1.04.0003']),
  dia('preparo', 'Preparo e plantio', true, ['2.1.1.03.0026', '2.1.1.03.0027']),
  dia('manutencao', 'Manutenção', false, ['2.1.1.03.0020']),
  dia('manutencao-predial', 'Manutenção predial', false, ['2.1.1.03.0018']),
  extra('eventos', 'Eventos e festividades', ['2.1.1.02.0011', '2.1.1.03.0029']),
  extra('promocoes-saida', 'Promoções (prêmios)', ['2.1.1.03.0030']),
  extra('departamentos', 'Departamentos', ['2.1.1.02.0012']),
  extra('doacoes-saida', 'Doações e beneficência', ['2.1.1.02.0008', '2.1.1.02.0009']),
  dia(OUTRAS_SAIDAS, 'Outras despesas', false, ['2.1.1.03']),
  { id: 'investimento', name: 'Obras e bens', side: 'saida', group: 'investimento', prefixes: ['2.1.1.06', '2.1.1.07'] },
  { id: 'adiantamentos', name: 'Adiantamentos', side: 'saida', group: 'neutro', prefixes: ['2.1.1.05'] },
];

const under = (code: string, p: string) => code === p || code.startsWith(p + '.');

/** Área da conta: maior prefixo do lado do `kind`; sem casamento (ou código vazio de mês antigo) cai em Outras do lado. */
export function areaOf(code: string, kind: 'receita' | 'despesa', areas: Area[]): Area {
  const side: AreaSide = kind === 'receita' ? 'entrada' : 'saida';
  let best: Area | undefined, len = -1;
  if (code) for (const a of areas) if (a.side === side) for (const p of a.prefixes) if (under(code, p) && p.length > len) { best = a; len = p.length; }
  const fallback = side === 'entrada' ? OUTRAS_ENTRADAS : OUTRAS_SAIDAS;
  return best ?? areas.find(a => a.id === fallback) ?? DEFAULT_AREAS.find(a => a.id === fallback)!;
}

export const budgeted = (a: Area) => a.group !== 'investimento' && a.group !== 'neutro';

const GROUPS: AreaGroup[] = ['fundos', 'receita', 'dia-a-dia', 'extra', 'investimento', 'neutro'];
const isStr = (x: unknown): x is string => typeof x === 'string';

/** Valida `settings/areas.list`; forma inválida → null (quem chama cai no padrão). */
export function parseAreas(raw: unknown): Area[] | null {
  if (!Array.isArray(raw) || !raw.length) return null;
  const out: Area[] = [];
  for (const r of raw as Record<string, unknown>[]) {
    if (!r || !isStr(r.id) || !isStr(r.name) || (r.side !== 'entrada' && r.side !== 'saida') || !GROUPS.includes(r.group as AreaGroup)
      || !Array.isArray(r.prefixes) || !r.prefixes.every(isStr) || (r.recorrente !== undefined && typeof r.recorrente !== 'boolean')
      || (r.linkedTo !== undefined && !isStr(r.linkedTo)) || (r.nature !== undefined && !NATURES.includes(r.nature as Nature))) return null;
    out.push({ id: r.id, name: r.name, side: r.side, group: r.group as AreaGroup, ...(r.recorrente !== undefined && { recorrente: r.recorrente as boolean }), prefixes: [...r.prefixes as string[]], ...(r.linkedTo !== undefined && { linkedTo: r.linkedTo as string }), ...(r.nature !== undefined && { nature: r.nature as Nature }) });
  }
  // áreas salvas antes de o Adiantamento Organ virar alimentação
  const ali = out.find(a => a.id === 'alimentacao');
  if (ali && !out.some(a => a.prefixes.includes('2.1.1.05.0003'))) ali.prefixes.push('2.1.1.05.0003');
  return out;
}

/** Move a conta para outra área do mesmo lado: tira o código exato das outras e só o acrescenta se o prefixo não bastar. */
export function moveCode(areas: Area[], code: string, kind: 'receita' | 'despesa', targetId: string): Area[] {
  const out = areas.map(a => ({ ...a, prefixes: a.prefixes.filter(p => p !== code) }));
  if (areaOf(code, kind, out).id !== targetId) out.forEach(a => { if (a.id === targetId) a.prefixes = [...a.prefixes, code]; });
  return out;
}

/** área nova → área padrão antiga de onde ela tirou suas contas */
const SPLIT_FROM: Record<string, string> = {
  doacoes: 'doacoes-dizimos', 'promocoes-entrada': 'eventos-vendas', cartao: 'taxas', 'taxas-municipais': 'taxas',
  'manutencao-predial': 'manutencao', 'promocoes-saida': 'eventos',
};

/** Leva áreas salvas antes da natureza (versão < 2) ao padrão novo, sem mexer no que o usuário moveu para outras áreas. */
export function migrateAreas(list: Area[], version: number): { list: Area[]; changed: boolean } {
  if (version >= AREAS_VERSION) return { list, changed: false };
  const out = list.map(a => ({ ...a, prefixes: [...a.prefixes] }));
  const get = (id: string) => out.find(a => a.id === id);
  const take = (id: string, code: string) => { const a = get(id); if (a) a.prefixes = a.prefixes.filter(p => p !== code); };
  for (const [id, from] of Object.entries(SPLIT_FROM)) {
    if (get(id)) continue;
    const d = DEFAULT_AREAS.find(a => a.id === id)!;
    const mine = d.prefixes.filter(p => !out.some(a => a.id !== from && a.prefixes.includes(p))); // o que o usuário já moveu para outra área fica lá
    mine.forEach(p => take(from, p));
    out.push({ ...d, prefixes: mine });
  }
  const man = get('manutencao'), casa = get('contas-casa'); // 0019 (gás/luz...) é conta da casa
  if (casa && man?.prefixes.includes('2.1.1.03.0019')) { take('manutencao', '2.1.1.03.0019'); if (!casa.prefixes.includes('2.1.1.03.0019')) casa.prefixes.push('2.1.1.03.0019'); }
  const diz = get('doacoes-dizimos');
  if (diz && diz.name === 'Doações e dízimos') diz.name = 'Dízimos';
  return { list: out, changed: true };
}
