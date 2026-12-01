import { describe, expect, it } from 'vitest';
import { parseBalanceteSheet } from './balanceteXlsx';

const rows = (emitted = 'Emitido em: 30/11/2026 às 09:00'): unknown[][] => [
  ['ENTIDADE TESTE', ''], ['CNPJ: 00', ''], ['', ''], ['BALANCETE PRÉVIO', ''], ['Novembro/2026', ''], ['', ''],
  ['SALDO ANTERIOR\n(acumulado do mês anterior: 10/2026)', 100.1], ['', ''], ['MOVIMENTAÇÃO DO PERÍODO', ''],
  ['RECEITAS OPERACIONAIS', 300.3],
  ['1.1.1.01  Receitas de Associados', 300.3],
  ['    1.1.1.01.0001  Mensalidades', 300.3],
  ['        Custo Operacional', 300.3],
  ['', ''], ['DESPESAS', 50.2],
  ['2.1.1.03  Despesas Administrativas', 50.2],
  ['    2.1.1.03.0024  Alimentação', 50.2],
  ['        Alimentação', 50.2],
  ['', ''], ['RESULTADO DO PERÍODO', 250.1], ['    Receitas', 300.3], ['    Saídas', -50.2], ['', ''],
  ['SALDO FINAL EM CONTAS', ''],
  ['Contas Bancárias', 300.1],
  ['    BANCO X S.A.\n    Conta Corrente • Ag: 1 • Conta: 2', 300.1],
  ['Conta Transitória', 0], ['    Conta Transitória\n    Valores adiantados', 0],
  ['Carteira', 50.1], ['    Carteira\n    Valor em mãos', 50.1],
  ['TOTAL', 350.2], ['', ''], [emitted, ''],
];

describe('parseBalanceteSheet', () => {
  it('lê campos, linhas, contas e marca prévio', () => {
    const b = parseBalanceteSheet(rows());
    expect(b).toMatchObject({ month: '2026-11', preliminary: true, openingCents: 10010, totalReceitasCents: 30030, totalDespesasCents: 5020, resultCents: 25010, totalAccountsCents: 35020 });
    expect(b.lines.map(l => [l.code, l.level, l.kind, l.cents])).toEqual([
      ['1.1.1.01', 4, 'receita', 30030], ['1.1.1.01.0001', 5, 'receita', 30030], ['2.1.1.03', 4, 'despesa', 5020], ['2.1.1.03.0024', 5, 'despesa', 5020]]);
    expect(b.lines[1].name).toBe('Mensalidades');
    expect(b.accounts).toEqual([{ name: 'BANCO X S.A.', cents: 30010 }, { name: 'Conta Transitória', cents: 0 }, { name: 'Carteira', cents: 5010 }]);
  });
  it('título PRÉVIO não basta: emitido depois do mês é final; sem "Emitido em" não é prévio', () => {
    expect(parseBalanceteSheet(rows('Emitido em: 01/12/2026 às 00:00')).preliminary).toBeUndefined();
    expect(parseBalanceteSheet(rows('')).preliminary).toBeUndefined();
  });
  it('erra quando soma das contas difere do total', () => {
    const r = rows(); r[30] = ['TOTAL', 999];
    expect(() => parseBalanceteSheet(r)).toThrow(/total/i);
  });
  it('investimentos/imobilizado entram nas saídas (despesas do balancete)', () => {
    const r = rows();
    r.splice(18, 0, ['INVESTIMENTOS / IMOBILIZADO', 10], ['2.1.1.07  Imobilizado: Bens Imóveis', 10], ['    2.1.1.07.0001  Construções em Andamento', 10], ['        Construções em Andamento', 10]);
    const res = r.findIndex(x => x[0] === 'RESULTADO DO PERÍODO'); r[res] = ['RESULTADO DO PERÍODO', 240.1]; r.splice(res + 3, 0, ['        Investimentos / Imobilizado', -10]); // linha do resultado não soma de novo
    const bank = r.findIndex(x => x[0] === 'Contas Bancárias'); r[bank] = ['Contas Bancárias', 290.1]; r[bank + 1] = [r[bank + 1][0], 290.1];
    const tot = r.findIndex(x => x[0] === 'TOTAL'); r[tot] = ['TOTAL', 340.2];
    const b = parseBalanceteSheet(r);
    expect(b).toMatchObject({ totalDespesasCents: 6020, resultCents: 24010 });
    expect(b.lines.find(l => l.code === '2.1.1.07')).toMatchObject({ kind: 'despesa', level: 4, cents: 1000 });
  });
  it('erra sem mês no título', () => {
    const r = rows(); r[4] = ['???', ''];
    expect(() => parseBalanceteSheet(r)).toThrow(/mês/);
  });
});
