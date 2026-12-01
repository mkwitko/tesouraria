import { describe, expect, it } from 'vitest';
import { accountKey, autoMatch, chartOf, defaultCode, hasLegacyPending, leafAccounts, legacyEntries, resolveLegacy, resolveLegacyBundle } from './accounts';
import type { Tipo } from './tipos';
import { mergeTipos, parseTipos } from './tipos';
import type { Balancete, Expense, Receipt } from './types';

const chart = chartOf();
const legacy: Balancete = {
  month: '2024-01', openingCents: 0, totalReceitasCents: 700, totalDespesasCents: 300, resultCents: 400, accounts: [], totalAccountsCents: 400,
  lines: [
    { code: '', name: 'Fundo de Saúde', level: 0, kind: 'receita', cents: 500 },
    { code: '', name: 'Contribuição Eventos/Encontros', level: 0, kind: 'receita', cents: 200 },
    { code: '', name: 'Fundo de Saúde', level: 0, kind: 'despesa', cents: 100 },
    { code: '', name: 'Combustível e Lubriﬁcantes', level: 0, kind: 'despesa', cents: 200 },
  ],
};

describe('mapeamento de contas do Real Valor antigo', () => {
  it('id por tipo e nome normalizado, sem barra', () => {
    expect(accountKey('receita', 'Contribuição Construção/Obra')).toBe('receita-contribuicao-construcao-obra');
    expect(accountKey('receita', 'RECEITAS ADMINISTRATIVAS%')).toBe('receita-receitas-administrativas');
  });
  it('padrão só por nome idêntico após normalização e do mesmo tipo', () => {
    expect(defaultCode('despesa', 'fundo de saude', chart)).toBe('2.1.1.02.0002');
    expect(defaultCode('receita', 'Fundo de Saúde', chart)).toBe('1.1.1.02.0002');
    expect(defaultCode('receita', 'Fundo de Participação Diretoria Geral', chart)).toBe('');
    expect(defaultCode('receita', 'Mensalidade', chart)).toBe('1.1.1.01.0001'); // singular/plural
  });
  it('contas analíticas do tipo para escolha', () => {
    const r = leafAccounts(chart, 'receita');
    expect(r.every(a => a.code.startsWith('1.') && a.code.split('.').length === 5)).toBe(true);
    expect(r.some(a => a.code === '1.1.1.01')).toBe(false);
  });
  it('nome sem correspondência fica pendente e o balancete não muda', () => {
    const r = resolveLegacy(legacy, {}, chart);
    expect(r.unmapped).toEqual([{ key: 'receita-contribuicao-eventos-encontros', name: 'Contribuição Eventos/Encontros', kind: 'receita' }]);
    expect(r.balancete).toBe(legacy);
    expect(resolveLegacy(legacy, { 'despesa-fundo-de-saude': { name: 'Fundo de Saúde', kind: 'despesa', code: '' } }, chart).unmapped.map(u => u.key)).not.toContain('despesa-fundo-de-saude'); // vazio não é escolha: vale o automático
  });
  it('código de outro tipo não vale', () => {
    const r = resolveLegacy(legacy, { 'receita-contribuicao-eventos-encontros': { name: 'x', kind: 'receita', code: '2.1.1.03.0039' } }, chart);
    expect(r.unmapped).toHaveLength(1);
  });
  it('tudo mapeado: linhas analíticas somadas por código e sintéticas de nível 4, com o nome atual', () => {
    const map = { 'receita-contribuicao-eventos-encontros': { name: 'Contribuição Eventos/Encontros', kind: 'receita' as const, code: '1.1.1.01.0009' } };
    const r = resolveLegacy(legacy, map, chart);
    expect(r.unmapped).toEqual([]);
    expect(r.balancete.lines.map(l => [l.code, l.level, l.name, l.cents])).toEqual([
      ['1.1.1.01', 4, 'Receitas de Associados', 200], ['1.1.1.01.0009', 5, 'Outras Receitas de Associados', 200],
      ['1.1.1.02', 4, 'Receitas de Contribuições', 500], ['1.1.1.02.0002', 5, 'Fundo de Saúde', 500],
      ['2.1.1.02', 4, 'Despesas com Contribuições', 100], ['2.1.1.02.0002', 5, 'Fundo de Saúde', 100],
      ['2.1.1.03', 4, 'Despesas Administrativas', 200], ['2.1.1.03.0006', 5, 'Combustível e Lubrificantes', 200],
    ]);
    expect({ ...r.balancete, lines: [] }).toEqual({ ...legacy, lines: [] });
  });
});

