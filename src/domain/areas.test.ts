import { describe, expect, it } from 'vitest';
import { AREAS_VERSION, DEFAULT_AREAS, OUTRAS_ENTRADAS, OUTRAS_SAIDAS, areaOf, budgeted, migrateAreas, moveCode, natureOf, parseAreas, type Area } from './areas';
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
    expect(areaOf('2.1.1.03.0018', 'despesa', A).id).toBe('manutencao-predial');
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

const id = (code: string, kind: 'receita' | 'despesa' = 'despesa', areas = A) => areaOf(code, kind, areas).id;
const nat = (i: string) => natureOf(A.find(a => a.id === i)!);

describe('natureza e áreas divididas', () => {
  it('natureOf', () => {
    expect(nat('mensalidades')).toBe('fixo');
    expect(nat('contas-casa')).toBe('fixo');
    expect(nat('investimento')).toBe('planejado');
    expect(nat('cartao')).toBe('planejado');
    expect(nat('manutencao-predial')).toBe('imprevisto');
    expect(nat('fundos-entrada')).toBeNull();
    expect(nat('adiantamentos')).toBeNull();
  });
  it('contas das áreas novas', () => {
    expect(id('2.1.1.04.0001')).toBe('cartao');
    expect(id('2.1.1.04.0002')).toBe('taxas');
    expect(id('2.1.1.04.0003')).toBe('taxas-municipais');
    expect(id('2.1.1.03.0018')).toBe('manutencao-predial');
    expect(id('2.1.1.03.0019')).toBe('contas-casa');
    expect(id('1.1.1.01.0002', 'receita')).toBe('doacoes');
    expect(id('1.1.1.03.0004', 'receita')).toBe('promocoes-entrada');
    expect(id('2.1.1.03.0030')).toBe('promocoes-saida');
  });
  it('parseAreas valida nature', () => {
    const ok = [{ ...DEFAULT_AREAS[1], nature: 'fixo' }];
    expect(parseAreas(ok)![0].nature).toBe('fixo');
    expect(parseAreas([{ ...DEFAULT_AREAS[1], nature: 'x' }])).toBeNull();
  });
  it('migrateAreas v1 → v2 preserva movimento manual e não duplica contas', () => {
    const v1 = (JSON.parse(V1) as Area[]);
    const moved = moveCode(v1, '2.1.1.03.0039', 'despesa', 'limpeza-consumo');
    const r = migrateAreas(moved, 1);
    expect(r.changed).toBe(true);
    for (const n of ['doacoes', 'promocoes-entrada', 'cartao', 'taxas-municipais', 'manutencao-predial', 'promocoes-saida']) {
      const a = r.list.find(x => x.id === n)!;
      expect(a, n).toBeDefined();
      for (const p of a.prefixes) expect(areaOf(p, a.side === 'entrada' ? 'receita' : 'despesa', r.list).id, p).toBe(n);
    }
    expect(areaOf('2.1.1.03.0039', 'despesa', r.list).id).toBe('limpeza-consumo');
    expect(areaOf('2.1.1.03.0019', 'despesa', r.list).id).toBe('contas-casa');
    expect(r.list.find(a => a.id === 'doacoes-dizimos')!.name).toBe('Dízimos');
    expect(migrateAreas(r.list, AREAS_VERSION).changed).toBe(false);
  });
  it('migrateAreas: conta que o usuário já pôs em outra área não duplica; 0019 só sai com contas-casa', () => {
    const v1 = JSON.parse(V1) as Area[];
    const user = moveCode(v1, '2.1.1.03.0018', 'despesa', 'limpeza-consumo');
    const r = migrateAreas(user, 1);
    expect(r.list.find(a => a.id === 'manutencao-predial')!.prefixes).toEqual([]);
    expect(r.list.filter(a => a.prefixes.includes('2.1.1.03.0018')).map(a => a.id)).toEqual(['limpeza-consumo']);
    const semCasa = migrateAreas(v1.filter(a => a.id !== 'contas-casa'), 1).list;
    expect(semCasa.find(a => a.id === 'manutencao')!.prefixes).toContain('2.1.1.03.0019');
  });
});

