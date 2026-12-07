import { describe, expect, it } from 'vitest';
import { DEFAULT_AREAS, OUTRAS_ENTRADAS, OUTRAS_SAIDAS, areaOf, budgeted, moveCode, parseAreas } from './areas';
import tipos from './realValorTipos.json';

const A = DEFAULT_AREAS;

describe('areaOf', () => {
  it('classifica contas do dia a dia', () => {
    expect(areaOf('2.1.1.03.0024', 'despesa', A).id).toBe('alimentacao');
    const ev = areaOf('2.1.1.02.0011', 'despesa', A);
    expect(ev.id).toBe('eventos');
    expect(ev.group).toBe('extra'); // eventos, departamentos e doações: fora do dia a dia
  });
  it('fundos dos dois lados', () => {
    expect(areaOf('2.1.1.02.0003', 'despesa', A).id).toBe('fundos-saida');
    expect(areaOf('1.1.1.02.0003', 'receita', A).id).toBe('fundos-entrada');
  });
  it('maior prefixo vence', () => {
    expect(areaOf('2.1.1.03.0039', 'despesa', A).id).toBe('outras-saidas');
    expect(areaOf('2.1.1.03.0018', 'despesa', A).id).toBe('manutencao');
  });
  it('sem código ou sem casamento cai em Outras do lado', () => {
    expect(areaOf('', 'despesa', A).id).toBe(OUTRAS_SAIDAS);
    expect(areaOf('9.9', 'receita', A).id).toBe(OUTRAS_ENTRADAS);
  });
  it('investimento não é orçado', () => {
    const inv = areaOf('2.1.1.07.0001', 'despesa', A);
    expect(inv.group).toBe('investimento');
    expect(budgeted(inv)).toBe(false);
  });
  it('todo código do Real Valor cai numa área do mesmo lado; só as genéricas em Outras', () => {
    const generic = ['2.1.1.03.0009', '2.1.1.03.0010', '2.1.1.03.0025', '2.1.1.03.0039'];
    for (const [, tipo, code] of tipos as [string, string, string, string][]) {
      const kind = tipo === 'entrada' ? 'receita' : 'despesa';
      const a = areaOf(code, kind, A);
      expect(a.side, code).toBe(tipo === 'entrada' ? 'entrada' : 'saida');
      if (kind === 'despesa' && !generic.includes(code)) expect(a.id, code).not.toBe(OUTRAS_SAIDAS);
    }
  });
});

describe('parseAreas', () => {
  it('rejeita forma inválida e aceita o padrão', () => {
    expect(parseAreas([{ id: 'x' }])).toBeNull();
    expect(parseAreas(JSON.parse(JSON.stringify(DEFAULT_AREAS)))).toEqual(DEFAULT_AREAS);
  });
});

describe('moveCode', () => {
  it('move conta exata para outra área', () => {
    const r = moveCode(A, '2.1.1.03.0036', 'despesa', 'contas-casa');
    expect(areaOf('2.1.1.03.0036', 'despesa', r).id).toBe('contas-casa');
    expect(r.find(a => a.id === 'alimentacao')!.prefixes).not.toContain('2.1.1.03.0036');
  });
  it('conta coberta por prefixo de grupo sai para área nova e volta sem duplicar', () => {
    const r = moveCode(A, '2.1.1.03.0039', 'despesa', 'manutencao');
    expect(areaOf('2.1.1.03.0039', 'despesa', r).id).toBe('manutencao');
    const back = moveCode(r, '2.1.1.03.0039', 'despesa', OUTRAS_SAIDAS);
    expect(areaOf('2.1.1.03.0039', 'despesa', back).id).toBe(OUTRAS_SAIDAS);
    expect(back.find(a => a.id === OUTRAS_SAIDAS)!.prefixes).toEqual(['2.1.1.03']);
  });
});

describe('Adiantamento Organ', () => {
  it('cai em Alimentação, também nas áreas salvas antes da mudança', () => {
    expect(areaOf('2.1.1.05.0003', 'despesa', DEFAULT_AREAS).id).toBe('alimentacao');
    const old = DEFAULT_AREAS.map(a => ({ ...a, prefixes: a.prefixes.filter(p => p !== '2.1.1.05.0003') }));
    expect(areaOf('2.1.1.05.0003', 'despesa', parseAreas(old)!).id).toBe('alimentacao');
    expect(areaOf('2.1.1.05.0009', 'despesa', parseAreas(old)!).id).toBe('adiantamentos');
  });
});