describe('pacote do Real Valor antigo (balancete, itens e despesas)', () => {
  const item = (legacyCategory: string, cents: number) => ({ beneficiary: 'A', memberSlug: 'a', description: legacyCategory, category: '', complement: '', cents, legacyCategory });
  const receipts: Receipt[] = [{ number: '0001-2024', date: '2024-01-02', month: '2024-01', payer: 'A', totalCents: 700, memberSlugs: ['a'], items: [item('Fundo de Saúde', 500), item('Contribuição Eventos/Encontros', 200)] }];
  const expenses = [{ number: 'L2024-01-001', date: '2024-01-05', month: '2024-01', category: '', legacyCategory: 'Combustível e Lubrificantes', docType: '', docNumber: '', supplier: 'P', cents: 200, notes: 'transporte' }] as Expense[];
  const pack = { balancete: legacy, receipts, expenses };
  it('pendentes de todas as partes, sem repetir; o pacote segue bloqueado', () => {
    const r = resolveLegacyBundle(pack, {}, chart);
    expect(r.unmapped.map(u => u.key)).toEqual(['receita-contribuicao-eventos-encontros']);
    expect(hasLegacyPending(r.bundle)).toBe(true);
    expect(r.bundle.expenses![0].category).toBe('Combustível e Lubrificantes'); // despesas já todas mapeadas
  });
  it('tudo mapeado: categoria = nome atual da conta, nome antigo no complemento/observação', () => {
    const map = { 'receita-contribuicao-eventos-encontros': { name: 'x', kind: 'receita' as const, code: '1.1.1.01.0009' } };
    const { bundle, unmapped } = resolveLegacyBundle(pack, map, chart);
    expect(unmapped).toEqual([]);
    expect(hasLegacyPending(bundle)).toBe(false);
    expect(bundle.receipts![0].items.map(i => [i.category, i.complement, 'legacyCategory' in i])).toEqual([['Fundo de Saúde', 'Fundo de Saúde', false], ['Outras Receitas de Associados', 'Contribuição Eventos/Encontros', false]]);
    expect(bundle.expenses![0]).toMatchObject({ category: 'Combustível e Lubrificantes', notes: 'Real Valor antigo: Combustível e Lubrificantes · transporte' });
    expect('legacyCategory' in bundle.expenses![0]).toBe(false);
  });
  it('nomes do pacote com o valor do mês (balancete quando o nome está nele)', () => {
    const e = legacyEntries({ ...pack, receipts: [{ ...receipts[0], items: [...receipts[0].items, item('Repasse', 9)] }] });
    expect(e.find(x => x.key === 'receita-fundo-de-saude')!.cents).toBe(500);
    expect(e.find(x => x.key === 'receita-repasse')!.cents).toBe(9);
  });
});

