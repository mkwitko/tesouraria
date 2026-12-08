import { describe, expect, it } from 'vitest';
import { monthHealth } from './health';
import { DEFAULT_AREAS } from './areas';
import { AGRUPADAS, CONTRIB_AGRUPADAS, REPASSES_AGRUPADOS, attentionPoints, buildSnapshot, buildSnapshotV3, defaultShown, looksLikeCompany, mentionsMember, PESSOA_FISICA, type SnapshotInput } from './snapshot';
import { DEFAULT_HEALTH, type BalanceteLine, type Expense, type MonthSummary, type ProjectionPoint, type Receipt } from './types';

const L = (code: string, name: string, kind: 'receita' | 'despesa', cents: number): BalanceteLine => ({ code, name, level: code.split('.').length, kind, cents });
const lines = (k = 1, extra: BalanceteLine[] = []): BalanceteLine[] => [
  L('1.1.1.01', 'Receitas de Associados', 'receita', 300000 * k), L('1.1.1.01.0001', 'Mensalidades', 'receita', 300000 * k),
  L('1.1.1.02', 'Receitas de Contribuições', 'receita', 60000), L('1.1.1.02.0001', 'Fundo Participação', 'receita', 60000),
  L('2.1.1.02', 'Despesas com Contribuições', 'despesa', 50000), L('2.1.1.02.0001', 'Fundo Participação', 'despesa', 50000),
  L('2.1.1.03', 'Despesas Administrativas', 'despesa', 100000 * k), L('2.1.1.03.0024', 'Alimentação', 'despesa', 60000 * k), L('2.1.1.03.0001', 'Energia Elétrica', 'despesa', 40000 * k),
  ...extra,
];
const mk = (m: string, ls: BalanceteLine[], over: Partial<MonthSummary['balancete']> = {}): MonthSummary => {
  const rec = ls.filter(l => l.kind === 'receita' && l.level === 4).reduce((s, l) => s + l.cents, 0), desp = ls.filter(l => l.kind === 'despesa' && l.level === 4).reduce((s, l) => s + l.cents, 0);
  return {
    month: m,
    balancete: { month: m, openingCents: 400000, lines: ls, totalReceitasCents: rec, totalDespesasCents: desp, resultCents: rec - desp, accounts: [{ name: 'Conta Corrente', cents: 470000 }, { name: 'Carteira', cents: 30000 }], totalAccountsCents: 500000, ...over },
    receitasByCashbox: { nucleo: rec }, despesasByCashbox: { nucleo: desp }, receiptCount: 9, memberTotals: { 'maria-da-silva': 5000, 'joao-souza': 7000 },
    check: { xlsxReceitasCents: 0, xlsxDespesasCents: 0, receitasMatch: true, despesasMatch: true }, importedAt: '', sourceHashes: {},
  };
};
const ex = (number: string, category: string, supplier: string, cents: number, notes = ''): Expense => ({ number, date: '2026-10-05', month: '2026-10', category, docType: 'NF', docNumber: '1', supplier, cents, notes });
const pt: ProjectionPoint[] = [{ month: '2026-11', receitaCents: 1, despesaCents: 1, saldoCents: 500000 }];
const months = [mk('2025-10', lines(0.5)), mk('2026-08', lines()), mk('2026-09', lines()), mk('2026-10', lines())];
const input = (o: Partial<SnapshotInput> = {}): SnapshotInput => ({
  month: '2026-10', months, settings: DEFAULT_HEALTH, projection: { conservador: pt, base: pt, otimista: pt },
  expenses: [ex('D1', 'Alimentação', 'Mercado Bom Preço Ltda', 60000, 'obs interna'), ex('D2', 'Energia Elétrica', 'Distribuidora de Energia SA', 40000)],
  contributors: 12, prevContributors: 12, dues: null, now: 'now', ...o,
});
const choices = { notes: 'Próximos passos', lineNotes: {}, shown: [] as string[], attention: [] as string[] };
const build = (o: Partial<SnapshotInput> = {}, c: Partial<typeof choices> = {}) => buildSnapshot(input(o), { ...choices, ...c });

