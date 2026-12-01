import { describe, expect, it } from 'vitest';
import { legacyKind, parseLegacyBalancete, parseLegacyEntradas, parseLegacyPagamentos, parseLegacySaidas } from './legacy';
import { mergePayments } from './pagamentos';
import type { Expense } from '../domain/types';

const head = ['01/02/2024, 10:00  Real Valor - Sistema Financeiro UDV', 'Núcleo Teste', '00.000.000/0000-00'];
const foot = (n: string) => [`https://exemplo.org/imprime.jsp?cod=1  ${n}`];

const bal = [
  ...head, 'BALANCETE (PRÉVIO) DE VERIFICAÇÃO - MÊS:  jan/2024',
  'SALDO ANTERIOR  VALOR', 'Saldo em caixa  100,00', 'Saldo em banco  900,00', 'Saldo Total Anterior  1.000,00',
  'ENTRADAS  VALOR', 'Mensalidade  500,00', 'Fundo de Saúde  50,00', 'Mensalidades Casa da União', 'Uni  20,00', 'Total Entradas  570,00',
  'Saldo Anterior  1.000,00', 'Saldo Total (Entradas)  1.570,00',
  'SAÍDAS  VALOR', 'Fundo de Saúde  45,00', ...foot('1/2'), ...head.slice(0, 1), 'Combustível e Lubriﬁcantes  25,00', 'Total Saídas  70,00',
  'Entradas do Mês - Saídas do Mês  500,00', 'Saldo Anterior  1.000,00',
  'SALDO CAIXA (valor em mãos)  300,00', 'SALDO BANCO  1.200,00', 'Saldo Total em:  jan/2024  1.500,00', 'Operador: X - Cargo: Y', ...foot('2/2'),
];

describe('balancete antigo', () => {
  it('detecta o tipo pelo título', () => {
    expect(legacyKind(bal)).toBe('balancete');
    expect(legacyKind(['Receitas - mes:  01/2024'])).toBe('receitas');
    expect(legacyKind(['Despesas - mes:  01/2024'])).toBe('despesas');
    expect(legacyKind(['BALANCETE PRÉVIO', 'Outubro de 2026'])).toBeNull();
  });
  it('lê mês, saldos, linhas por nome e contas caixa/banco; sem "Emitido em" não é prévio', () => {
    const b = parseLegacyBalancete(bal);
    expect(b).toMatchObject({ month: '2024-01', openingCents: 100000, totalReceitasCents: 57000, totalDespesasCents: 7000, resultCents: 50000, totalAccountsCents: 150000 });
    expect(b.preliminary).toBeUndefined();
    expect(b.accounts).toEqual([{ name: 'Caixa (valor em mãos)', cents: 30000 }, { name: 'Banco', cents: 120000 }]);
    expect(b.lines.map(l => [l.kind, l.name, l.cents, l.code])).toEqual([
      ['receita', 'Mensalidade', 50000, ''], ['receita', 'Fundo de Saúde', 5000, ''], ['receita', 'Mensalidades Casa da União Uni', 2000, ''],
      ['despesa', 'Fundo de Saúde', 4500, ''], ['despesa', 'Combustível e Lubrificantes', 2500, ''],
    ]);
  });
  it('prévio pela data de impressão do cabeçalho: impresso até o fim do mês é prévio', () => {
    expect(parseLegacyBalancete(bal.map(l => l.replace('01/02/2024, 10:00', '31/01/2024, 23:00'))).preliminary).toBe(true);
    expect(parseLegacyBalancete(bal).preliminary).toBeUndefined(); // impresso em fevereiro
  });
  it('cabeçalho de colunas repetido na página seguinte não entra no nome', () => {
    const r = parseLegacyEntradas(ent.flatMap(l => (l === 'Mensalidade  60,00' ? ['Recibo  Tipo de Entrada  Valor', l] : [l])));
    expect(r[0].items[0].legacyCategory).toBe('Mensalidade');
  });
  it('nome quebrado na mesma linha (pdf.js) vira um nome só', () => {
    const b = parseLegacyBalancete(bal.flatMap(l => (l === 'Mensalidades Casa da União' ? [] : l === 'Uni  20,00' ? ['Mensalidades Casa da União  Uni  20,00'] : [l])));
    expect(b.lines[2].name).toBe('Mensalidades Casa da União Uni');
  });
  it('bloqueia soma divergente do total', () => {
    expect(() => parseLegacyBalancete(bal.map(l => (l === 'Mensalidade  500,00' ? 'Mensalidade  501,00' : l)))).toThrow(/soma das entradas/);
    expect(() => parseLegacyBalancete(bal.map(l => (l.startsWith('SALDO BANCO') ? 'SALDO BANCO  1.100,00' : l)))).toThrow(/caixa \+ banco/);
  });
});

