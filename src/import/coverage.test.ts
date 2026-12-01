import { describe, expect, it } from 'vitest';
import { cardMismatch, confirmations, fileCards, missingLine, monthRange, monthStatus, nextToFill, paymentsPartial, readableError, readableLoadError, readableWarning } from './coverage';
import type { ParsedFile } from './bundle';

describe('confirmations (substituição em mês gravado)', () => {
  const brl = (c: number) => `R$ ${c}`;
  const fin = { sourceHashes: { balancete: 'b0', receitas: 'r0', despesas: 'd0' }, balancete: { month: '2026-10', totalReceitasCents: 100, totalDespesasCents: 50 }, check: { xlsxReceitasCents: 100, xlsxDespesasCents: 50 } } as never;
  const src = (kind: ParsedFile['kind'], sha: string) => ({ kind, sha256: sha, name: `${kind}.x`, month: '2026-10', buf: new ArrayBuffer(0) }) as ParsedFile;
  const B = (p: object) => ({ month: '2026-10', attachments: [], problems: [], warnings: [], ...p }) as never;
  it('mês não gravado ou arquivo recomendado novo não pede confirmação', () => {
    expect(confirmations(B({ sources: [src('ofx', 'o1')] }), null, {}, brl)).toEqual([]);
    expect(confirmations(B({ sources: [src('ofx', 'o1')], bank: {} }), fin, {}, brl)).toEqual([]);
  });
  it('trocar arquivo já importado pede confirmação; o mesmo arquivo não', () => {
    const c = confirmations(B({ sources: [src('receitas', 'r1')], receipts: [{ items: [{ cents: 100 }] }] }), fin, { r0: { name: 'Antigo.xlsx' } }, brl);
    expect(c.map(x => [x.kind, x.reason])).toEqual([['receitas', 'substitui-arquivo']]);
    expect(c[0].text).toContain('Antigo.xlsx');
    expect(confirmations(B({ sources: [src('receitas', 'r0')], receipts: [{ items: [{ cents: 100 }] }] }), fin, {}, brl)).toEqual([]);
  });
  it('troca parcial que deixa de conferir com o balancete pede confirmação', () => {
    const c = confirmations(B({ sources: [src('despesas', 'd1')], expenses: [{ cents: 70 }] }), fin, {}, brl);
    expect(c.map(x => x.reason)).toEqual(['substitui-arquivo', 'nao-confere']);
    expect(c[1].text).toContain('as despesas (R$ 70) não conferem com o balancete (R$ 50)');
  });
  it('A7 e C3 em separado: sem confirmação; XLSX sobre os dois confirma', () => {
    const pg = (sha: string, scope?: string) => ({ ...src('pagamentos', sha), data: { scope } }) as ParsedFile;
    const both = { ...(fin as object), sourceHashes: { balancete: 'b0', receitas: 'r0', despesas: 'd0', pagamentos: 'hA', pagamentos2: 'hC' } } as never;
    expect(confirmations(B({ sources: [pg('hC', 'despesas')] }), both, {}, brl)).toEqual([]);
    expect(confirmations(B({ sources: [pg('hA', 'receitas')] }), both, {}, brl)).toEqual([]);
    expect(confirmations(B({ sources: [pg('hX')] }), both, {}, brl).map(x => x.reason)).toEqual(['substitui-arquivo']);
  });
  it('balancete prévio sobre final pede confirmação', () => {
    const c = confirmations(B({ sources: [src('balancete', 'b9')], balancete: { month: '2026-10', preliminary: true, totalReceitasCents: 100, totalDespesasCents: 50 } }), fin, {}, brl);
    expect(c.map(x => [x.kind, x.reason])).toEqual([['balancete', 'previo-sobre-final']]); // um aviso só: o de prévio já diz que o final será substituído
  });
});

const S = (hashes: Record<string, string>, preliminary = false) => ({ sourceHashes: hashes, importedAt: '2026-11-03T12:00:00Z', balancete: { preliminary } });
const ALL = { balancete: 'b', receitas: 'r', despesas: 'd', ofx: 'o', pagamentos: 'p' };
const st = (c: ReturnType<typeof fileCards>) => Object.fromEntries(c.map(x => [x.key, x.state]));

describe('monthRange', () => {
  it('jan/2024 até o mês atual, atravessando anos', () => {
    const r = monthRange('2024-01', '2026-11');
    expect(r).toHaveLength(35);
    expect([r[0], r[11], r[12], r.at(-1)]).toEqual(['2024-01', '2024-12', '2025-01', '2026-11']);
  });
});

