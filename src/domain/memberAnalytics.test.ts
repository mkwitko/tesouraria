import { describe, expect, it } from 'vitest';
import { aging, agingCsv, currentMonth, duesBasis, duesProjection, duesRateBp, memberIndex, movement, overview, refMonth, regularity, risk, withDuesScenario } from './memberAnalytics';
import type { DuesDoc, DuesItem, ProjectionPoint } from './types';

const di = (month: string, cents: number, paidCents: number, installment = '1/1'): DuesItem => ({ month, charge: 'Mensalidade', origin: 'Mensal', installment, cents, paidCents, openCents: cents - paidCents, status: paidCents < cents ? 'Em aberto' : 'Pago' });
const doc = (name: string, ...items: DuesItem[]): DuesDoc => ({ name, items, updatedAt: '' });
const mt = (month: string, memberTotals: Record<string, number> = {}) => ({ month, memberTotals });
const NOW = '2026-12';
const span = (from: number, to: number, y = 2026) => Array.from({ length: to - from + 1 }, (_, k) => `${y}-${String(from + k).padStart(2, '0')}`);

describe('memberIndex e referência', () => {
  it('soma recibos e mensalidades no slug canônico (aliases), mês a mês', () => {
    const ix = memberIndex([mt('2026-01', { ana: 100, 'ana-2': 50, bia: 0 })], { ana: doc('Ana', di('2026-01', 150, 100)), 'ana-2': doc('Ana 2', di('2026-01', 10, 0)) }, { 'ana-2': 'ana' }, [], NOW);
    expect(ix.receipts.get('ana')?.get('2026-01')).toBe(150);
    expect(ix.receipts.has('ana-2')).toBe(false);
    expect(ix.dues.get('ana')?.get('2026-01')).toEqual({ cents: 160, paidCents: 100, openCents: 60 });
    expect(ix.names.get('ana')).toBe('Ana');
  });
  it('referência = último mês importado, nunca depois do mês corrente', () => {
    expect(refMonth(['2026-03', '2026-05'], NOW)).toBe('2026-05');
    expect(refMonth(['2027-02'], NOW)).toBe(NOW);
    expect(refMonth([], NOW)).toBeNull();
  });
  it('parcelamento com parcelas futuras: itens depois da referência ficam fora de aging, risco, CSV e taxas', () => {
    const plan = Array.from({ length: 10 }, (_, k) => di(`2026-${String(k + 3).padStart(2, '0')}`.replace('2026-13', '2027-01').replace('2026-14', '2027-02'), 100, k < 4 ? 100 : 0, `${k + 1}/10`));
    const ix = memberIndex(span(1, 8).map(m => mt(m, { p: 100 })), { p: doc('Parcelado', ...plan) }, {}, [], NOW);
    expect(ix.ref).toBe('2026-08');
    expect(ix.futureItems).toBe(4); // set/26 a fev/27
    expect(aging(ix).rows).toEqual([{ slug: 'p', name: 'Parcelado', bucket: '2-3', since: '2026-07', openMonths: 2, openCents: 200, lastPaid: '2026-08' }]);
    expect(agingCsv(aging(ix).rows)).toContain('Parcelado;2026-07;2–3 meses;2;2,00;2026-08');
    expect(duesRateBp(overview(ix, 8).filter(p => p.rateBp !== null))).toBe(6667); // mar–ago: 4 de 6 pagos
  });
});

