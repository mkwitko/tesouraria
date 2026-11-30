import { describe, expect, it } from 'vitest';
import { cardMismatch, fileCards, monthRange, monthStatus, nextToFill } from './coverage';
import type { ParsedFile } from './bundle';

const S = (hashes: Record<string, string>, preliminary = false) => ({ sourceHashes: hashes, importedAt: '2026-11-03T12:00:00Z', balancete: { preliminary } });
const ALL = { balancete: 'b', receitas: 'r', despesas: 'd', ofx: 'o', pagamentos: 'p' };
const st = (c: ReturnType<typeof fileCards>) => Object.fromEntries(c.map(x => [x.key, x.state]));

describe('monthRange', () => {
  it('jan/2024 até o mês atual, atravessando anos', () => {
    const r = monthRange('2024-01', '2026-11');
    expect(r).toHaveLength(35);
    expect([r[0], r[11], r[12], r.at(-1)]).toEqual(['2024-01', '2024-12', '2025-01', '2026-11']);
  });
});

describe('monthStatus', () => {
  it('vazio, prévio, obrigatórios ok e completo', () => {
    expect(monthStatus(null)).toBe('vazio');
    expect(monthStatus(S(ALL, true))).toBe('previo');
    expect(monthStatus(S({ balancete: 'b', receitas: 'r', despesas: 'd', ofx: 'o' }))).toBe('obrigatorios');
    expect(monthStatus(S({}))).toBe('obrigatorios'); // gravado sem hashes (legado): obrigatórios existiram
    expect(monthStatus(S(ALL))).toBe('completo');
  });
  it('próximo a preencher = vazio mais antigo', () => {
    const r = monthRange('2024-01', '2024-04');
    expect(nextToFill(r, new Map([['2024-01', S(ALL)], ['2024-03', S(ALL)]]))).toBe('2024-02');
    expect(nextToFill(r, new Map(r.map(m => [m, S(ALL)])))).toBeNull();
  });
});

describe('fileCards', () => {
  const q = (kind: ParsedFile['kind'], name: string, month = '2026-10') => ({ kind, name, sha256: name, month, buf: new ArrayBuffer(0) }) as ParsedFile;
  it('gravado: nome e data do documento; recomendado sem hash fica faltando', () => {
    const c = fileCards('2026-10', S({ balancete: 'b', receitas: 'r', despesas: 'd' }), { b: { name: 'Balancete.pdf', importedAt: '2026-11-20T10:00:00Z' } }, [], []);
    expect(st(c)).toEqual({ balancete: 'importado', receitas: 'importado', despesas: 'importado', ofx: 'faltando', pagamentos: 'faltando' });
    expect(c[0]).toMatchObject({ name: 'Balancete.pdf', date: '2026-11-20' });
    expect(c[1]).toMatchObject({ name: undefined, date: '2026-11-03' }); // sem documento: data do mês
  });
  it('balancete prévio; mês vazio tudo faltando', () => {
    expect(st(fileCards('2026-10', S(ALL, true), {}, [], [])).balancete).toBe('previo');
    expect(new Set(Object.values(st(fileCards('2026-10', null, {}, [], []))))).toEqual(new Set(['faltando']));
  });
  it('fila vence gravado; erro vence fila; só do mesmo mês', () => {
    const c = fileCards('2026-10', S(ALL), {}, [q('despesas', 'D.xlsx'), q('receitas', 'R.xlsx', '2026-09')], [{ name: 'x.ofx', message: 'ilegível', kind: 'ofx', month: '2026-10' }], { pagamentos: { name: 'p.xlsx', message: 'outro mês' } });
    expect(st(c)).toEqual({ balancete: 'importado', receitas: 'importado', despesas: 'selecionado', ofx: 'erro', pagamentos: 'erro' });
    expect(c.find(x => x.key === 'ofx')).toMatchObject({ name: 'x.ofx', message: 'ilegível' });
  });
});

describe('cardMismatch', () => {
  const card = { key: 'despesas' as const, title: 'Despesas' }, lbl = (m: string) => m;
  it('outro tipo ou outro mês recusa; mesmo tipo e mês (ou mês desconhecido) serve', () => {
    expect(cardMismatch(card, '2026-10', { kind: 'receitas', month: '2026-10' }, lbl)).toMatch(/planilha de Receitas de 2026-10; este cartão espera Despesas/);
    expect(cardMismatch(card, '2026-10', { kind: 'despesas', month: '2026-09' }, lbl)).toMatch(/^É de 2026-09/);
    expect(cardMismatch(card, '2026-10', { kind: 'despesas', month: '2026-10' }, lbl)).toBeNull();
    expect(cardMismatch(card, '2026-10', { kind: 'despesas', month: null }, lbl)).toBeNull();
  });
});
