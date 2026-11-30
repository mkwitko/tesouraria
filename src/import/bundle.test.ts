import { describe, expect, it } from 'vitest';
import { groupFilesByMonth, importBlockers, sha256, type ParsedFile } from './bundle';
import type { Balancete } from '../domain/types';

const buf = new ArrayBuffer(0);
const f = (p: Partial<ParsedFile> & Pick<ParsedFile, 'kind'>): ParsedFile => ({ name: 'x', sha256: 'h', month: null, buf, ...p });
const bal = { month: '2026-10' } as Balancete;
const receipt = (date: string) => ({ date, month: date.slice(0, 7) });

describe('groupFilesByMonth', () => {
  it('dois arquivos do mesmo tipo no mesmo mês geram problema', () => {
    const m = groupFilesByMonth([f({ kind: 'balancete', data: bal }), f({ kind: 'balancete', data: bal })]);
    expect(m.get('2026-10')!.problems).toContain('arquivo duplicado: balancete');
  });
  it('balancete sem receitas gera problema', () => {
    const m = groupFilesByMonth([f({ kind: 'balancete', data: bal })]);
    const b = m.get('2026-10')!;
    expect(b.balancete).toBe(bal);
    expect(b.problems.join('|')).toMatch(/faltam Receitas/);
    expect(b.problems.join('|')).toMatch(/faltam Despesas/);
  });
  it('agrupa por mês predominante, OFX por início e anexo pelo nome', () => {
    const m = groupFilesByMonth([
      f({ kind: 'balancete', data: bal }),
      f({ kind: 'receitas', data: [receipt('2026-10-01'), receipt('2026-10-02'), receipt('2026-09-30')] }),
      f({ kind: 'despesas', data: [{ month: '2026-10' }] }),
      f({ kind: 'ofx', data: { start: '2026-10-01', txs: [] } }),
      f({ kind: 'anexo', name: 'A3 - Extrato Outubro 2026.pdf' }),
      f({ kind: 'anexo', name: 'misterio.pdf' }),
    ]);
    const b = m.get('2026-10')!;
    expect(b.receipts).toHaveLength(3);
    expect(b.bank).toBeDefined();
    expect(b.attachments).toHaveLength(1);
    expect(b.problems).toEqual([]);
    expect([...m.keys()]).toEqual(['2026-10', 'sem-mes']);
    expect(m.get('sem-mes')!.problems[0]).toMatch(/escolha o mês/);
  });
});

it('sha256 hex', async () => {
  expect(await sha256(new TextEncoder().encode('abc').buffer as ArrayBuffer)).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

describe('importBlockers', () => {
  const full = () => groupFilesByMonth([f({ kind: 'balancete', data: bal }), f({ kind: 'receitas', sha256: 'r', data: [receipt('2026-10-02')] }), f({ kind: 'despesas', sha256: 'd', data: [receipt('2026-10-03')] })]).get('2026-10')!;
  it('pacote completo não tem bloqueios', () => expect(importBlockers(full(), 0)).toEqual([]));
  it('sem balancete, receitas ou despesas bloqueia', () => {
    for (const k of ['balancete', 'receipts', 'expenses'] as const) {
      const b = full(); delete b[k];
      expect(importBlockers(b, 0).length).toBeGreaterThan(0);
    }
  });
  it('arquivo duplicado bloqueia', () => {
    const b = full(); b.problems.push('arquivo duplicado: receitas');
    expect(importBlockers(b, 0)).toHaveLength(1);
  });
  it('erro de leitura em qualquer arquivo bloqueia', () => expect(importBlockers(full(), 1)).toHaveLength(1));
  it('sem-mes bloqueia', () => expect(importBlockers({ month: 'sem-mes', attachments: [], problems: [], warnings: [] }, 0)).toContain('escolha o mês dos anexos'));
});

describe('pagamentos e mensalidades', () => {
  it('mescla formas de pagamento nos recibos e avisa sem bloquear; mensalidades fica fora', () => {
    const rc = { number: 'R1', date: '2026-10-01', month: '2026-10', totalCents: 100, items: [], memberSlugs: [], payer: 'x' };
    const m = groupFilesByMonth([
      f({ kind: 'balancete', data: bal }), f({ kind: 'receitas', data: [rc] }), f({ kind: 'despesas', data: [{ month: '2026-10', date: '2026-10-02', number: 'D1', supplier: 's', category: 'c', cents: 5 }] }),
      f({ kind: 'pagamentos', data: { month: '2026-10', receitas: [{ number: 'R1', method: 'PIX', cents: 90 }], despesas: [{ date: '2026-10-02', supplier: 's', category: 'c', method: 'PIX', cents: 5 }] } }),
      f({ kind: 'mensalidades', data: {} }),
    ]);
    const b = m.get('2026-10')!;
    expect(b.receipts![0].payments).toEqual([{ method: 'PIX', cents: 90 }]);
    expect(b.warnings.join('|')).toMatch(/R1 soma 90/);
    expect(importBlockers(b, 0)).toEqual([]);
    expect(m.size).toBe(1);
  });
});

describe('balancete prévio sobre final', () => {
  const pre = { month: '2026-11', preliminary: true } as Balancete;
  const b = (bal_: Balancete) => ({ month: bal_.month, balancete: bal_, receipts: [], expenses: [], attachments: [], problems: [], warnings: [] });
  it('bloqueia prévio quando o mês já é final; final sobre prévio e prévio sobre prévio passam', () => {
    expect(importBlockers(b(pre), 0, new Set(['2026-11'])).join()).toMatch(/prévio/);
    expect(importBlockers(b(pre), 0, new Set())).toEqual([]);
    expect(importBlockers(b({ month: '2026-11' } as Balancete), 0, new Set(['2026-11']))).toEqual([]);
  });
});
