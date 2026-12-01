import { describe, expect, it } from 'vitest';
import { mergePayments, parsePagamentosSheet } from './pagamentos';
import type { Expense, Receipt } from '../domain/types';

const rows: unknown[][] = [
  ['ENTIDADE TESTE', '', '', '', ''], ['RELATÓRIO POR FORMA DE PAGAMENTO', '', '', '', ''], ['Novembro/2026', '', '', '', ''], ['', '', '', '', ''],
  ['RECEITAS', '', '', '', ''], ['Data', 'Nº', 'Sócio / Não sócio', 'Itens', 'Valor (nesta forma)'],
  ['PIX', '', '', '', ''],
  ['02/11/2026', '1-2026', 'Fulano Teste', 'Mensalidade', 100.1],
  ['02/11/2026', '2-2026', 'Beltrano Teste', 'Bazar', 20],
  ['Subtotal — PIX', '', '', '', 120.1],
  ['Dinheiro', '', '', '', ''],
  ['02/11/2026', '1-2026', 'Fulano Teste', 'Mensalidade', 30],
  ['Subtotal — Dinheiro', '', '', '', 30],
  ['TOTAL DAS RECEITAS LISTADAS', '', '', '', 150.1], ['', '', '', '', ''],
  ['DESPESAS', '', '', '', ''], ['Data', 'Nº', 'Fornecedor', 'Categoria', 'Valor'],
  ['PIX', '', '', '', ''], ['03/11/2026', '', 'Mercado X', 'Alimentação', 12.5],
  ['Subtotal — PIX', '', '', '', 12.5], ['TOTAL DAS DESPESAS LISTADAS', '', '', '', 12.5],
];
const rec = (number: string, totalCents: number): Receipt => ({ number, date: '2026-11-02', month: '2026-11', payer: 'x', totalCents, items: [], memberSlugs: [] });
const exp = (cents: number): Expense => ({ number: 'D1', date: '2026-11-03', month: '2026-11', category: 'Alimentação', docType: '', docNumber: '', supplier: 'Mercado X', cents, notes: '' });

describe('parsePagamentosSheet', () => {
  it('lê mês, recibos por forma (um recibo em várias formas) e despesas', () => {
    const p = parsePagamentosSheet(rows);
    expect(p.month).toBe('2026-11');
    expect(p.receitas).toEqual([{ number: '1-2026', method: 'PIX', cents: 10010 }, { number: '2-2026', method: 'PIX', cents: 2000 }, { number: '1-2026', method: 'Dinheiro', cents: 3000 }]);
    expect(p.despesas).toEqual([{ date: '2026-11-03', supplier: 'Mercado X', category: 'Alimentação', method: 'PIX', cents: 1250 }]);
  });
  it('erra sem mês', () => { expect(() => parsePagamentosSheet([['x']])).toThrow(/mês/); });
});

describe('mergePayments', () => {
  const p = parsePagamentosSheet(rows);
  it('anexa pagamentos e não avisa quando confere', () => {
    const m = mergePayments([rec('1-2026', 13010), rec('2-2026', 2000)], [exp(1250)], p);
    expect(m.warnings).toEqual([]);
    expect(m.receipts![0].payments).toEqual([{ method: 'PIX', cents: 10010 }, { method: 'Dinheiro', cents: 3000 }]);
    expect(m.expenses![0].payments).toEqual([{ method: 'PIX', cents: 1250 }]);
  });
  it('avisa divergência, recibo ausente e recibo desconhecido', () => {
    const m = mergePayments([rec('1-2026', 9999), rec('3-2026', 1)], [exp(1250)], p);
    const w = m.warnings.join('|');
    expect(w).toMatch(/1-2026 soma 13010/);
    expect(w).toMatch(/3-2026 ausente/);
    expect(w).toMatch(/2-2026 não existe/);
  });
});