describe('buildSnapshot v2', () => {
  it('é versão 2 e traz o resumo do mês e do anterior como no demonstrativo', () => {
    const s = build();
    expect(s.version).toBe(2);
    expect(s.resumo.cur).toEqual({ month: '2026-10', openingCents: 400000, receitaCents: 360000, despesaCents: 150000, resultCents: 210000, accounts: [{ name: 'Conta Corrente', cents: 470000 }, { name: 'Carteira', cents: 30000 }], totalAccountsCents: 500000 });
    expect(s.resumo.prev?.month).toBe('2026-09');
  });
  it('tabelas próprias sem repasses, com anterior, mesmo mês do ano anterior e tendência', () => {
    const s = build();
    expect(s.receitas.map(l => l.code)).toEqual(['1.1.1.01', AGRUPADAS]); // sem recibos: contribuições suprimidas e agrupadas
    expect(s.despesas.map(l => l.code)).toEqual(['2.1.1.03', '2.1.1.03.0001', '2.1.1.03.0024']);
    const ali = s.despesas.find(l => l.code === '2.1.1.03.0024')!;
    expect(ali).toMatchObject({ cents: 60000, prevCents: 60000, yoyCents: 30000 });
    expect(s.trendMonths).toEqual(['2025-10', '2026-08', '2026-09', '2026-10']);
    expect(ali.trend).toEqual([30000, 60000, 60000, 60000]);
  });
  it('sem mês anterior ou do ano anterior: null', () => {
    const s = build({ months: [mk('2026-10', lines())] });
    expect(s.despesas[0].prevCents).toBeNull();
    expect(s.despesas[0].yoyCents).toBeNull();
    expect(s.resumo.prev).toBeUndefined();
    expect(s.compare.prev).toBeUndefined();
  });
  it('repasses em pares lado a lado', () => {
    expect(build().repasses).toEqual([{ name: REPASSES_AGRUPADOS, receitaCents: null, despesaCents: null }]); // sem recibos: suprimido
  });
  it('comparações próprias: mês, anterior e mesmo mês do ano anterior', () => {
    const s = build();
    const h = monthHealth(months[3], months, DEFAULT_HEALTH);
    expect(s.compare.cur).toEqual({ month: '2026-10', ownReceitaCents: null, ownDespesaCents: h.ownDespesaCents, surplusCents: null, accountsCents: 500000 }); // M6: sem recibos
    expect(s.compare.prev?.month).toBe('2026-09');
    expect(s.compare.yoy?.month).toBe('2025-10');
  });
  it('observações por linha congeladas (aparadas, só das linhas da tabela)', () => {
    const s = build({}, { lineNotes: { '2.1.1.03.0024': '  Cesta básica  ', '9.9': 'x', '2.1.1.03.0001': ' ' } });
    expect(s.despesas.find(l => l.code === '2.1.1.03.0024')!.note).toBe('Cesta básica');
    expect('note' in s.despesas.find(l => l.code === '2.1.1.03.0001')!).toBe(false); // Firestore recusa undefined
  });
  it('despesas do drill-down: empresa liberada com data e valor; o resto só somado por conta, sem data', () => {
    const extra = ex('D3', 'Energia Elétrica', 'José Eletricista', 5000);
    const s = build({ expenses: [...input().expenses, extra] }, { shown: ['D1'] });
    expect(s.expenses).toEqual([
      { code: '2.1.1.03.0024', date: '2026-10-05', supplier: 'Mercado Bom Preço Ltda', cents: 60000 },
      { code: '2.1.1.03.0001', date: '', supplier: PESSOA_FISICA, cents: 45000 },
    ]);
    expect(JSON.stringify(s)).not.toContain('Eletricista');
  });
  it('pontos de atenção editados entram aparados', () => {
    expect(build({}, { attention: [' a ', '', 'b'] }).attention).toEqual(['a', 'b']);
  });
});

