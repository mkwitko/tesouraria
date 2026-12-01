import { describe, expect, it } from 'vitest';
import { aging, agingCsv, duesBasis, duesProjection, duesRateBp, memberIndex, movement, overview, regularity, risk, withDuesScenario } from './memberAnalytics';
import type { DuesDoc, DuesItem, ProjectionPoint } from './types';

const di = (month: string, cents: number, paidCents: number): DuesItem => ({ month, charge: 'Mensalidade', origin: 'Mensal', installment: '1/1', cents, paidCents, openCents: cents - paidCents, status: paidCents < cents ? 'Em aberto' : 'Pago' });
const doc = (name: string, ...items: DuesItem[]): DuesDoc => ({ name, items, updatedAt: '' });
const mt = (month: string, memberTotals: Record<string, number>) => ({ month, memberTotals });

describe('memberIndex', () => {
  it('soma recibos e mensalidades no slug canônico (aliases), mês a mês', () => {
    const ix = memberIndex([mt('2026-01', { ana: 100, 'ana-2': 50, bia: 0 })], { ana: doc('Ana', di('2026-01', 150, 100)), 'ana-2': doc('Ana 2', di('2026-01', 10, 0)) }, { 'ana-2': 'ana' });
    expect(ix.receipts.get('ana')?.get('2026-01')).toBe(150);
    expect(ix.receipts.has('ana-2')).toBe(false);
    expect(ix.dues.get('ana')?.get('2026-01')).toEqual({ cents: 160, paidCents: 100, openCents: 60 });
    expect(ix.names.get('ana')).toBe('Ana');
  });
});

describe('overview', () => {
  const ix = memberIndex(
    [mt('2026-01', { ana: 15000, bia: 15000 }), mt('2026-02', { ana: 15000 }), mt('2026-03', { ana: 20000, caio: 10000 })],
    { ana: doc('Ana', di('2026-02', 15000, 15000)), bia: doc('Bia', di('2026-02', 15000, 0), di('2026-03', 15000, 0)) },
    {},
  );
  const s = overview(ix, 3);
  it('janela contínua terminando no último mês com dado', () => expect(s.map(p => p.month)).toEqual(['2026-01', '2026-02', '2026-03']));
  it('pagantes, ativos (recibo em 12 meses ou cobrado no mês), ticket médio inteiro', () => {
    expect(s[2]).toMatchObject({ payers: 2, active: 3, receiptsCents: 30000, ticketCents: 15000 });
    expect(s[1]).toMatchObject({ payers: 1, active: 2, ticketCents: 15000 });
  });
  it('adimplência e inadimplência do mês vêm das mensalidades; sem cobrança é nulo', () => {
    expect(s[0]).toMatchObject({ rateBp: null, openCents: null });
    expect(s[1]).toMatchObject({ rateBp: 5000, openCents: 15000, expectedCents: 30000 });
    expect(s[2]).toMatchObject({ rateBp: 0, openCents: 15000 });
  });
});

describe('aging', () => {
  const months = ['01', '02', '03', '04', '05', '06', '07', '08'].map(m => `2026-${m}`);
  const open = (n: number) => months.map((m, k) => di(m, 100, k < months.length - n ? 100 : 0));
  const ix = memberIndex([mt('2026-05', { d4: 300 })], {
    d1: doc('D1', ...open(1)), d3: doc('D3', ...open(3)), d4: doc('D4', ...open(4)), d7: doc('D7', ...open(7)), ok: doc('Ok', ...open(0)),
  }, {});
  const a = aging(ix);
  it('faixas 1, 2–3, 4–6, 7+ por meses em aberto; quem está em dia fica de fora', () => {
    expect(a.rows.map(r => [r.slug, r.bucket, r.openMonths, r.openCents])).toEqual([['d7', '7+', 7, 700], ['d4', '4-6', 4, 400], ['d3', '2-3', 3, 300], ['d1', '1', 1, 100]]);
    expect(a.buckets).toEqual([{ bucket: '1', count: 1, cents: 100 }, { bucket: '2-3', count: 1, cents: 300 }, { bucket: '4-6', count: 1, cents: 400 }, { bucket: '7+', count: 1, cents: 700 }]);
  });
  it('último pagamento: o mais recente entre recibo e mensalidade paga', () => {
    expect(a.rows.find(r => r.slug === 'd4')?.lastPaid).toBe('2026-05'); // recibo em mai; mensalidade paga até abr
    expect(a.rows.find(r => r.slug === 'd7')?.lastPaid).toBe('2026-01');
  });
  it('sem nenhum pagamento: nulo', () => {
    const b = aging(memberIndex([], { x: doc('X', di('2026-01', 100, 0)) }, {}));
    expect(b.rows[0].lastPaid).toBeNull();
  });
});