describe('plano de contas com os tipos do Real Valor', () => {
  const ts: Tipo[] = [['Custo Operacional', 'entrada', '1.1.1.01.0001', 'Mensalidades'], ['Preparo', 'saida', '2.1.1.03.0027', 'Preparo'], ['Nova', 'saida', '2.1.1.03.0999', 'Conta Nova'], ['Ruim', 'entrada', '2.1.1.03.0001', 'Tipo errado']];
  const c = chartOf([{ code: '2.1.1.03.0027', name: 'Nome do mês', level: 5, kind: 'despesa', cents: 1 }, { code: '2.1.1.03.0888', name: 'Só no mês', level: 5, kind: 'despesa', cents: 1 }], ts);
  it('une padrão, meses gravados e tipos; nome do tipo vale; tipo incoerente com o código é ignorado', () => {
    expect(c.get('2.1.1.03.0999')).toBe('Conta Nova');
    expect(c.get('2.1.1.03.0888')).toBe('Só no mês');
    expect(c.get('2.1.1.03.0027')).toBe('Preparo');
    expect(c.get('1.1.1.01.0001')).toBe('Mensalidades');
    expect(c.get('2.1.1.03.0001')).toBe('Energia Elétrica');
    expect(chartOf().size).toBeGreaterThan(chartOf([], []).size);
    expect(leafAccounts(c, 'despesa').some(a => a.code === '2.1.1.03.0999')).toBe(true);
  });
  it('descrição do tipo, do mesmo tipo, com plural e " Uni"; mais que isso fica pendente', () => {
    expect(autoMatch('receita', 'Custo Operacional', c)).toEqual({ code: '1.1.1.01.0001', via: 'Custo Operacional' });
    expect(autoMatch('despesa', 'Custo Operacional', c).code).toBe(''); // outro tipo
    expect(autoMatch('despesa', 'Nova', c).via).toBe('Nova');
    expect(autoMatch('despesa', 'Mensalidades Casa da União Uni', c)).toEqual({ code: '2.1.1.02.0007' }); // pelo nome da conta, sem via
    expect(autoMatch('receita', 'Mensalidade Casa da União', c).code).toBe('1.1.1.02.0007');
    expect(autoMatch('receita', 'Custo Operacionais', c).code).toBe('');
    expect(autoMatch('receita', 'Operacional', c).code).toBe('');
  });
  it('tipos reais do Real Valor', () => {
    const r = chartOf();
    expect(autoMatch('despesa', 'Preparo', r)).toEqual({ code: '2.1.1.03.0027' }); // nome da conta igual à descrição
    expect(autoMatch('despesa', 'Despesas c/ Cartório', r).code).toBe('2.1.1.03.0009');
    expect(autoMatch('receita', 'Contribuição Alimentação', r).code).toBe('1.1.1.01.0006');
    expect(autoMatch('receita', 'Contribuição Construção/Obra', r).code).toBe('1.1.1.01.0010');
    expect(autoMatch('receita', 'Mensalidades Casa da União Uni', r).code).toBe('1.1.1.02.0007');
    expect(autoMatch('receita', 'Custo Operacional', r).code).toBe('1.1.1.01.0001');
    expect(autoMatch('receita', 'Repasse', r).code).toBe(''); // "Repasses" só existe em saídas
  });
  it('escolha do usuário vale mais; entrada vazia cai no automático', () => {
    const l: Balancete = { ...legacy, lines: [{ code: '', name: 'Preparo', level: 0, kind: 'despesa', cents: 5 }] };
    const pick = resolveLegacy(l, { 'despesa-preparo': { name: 'Preparo', kind: 'despesa', code: '2.1.1.03.0039', auto: false } }, c);
    expect(pick.balancete.lines.map(x => x.code)).toContain('2.1.1.03.0039');
    expect(resolveLegacy(l, { 'despesa-preparo': { name: 'Preparo', kind: 'despesa', code: '' } }, c).unmapped).toEqual([]);
  });
});

describe('parseTipos', () => {
  const api = (d: unknown[]) => JSON.stringify({ success: true, data: d });
  const row = { id: 7, nucleo_id: 3, descricao: ' Taxa X ', tipo: 'saida', plano_conta: { id: 1, nome: 'Taxas Diversas', classificacao: '2.1.1.04.0001', nucleo_id: 3 } };
  it('guarda só descrição, tipo, código e nome', () => {
    const r = parseTipos(api([row, row, { ...row, descricao: 'Sem conta', plano_conta: null }, { ...row, descricao: 'Sintética', plano_conta: { nome: 'x', classificacao: '2.1.1' } }]));
    expect(r).toEqual({ tipos: [['Taxa X', 'saida', '2.1.1.04.0001', 'Taxas Diversas']], ignorados: 2 });
    expect(JSON.stringify(r)).not.toMatch(/nucleo|"id"/);
  });
  it('rejeita formato errado, tipo incoerente com o código e lista vazia', () => {
    expect('error' in parseTipos('não é json')).toBe(true);
    expect('error' in parseTipos('{"data":1}')).toBe(true);
    expect('error' in parseTipos(api([{ ...row, tipo: 'entrada' }]))).toBe(true);
    expect('error' in parseTipos(api([]))).toBe(true);
  });
});

describe('mergeTipos', () => {
  const cur: Tipo[] = [['Preparo', 'saida', '2.1.1.03.0027', 'Preparo'], ['Bazar', 'entrada', '1.1.1.03.0001', 'Bazar']];
  it('acrescenta, atualiza e não perde o que está em uso', () => {
    const inc: Tipo[] = [['preparo', 'saida', '2.1.1.03.0099', 'Preparo Novo'], ['Nova', 'entrada', '1.1.1.01.0099', 'Conta Nova']];
    const m = mergeTipos(cur, inc);
    expect(m).toMatchObject({ contas: 1, apelidos: 1, atualizados: 1 });
    expect(m.tipos.map(t => t[0])).toEqual(['Bazar', 'Nova', 'preparo']);
    expect(m.tipos.find(t => t[0].toLowerCase() === 'preparo')![2]).toBe('2.1.1.03.0099'); // a lista nova vence
  });
  it('lista igual não muda nada; substituir é só usar a lista nova', () => {
    expect(mergeTipos(cur, cur)).toMatchObject({ contas: 0, apelidos: 0, atualizados: 0 });
    expect(mergeTipos(cur, [cur[0]]).tipos).toHaveLength(2);
  });
});
