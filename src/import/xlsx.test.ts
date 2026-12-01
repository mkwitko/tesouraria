import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { parseDespesasSheet, parseReceitasSheet, readWorkbook, splitDescription } from './xlsx';

const rows = [['Data','Número','Nome','Descrição','Valor'],
  ['01/10/2026','0001-2026','Ana Teste','Total',265],
  ['','','Ana Teste','',''],['','','','Mensalidade',130],['','','','Mensalidade Novo Encanto',5],
  ['','','Beto Teste','',''],['','','','Mensalidade',130],['','','','',''],
  ['02/10/2026','0002-2026','Caio Teste','Total',45],['','','','Bazar - brecho',45],['','','','','']];

describe('receitas', () => {
  it('número repetido de despesa dividida vira um só', () => {
    const d = parseDespesasSheet([['h'], ['D9-2026 / D9-2026', '21/10/2026', 'A, B', 'Recibo', 'N/A', 'Forn', 10, 'Abrir', '-']]);
    expect(d[0].number).toBe('D9-2026');
  });
  it('linha extra de documento anexo (Abrir (2)) não vira despesa', () => {
    const d = parseDespesasSheet([['h'], ['D9-2026 / D9-2026', '21/10/2026', 'A, B', 'Recibo', 'N/A', 'Forn', 10, 'Abrir (1)', '-'], ['D9-2026 / D9-2026', '', '', '', '', '', '', 'Abrir (2)', '']]);
    expect(d).toHaveLength(1);
  });
  it('atribui itens ao beneficiário correto', () => {
    const r = parseReceitasSheet(rows);
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ number: '0001-2026', date: '2026-10-01', month: '2026-10', payer: 'Ana Teste', totalCents: 26500 });
    expect(r[0].items.map(i => [i.beneficiary, i.cents])).toEqual([['Ana Teste',13000],['Ana Teste',500],['Beto Teste',13000]]);
    expect(r[0].memberSlugs).toEqual(['ana-teste','beto-teste']);
    expect(r[1].items[0]).toMatchObject({ beneficiary: 'Caio Teste', category: 'Bazar', complement: 'brecho', cents: 4500 });
  });
  it('item sem linha de beneficiário vai para o pagador', () => {
    const r = parseReceitasSheet([rows[0], ['03/10/2026','0003-2026','Dani Teste','Total',10.1],['','','','Doação',10.1],['','','','','']]);
    expect(r[0].items[0]).toMatchObject({ beneficiary: 'Dani Teste', cents: 1010 });
  });
  it('ignora linha de descrição sem valor dentro do recibo', () => {
    const r = parseReceitasSheet([rows[0], ['03/10/2026','0003-2026','Dani Teste','Total',10],['','','','Doação',10],['','','','Referente a setembro',''],['','','','','']]);
    expect(r[0].items).toHaveLength(1);
  });
  it('fecha recibo no fim da planilha sem linha vazia', () => {
    expect(parseReceitasSheet([rows[0], ['03/10/2026','0003-2026','Dani Teste','Total',10],['','','','Doação',10]])).toHaveLength(1);
  });
  it('erra quando soma dos itens difere do total', () => {
    const bad = [rows[0], ['01/10/2026','0009-2026','Ana Teste','Total',100],['','','','Mensalidade',90],['','','','','']];
    expect(() => parseReceitasSheet(bad)).toThrow(/0009-2026/);
  });
});

describe('despesas', () => {
  it('converte linha e trata "-" como vazio', () => {
    const d = parseDespesasSheet([['Número da despesa','Data','Categoria','Tipo Doc','Nº Doc','Fornecedor','Valor','Documentos','Observações'],
      ['D0001-2026','05/10/2026','Taxas Diversas','Extrato','N/A','Banco X',1437.31,'Abrir','-']]);
    expect(d[0]).toMatchObject({ number: 'D0001-2026', date: '2026-10-05', month: '2026-10', cents: 143731, notes: '', supplier: 'Banco X' });
  });
});

it('splitDescription divide no primeiro " - "', () => {
  expect(splitDescription('A - b - c')).toEqual({ category: 'A', complement: 'b - c' });
  expect(splitDescription('Mensalidade')).toEqual({ category: 'Mensalidade', complement: '' });
});

it('readWorkbook detecta tipo pela aba', () => {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Receitas');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  const w = readWorkbook(buf);
  expect(w.kind).toBe('receitas');
  expect(w.rows).toHaveLength(rows.length);
});

describe('sniffFile', () => {
  it('forma de pagamento com nome de receitas: conteúdo vence e mês vem do título', async () => {
    const { sniffFile } = await import('./parseFile');
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['ENT'], ['RELATÓRIO POR FORMA DE PAGAMENTO'], ['Novembro/2026']]), 'Rel');
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    expect(await sniffFile(new File([buf], 'Receitas.xlsx'))).toEqual({ kind: 'pagamentos', month: '2026-11' });
    expect(await sniffFile(new File([new ArrayBuffer(3)], 'Despesas Outubro 2026.xlsx'))).toEqual({ kind: 'despesas', month: '2026-10' });
  });
});