describe('mês corrente e mês em andamento', () => {
  it('mês corrente no fuso local, não UTC', () => {
    expect(currentMonth(new Date(2026, 10, 30, 23, 30))).toBe('2026-11');
    expect(currentMonth(new Date(2026, 11, 1, 0, 10))).toBe('2026-12');
  });
  it('mensalidade do mês em andamento não é atraso (aging, CSV, em aberto) nem entra na taxa', () => {
    const now = '2026-11';
    const ix = memberIndex([mt('2026-10'), mt(now)], { a: doc('A', di('2026-10', 100, 100), di(now, 100, 0)), b: doc('B', di('2026-10', 100, 0), di(now, 100, 0)) }, {}, [], now);
    expect(ix.ref).toBe(now);
    expect(ix.futureItems).toBe(2);
    const a = aging(ix);
    expect(a.rows.map(r => [r.slug, r.bucket, r.since, r.openMonths, r.openCents])).toEqual([['b', '1', '2026-10', 1, 100]]); // out/26 é o último mês fechado
    expect(agingCsv(a.rows)).not.toContain('A;');
    expect(overview(ix, 2).map(p => [p.month, p.openCents, p.rateBp])).toEqual([['2026-10', 100, 5000], [now, null, null]]);
  });
});

describe('overview', () => {
  const ix = memberIndex(
    [mt('2026-01', { ana: 15000, bia: 15000 }), mt('2026-02', { ana: 15000 }), mt('2026-03', { ana: 20000, caio: 10000 })],
    { ana: doc('Ana', di('2026-02', 15000, 15000)), bia: doc('Bia', di('2026-02', 15000, 0), di('2026-03', 15000, 0)) },
    {}, [], NOW,
  );
  const s = overview(ix, 3);
  it('janela contínua terminando na referência', () => expect(s.map(p => p.month)).toEqual(['2026-01', '2026-02', '2026-03']));
  it('pagantes, ativos (recibo em 12 meses ou cobrado no mês), ticket médio inteiro', () => {
    expect(s[2]).toMatchObject({ payers: 2, active: 3, receiptsCents: 30000, ticketCents: 15000 });
    expect(s[1]).toMatchObject({ payers: 1, active: 2, ticketCents: 15000 });
  });
  it('adimplência e inadimplência do mês vêm das mensalidades; sem cobrança é nulo', () => {
    expect(s[0]).toMatchObject({ rateBp: null, openCents: null });
    expect(s[1]).toMatchObject({ rateBp: 5000, openCents: 15000, expectedCents: 30000 });
    expect(s[2]).toMatchObject({ rateBp: 0, openCents: 15000 });
  });
  it('mês não importado é lacuna (nulo), não zero', () => {
    const g = overview(memberIndex([mt('2026-01', { a: 1 }), mt('2026-03', { a: 1 })], {}, {}, [], NOW), 3);
    expect(g[1]).toMatchObject({ month: '2026-02', imported: false, payers: null, active: null, receiptsCents: null, ticketCents: null });
    expect(g[2]).toMatchObject({ imported: true, payers: 1, active: 1 });
  });
  it('mês em andamento fica fora da adimplência', () => {
    const o = overview(memberIndex([mt('2026-11'), mt(NOW)], { a: doc('A', di('2026-11', 100, 100), di(NOW, 100, 0)) }, {}, [], NOW), 2);
    expect(o.map(p => p.rateBp)).toEqual([10000, null]);
    expect(duesBasis(o)).toEqual({ month: '2026-11', expectedCents: 100, rateBp: 10000 });
  });
});