describe('monthStatus', () => {
  it('vazio, prévio, obrigatórios ok e completo', () => {
    expect(monthStatus(null)).toBe('vazio');
    expect(monthStatus(S(ALL, true))).toBe('previo');
    expect(monthStatus(S({ balancete: 'b', receitas: 'r', despesas: 'd', ofx: 'o' }))).toBe('obrigatorios');
    expect(monthStatus(S({}))).toBe('obrigatorios'); // gravado sem hashes (legado): obrigatórios existiram
    expect(monthStatus(S(ALL))).toBe('completo');
    const chk = { xlsxReceitasCents: 100, xlsxDespesasCents: 50, receitasMatch: true, despesasMatch: true };
    expect(monthStatus({ ...S(ALL), check: chk, receitasByMethod: { PIX: 100 }, despesasByMethod: { Boleto: 50 } })).toBe('completo');
    expect(monthStatus({ ...S(ALL), check: chk, receitasByMethod: { PIX: 60 }, despesasByMethod: { Boleto: 50 } })).toBe('parcial');
    expect(monthStatus({ ...S(ALL, true), check: chk, receitasByMethod: { PIX: 60 } })).toBe('previo');
  });
  it('próximo a preencher = vazio mais antigo', () => {
    const r = monthRange('2024-01', '2024-04');
    expect(nextToFill(r, new Map([['2024-01', S(ALL)], ['2024-03', S(ALL)]]))).toBe('2024-02');
    expect(nextToFill(r, new Map(r.map(m => [m, S(ALL)])))).toBeNull();
  });
});

describe('fileCards', () => {
  const q = (kind: ParsedFile['kind'], name: string, month = '2026-10') => ({ kind, name, sha256: name, month, buf: new ArrayBuffer(0) }) as ParsedFile;
  it('gravado: nome e data do documento; recomendado sem hash fica faltando', () => {
    const c = fileCards('2026-10', S({ balancete: 'b', receitas: 'r', despesas: 'd' }), { b: { name: 'Balancete.pdf', importedAt: '2026-11-20T10:00:00Z' } }, [], []);
    expect(st(c)).toEqual({ balancete: 'importado', receitas: 'importado', despesas: 'importado', ofx: 'faltando', pagamentos: 'faltando', pagamentos2: 'faltando' });
    expect(c[0]).toMatchObject({ name: 'Balancete.pdf', date: '2026-11-20' });
    expect(c[1]).toMatchObject({ name: undefined, date: '2026-11-03' }); // sem documento: data do mês
  });
  it('data por tipo: só o tipo trocado tem data nova', () => {
    const c = fileCards('2026-10', { ...S(ALL), importedAt: '2026-11-25T00:00:00Z', importedAtByKind: { balancete: '2026-11-03T00:00:00Z', ofx: '2026-11-25T00:00:00Z' } }, {}, [], []);
    expect(c.find(x => x.key === 'balancete')!.date).toBe('2026-11-03');
    expect(c.find(x => x.key === 'ofx')!.date).toBe('2026-11-25');
  });
  it('forma de pagamento que não cobre mais os totais aparece como parcial', () => {
    const chk = { xlsxReceitasCents: 100, xlsxDespesasCents: 50, receitasMatch: true, despesasMatch: true };
    const ok = { ...S(ALL), check: chk, receitasByMethod: { PIX: 100 }, despesasByMethod: { Boleto: 50 } };
    expect(st(fileCards('2026-10', ok, {}, [], [])).pagamentos).toBe('importado');
    expect(st(fileCards('2026-10', { ...ok, receitasByMethod: { PIX: 60 } }, {}, [], []))).toMatchObject({ pagamentos: 'parcial', pagamentos2: 'importado' }); // só o lado que diverge
    expect(st(fileCards('2026-10', { ...ok, despesasByMethod: { Boleto: 10 } }, {}, [], []))).toMatchObject({ pagamentos: 'importado', pagamentos2: 'parcial' });
  });
  it('balancete prévio; mês vazio tudo faltando', () => {
    expect(st(fileCards('2026-10', S(ALL, true), {}, [], [])).balancete).toBe('previo');
    expect(new Set(Object.values(st(fileCards('2026-10', null, {}, [], []))))).toEqual(new Set(['faltando']));
  });
  it('fila vence gravado; erro vence fila; só do mesmo mês', () => {
    const c = fileCards('2026-10', S(ALL), {}, [q('despesas', 'D.xlsx'), q('receitas', 'R.xlsx', '2026-09')], [{ name: 'x.ofx', message: 'ilegível', kind: 'ofx', month: '2026-10' }], { pagamentos: { name: 'p.xlsx', message: 'outro mês' } });
    expect(st(c)).toEqual({ balancete: 'importado', receitas: 'importado', despesas: 'selecionado', ofx: 'erro', pagamentos: 'erro', pagamentos2: 'importado' });
    expect(c.find(x => x.key === 'ofx')).toMatchObject({ name: 'x.ofx', message: 'ilegível' });
  });
});