const ent = [
  ...head, 'Receitas - mes:  01/2024', 'Recibo  Tipo de Entrada  Valor',
  'Nº: 0001/2024  ANA TESTE', 'Mensalidade  60,00', 'Fundo de Saúde  8,00', 'Em: 02/01/2024  Total do Recibo:  68,00',
  'Nº: 0002/2024  BETO TESTE', '(RECIBO CANCELADO)  -', 'Cancelado por FULANO em: 31/01/2024 -',
  'Nº: 0003/2024  CAIO TESTE', 'Contribuição', ...foot('1/2'), ...head.slice(0, 1), 'Eventos/Encontros  10,50', 'Em: 31/01/2024  Total do Recibo:  10,50',
  'Observação livre do recibo: 5,00 a mais',
  'Nº: 0004/2024', '(RECIBO RESERVADO)  -',
  'Total Geral:  78,50', 'Total de associados que pagaram somente Fundos: 0', ...foot('2/2'),
];

describe('entradas antigas', () => {
  it('lê recibos com número no formato atual, data, sócio e itens; ignora cancelados e reservados', () => {
    const r = parseLegacyEntradas(ent);
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ number: '0001-2024', date: '2024-01-02', month: '2024-01', payer: 'ANA TESTE', totalCents: 6800, memberSlugs: ['ana-teste'] });
    expect(r[0].items[1]).toEqual({ beneficiary: 'ANA TESTE', memberSlug: 'ana-teste', description: 'Fundo de Saúde', category: '', complement: '', cents: 800, legacyCategory: 'Fundo de Saúde' });
    expect(r[1].items.map(i => [i.legacyCategory, i.cents])).toEqual([['Contribuição Eventos/Encontros', 1050]]);
  });
  it('bloqueia recibo que não soma e Total Geral divergente', () => {
    expect(() => parseLegacyEntradas(ent.map(l => (l === 'Mensalidade  60,00' ? 'Mensalidade  61,00' : l)))).toThrow(/Recibo 0001-2024/);
    expect(() => parseLegacyEntradas(ent.map(l => (l.startsWith('Total Geral') ? 'Total Geral:  79,00' : l)))).toThrow(/Total Geral/);
  });
});

const sai = [
  ...head, 'Despesas - mes:  01/2024', 'Tipo', 'Tipo de Despesa  Data  Número  Fornecedor  Valor', 'Docto.',
  'Alimentação  04/01/2024  Nota Fiscal  123  Mercado Teste  100,00', 'ressarcimento a terceiro',
  'Alimentação  05/01/2024  Nota Fiscal  124  Mercado Teste  50,00', 'Total do Grupo:  150,00',
  'Combustível e', '06/01/2024  Nota Fiscal  52.631  Posto Teste LTDA  200,00', 'Lubriﬁcantes', 'transporte', 'Total do Grupo:  200,00',
  'EMPRESA TESTE LTDA -', 'Despesas c/ Cartório  04/01/2024  Nota Fiscal  4789  75,00', 'CIDADE', 'Documentos', 'Total do Grupo:  75,00',
  ...foot('1/2'), ...head.slice(0, 1),
  'Mensalidades Casa da  Associação Beneficente Teste', '10/01/2024  Recibo  -  231,00', 'União  da Manhã', 'Recibo guardado', 'Total do Grupo:  231,00',
  'Tarifas Bancárias  31/01/2024  Recibo  -  BANCO TESTE  2,12', 'Total do Grupo:  2,12',
  'Total Geral:  658,12', ...foot('2/2'),
];

