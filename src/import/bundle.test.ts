import { describe, expect, it } from 'vitest';
import { completeBundle, groupFilesByMonth, importBlockers, LEGACY_UNMAPPED, lostPayments, sameSlot, sha256, sourceKey, type ParsedFile } from './bundle';
import type { Balancete, Expense, Receipt } from '../domain/types';
import type { Pagamentos } from './pagamentos';

describe('mês já gravado: arquivo sozinho', () => {
  const sbal = { month: '2026-10', totalReceitasCents: 100, totalDespesasCents: 5 } as Balancete;
  const rc = { number: 'R1', date: '2026-10-01', month: '2026-10', totalCents: 100, items: [], memberSlugs: [], payer: 'x', payments: [{ method: 'Dinheiro', cents: 100 }] } as Receipt;
  const ex = { number: 'D1', month: '2026-10', date: '2026-10-02', supplier: 's', category: 'c', cents: 5 } as Expense;
  const base = { balancete: sbal, receipts: [rc], expenses: [ex] };
  const one = (p: Partial<ParsedFile> & Pick<ParsedFile, 'kind'>) => groupFilesByMonth([{ name: 'x', sha256: 'h', month: null, buf: new ArrayBuffer(0), ...p }]).get('2026-10')!;
  it('o que falta vem do gravado e os "falta" somem; sem gravado continua bloqueado', () => {
    const b = one({ kind: 'ofx', data: { start: '2026-10-01', txs: [] } });
    expect(importBlockers(b, 0).join()).toMatch(/falta o Balancete/);
    expect(importBlockers(b, 0, new Set(), new Set(['2026-10']))).toEqual([]);
    const c = completeBundle(b, base);
    expect([c.balancete, c.receipts, c.expenses]).toEqual([sbal, [rc], [ex]]);
    expect(c.problems).toEqual([]);
    expect(c.bank).toBe(b.bank);
  });
  it('forma de pagamento sozinha é aplicada aos lançamentos gravados, com avisos', () => {
    const b = one({ kind: 'pagamentos', data: { month: '2026-10', receitas: [{ number: 'R1', method: 'PIX', cents: 90 }], despesas: [{ date: '2026-10-02', supplier: 's', category: 'c', method: 'PIX', cents: 5 }] } });
    const c = completeBundle(b, base);
    expect(c.receipts![0].payments).toEqual([{ method: 'PIX', cents: 90 }]);
    expect(c.expenses![0].payments).toEqual([{ method: 'PIX', cents: 5 }]);
    expect(c.warnings.join('|')).toMatch(/R1 soma 90/);
  });
  it('arquivo novo vence o gravado', () => {
    const novo = { ...rc, number: 'R9' };
    const c = completeBundle(one({ kind: 'receitas', data: [novo] }), base);
    expect(c.receipts).toEqual([novo]);
    expect(c.expenses).toEqual([ex]);
  });
  it('lostPayments conta lançamentos cujo valor mudou e perdem a forma gravada; com relatório de formas, nenhum', () => {
    const mudou = { ...rc, totalCents: 120, payments: undefined }, igual = { ...rc, payments: undefined };
    expect(lostPayments(one({ kind: 'receitas', data: [mudou] }), base)).toBe(1);
    expect(lostPayments(one({ kind: 'receitas', data: [igual] }), base)).toBe(0);
    expect(lostPayments({ ...one({ kind: 'receitas', data: [mudou] }), pagamentos: { month: '2026-10', receitas: [], despesas: [] } }, base)).toBe(0);
  });
  it('avisos da forma de pagamento sozinha ficam visíveis no pacote completado (para a tela mostrar antes de confirmar)', () => {
    const b = one({ kind: 'pagamentos', data: { month: '2026-10', receitas: [], despesas: [] } });
    expect(completeBundle(b, base).warnings.join('|')).toMatch(/R1 ausente/);
  });
  it('prévio sobre final pode ser liberado por confirmação explícita; erro de leitura nunca', () => {
    const pre = { month: '2026-10', preliminary: true } as Balancete;
    const b = { month: '2026-10', balancete: pre, receipts: [], expenses: [], attachments: [], problems: [], warnings: [] };
    expect(importBlockers(b, 0, new Set(['2026-10']), new Set(), true)).toEqual([]);
    expect(importBlockers(b, 1, new Set(['2026-10']), new Set(), true)).toEqual(['há arquivos com erro de leitura']);
  });
});

const buf = new ArrayBuffer(0);
const f = (p: Partial<ParsedFile> & Pick<ParsedFile, 'kind'>): ParsedFile => ({ name: 'x', sha256: 'h', month: null, buf, ...p });
const bal = { month: '2026-10' } as Balancete;
const receipt = (date: string) => ({ date, month: date.slice(0, 7) });

