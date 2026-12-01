import { describe, expect, it } from 'vitest';
import { accountKey, chartOf, defaultCode, hasLegacyPending, leafAccounts, legacyEntries, resolveLegacy, resolveLegacyBundle } from './accounts';
import type { Balancete, Expense, Receipt } from './types';

const chart = chartOf();
const legacy: Balancete = {
  month: '2024-01', openingCents: 0, totalReceitasCents: 700, totalDespesasCents: 300, resultCents: 400, accounts: [], totalAccountsCents: 400,
  lines: [
    { code: '', name: 'Fundo de Saúde', level: 0, kind: 'receita', cents: 500 },
    { code: '', name: 'Contribuição Construção/Obra', level: 0, kind: 'receita', cents: 200 },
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
    expect(defaultCode('receita', 'Mensalidade', chart)).toBe(''); // "Mensalidades" no plano: não adivinha
  });
  it('contas analíticas do tipo para escolha', () => {
    const r = leafAccounts(chart, 'receita');
    expect(r.every(a => a.code.startsWith('1.') && a.code.split('.').length === 5)).toBe(true);
    expect(r.some(a => a.code === '1.1.1.01')).toBe(false);
  });
  it('nome sem correspondência fica pendente e o balancete não muda', () => {
    const r = resolveLegacy(legacy, {}, chart);
    expect(r.unmapped).toEqual([{ key: 'receita-contribuicao-construcao-obra', name: 'Contribuição Construção/Obra', kind: 'receita' }]);
    expect(r.balancete).toBe(legacy);
    expect(resolveLegacy(legacy, { 'despesa-fundo-de-saude': { name: 'Fundo de Saúde', kind: 'despesa', code: '' } }, chart).unmapped.map(u => u.key)).toContain('despesa-fundo-de-saude');
  });
  it('código de outro tipo não vale', () => {
    const r = resolveLegacy(legacy, { 'receita-contribuicao-construcao-obra': { name: 'x', kind: 'receita', code: '2.1.1.03.0039' } }, chart);
    expect(r.unmapped).toHaveLength(1);
  });
  it('tudo mapeado: linhas analíticas somadas por código e sintéticas de nível 4, com o nome atual', () => {
    const map = { 'receita-contribuicao-construcao-obra': { name: 'Contribuição Construção/Obra', kind: 'receita' as const, code: '1.1.1.01.0009' } };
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
  const receipts: Receipt[] = [{ number: '0001-2024', date: '2024-01-02', month: '2024-01', payer: 'A', totalCents: 700, memberSlugs: ['a'], items: [item('Fundo de Saúde', 500), item('Contribuição Construção/Obra', 200)] }];
  const expenses = [{ number: 'L2024-01-001', date: '2024-01-05', month: '2024-01', category: '', legacyCategory: 'Combustível e Lubrificantes', docType: '', docNumber: '', supplier: 'P', cents: 200, notes: 'transporte' }] as Expense[];
  const pack = { balancete: legacy, receipts, expenses };
  it('pendentes de todas as partes, sem repetir; o pacote segue bloqueado', () => {
    const r = resolveLegacyBundle(pack, {}, chart);
    expect(r.unmapped.map(u => u.key)).toEqual(['receita-contribuicao-construcao-obra']);
    expect(hasLegacyPending(r.bundle)).toBe(true);
    expect(r.bundle.expenses![0].category).toBe('Combustível e Lubrificantes'); // despesas já todas mapeadas
  });
  it('tudo mapeado: categoria = nome atual da conta, nome antigo no complemento/observação', () => {
    const map = { 'receita-contribuicao-construcao-obra': { name: 'x', kind: 'receita' as const, code: '1.1.1.01.0009' } };
    const { bundle, unmapped } = resolveLegacyBundle(pack, map, chart);
    expect(unmapped).toEqual([]);
    expect(hasLegacyPending(bundle)).toBe(false);
    expect(bundle.receipts![0].items.map(i => [i.category, i.complement, 'legacyCategory' in i])).toEqual([['Fundo de Saúde', 'Fundo de Saúde', false], ['Outras Receitas de Associados', 'Contribuição Construção/Obra', false]]);
    expect(bundle.expenses![0]).toMatchObject({ category: 'Combustível e Lubrificantes', notes: 'Real Valor antigo: Combustível e Lubrificantes · transporte' });
    expect('legacyCategory' in bundle.expenses![0]).toBe(false);
  });
  it('nomes do pacote com o valor do mês (balancete quando o nome está nele)', () => {
    const e = legacyEntries({ ...pack, receipts: [{ ...receipts[0], items: [...receipts[0].items, item('Repasse', 9)] }] });
    expect(e.find(x => x.key === 'receita-fundo-de-saude')!.cents).toBe(500);
    expect(e.find(x => x.key === 'receita-repasse')!.cents).toBe(9);
  });
});