describe('privacidade do snapshot v2', () => {
  const adv = [L('2.1.1.05', 'Adiantamentos', 'despesa', 70000), L('2.1.1.05.0009', 'Adiantamento Zeferino Pessoa', 'despesa', 70000)];
  const dirty = () => {
    const ms = [mk('2026-09', lines()), mk('2026-10', lines(1, adv))].map(m => ({ ...m, payer: 'Fulano Pagador', beneficiary: 'Beltrano' }));
    return buildSnapshot(input({ months: ms, expenses: [ex('D1', 'Alimentação', 'Mercado Ltda', 60000, 'nota Sicrano'), ex('D9', 'Adiantamento Zeferino Pessoa', 'Zeferino Pessoa', 70000)] }), choices);
  };
  it('nenhum nome ou id de sócio, pagador, beneficiário, nota interna ou adiantamento em lugar nenhum', () => {
    const json = JSON.stringify(dirty());
    for (const s of ['maria', 'joao', 'memberTotals', 'memberSlug', 'payer', 'Fulano', 'beneficiary', 'Beltrano', 'Zeferino', 'Sicrano', 'notes":"nota', 'number', 'D9', 'docNumber'])
      expect(json).not.toContain(s);
  });
  it('adiantamentos: só a linha de nível 4, fornecedor sempre "Pessoa física"', () => {
    const s = dirty();
    expect(s.despesas.filter(l => l.code.startsWith('2.1.1.05')).map(l => l.code)).toEqual(['2.1.1.05']);
    expect(s.expenses.find(e => e.code === '2.1.1.05')).toEqual({ code: '2.1.1.05', date: '', supplier: PESSOA_FISICA, cents: 70000 });
  });
  it('contagens < 5 suprimidas', () => {
    expect(build({ contributors: 4 }).contributorsCount).toBeNull();
    expect(build({ contributors: 12 }).contributorsCount).toBe(12);
  });
  it('mensalidades: suprime com 1 a 4 devedores, sem a contagem', () => {
    const d = (n: number) => ({ month: '2026-10', expectedCents: 100000, paidCents: 95000, openCents: 5000, membersWithOpen: n, chargedCount: 50 });
    expect(build({ dues: d(3) }).dues).toBeUndefined();
    expect(build({ dues: d(7) }).dues).toEqual({ month: '2026-10', rate: 95, openCents: 5000 });
    expect(JSON.stringify(build({ dues: d(7) }))).not.toContain('membersWithOpen');
  });
  it('recusa gerar com nome de sócio em observação, ponto de atenção, próximos passos ou fornecedor visível', () => {
    expect(() => build({}, { lineNotes: { '2.1.1.03.0024': 'Compra da Maria da Silva' } })).toThrow(/nome de sócio/);
    expect(() => build({}, { attention: ['joão souza pagou'] })).toThrow(/nome de sócio/);
    expect(() => build({}, { notes: 'Falar com Maria Silva' })).toThrow(/nome de sócio/);
    expect(() => build({ expenses: [ex('D1', 'Alimentação', 'JOAO SOUZA', 100)] }, { shown: ['D1'] })).toThrow(/nome de sócio/);
    expect(build({ expenses: [ex('D1', 'Alimentação', 'JOAO SOUZA', 100)] }).expenses[0].supplier).toBe(PESSOA_FISICA);
  });
});

describe('fornecedores visíveis por padrão e nomes de sócios', () => {
  const slugs = new Set(['maria-da-silva', 'joao-souza']);
  it('só empresa ou fornecedor liberado; pessoa física (sócia ou não) e adiantamento ficam ocultos', () => {
    const m = mk('2026-10', lines(1, [L('2.1.1.05', 'Adiantamentos', 'despesa', 1), L('2.1.1.05.0009', 'Adiantamento X', 'despesa', 1)]));
    const es = [ex('A', 'Adiantamento X', 'Posto Central Ltda', 1), ex('B', 'Alimentação', 'Maria Silva', 1), ex('C', 'Alimentação', 'Mercado Ltda', 1),
      ex('D', 'Alimentação', 'José Pereira', 1), ex('E', 'Alimentação', 'Padaria Pão Quente', 1), ex('F', 'Energia Elétrica', 'Dona Benta Doces', 1)];
    const inp = input({ months: [m], expenses: es, publicSuppliers: ['dona benta doces'] });
    expect(defaultShown(inp)).toEqual(['C', 'E', 'F']);
  });
  it('reconhece empresa', () => {
    for (const n of ['ACME LTDA', 'Fulano ME', 'Distribuidora X S/A', 'X S.A.', 'Supermercado Bom', '12.345.678/0001-90', 'Padaria Sá Ltda', 'Joana Bolos MEI']) expect(looksLikeCompany(n)).toBe(true);
    for (const n of ['José Pereira', 'Ana Maria Costa', 'Maria de Sá', 'João Sá', 'Me Ajuda Silva']) expect(looksLikeCompany(n)).toBe(false);
  });
  it('acha nome completo, primeiro + último, iniciais + sobrenome e ordem invertida', () => {
    expect(mentionsMember('Cesta básica DEBEN', slugs)).toBe(false);
    expect(mentionsMember('Maria', slugs)).toBe(false);
    expect(mentionsMember('reembolso MARIA DA SILVA.', slugs)).toBe(true);
    expect(mentionsMember('João Souza', slugs)).toBe(true);
    expect(mentionsMember('pago a M. Silva', slugs)).toBe(true);
    expect(mentionsMember('M A SILVA', slugs)).toBe(true);
    expect(mentionsMember('SILVA, Maria', slugs)).toBe(true);
    expect(mentionsMember('Souza J.', slugs)).toBe(true);
    expect(mentionsMember('Silva Materiais', slugs)).toBe(false);
  });
});