describe('groupFilesByMonth', () => {
  it('dois arquivos do mesmo tipo no mesmo mês geram problema', () => {
    const m = groupFilesByMonth([f({ kind: 'balancete', data: bal }), f({ kind: 'balancete', data: { ...bal, totalReceitasCents: 1 } })]);
    expect(m.get('2026-10')!.problems).toContain('arquivo duplicado: balancete');
  });
  it('mesmo relatório baixado duas vezes (bytes diferentes, conteúdo igual) não é duplicado', () => {
    const b = groupFilesByMonth([f({ name: 'r (1).xlsx', sha256: 'h1', kind: 'pagamentos', data: { month: '2026-10', receitas: [], despesas: [] } }), f({ name: 'r (2).xlsx', sha256: 'h2', kind: 'pagamentos', data: { month: '2026-10', receitas: [], despesas: [] } })]).get('2026-10')!;
    expect(b.problems).not.toContain('arquivo duplicado: pagamentos');
    expect(b.sources).toHaveLength(1);
  });
  it('balancete sem receitas gera problema', () => {
    const m = groupFilesByMonth([f({ kind: 'balancete', data: bal })]);
    const b = m.get('2026-10')!;
    expect(b.balancete).toBe(bal);
    expect(b.problems.join('|')).toMatch(/faltam Receitas/);
    expect(b.problems.join('|')).toMatch(/faltam Despesas/);
  });
  it('agrupa por mês predominante, OFX por início e anexo pelo nome', () => {
    const m = groupFilesByMonth([
      f({ kind: 'balancete', data: bal }),
      f({ kind: 'receitas', data: [receipt('2026-10-01'), receipt('2026-10-02'), receipt('2026-09-30')] }),
      f({ kind: 'despesas', data: [{ month: '2026-10' }] }),
      f({ kind: 'ofx', data: { start: '2026-10-01', txs: [] } }),
      f({ kind: 'anexo', name: 'A3 - Extrato Outubro 2026.pdf' }),
      f({ kind: 'anexo', name: 'misterio.pdf' }),
    ]);
    const b = m.get('2026-10')!;
    expect(b.receipts).toHaveLength(3);
    expect(b.bank).toBeDefined();
    expect(b.attachments).toHaveLength(1);
    expect(b.problems).toEqual([]);
    expect([...m.keys()]).toEqual(['2026-10', 'sem-mes']);
    expect(m.get('sem-mes')!.problems[0]).toMatch(/escolha o mês/);
  });
});