describe('mergePayments: casos do Real Valor', () => {
  const r = (date: string, supplier: string, category: string, method: string, v: number) => [date, '', supplier, category, v, method];
  const sheet = (despesas: unknown[][]) => parsePagamentosSheet([['Novembro/2026'], ['DESPESAS'], ['PIX'], ['Data', '', 'Fornecedor', 'Categoria', 'Valor'], ...despesas.filter(d => d[5] === 'PIX').map(d => d.slice(0, 5)), ['Dinheiro'], ...despesas.filter(d => d[5] === 'Dinheiro').map(d => d.slice(0, 5))]);
  it('ignora maiúsculas, acentos e espaços na chave', () => {
    const m = mergePayments(undefined, [exp(1250)], sheet([r('03/11/2026', 'MERCADO  X', 'ALIMENTAÇÃO', 'PIX', 12.5)]));
    expect(m.warnings).toEqual([]);
    expect(m.expenses![0].payments).toEqual([{ method: 'PIX', cents: 1250 }]);
  });
  it('despesa dividida em categorias: soma das linhas com mesma data e fornecedor', () => {
    const e = { ...exp(3000), category: 'Fundo A, Fundo B' };
    const m = mergePayments(undefined, [e], sheet([r('03/11/2026', 'Mercado X', 'Fundo A', 'PIX', 10), r('03/11/2026', 'Mercado X', 'Fundo B', 'Dinheiro', 20)]));
    expect(m.warnings).toEqual([]);
    expect(m.expenses![0].payments).toEqual([{ method: 'PIX', cents: 1000 }, { method: 'Dinheiro', cents: 2000 }]);
  });
  it('divisão que não soma o valor continua como ausente', () => {
    const e = { ...exp(3100), category: 'Fundo A, Fundo B' };
    const m = mergePayments(undefined, [e], sheet([r('03/11/2026', 'Mercado X', 'Fundo A', 'PIX', 10), r('03/11/2026', 'Mercado X', 'Fundo B', 'PIX', 20)]));
    expect(m.warnings).toEqual(['forma de pagamento: despesa D1 ausente no relatório']);
  });
  it('despesa de duas notas ("Preparo, Preparo") no mesmo dia e fornecedor de outra despesa não é engolida por ela (abr/26 D0004/D0010)', () => {
    const d4 = { ...exp(16250), number: 'D4', category: 'Preparo, Preparo' }, d10 = { ...exp(29488), number: 'D10', category: 'Preparo' };
    const sh = sheet([r('03/11/2026', 'Mercado X', 'Preparo', 'PIX', 88.37), r('03/11/2026', 'Mercado X', 'Preparo', 'PIX', 74.13), r('03/11/2026', 'Mercado X', 'Preparo', 'PIX', 294.88)]);
    const m = mergePayments(undefined, [d4, d10], sh);
    expect(m.warnings).toEqual([]);
    expect(m.expenses!.map(e => e.payments)).toEqual([[{ method: 'PIX', cents: 16250 }], [{ method: 'PIX', cents: 29488 }]]);
  });
  it('lançamentos idênticos na chave: desempata pelo valor; sem valor único, avisa ambiguidade', () => {
    const a = { ...exp(1000), number: 'D1' }, b = { ...exp(2000), number: 'D2' }, c = { ...exp(2000), number: 'D3' };
    const sh = sheet([r('03/11/2026', 'Mercado X', 'Alimentação', 'PIX', 10), r('03/11/2026', 'Mercado X', 'Alimentação', 'Dinheiro', 20), r('03/11/2026', 'Mercado X', 'Alimentação', 'Dinheiro', 20)]);
    const m = mergePayments(undefined, [a, b, c], sh);
    expect(m.expenses![0].payments).toEqual([{ method: 'PIX', cents: 1000 }]);
    expect(m.warnings.map(w => w.slice(0, 40))).toEqual(['forma de pagamento: despesa D2 ambígua (', 'forma de pagamento: despesa D3 ambígua (']);
  });
});
