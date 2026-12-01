import { describe, expect, it } from 'vitest';
import { parseBalanceteText } from './balancete';

const lines = [
  'BALANCETE PRÉVIO',
  'Outubro de 2026',
  'Página 1 de 2',
  'SALDO ANTERIOR  R$ 1.000,00',
  '1.1.1.01 Receitas de Associados  R$ 300,00',
  '1.1.1.01.0001 Mensalidades  R$ 200,00',
  'Custo Operacional  R$ 200,00',
  '1.1.1.01.0002 Outras  R$ 100,00',
  '1.1.1.02 Receitas Repassadas  R$ 50,00',
  'RECEITAS OPERACIONAIS  R$ 350,00',
  '2.1.1.03 Despesas Fixas  R$ 120,00',
  'Emitido em: 15/11/2026 às 10:30',
  'DESPESAS  R$ 120,00',
  'RESULTADO DO PERÍODO  R$ 230,00',
  'Receitas',
  'Saídas  -R$ 120,00',
  'SALDO FINAL EM CONTAS',
  'Contas Bancárias  R$ 1.000,00',
  'BANCO TESTE S.A.  R$ 1.000,00',
  'Conta corrente 123',
  'Página 2 de 2',
  'Conta Transitória  R$ 0,00',
  'Conta Transitória  R$ 0,00',
  'Carteira  R$ 230,00',
  'Carteira  R$ 230,00',
  'TOTAL  R$ 1.230,00',
];

const emitted = (d: string) => lines.map(l => (l.startsWith('Emitido em') ? `Emitido em: ${d} às 10:30` : l));
describe('parseBalanceteText', () => {
  it('prévio só quando emitido até o último dia do mês', () => {
    expect(parseBalanceteText(emitted('31/10/2026')).preliminary).toBe(true);
    expect(parseBalanceteText(emitted('05/10/2026')).preliminary).toBe(true);
    expect(parseBalanceteText(emitted('01/11/2026')).preliminary).toBeUndefined();
    expect(parseBalanceteText(lines.filter(l => !l.startsWith('Emitido em'))).preliminary).toBeUndefined();
  });
  it('lê cabeçalho, linhas, totais e contas', () => {
    const b = parseBalanceteText(lines);
    expect(b.month).toBe('2026-10');
    expect(b.preliminary).toBeUndefined(); // emitido depois do mês: final, apesar do título "PRÉVIO"
    expect(b.openingCents).toBe(100000);
    expect(b.lines).toHaveLength(5);
    expect(b.lines[0]).toEqual({ code: '1.1.1.01', name: 'Receitas de Associados', level: 4, kind: 'receita', cents: 30000 });
    expect(b.lines.find(l => l.code === '2.1.1.03')).toMatchObject({ kind: 'despesa', level: 4 });
    expect(b.totalReceitasCents).toBe(35000);
    expect(b.totalDespesasCents).toBe(12000);
    expect(b.resultCents).toBe(23000);
    expect(b.accounts).toEqual([{ name: 'BANCO TESTE S.A.', cents: 100000 }, { name: 'Conta Transitória', cents: 0 }, { name: 'Carteira', cents: 23000 }]);
    expect(b.totalAccountsCents).toBe(123000);
  });
  it('investimentos/imobilizado entram nas saídas (despesas do balancete)', () => {
    const inv = lines.flatMap(l => (l.startsWith('RESULTADO') ? ['INVESTIMENTOS / IMOBILIZADO  R$ 30,00', '2.1.1.07 Imobilizado: Bens Imóveis  R$ 30,00', 'RESULTADO DO PERÍODO  R$ 200,00'] : l.startsWith('Saídas') ? [l, 'Investimentos / Imobilizado  -R$ 30,00'] : l.startsWith('Carteira') ? ['Carteira  R$ 200,00'] : l.startsWith('TOTAL') ? ['TOTAL  R$ 1.200,00'] : [l]));
    const b = parseBalanceteText(inv);
    expect(b.totalDespesasCents).toBe(15000);
    expect(b.lines.find(l => l.code === '2.1.1.07')).toMatchObject({ kind: 'despesa', cents: 3000 });
  });
  it('junta rótulo e valor quebrados em linhas separadas', () => {
    const split = lines.flatMap(l => {
      const m = /^(SALDO ANTERIOR|BANCO TESTE S\.A\.|Carteira) {2}(R\$ .+)$/.exec(l);
      return m ? [m[1], m[2], ...(m[1] === 'SALDO ANTERIOR' ? ['(Saldo do mês anterior: 9/2026)'] : [])] : [l];
    });
    const b = parseBalanceteText(split);
    expect(b.openingCents).toBe(100000);
    expect(b.accounts.map(a => a.name)).toEqual(['BANCO TESTE S.A.', 'Conta Transitória', 'Carteira']);
  });
  it('erra quando a soma dos grupos não fecha', () => {
    const bad = lines.map(l => (l.startsWith('1.1.1.02') ? '1.1.1.02 Receitas Repassadas  R$ 60,00' : l));
    expect(() => parseBalanceteText(bad)).toThrow(/receitas/i);
  });
  it('erra quando saldo anterior + resultado difere do total', () => {
    expect(() => parseBalanceteText(lines.map(l => (l.startsWith('TOTAL') ? 'TOTAL  R$ 1.231,00' : l)))).toThrow(/total/i);
  });
});