describe('cardMismatch', () => {
  const card = { key: 'despesas' as const, title: 'Despesas' }, lbl = (m: string) => m;
  it('outro mês, anexo ou Mensalidades recusa; outro tipo do mesmo mês vai para o cartão dele', () => {
    expect(cardMismatch(card, '2026-10', { kind: 'receitas', month: '2026-10' }, lbl)).toBeNull();
    expect(cardMismatch(card, '2026-10', { kind: 'anexo', month: null }, lbl)).toMatch(/não é do Real Valor/);
    expect(cardMismatch(card, '2026-10', { kind: 'despesas', month: '2026-09' }, lbl)).toMatch(/^É um relatório de Despesas de 2026-09/);
    expect(cardMismatch(card, '2026-10', { kind: 'despesas', month: '2026-10' }, lbl)).toBeNull();
    expect(cardMismatch(card, '2026-10', { kind: 'despesas', month: null }, lbl)).toBeNull();
  });
});

describe('missingLine e readableError', () => {
  it('nomeia o recomendado que falta', () => {
    expect(missingLine(S({ balancete: 'b', receitas: 'r', despesas: 'd', ofx: 'o' }))).toBe('faltam 2 recomendados');
    expect(missingLine({ ...S({ ofx: 'o', pagamentos: 'a7' }), paymentsScope: 'receitas' as const })).toBe('falta Forma pag. despesas');
    expect(missingLine(S({}))).toBe('faltam 3 recomendados');
    expect(missingLine(S(ALL))).toBeNull();
    expect(missingLine(null)).toBeNull();
  });
  it('traduz mensagens do leitor e sempre diz como resolver', () => {
    expect(readableError('OFX inválido: transação sem DTPOSTED')).toMatchObject({ text: 'Uma transação do extrato está sem data.' });
    expect(readableError('Balancete: soma das receitas (1) difere do total (2)').text).toBe('Os totais do arquivo não fecham entre si.');
    expect(readableError('Data inválida: "x"').text).toMatch(/data ou um valor/);
    expect(readableError('qualquer coisa').fix).toMatch(/Exporte de novo/);
  });
});

describe('readableWarning e readableLoadError', () => {
  const brl = (c: number) => `R$ ${c / 100}`;
  it('converte centavos em reais e tira o jargão', () => {
    expect(readableWarning('forma de pagamento: recibo R1 soma 30000 ≠ total 35000 (centavos)', brl)).toBe('Recibo R1: as formas somam R$ 300, mas o total é R$ 350.');
    expect(readableWarning('forma de pagamento: despesa D1 soma 5 ≠ valor 7 (centavos)', brl)).toBe('Despesa D1: as formas somam R$ 0.05, mas o valor é R$ 0.07.');
    expect(readableWarning('forma de pagamento: recibo R2 ausente no relatório', brl)).toBe('Recibo R2 ausente no relatório.');
  });
  it('falha de permissão vs. conexão', () => {
    expect(readableLoadError('Missing or insufficient permissions.')).toMatch(/permissão/);
    expect(readableLoadError('Failed to get documents')).toMatch(/conexão/);
  });
});

describe('forma de pagamento só de receitas (Real Valor antigo)', () => {
  const base = { sourceHashes: { pagamentos: 'h' }, importedAt: '2024-02-06', balancete: {}, receitasByMethod: { PIX: 100 }, check: { xlsxReceitasCents: 100, xlsxDespesasCents: 50, receitasMatch: true, despesasMatch: true } };
  it('não é Parcial por faltar forma nas despesas; receitas descobertas ainda são', () => {
    expect(paymentsPartial({ ...base, paymentsScope: 'receitas' as const })).toBe(false);
    expect(paymentsPartial(base)).toBe(true);
    expect(paymentsPartial({ ...base, paymentsScope: 'receitas' as const, receitasByMethod: { PIX: 90 } })).toBe(true);
    // C3 sozinho: receitas fora do escopo; despesas precisam bater. Ambos: as duas.
    expect(paymentsPartial({ ...base, paymentsScope: 'despesas' as const, despesasByMethod: { PIX: 50 } })).toBe(false);
    expect(paymentsPartial({ ...base, paymentsScope: 'despesas' as const, despesasByMethod: { PIX: 40 } })).toBe(true);
    expect(paymentsPartial({ ...base, paymentsScope: 'ambos' as const, despesasByMethod: { PIX: 50 } })).toBe(false);
    expect(paymentsPartial({ ...base, paymentsScope: 'ambos' as const })).toBe(true);
  });
});

