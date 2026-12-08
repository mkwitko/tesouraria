import { describe, expect, it } from 'vitest';
import { natureParams, parseNatureParams } from './NatureCharts';

const P = (s: string) => parseNatureParams(new URLSearchParams(s));

describe('parâmetros da URL de natureza', () => {
  it('padrão: todas marcadas, 12 meses, sem repasses', () => {
    expect(P('')).toEqual({ sel: ['fixo', 'recorrente', 'planejado', 'imprevisto'], range: 12, repasses: false });
    expect(natureParams(P('')).toString()).toBe('');
  });
  it('ida e volta', () => {
    const v = { sel: ['fixo', 'recorrente'] as const, range: 0 as const, repasses: true };
    const sp = natureParams({ ...v, sel: [...v.sel] });
    expect(sp.get('n')).toBe('fixo,recorrente');
    expect(P(sp.toString())).toEqual({ ...v, sel: ['fixo', 'recorrente'] });
  });
  it('n= vazio é nenhuma', () => {
    expect(P('n=').sel).toEqual([]);
    expect(P(natureParams({ sel: [], range: 12, repasses: false }).toString()).sel).toEqual([]);
  });
  it('valor inválido é ignorado', () => {
    expect(P('n=fixo,xx,imprevisto&p=zzz').sel).toEqual(['fixo', 'imprevisto']);
    expect(P('p=zzz').range).toBe(12);
  });
});