describe('aging', () => {
  const months = span(1, 8);
  const open = (n: number) => months.map((m, k) => di(m, 100, k < months.length - n ? 100 : 0));
  const ix = memberIndex(months.map(m => mt(m, m === '2026-05' ? { d4: 300 } : {})), {
    d1: doc('D1', ...open(1)), d3: doc('D3', ...open(3)), d4: doc('D4', ...open(4)), d7: doc('D7', ...open(7)), ok: doc('Ok', ...open(0)),
    // paga em dia há meses, mas deve jan: atraso desde jan (8 meses), 1 mês em aberto
    old: doc('Antigo', ...months.map((m, k) => di(m, 100, k === 0 ? 0 : 100))),
  }, {}, [], NOW);
  const a = aging(ix);
  it('faixas pelo mês em aberto mais antigo; meses em aberto à parte; quem está em dia fica de fora', () => {
    expect(a.rows.map(r => [r.slug, r.bucket, r.since, r.openMonths, r.openCents])).toEqual([['d7', '7+', '2026-02', 7, 700], ['d4', '4-6', '2026-05', 4, 400], ['d3', '2-3', '2026-06', 3, 300], ['old', '7+', '2026-01', 1, 100], ['d1', '1', '2026-08', 1, 100]]);
    expect(a.buckets).toEqual([{ bucket: '1', count: 1, cents: 100 }, { bucket: '2-3', count: 1, cents: 300 }, { bucket: '4-6', count: 1, cents: 400 }, { bucket: '7+', count: 2, cents: 800 }]);
  });
  it('último pagamento: o mais recente entre recibo e mensalidade paga', () => {
    expect(a.rows.find(r => r.slug === 'd4')?.lastPaid).toBe('2026-05');
    expect(a.rows.find(r => r.slug === 'd7')?.lastPaid).toBe('2026-01');
  });
  it('sem nenhum pagamento: nulo', () => {
    expect(aging(memberIndex([mt('2026-01')], { x: doc('X', di('2026-01', 100, 0)) }, {}, [], NOW)).rows[0].lastPaid).toBeNull();
  });
});

describe('movement', () => {
  const ms = span(1, 8);
  const ix = memberIndex([
    mt(ms[0], { ana: 1, bia: 1 }), mt(ms[1], { ana: 1, caio: 1 }), mt(ms[2], { ana: 1 }), mt(ms[3], { ana: 1 }),
    mt(ms[4], { ana: 1, dani: 1 }), mt(ms[5], { ana: 1, bia: 1 }), mt(ms[6], { ana: 1 }), mt(ms[7], { ana: 1 }),
  ], {}, {}, [], NOW);
  const m = movement(ix);
  const at = (mo: string) => m.series.find(p => p.month === mo)!;
  it('novo = primeiro recibo com os 3 meses anteriores importados', () => {
    expect(at(ms[1]).newCount).toBe(0); // caio: jan importado, mas não há 3 meses antes
    expect(at(ms[4]).newCount).toBe(1); // dani
  });
  it('parou = completa 3 meses sem recibo; reativado = volta depois de 3+ meses', () => {
    expect(at('2026-04').stopped).toBe(1); // bia
    expect(at('2026-05').stopped).toBe(1); // caio
    expect(at('2026-08').stopped).toBe(1); // dani
    expect(at('2026-06').reactivated).toBe(1); // bia volta
  });
  it('eventos com mês e volta', () => {
    expect(m.events.map(e => [e.slug, e.kind, e.month, e.back])).toEqual([
      ['dani', 'parou', '2026-08', null], ['bia', 'reativado', '2026-06', undefined], ['caio', 'parou', '2026-05', null], ['dani', 'novo', '2026-05', undefined], ['bia', 'parou', '2026-04', '2026-06'],
    ]);
  });
  it('mês não importado na janela: nenhum evento', () => {
    const g = movement(memberIndex([mt('2026-01', { a: 1, b: 1 }), mt('2026-02', { b: 1 }), mt('2026-05', { a: 1, b: 1 }), mt('2026-06', { b: 1 })], {}, {}, [], NOW));
    expect(g.events).toEqual([]);
    expect(g.series.find(p => p.month === '2026-03')?.imported).toBe(false);
  });
});

