import { describe, expect, it } from 'vitest';
import { bundleChecklist, guessKind, splitErrors } from './checklist';
import type { ParsedFile } from './bundle';

const f = (kind: ParsedFile['kind'], name: string) => ({ kind, name, sha256: name, month: null, buf: new ArrayBuffer(0) }) as ParsedFile;
const st = (s: ReturnType<typeof bundleChecklist>) => Object.fromEntries(s.map(x => [x.key, x.state]));
const B = (sources: ParsedFile[], month = '2026-11') => ({ sources, month });

describe('bundleChecklist', () => {
  it('marca recebidos com nome do arquivo e o resto como faltando', () => {
    const c = bundleChecklist(B([f('balancete', 'b.xlsx'), f('receitas', 'r.xlsx')]));
    expect(st(c)).toEqual({ balancete: 'recebido', receitas: 'recebido', despesas: 'faltando', ofx: 'faltando', pagamentos: 'faltando' });
    expect(c[0]).toMatchObject({ level: 'obrigatório', detail: 'b.xlsx' });
    expect(c.find(x => x.key === 'pagamentos')!.level).toBe('recomendado');
  });
  it('erro de leitura só aparece no mês dele, no documento certo', () => {
    const errs = [{ name: 'Despesas Nov.xlsx', message: 'Data inválida', kind: 'despesas' as const, month: '2026-11' }, { name: 'misterio.xlsx', message: 'x', month: null }];
    const nov = bundleChecklist(B([]), errs), out = bundleChecklist(B([], '2026-10'), errs);
    expect(st(nov).despesas).toBe('erro');
    expect(nov.find(x => x.key === 'despesas')!.detail).toContain('Data inválida');
    expect(st(out).despesas).toBe('faltando');
    expect(st(nov).receitas).toBe('faltando');
  });
  it('tipo do conteúdo vence o nome; recebido vence erro', () => {
    const errs = [{ name: 'Receitas por forma.xlsx', message: 'm', kind: 'pagamentos' as const, month: '2026-11' }];
    expect(st(bundleChecklist(B([]), errs))).toMatchObject({ pagamentos: 'erro', receitas: 'faltando' });
    expect(st(bundleChecklist(B([f('ofx', 'a.ofx')]), [{ name: 'b.ofx', message: 'm', month: '2026-11' }])).ofx).toBe('recebido');
  });
  it('nome: forma de pagamento vence receitas; erros sem mês ficam separados', () => {
    expect(guessKind('Receitas por forma de pagamento.xlsx')).toBe('pagamentos');
    expect(guessKind('Relatório de Receitas.pdf')).toBe('receitas');
    const s = splitErrors([{ name: 'a', message: '', month: '2026-11' }, { name: 'b', message: '' }]);
    expect([s.withMonth.length, s.unplaced.length]).toEqual([1, 1]);
  });
});
