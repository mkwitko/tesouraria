import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { duesMonthly, duesRate, mergeDues } from './dues';
import { parseDuesWorkbook } from '../import/dues';
import type { DuesDoc, DuesItem } from './types';

const it_ = (month: string, cents: number, paidCents: number): DuesItem => ({ month, charge: 'Mensalidade', origin: 'Mensalidade', installment: '', cents, paidCents, openCents: cents - paidCents, status: cents === paidCents ? 'Pago' : 'Em aberto' });

const wbOf = (resumo: [number, number, number], filtros: string[][] = [['Filtro', 'Período: Janeiro a Março/2026'], ['Ordenado por', 'Nome (A→Z)']]) => {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ['Sócio', 'Mês', 'Cobrança', 'Origem', 'Parcela', 'Valor', 'Pago', 'Falta', 'Situação'],
    ['ANA TÉSTE', 'Jan/2026', 'Mensalidade', 'Mensalidade', '', 130, 130, 0, 'Pago'],
    ['ANA TÉSTE', 'Fev/2026', 'Mensalidade', 'Mensalidade', '', 130.1, 100, 30.1, 'Em aberto'],
    ['BETO TESTE', 'Fev/2026', 'Mensalidade', 'Mensalidade', '', 130, 130, 0, 'Pago'],
  ]), 'Composição');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ['ENTIDADE'], ['MENSALIDADES — VISÃO MENSAL'], ['Janeiro a Março de 2026'], ['RESUMO'],
    ['Previsto no período:', resumo[0]], ['Recebido:', resumo[1]], ['Em aberto:', resumo[2]],
  ]), 'Visão mensal');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Critério', 'Valor'], ...filtros]), 'Filtros');
  return wb;
};

describe('parseDuesWorkbook', () => {
  it('lê composição, slugs sem acento e período do título', () => {
    const d = parseDuesWorkbook(wbOf([390.1, 360, 30.1]));
    expect([...d.members.keys()]).toEqual(['ana-teste', 'beto-teste']);
    expect(d.months).toEqual(['2026-01', '2026-02', '2026-03']);
    expect(d.totals).toEqual({ expectedCents: 39010, paidCents: 36000, openCents: 3010 });
  });
  it('RESUMO divergente é erro bloqueante', () => {
    expect(() => parseDuesWorkbook(wbOf([390.1, 361, 30.1]))).toThrow(/Recebido/);
  });
});

describe('filtros', () => {
  it('bloqueia arquivo exportado com filtro além do período', () => {
    expect(() => parseDuesWorkbook(wbOf([390.1, 360, 30.1], [['Filtro', 'Período: Janeiro a Março/2026'], ['Situação', 'Em aberto']]))).toThrow(/sem filtros/);
  });
  it('período entre anos', () => {
    const wb = wbOf([390.1, 360, 30.1]);
    wb.Sheets['Visão mensal'].A3.v = 'Novembro de 2025 a Fevereiro de 2026';
    expect(parseDuesWorkbook(wb).months).toEqual(['2025-11', '2025-12', '2026-01', '2026-02']);
  });
});

describe('mergeDues / duesMonthly', () => {
  const inc = parseDuesWorkbook(wbOf([390.1, 360, 30.1]));
  const old: Record<string, DuesDoc> = {
    'ana-teste': { name: 'ANA', updatedAt: 'x', items: [it_('2025-12', 100, 100), it_('2026-02', 999, 0)] },
    'fora-do-arquivo': { name: 'F', updatedAt: 'x', items: [it_('2026-02', 50, 0)] },
  };
  it('substitui só os meses cobertos e preserva demais itens e sócios', () => {
    const m = mergeDues(old, inc, 'now');
    expect(m['ana-teste'].items.map(i => [i.month, i.cents])).toEqual([['2025-12', 100], ['2026-01', 13000], ['2026-02', 13010]]);
    expect(m['fora-do-arquivo']).toBeUndefined(); // só tinha item em mês coberto e não está no arquivo
    expect(old['fora-do-arquivo'].items).toHaveLength(1);
    expect(m['beto-teste'].updatedAt).toBe('now');
  });
  it('ausente do arquivo: mantém itens de meses não cobertos', () => {
    const o: Record<string, DuesDoc> = { x: { name: 'X', updatedAt: 'a', items: [it_('2025-12', 10, 0), it_('2026-02', 50, 0)] } };
    expect(mergeDues(o, inc, 'now').x.items.map(i => i.month)).toEqual(['2025-12']);
  });
  it('agrega por mês', () => {
    const m = mergeDues(old, inc, 'now');
    expect(duesMonthly(m, ['2026-02'])[0]).toEqual({ month: '2026-02', expectedCents: 13010 + 13000, paidCents: 10000 + 13000, openCents: 3010, membersWithOpen: 1, chargedCount: 2 });
    expect(duesRate({ expectedCents: 17328121, paidCents: 16503721 })).toBe(95.2);
  });
});
