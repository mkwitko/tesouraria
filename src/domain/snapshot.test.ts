import { describe, expect, it } from 'vitest';
import { monthHealth } from './health';
import { attentionPoints, buildSnapshot, mentionsMember, suggestHidden, type SnapshotInput } from './snapshot';
import { DEFAULT_HEALTH, type BalanceteLine, type Expense, type MonthSummary, type ProjectionPoint } from './types';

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
const choices = { notes: 'Próximos passos', lineNotes: {}, hidden: [] as string[], attention: [] as string[] };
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
    expect(s.receitas.map(l => l.code)).toEqual(['1.1.1.01', '1.1.1.01.0001']);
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
    expect(build().repasses).toEqual([{ name: 'Fundo Participação', receitaCents: 60000, despesaCents: 50000 }]);
  });
  it('comparações próprias: mês, anterior e mesmo mês do ano anterior', () => {
    const s = build();
    const h = monthHealth(months[3], months, DEFAULT_HEALTH);
    expect(s.compare.cur).toEqual({ month: '2026-10', ownReceitaCents: h.ownReceitaCents, ownDespesaCents: h.ownDespesaCents, surplusCents: h.surplusCents, accountsCents: 500000 });
    expect(s.compare.prev?.month).toBe('2026-09');
    expect(s.compare.yoy?.month).toBe('2025-10');
  });
  it('observações por linha congeladas (aparadas, só das linhas da tabela)', () => {
    const s = build({}, { lineNotes: { '2.1.1.03.0024': '  Cesta básica  ', '9.9': 'x', '2.1.1.03.0001': ' ' } });
    expect(s.despesas.find(l => l.code === '2.1.1.03.0024')!.note).toBe('Cesta básica');
    expect('note' in s.despesas.find(l => l.code === '2.1.1.03.0001')!).toBe(false); // Firestore recusa undefined
  });
  it('despesas do drill-down: só código, data, fornecedor e valor; ocultos viram "Pessoa física"', () => {
    const s = build({}, { hidden: ['D2'] });
    expect(s.expenses).toEqual([
      { code: '2.1.1.03.0024', date: '2026-10-05', supplier: 'Mercado Bom Preço Ltda', cents: 60000 },
      { code: '2.1.1.03.0001', date: '2026-10-05', supplier: 'Pessoa física', cents: 40000 },
    ]);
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
    expect(s.expenses.find(e => e.code === '2.1.1.05')).toMatchObject({ supplier: 'Pessoa física', cents: 70000 });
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
    expect(() => build({ expenses: [ex('D1', 'Alimentação', 'JOAO SOUZA', 100)] })).toThrow(/nome de sócio/);
    expect(build({ expenses: [ex('D1', 'Alimentação', 'JOAO SOUZA', 100)] }, { hidden: ['D1'] }).expenses[0].supplier).toBe('Pessoa física');
  });
});

describe('suggestHidden e mentionsMember', () => {
  const slugs = new Set(['maria-da-silva', 'joao-souza']);
  it('adiantamentos e fornecedores com nome de sócio ficam ocultos por padrão', () => {
    const m = mk('2026-10', lines(1, [L('2.1.1.05', 'Adiantamentos', 'despesa', 1), L('2.1.1.05.0009', 'Adiantamento X', 'despesa', 1)]));
    const es = [ex('A', 'Adiantamento X', 'Qualquer', 1), ex('B', 'Alimentação', 'Maria Silva', 1), ex('C', 'Alimentação', 'Mercado Ltda', 1)];
    expect(suggestHidden(es, m, DEFAULT_HEALTH, slugs)).toEqual(['A', 'B']);
  });
  it('acha nome completo ou primeiro + último, sem acento e caixa', () => {
    expect(mentionsMember('Cesta básica DEBEN', slugs)).toBe(false);
    expect(mentionsMember('reembolso MARIA DA SILVA.', slugs)).toBe(true);
    expect(mentionsMember('João Souza', slugs)).toBe(true);
    expect(mentionsMember('Maria', slugs)).toBe(false);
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
      'Reserva de 2,5 meses de despesa fixa, abaixo da meta de 3 meses.',
      'Alimentação: R$ 1.300,00, mais que o dobro da média dos meses anteriores (R$ 600,00).',
      'Contribuintes no mês caíram de 50 para 40 (−20%).',
      'Repasse Fundo Participação: entrou R$ 600,00 e saiu R$ 500,00 (diferença de R$ 100,00).',
    ]);
  });
  it('queda de contribuintes só com as duas contagens ≥ 5', () => {
    expect(attentionPoints(input({ contributors: 3, prevContributors: 10 })).some(p => p.startsWith('Contribuintes'))).toBe(false);
  });
});