describe('contribuições e repasses com menos de 5 contribuintes (C1, C2, M6)', () => {
  // contribuições 1.1.1.01: Mensalidades, Doações, Outras; vendas 1.1.1.03: Bazar; repasses 1.1.1.02/2.1.1.02: fundos 0001 e 0002
  const rl = (k: { doa: number; out: number }) => [
    L('1.1.1.01', 'Receitas de Associados', 'receita', 80000 + k.doa + k.out), L('1.1.1.01.0001', 'Mensalidades', 'receita', 80000), L('1.1.1.01.0002', 'Doações', 'receita', k.doa), L('1.1.1.01.0009', 'Outras Receitas de Associados', 'receita', k.out),
    L('1.1.1.02', 'Receitas de Contribuições', 'receita', 13000), L('1.1.1.02.0001', 'Fundo Saúde', 'receita', 5000), L('1.1.1.02.0002', 'Fundo Regional', 'receita', 8000),
    L('2.1.1.02', 'Despesas com Contribuições', 'despesa', 12000), L('2.1.1.02.0001', 'Fundo Saúde', 'despesa', 4000), L('2.1.1.02.0002', 'Fundo Regional', 'despesa', 8000),
    L('1.1.1.03', 'Receitas Administrativas', 'receita', 6000), L('1.1.1.03.0001', 'Bazar', 'receita', 6000),
    L('2.1.1.03', 'Despesas Administrativas', 'despesa', 1000), L('2.1.1.03.0001', 'Energia Elétrica', 'despesa', 1000),
  ];
  const rc = (month: string, slug: string, category: string, cents: number): Receipt => ({ number: `${month}-${slug}-${category}`, date: `${month}-02`, month, payer: slug, totalCents: cents, memberSlugs: [slug], items: [{ beneficiary: slug, memberSlug: slug, description: '', category, complement: '', cents }] });
  const people = (n: number, p = 's') => Array.from({ length: n }, (_, i) => `${p}${i}`);
  const recs = (month: string, o: { doa?: string[]; out?: string[]; saude?: string[]; regional?: string[] } = {}) => [
    ...people(8).map(p => rc(month, p, 'Mensalidades', 10000)), ...(o.doa ?? people(5, 'd')).map(p => rc(month, p, 'Doações', 1)), ...(o.out ?? people(5, 'o')).map(p => rc(month, p, 'Outras Receitas de Associados', 1)),
    ...(o.saude ?? people(5, 'h')).map(p => rc(month, p, 'Fundo Saúde', 1)), ...(o.regional ?? people(6, 'r')).map(p => rc(month, p, 'Fundo Regional', 1)), rc(month, 'b0', 'Bazar', 6000),
  ];
  const ms = [mk('2026-09', rl({ doa: 40000, out: 3000 })), mk('2026-10', rl({ doa: 40000, out: 3000 }))];
  const snap = (byMonth: Record<string, Receipt[]>, aliases = {}) => buildSnapshot(input({ months: ms, receiptsByMonth: byMonth, aliases, expenses: [] }), choices);
  const line = (s: ReturnType<typeof snap>, c: string) => s.receitas.find(l => l.code === c);

  const v3 = (byMonth: Record<string, Receipt[]>, o: Partial<SnapshotInput> = {}) => buildSnapshotV3(input({ months: ms, receiptsByMonth: byMonth, expenses: [], areas: DEFAULT_AREAS, ...o }), choices);
  it('v3: entradas e saídas por área, fundos dos dois lados, onde estamos', () => {
    const s = v3({ '2026-10': recs('2026-10') });
    expect(s.version).toBe(3);
    expect(s.fluxo.entradas).toEqual([{ name: 'Mensalidades', cents: 80000 }, { name: 'Doações', cents: 40000 }, { name: 'Eventos e vendas', cents: 6000 }, { name: 'Outras de associados', cents: 3000 }]);
    expect(s.fluxo.saidas).toEqual([{ name: 'Contas da casa', cents: 1000 }]);
    expect(s.fluxo).toMatchObject({ fundosEntradaCents: 13000, fundosSaidaCents: 12000 });
    expect(s.onde.saldoCents).toBe(500000);
    expect(s.onde.livreCents).toBe(s.onde.saldoCents - s.onde.reservaCents);
  });
  it('v3: natureza: até 12 meses com as 4 chaves nos dois lados, frase da meta e sem nome de sócio', () => {
    const s = v3({ '2026-10': recs('2026-10') });
    expect(s.natureza!.months.length).toBeLessThanOrEqual(12);
    expect(s.natureza!.months.at(-1)!.month).toBe('2026-10');
    for (const m of s.natureza!.months) { expect(Object.keys(m).sort()).toEqual(['month', 'saidas']); expect(Object.keys(m.saidas).sort()).toEqual(['fixo', 'imprevisto', 'planejado', 'recorrente']); }
    expect(s.natureza!.sentence).toContain('Sobra normal média');
    expect(s.natureza!.sentence).toContain('meta');
    const json = JSON.stringify(s.natureza);
    for (const slug of ['maria-da-silva', 'joao-souza', 'Maria', 'João']) expect(json).not.toContain(slug);
  });
  it('v3: natureza não carrega entradas: doação de um único doador não aparece', () => {
    const solo = [mk('2026-10', lines(1, [L('1.1.1.01.0002', 'Doações', 'receita', 123457)]))];
    const s = v3({}, { months: solo });
    expect(JSON.stringify(s.natureza)).not.toContain('123457');
    expect(JSON.stringify(s.natureza)).not.toContain('entradas');
  });
  it('v3: área de contribuição com < 5 contribuintes vai para a agrupada com o menor visível (contra subtração)', () => {
    const s = v3({ '2026-10': recs('2026-10', { doa: ['x1'] }) });
    expect(s.fluxo.entradas).toEqual([{ name: 'Mensalidades', cents: 80000 }, { name: 'Eventos e vendas', cents: 6000 }, { name: CONTRIB_AGRUPADAS, cents: 43000 }]);
  });
  it('v3: mês sem recibos: contribuições e fundos suprimidos; vendas e saídas aparecem', () => {
    const s = v3({});
    expect(s.fluxo.entradas).toEqual([{ name: 'Eventos e vendas', cents: 6000 }, { name: CONTRIB_AGRUPADAS, cents: null }]);
    expect(s.fluxo).toMatchObject({ fundosEntradaCents: null, fundosSaidaCents: null });
    expect(s.fluxo.saidas).toEqual([{ name: 'Contas da casa', cents: 1000 }]);
  });
  it('v3: orçamento × realizado do mês, meses fortes e fracos e futuro', () => {
    const fut = { points: [{ month: '2026-11', saldoCents: 1, reservaCents: 1 }], sentence: 'Frase.' };
    const s = v3({ '2026-10': recs('2026-10') }, { budgetMonths: { 'contas-casa': Array(12).fill(800) }, future: fut });
    expect(s.orcamento).toEqual([{ name: 'Contas da casa', orcadoCents: 800, realizadoCents: 1000 }]);
    expect(s.sazonal).toHaveLength(2);
    expect(s.futuro).toEqual(fut);
    expect(v3({}).orcamento).toEqual([{ name: 'Contas da casa', orcadoCents: null, realizadoCents: 1000 }]);
  });
  it('conta de contribuição com 1 contribuinte sai da tabela e entra na agrupada; vendas aparecem normalmente', () => {
    const s = snap({ '2026-10': recs('2026-10', { doa: ['x1'], out: people(4, 'o') }), '2026-09': recs('2026-09') });
    expect(line(s, '1.1.1.01.0002')).toBeUndefined();
    expect(line(s, AGRUPADAS)).toMatchObject({ cents: 43000, prevCents: 0 }); // Doações (1) + Outras (4) = 5 pessoas
    expect(line(s, '1.1.1.01')).toMatchObject({ cents: 123000 }); // o grupo aparece: a agrupada tem ≥ 5
    expect(line(s, '1.1.1.03.0001')).toMatchObject({ cents: 6000 }); // Bazar: 1 comprador, mas é venda
  });
  it('ataque por subtração: agrupada com < 5 puxa o menor visível; pai − visíveis = agrupada (≥ 5 pessoas)', () => {
    const s = snap({ '2026-10': recs('2026-10', { doa: ['x1'] }) });
    expect(line(s, '1.1.1.01.0009')).toBeUndefined(); // Outras (menor visível) foi junto
    const agg = line(s, AGRUPADAS)!.cents!;
    expect(agg).toBe(43000);
    const parent = line(s, '1.1.1.01')!.cents!, visible = s.receitas.filter(l => l.code.startsWith('1.1.1.01.0')).reduce((t, l) => t + l.cents!, 0);
    expect(parent - visible).toBe(agg);
  });
  it('aliases contam como uma pessoa', () => {
    const s = snap({ '2026-10': recs('2026-10', { doa: people(5, 'd') }) }, { d1: 'd0', d2: 'd0' });
    expect(line(s, '1.1.1.01.0002')).toBeUndefined();
  });
  it('mês sem recibos: contribuições daquele mês suprimidas; vendas não', () => {
    const s = snap({ '2026-10': recs('2026-10') });
    expect(line(s, '1.1.1.01.0002')).toMatchObject({ cents: 40000, prevCents: null });
    expect(line(s, '1.1.1.03.0001')!.prevCents).toBe(6000);
    expect(s.compare.prev?.ownReceitaCents).toBeNull(); // M6
    expect(s.compare.cur.ownReceitaCents).not.toBeNull();
  });
  it('repasse com 1 contribuinte: entrada e saída somem e vão para "Outros repasses (agrupados)" com o menor visível', () => {
    const s = snap({ '2026-10': recs('2026-10', { saude: ['x1'] }) });
    expect(s.repasses).toEqual([{ name: REPASSES_AGRUPADOS, receitaCents: 13000, despesaCents: 12000 }]);
    expect(JSON.stringify(s)).not.toContain('Fundo Saúde');
    const a = attentionPoints(input({ months: ms, receiptsByMonth: { '2026-10': recs('2026-10', { saude: ['x1'] }) } }));
    expect(a).toContain('Repasse agrupado com diferença entre entrada e saída.');
    expect(a.join(' ')).not.toMatch(/Saúde|50,00|40,00/);
  });
  it('repasse de meses anteriores (entrou 0, saiu R$ 50): agrupado, sem valor em lugar nenhum (I3)', () => {
    const fwd = rl({ doa: 40000, out: 3000 }).map(l => (l.code === '1.1.1.02.0001' ? { ...l, cents: 0 } : l.code === '2.1.1.02.0001' ? { ...l, cents: 5000 } : l.code === '1.1.1.02' ? { ...l, cents: 8000 } : l.code === '2.1.1.02' ? { ...l, cents: 13000 } : l));
    const inp = input({ months: [mk('2026-10', fwd)], receiptsByMonth: { '2026-10': recs('2026-10', { saude: [] }) }, expenses: [] });
    const s = buildSnapshot(inp, choices);
    expect(s.repasses).toEqual([{ name: REPASSES_AGRUPADOS, receitaCents: 8000, despesaCents: 13000 }]); // com o Fundo Regional (≥ 5)
    const text = JSON.stringify({ r: s.repasses, a: attentionPoints(inp) });
    expect(text).not.toMatch(/Saúde|50,00|"5000"|:5000\b/);
    expect(attentionPoints(inp)).toContain('Repasse de meses anteriores entre os repasses agrupados.');
  });
  it('fundo sozinho, saindo mais do que entrou: agrupado nulo, sem valores', () => {
    const one = [L('2.1.1.02', 'Despesas com Contribuições', 'despesa', 5000), L('2.1.1.02.0003', 'Fundo Ambiental', 'despesa', 5000), L('2.1.1.03', 'Despesas Administrativas', 'despesa', 1000), L('2.1.1.03.0001', 'Energia Elétrica', 'despesa', 1000)];
    const inp = input({ months: [mk('2026-10', one)], receiptsByMonth: { '2026-10': recs('2026-10') }, expenses: [] });
    expect(buildSnapshot(inp, choices).repasses).toEqual([{ name: REPASSES_AGRUPADOS, receitaCents: null, despesaCents: null }]);
    expect(attentionPoints(inp).join(' ')).not.toMatch(/R\$|Ambiental/);
  });
  it('repasses com ≥ 5 contribuintes aparecem por fundo', () => {
    expect(snap({ '2026-10': recs('2026-10') }).repasses).toEqual([
      { name: 'Fundo Saúde', receitaCents: 5000, despesaCents: 4000 }, { name: 'Fundo Regional', receitaCents: 8000, despesaCents: 8000 },
    ]);
  });
  it('mês com menos de 5 contribuintes no total: receita própria e superávit nulos nas comparações e na série (M6)', () => {
    const s = snap({ '2026-10': [rc('2026-10', 'a', 'Mensalidades', 1)] });
    expect(s.compare.cur).toMatchObject({ ownReceitaCents: null, surplusCents: null });
    expect(s.series.at(-1)!.ownReceitaCents).toBeNull();
  });
});

