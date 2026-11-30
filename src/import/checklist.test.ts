import { describe, expect, it } from 'vitest';
import { bundleChecklist } from './checklist';
import type { ParsedFile } from './bundle';

const f = (kind: ParsedFile['kind'], name: string) => ({ kind, name, sha256: name, month: null, buf: new ArrayBuffer(0) }) as ParsedFile;
const st = (s: ReturnType<typeof bundleChecklist>) => Object.fromEntries(s.map(x => [x.key, x.state]));

describe('bundleChecklist', () => {
  it('marca recebidos com nome do arquivo e o resto como faltando', () => {
    const c = bundleChecklist({ sources: [f('balancete', 'b.xlsx'), f('receitas', 'r.xlsx')] });
    expect(st(c)).toEqual({ balancete: 'recebido', receitas: 'recebido', despesas: 'faltando', ofx: 'faltando', pagamentos: 'faltando' });
    expect(c[0]).toMatchObject({ level: 'obrigatório', detail: 'b.xlsx' });
    expect(c.find(x => x.key === 'pagamentos')!.level).toBe('recomendado');
  });
  it('erro de leitura aparece no documento correspondente ao nome do arquivo', () => {
    const c = bundleChecklist({ sources: [] }, [{ name: 'Despesas Nov.xlsx', message: 'Data inválida' }, { name: 'misterio.xlsx', message: 'x' }]);
    expect(st(c).despesas).toBe('erro');
    expect(c.find(x => x.key === 'despesas')!.detail).toContain('Data inválida');
    expect(st(c).receitas).toBe('faltando');
  });
  it('recebido tem prioridade sobre erro', () => {
    expect(st(bundleChecklist({ sources: [f('ofx', 'a.ofx')] }, [{ name: 'b.ofx', message: 'm' }])).ofx).toBe('recebido');
  });
});