describe('forma de pagamento antiga só de um lado', () => {
  const base = { importedAt: '2024-02-10', balancete: {}, sourceHashes: { balancete: 'b', receitas: 'r', despesas: 'd', ofx: 'o', pagamentos: 'a7' } };
  const pg = (sha: string, scope?: string) => ({ kind: 'pagamentos', name: `${sha}.pdf`, sha256: sha, month: '2026-10', data: { scope, month: '2026-10' } }) as unknown as ParsedFile;
  const names = { a7: { name: 'A7.pdf' }, c3: { name: 'C3.pdf' }, x: { name: 'Forma.xlsx' } };
  it('só A7 (receitas): cartão Receitas importado, Despesas faltando, mês não completo', () => {
    const s = { ...base, paymentsScope: 'receitas' as const };
    expect(monthStatus(s)).toBe('obrigatorios');
    expect(missingLine(s)).toBe('falta Forma pag. despesas');
    const c = fileCards('2026-10', s, names, [], []);
    expect(st(c)).toMatchObject({ pagamentos: 'importado', pagamentos2: 'faltando' });
    expect(c.find(x => x.key === 'pagamentos')).toMatchObject({ name: 'A7.pdf', title: 'Forma de pagamento — Receitas' });
  });
  it('só C3 (despesas): o inverso', () => {
    const s = { ...base, sourceHashes: { ...base.sourceHashes, pagamentos: undefined as unknown as string, pagamentos2: 'c3' }, paymentsScope: 'despesas' as const };
    expect(monthStatus(s)).toBe('obrigatorios');
    expect(missingLine(s)).toBe('falta Forma pag. receitas');
    expect(st(fileCards('2026-10', s, names, [], []))).toMatchObject({ pagamentos: 'faltando', pagamentos2: 'importado' });
  });
  it('XLSX completo: os dois cartões importados com o mesmo nome', () => {
    const s = { ...base, sourceHashes: { ...base.sourceHashes, pagamentos: 'x' } };
    const c = fileCards('2026-10', s, names, [], []);
    expect(st(c)).toMatchObject({ pagamentos: 'importado', pagamentos2: 'importado' });
    expect(c.find(x => x.key === 'pagamentos2')).toMatchObject({ name: 'Forma.xlsx', message: 'o mesmo relatório cobre receitas e despesas' });
  });
  it('fila: A7 só no cartão Receitas, XLSX nos dois', () => {
    expect(st(fileCards('2026-10', null, {}, [pg('a', 'receitas')], []))).toMatchObject({ pagamentos: 'selecionado', pagamentos2: 'faltando' });
    expect(st(fileCards('2026-10', null, {}, [pg('x')], []))).toMatchObject({ pagamentos: 'selecionado', pagamentos2: 'selecionado' });
  });
  it('erro de leitura de forma de pagamento aparece nos dois cartões', () => {
    expect(st(fileCards('2026-10', null, {}, [], [{ name: 'f.pdf', message: 'm', kind: 'pagamentos', month: '2026-10' }]))).toMatchObject({ pagamentos: 'erro', pagamentos2: 'erro' });
  });
  it('A7 solto no cartão Despesas e C3 no Receitas vão para o cartão certo; XLSX serve aos dois', () => {
    const lbl = (m: string) => m;
    const d = { key: 'pagamentos2' as const, title: 'Forma de pagamento — Despesas' }, r = { key: 'pagamentos' as const, title: 'Forma de pagamento — Receitas' };
    expect(cardMismatch(d, '2026-10', { kind: 'pagamentos', month: '2026-10', scope: 'receitas' }, lbl)).toBeNull(); // vai para o cartão de Receitas
    expect(cardMismatch(r, '2026-10', { kind: 'pagamentos', month: '2026-10', scope: 'despesas' }, lbl)).toBeNull();
    expect(cardMismatch(d, '2026-10', { kind: 'pagamentos', month: '2026-10' }, lbl)).toBeNull();
    expect(cardMismatch(r, '2026-10', { kind: 'pagamentos', month: '2026-10' }, lbl)).toBeNull();
    expect(cardMismatch(d, '2026-10', { kind: 'pagamentos', month: '2026-10', scope: 'despesas' }, lbl)).toBeNull();
  });
  it('A7 + C3 (ambos) e XLSX completo são completos', () => {
    expect(monthStatus({ ...base, paymentsScope: 'ambos' as const })).toBe('completo');
    expect(monthStatus(base)).toBe('completo');
  });
});