it('sha256 hex', async () => {
  expect(await sha256(new TextEncoder().encode('abc').buffer as ArrayBuffer)).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

describe('importBlockers', () => {
  const full = () => groupFilesByMonth([f({ kind: 'balancete', data: bal }), f({ kind: 'receitas', sha256: 'r', data: [receipt('2026-10-02')] }), f({ kind: 'despesas', sha256: 'd', data: [receipt('2026-10-03')] })]).get('2026-10')!;
  it('pacote completo não tem bloqueios', () => expect(importBlockers(full(), 0)).toEqual([]));
  it('sem balancete, receitas ou despesas bloqueia', () => {
    for (const k of ['balancete', 'receipts', 'expenses'] as const) {
      const b = full(); delete b[k];
      expect(importBlockers(b, 0).length).toBeGreaterThan(0);
    }
  });
  it('arquivo duplicado bloqueia', () => {
    const b = full(); b.problems.push('arquivo duplicado: receitas');
    expect(importBlockers(b, 0)).toHaveLength(1);
  });
  it('erro de leitura em qualquer arquivo bloqueia', () => expect(importBlockers(full(), 1)).toHaveLength(1));
  it('sem-mes bloqueia', () => expect(importBlockers({ month: 'sem-mes', attachments: [], problems: [], warnings: [] }, 0)).toContain('escolha o mês dos anexos'));
});

describe('pagamentos e mensalidades', () => {
  it('mescla formas de pagamento nos recibos e avisa sem bloquear; mensalidades fica fora', () => {
    const rc = { number: 'R1', date: '2026-10-01', month: '2026-10', totalCents: 100, items: [], memberSlugs: [], payer: 'x' };
    const m = groupFilesByMonth([
      f({ kind: 'balancete', data: bal }), f({ kind: 'receitas', data: [rc] }), f({ kind: 'despesas', data: [{ month: '2026-10', date: '2026-10-02', number: 'D1', supplier: 's', category: 'c', cents: 5 }] }),
      f({ kind: 'pagamentos', data: { month: '2026-10', receitas: [{ number: 'R1', method: 'PIX', cents: 90 }], despesas: [{ date: '2026-10-02', supplier: 's', category: 'c', method: 'PIX', cents: 5 }] } }),
      f({ kind: 'mensalidades', data: {} }),
    ]);
    const b = m.get('2026-10')!;
    expect(b.receipts![0].payments).toEqual([{ method: 'PIX', cents: 90 }]);
    expect(b.warnings.join('|')).toMatch(/R1 soma 90/);
    expect(importBlockers(b, 0)).toEqual([]);
    expect(m.size).toBe(1);
  });
});

describe('balancete prévio sobre final', () => {
  const pre = { month: '2026-11', preliminary: true } as Balancete;
  const b = (bal_: Balancete) => ({ month: bal_.month, balancete: bal_, receipts: [], expenses: [], attachments: [], problems: [], warnings: [] });
  it('bloqueia prévio quando o mês já é final; final sobre prévio e prévio sobre prévio passam', () => {
    expect(importBlockers(b(pre), 0, new Set(['2026-11'])).join()).toMatch(/prévio/);
    expect(importBlockers(b(pre), 0, new Set())).toEqual([]);
    expect(importBlockers(b({ month: '2026-11' } as Balancete), 0, new Set(['2026-11']))).toEqual([]);
  });
});

describe('Real Valor antigo', () => {
  it('balancete com conta sem código bloqueia a importação', () => {
    const bal = { month: '2024-01', lines: [{ code: '', name: 'Repasse', level: 0, kind: 'receita', cents: 1 }] } as unknown as Balancete;
    const b = { month: '2024-01', balancete: bal, receipts: [], expenses: [], attachments: [], problems: [], warnings: [] };
    expect(importBlockers(b, 0)).toContain(LEGACY_UNMAPPED);
    expect(importBlockers({ ...b, balancete: { ...bal, lines: [{ ...bal.lines[0], code: '1.1.1.01.0009' }] } }, 0)).not.toContain(LEGACY_UNMAPPED);
  });
});

describe('forma de pagamento antiga: A7 + C3 no mesmo cartão', () => {
  const f = (name: string, data: Pagamentos): ParsedFile => ({ name, sha256: name, kind: 'pagamentos', month: null, buf: new ArrayBuffer(0), data });
  const a7: Pagamentos = { month: '2024-02', receitas: [{ number: 'R1', method: 'PIX', cents: 10 }], despesas: [], scope: 'receitas' };
  const c3: Pagamentos = { month: '2024-02', receitas: [], despesas: [{ date: '2024-02-01', supplier: 's', category: '', method: 'PIX', cents: 5 }], scope: 'despesas' };
  it('juntam em escopo ambos, sem arquivo duplicado; cada um sozinho segue valendo; dois do mesmo escopo duplicam', () => {
    const b = groupFilesByMonth([f('a7', a7), f('c3', c3)]).get('2024-02')!;
    expect(b.problems).not.toContain('arquivo duplicado: pagamentos');
    expect(b.pagamentos).toMatchObject({ scope: 'ambos', receitas: a7.receitas, despesas: c3.despesas });
    expect(groupFilesByMonth([f('a7', a7), f('a7b', { ...a7, receitas: [] })]).get('2024-02')!.problems).toContain('arquivo duplicado: pagamentos');
    expect(groupFilesByMonth([f('c3', c3)]).get('2024-02')!.pagamentos!.scope).toBe('despesas');
  });
  it('slot e chave de hash: C3 e A7 coexistem; o novo substitui o do mesmo escopo', () => {
    expect(sameSlot(f('x', a7), f('y', c3))).toBe(false);
    expect(sameSlot(f('x', a7), f('y', { ...a7 }))).toBe(true);
    expect(sourceKey(f('c', c3))).toBe('pagamentos2');
    expect(sourceKey(f('a', a7))).toBe('pagamentos');
  });
  it('lostPayments respeita o escopo', () => {
    const base = { receipts: [{ number: 'R', totalCents: 1, payments: [{ method: 'PIX', cents: 1 }] } as Receipt], expenses: [{ number: 'D', cents: 1, payments: [{ method: 'PIX', cents: 1 }] } as Expense] };
    const novo = { month: '2024-02', attachments: [], problems: [], warnings: [], receipts: [{ number: 'R', totalCents: 2 } as Receipt], expenses: [{ number: 'D', cents: 2 } as Expense] };
    expect(lostPayments({ ...novo, pagamentos: c3 }, base)).toBe(1);
    expect(lostPayments({ ...novo, pagamentos: a7 }, base)).toBe(1);
    expect(lostPayments({ ...novo, pagamentos: { ...a7, scope: 'ambos' } }, base)).toBe(0);
  });
});