describe('movement', () => {
  const ms = ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08'];
  const ix = memberIndex([
    mt(ms[0], { ana: 1, bia: 1 }), mt(ms[1], { ana: 1, caio: 1 }), mt(ms[2], { ana: 1 }), mt(ms[3], { ana: 1 }),
    mt(ms[4], { ana: 1 }), mt(ms[5], { ana: 1, bia: 1 }), mt(ms[6], { ana: 1 }), mt(ms[7], { ana: 1 }),
  ], {}, {});
  const m = movement(ix);
  const at = (mo: string) => m.series.find(p => p.month === mo)!;
  it('novo = primeiro recibo (o primeiro mês importado não conta)', () => {
    expect(at(ms[0]).newCount).toBe(0);
    expect(at(ms[1]).newCount).toBe(1);
  });
  it('parou = completa 3 meses sem recibo; reativado = volta depois de 3+ meses', () => {
    expect(at('2026-04').stopped).toBe(1); // bia: último em jan, sem fev–abr
    expect(at('2026-05').stopped).toBe(1); // caio: último em fev
    expect(at('2026-06').reactivated).toBe(1); // bia volta
    expect(at('2026-08').stopped).toBe(0);
  });
  it('lista dos parados hoje com o último recibo', () => {
    expect(m.stoppedNow).toEqual([{ slug: 'caio', name: 'caio', lastMonth: '2026-02' }]);
    expect(m.recent.map(r => [r.slug, r.kind, r.month])).toEqual([['bia', 'reativado', '2026-06']]);
  });
});

describe('risk', () => {
  const ms = ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06'];
  const ix = memberIndex(
    ms.map((m, k) => mt(m, { cai: k < 3 ? 300 : 100, sobe: k < 3 ? 100 : 300, so: 100 })),
    { cai: doc('Cai', di('2026-05', 100, 0), di('2026-06', 100, 0)), sobe: doc('Sobe', di('2026-05', 100, 0), di('2026-06', 100, 0)), so: doc('So', di('2026-06', 100, 0)) },
    {},
  );
  it('2+ meses em aberto e recibos dos últimos 3 meses abaixo dos 3 anteriores', () => {
    expect(risk(ix)).toEqual([{ slug: 'cai', name: 'Cai', openMonths: 2, openCents: 200, recentCents: 300, previousCents: 900, trendPct: -67, lastPaid: '2026-06' }]);
  });
});

describe('duesRateBp e projeção', () => {
  const series = ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07'].map((month, k) => ({ month, expectedCents: 1000, paidCents: k === 0 ? 0 : 800 }));
  it('média móvel ponderada dos últimos 6 meses cobrados, em pontos-base', () => {
    expect(duesRateBp(series)).toBe(8000);
    expect(duesRateBp([{ month: '2026-01', expectedCents: 0, paidCents: 0 }])).toBeNull();
  });
  it('base: previsto do último mês cobrado e taxa média; sem cobrança é nulo', () => {
    const ix = memberIndex([], { a: doc('A', di('2026-01', 1000, 1000), di('2026-02', 2000, 1000)) }, {});
    expect(duesBasis(overview(ix, 3))).toEqual({ month: '2026-02', expectedCents: 2000, rateBp: 6667 });
    expect(duesBasis(overview(memberIndex([{ month: '2026-01', memberTotals: { a: 1 } }], {}, {}), 3))).toBeNull();
  });
  it('previsto × taxa, centavos inteiros, horizonte a partir do mês dado', () => {
    expect(duesProjection(3333, 8000, '2026-08', 2)).toEqual([{ month: '2026-08', expectedCents: 3333, receivedCents: 2666 }, { month: '2026-09', expectedCents: 3333, receivedCents: 2666 }]);
  });
  it('cenário de adimplência soma só a diferença contra a taxa atual, acumulada no saldo', () => {
    const base: ProjectionPoint[] = [{ month: '2026-08', receitaCents: 500, despesaCents: 100, saldoCents: 1400 }, { month: '2026-09', receitaCents: 500, despesaCents: 100, saldoCents: 1800 }];
    expect(withDuesScenario(base, 1000, 8000, 9000)).toEqual([{ month: '2026-08', receitaCents: 600, despesaCents: 100, saldoCents: 1500 }, { month: '2026-09', receitaCents: 600, despesaCents: 100, saldoCents: 2000 }]);
    expect(withDuesScenario(base, 1000, 8000, 8000)).toEqual(base);
  });
});

describe('regularity', () => {
  it('com mensalidades: meses cobrados quitados / cobrados', () => {
    expect(regularity([di('2026-01', 100, 100), di('2026-02', 100, 0), di('2026-02', 50, 50), di('2026-03', 100, 100)], {})).toEqual({ pct: 67, paid: 2, of: 3, basis: 'mensalidades' });
  });
  it('sem mensalidades: meses com recibo na janela', () => {
    expect(regularity([], { '2026-01': 100, '2026-02': 0, '2026-03': 5, '2026-04': 0 })).toEqual({ pct: 50, paid: 2, of: 4, basis: 'recibos' });
    expect(regularity([], {})).toEqual({ pct: null, paid: 0, of: 0, basis: 'recibos' });
  });
});

describe('agingCsv', () => {
  it('BOM, ponto e vírgula, decimal com vírgula, aspas e proteção contra fórmula', () => {
    const csv = agingCsv([{ slug: 'x', name: '=Ana "A"; B', bucket: '2-3', openMonths: 2, openCents: 123405, lastPaid: '2026-05' }, { slug: 'y', name: 'Bia', bucket: '1', openMonths: 1, openCents: 7, lastPaid: null }]);
    expect(csv).toBe('\uFEFFNome;Faixa;Meses em aberto;Em aberto (R$);Último pagamento\r\n"\'=Ana ""A""; B";2–3 meses;2;1234,05;2026-05\r\nBia;1 mês;1;0,07;\r\n');
  });
});