describe('attentionPoints', () => {
  it('sem nada fora do normal: lista vazia', () => {
    const ok = months.map(m => ({ ...m, balancete: { ...m.balancete, lines: m.balancete.lines.map(l => l.code.startsWith('2.1.1.02') ? { ...l, cents: 60000 } : l) } }));
    expect(attentionPoints(input({ months: ok, settings: { ...DEFAULT_HEALTH, reserveMonths: 1 } }))).toEqual([]);
  });
  it('reserva abaixo da meta, despesa > 2× a média, queda de contribuintes, mês prévio e repasse com saldo', () => {
    const spike = lines(1).map(l => (l.code === '2.1.1.03.0024' ? { ...l, cents: 130000 } : l));
    const ms = [mk('2026-07', lines()), mk('2026-08', lines()), mk('2026-09', lines()), mk('2026-10', spike, { preliminary: true, totalAccountsCents: 100000 })];
    const a = attentionPoints(input({ months: ms, contributors: 40, prevContributors: 50 }));
    expect(a).toEqual([
      'Mês prévio: o balancete ainda pode mudar no fechamento.',
      'Reserva de 0,9 mês de gasto do dia a dia, abaixo da meta de 3 meses.',
      'Alimentação: R$ 1.300,00, mais que o dobro da média dos meses anteriores (R$ 600,00).',
      'Contribuintes no mês caíram de 50 para 40 (−20%).',
      'Repasse agrupado com diferença entre entrada e saída.',
    ]);
  });
  it('mês prévio fica fora da média e é marcado nas comparações', () => {
    const big = lines(1).map(l => (l.code === '2.1.1.03.0024' ? { ...l, cents: 900000 } : l));
    const spike = lines(1).map(l => (l.code === '2.1.1.03.0024' ? { ...l, cents: 130000 } : l));
    const ms = [mk('2026-06', lines()), mk('2026-07', lines()), mk('2026-08', lines()), mk('2026-09', big, { preliminary: true }), mk('2026-10', spike)];
    expect(attentionPoints(input({ months: ms })).some(p => p.startsWith('Alimentação'))).toBe(true);
    const s = buildSnapshot(input({ months: ms }), choices);
    expect(s.resumo.prev?.preliminary).toBe(true);
    expect(s.compare.prev?.preliminary).toBe(true);
    expect('preliminary' in s.resumo.cur).toBe(false);
  });
  it('queda de contribuintes só com as duas contagens ≥ 5', () => {
    expect(attentionPoints(input({ contributors: 3, prevContributors: 10 })).some(p => p.startsWith('Contribuintes'))).toBe(false);
  });
});

describe('doações (saída) na apresentação', () => {
  it('nunca aparecem lançamento a lançamento: só o total da conta, sem nome, data ou valor individual', () => {
    const ms = [mk('2026-09', lines()), mk('2026-10', lines(1, [L('2.1.1.02.0008', 'Doações', 'despesa', 30000)]))];
    const s = build({ months: ms, expenses: [ex('D7', 'Doações', 'Padaria Exemplo Ltda', 20000), ex('D8', 'Doações', 'Padaria Exemplo Ltda', 10000)] }, { shown: ['D7', 'D8'] });
    expect(s.expenses.filter(e => e.code === '2.1.1.02.0008')).toEqual([{ code: '2.1.1.02.0008', date: '', supplier: PESSOA_FISICA, cents: 30000 }]);
  });
});