describe('saídas antigas', () => {
  it('lê despesas com tipo e fornecedor quebrados em duas linhas e a observação abaixo', () => {
    const e = parseLegacySaidas(sai);
    expect(e.every(x => x.category === '')).toBe(true);
    expect(e.map(x => [x.legacyCategory, x.supplier, x.notes, x.cents])).toEqual([
      ['Alimentação', 'Mercado Teste', 'ressarcimento a terceiro', 10000],
      ['Alimentação', 'Mercado Teste', '', 5000],
      ['Combustível e Lubrificantes', 'Posto Teste LTDA', 'transporte', 20000],
      ['Despesas c/ Cartório', 'EMPRESA TESTE LTDA - CIDADE', 'Documentos', 7500],
      ['Mensalidades Casa da União', 'Associação Beneficente Teste da Manhã', 'Recibo guardado', 23100],
      ['Tarifas Bancárias', 'BANCO TESTE', '', 212],
    ]);
    expect(e[0]).toMatchObject({ number: 'L2024-01-001', date: '2024-01-04', month: '2024-01', docType: 'Nota Fiscal', docNumber: '123' });
    expect(e[4]).toMatchObject({ number: 'L2024-01-005', docType: 'Recibo', docNumber: '' });
  });
  it('bloqueia grupo ou total geral divergente', () => {
    expect(() => parseLegacySaidas(sai.map(l => (l === 'Total do Grupo:  150,00' ? 'Total do Grupo:  151,00' : l)))).toThrow(/grupo/);
    expect(() => parseLegacySaidas(sai.map(l => (l.startsWith('Total Geral') ? 'Total Geral:  1,00' : l)))).toThrow(/Total Geral/);
  });
});

const pag = [
  ...head, 'Receitas - mes:  01/2024', 'Forma', 'Recibo  Data  Nome do Sócio Pagante  Valor', 'Pagamento',
  'Dinheiro  0001/2024  02/01/2024  ANA TESTE  60,00', 'Total Dinheiro:  60,00', ...foot('1/2'), ...head.slice(0, 1),
  'Associação Teste de', 'PIX  0001/2024  02/01/2024  8,00', 'Desenvolvimento', 'PIX  0003/2024  31/01/2024  CAIO TESTE  10,50', 'Total PIX:  18,50',
  'Total Geral:  78,50', ...foot('2/2'),
];

describe('entrada por forma de pagamento antiga', () => {
  it('detecta pelo cabeçalho (mesmo título das Entradas) e lê só receitas, com número das Entradas', () => {
    expect(legacyKind(pag)).toBe('pagamentos');
    expect(legacyKind(ent)).toBe('receitas');
    const p = parseLegacyPagamentos(pag);
    expect(p).toEqual({ month: '2024-01', receitasOnly: true, despesas: [], receitas: [
      { number: '0001-2024', method: 'Dinheiro', cents: 6000 }, { number: '0001-2024', method: 'PIX', cents: 800 }, { number: '0003-2024', method: 'PIX', cents: 1050 },
    ] });
    const m = mergePayments(parseLegacyEntradas(ent), [{ number: 'L2024-01-001', cents: 5 } as Expense], p);
    expect(m.warnings).toEqual([]);
    expect(m.receipts![0].payments).toEqual([{ method: 'Dinheiro', cents: 6000 }, { method: 'PIX', cents: 800 }]);
    expect(m.expenses).toEqual([{ number: 'L2024-01-001', cents: 5 }]); // despesas seguem sem forma e sem aviso
  });
  it('bloqueia total por forma ou geral divergente', () => {
    expect(() => parseLegacyPagamentos(pag.map(l => (l.startsWith('Total PIX') ? 'Total PIX:  18,00' : l)))).toThrow(/PIX/);
    expect(() => parseLegacyPagamentos(pag.map(l => (l.startsWith('Total Geral') ? 'Total Geral:  1,00' : l)))).toThrow(/Total Geral/);
  });
});