describe('risk', () => {
  const ms = span(1, 6);
  const dues = { cai: doc('Cai', di('2026-05', 100, 0), di('2026-06', 100, 0)), sobe: doc('Sobe', di('2026-05', 100, 0), di('2026-06', 100, 0)), so: doc('So', di('2026-06', 100, 0)) };
  const totals = (k: number) => ({ cai: k < 3 ? 300 : 100, sobe: k < 3 ? 100 : 300, so: 100 });
  it('2+ meses em aberto e recibos dos últimos 3 meses abaixo dos 3 anteriores', () => {
    expect(risk(memberIndex(ms.map((m, k) => mt(m, totals(k))), dues, {}, [], NOW))).toEqual({ complete: true, rows: [{ slug: 'cai', name: 'Cai', openMonths: 2, openCents: 200, recentCents: 300, previousCents: 900, trendPct: -67, lastPaid: '2026-06' }] });
  });
  it('sem os 6 meses importados não calcula', () => {
    expect(risk(memberIndex(ms.filter(m => m !== '2026-02').map((m, k) => mt(m, totals(k))), dues, {}, [], NOW))).toEqual({ complete: false, rows: [] });
  });
});

describe('duesRateBp e projeção', () => {
  const series = span(1, 7).map((month, k) => ({ month, expectedCents: 1000, paidCents: k === 0 ? 0 : 800 }));
  it('média móvel ponderada dos últimos 6 meses cobrados, em pontos-base', () => {
    expect(duesRateBp(series)).toBe(8000);
    expect(duesRateBp([{ month: '2026-01', expectedCents: 0, paidCents: 0 }])).toBeNull();
  });
  it('base: previsto do último mês cobrado e taxa média; sem cobrança é nulo', () => {
    const ix = memberIndex([mt('2026-01'), mt('2026-02')], { a: doc('A', di('2026-01', 1000, 1000), di('2026-02', 2000, 1000)) }, {}, [], NOW);
    expect(duesBasis(overview(ix, 3))).toEqual({ month: '2026-02', expectedCents: 2000, rateBp: 6667 });
    expect(duesBasis(overview(memberIndex([mt('2026-01', { a: 1 })], {}, {}, [], NOW), 3))).toBeNull();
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
  it('com mensalidades: meses cobrados e fechados quitados / cobrados; futuros e mês corrente fora', () => {
    const items = [di('2026-01', 100, 100), di('2026-02', 100, 0), di('2026-02', 50, 50), di('2026-03', 100, 100), di('2026-04', 100, 0), di('2026-05', 100, 0)];
    expect(regularity(items, {}, '2026-04', '2026-04')).toEqual({ pct: 67, paid: 2, of: 3, basis: 'mensalidades' });
    expect(regularity(items, {}, '2026-03', NOW)).toEqual({ pct: 67, paid: 2, of: 3, basis: 'mensalidades' });
  });
  it('sem mensalidades: meses com recibo na janela', () => {
    expect(regularity([], { '2026-01': 100, '2026-02': 0, '2026-03': 5, '2026-04': 0 }, '2026-04', NOW)).toEqual({ pct: 50, paid: 2, of: 4, basis: 'recibos' });
    expect(regularity([], {}, null, NOW)).toEqual({ pct: null, paid: 0, of: 0, basis: 'recibos' });
  });
});

describe('agingCsv', () => {
  it('BOM, ponto e vírgula, decimal com vírgula, aspas e proteção contra fórmula (também após espaços)', () => {
    const csv = agingCsv([
      { slug: 'x', name: '=Ana "A"; B', bucket: '2-3', since: '2026-04', openMonths: 2, openCents: 123405, lastPaid: '2026-05' },
      { slug: 'y', name: 'Bia', bucket: '1', since: '2026-06', openMonths: 1, openCents: 7, lastPaid: null },
      { slug: 'z', name: '  =HYPERLINK("x")', bucket: '1', since: '2026-06', openMonths: 1, openCents: 100, lastPaid: null },
    ]);
    expect(csv).toBe('﻿Nome;Em atraso desde;Faixa;Meses em aberto;Em aberto (R$);Último pagamento\r\n"\'=Ana ""A""; B";2026-04;2–3 meses;2;1234,05;2026-05\r\nBia;2026-06;1 mês;1;0,07;\r\n"\'  =HYPERLINK(""x"")";2026-06;1 mês;1;1,00;\r\n');
  });
});