const V1 = `[{"id":"fundos-entrada","name":"Fundos e repasses","side":"entrada","group":"fundos","prefixes":["1.1.1.02"]},{"id":"mensalidades","name":"Mensalidades","side":"entrada","group":"receita","prefixes":["1.1.1.01.0001"]},{"id":"doacoes-dizimos","name":"Doações e dízimos","side":"entrada","group":"receita","prefixes":["1.1.1.01.0002","1.1.1.01.0003"]},{"id":"outras-associados","name":"Outras de associados","side":"entrada","group":"receita","prefixes":["1.1.1.01.0009"]},{"id":"contrib-alimentacao","name":"Contribuição Alimentação","side":"entrada","group":"receita","prefixes":["1.1.1.01.0006"],"linkedTo":"alimentacao"},{"id":"contrib-festividades","name":"Contribuição Festividades","side":"entrada","group":"receita","prefixes":["1.1.1.01.0005"],"linkedTo":"eventos"},{"id":"contrib-preparo","name":"Contribuição Preparo e Plantio","side":"entrada","group":"receita","prefixes":["1.1.1.01.0004","1.1.1.01.0007"],"linkedTo":"preparo"},{"id":"contrib-obra","name":"Contribuição Obra","side":"entrada","group":"receita","prefixes":["1.1.1.01.0010"],"linkedTo":"investimento"},{"id":"eventos-vendas","name":"Eventos e vendas","side":"entrada","group":"receita","prefixes":["1.1.1.03"]},{"id":"outras-entradas","name":"Outras entradas","side":"entrada","group":"receita","prefixes":[]},{"id":"fundos-saida","name":"Fundos e repasses","side":"saida","group":"fundos","prefixes":["2.1.1.02.0001","2.1.1.02.0002","2.1.1.02.0003","2.1.1.02.0004","2.1.1.02.0005","2.1.1.02.0006","2.1.1.02.0007"]},{"id":"alimentacao","name":"Alimentação","side":"saida","group":"dia-a-dia","recorrente":true,"prefixes":["2.1.1.03.0024","2.1.1.03.0036","2.1.1.05.0003"]},{"id":"contas-casa","name":"Contas da casa","side":"saida","group":"dia-a-dia","recorrente":true,"prefixes":["2.1.1.03.0001","2.1.1.03.0005","2.1.1.03.0012","2.1.1.03.0014"]},{"id":"limpeza-consumo","name":"Limpeza e consumo","side":"saida","group":"dia-a-dia","recorrente":true,"prefixes":["2.1.1.03.0006","2.1.1.03.0007","2.1.1.03.0022","2.1.1.03.0023"]},{"id":"taxas","name":"Taxas e tarifas","side":"saida","group":"dia-a-dia","recorrente":true,"prefixes":["2.1.1.04"]},{"id":"preparo","name":"Preparo e plantio","side":"saida","group":"dia-a-dia","recorrente":true,"prefixes":["2.1.1.03.0026","2.1.1.03.0027"]},{"id":"manutencao","name":"Manutenção","side":"saida","group":"dia-a-dia","recorrente":false,"prefixes":["2.1.1.03.0018","2.1.1.03.0019","2.1.1.03.0020"]},{"id":"eventos","name":"Eventos e festividades","side":"saida","group":"extra","prefixes":["2.1.1.02.0011","2.1.1.03.0029","2.1.1.03.0030"]},{"id":"departamentos","name":"Departamentos","side":"saida","group":"extra","prefixes":["2.1.1.02.0012"]},{"id":"doacoes-saida","name":"Doações e beneficência","side":"saida","group":"extra","prefixes":["2.1.1.02.0008","2.1.1.02.0009"]},{"id":"outras-saidas","name":"Outras despesas","side":"saida","group":"dia-a-dia","recorrente":false,"prefixes":["2.1.1.03"]},{"id":"investimento","name":"Obras e bens","side":"saida","group":"investimento","prefixes":["2.1.1.06","2.1.1.07"]},{"id":"adiantamentos","name":"Adiantamentos","side":"saida","group":"neutro","prefixes":["2.1.1.05"]}]`;
