// Requer emuladores (pnpm test:emulator)
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { collection, deleteDoc, doc, getDocs, setDoc } from 'firebase/firestore';
import { auth, db } from './firebase';
import { getMonth, listAccountMap, noteAccountNames, listBankTx, listDues, listDuesMonthly, saveDues, listExpenses, listReceipts, reapplyAllRules, saveCashbox, saveMonthBundle, saveAccountCode, saveRealValorTipos, undoRealValorTipos, getRealValorTipos, saveRule, seedDefaults, setManualCashbox } from './repo';
import { buildMonthSummary } from '../domain/summary';
import { chartOf, resolveLegacyBundle } from '../domain/accounts';
import type { Balancete, Expense, Receipt } from '../domain/types';
import { sourceKey, type MonthBundle, type ParsedFile } from '../import/bundle';

const EMAIL = 'tes.mestrejosecarvalho@udv.org.br', PASS = 'senha-de-teste-123';
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const post = (p: string, body: object) => fetch(`${AUTH}/${p}?key=x`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer owner' }, body: JSON.stringify(body) }).then(r => r.json());

const bal = { month: '2026-10', openingCents: 0, lines: [], totalReceitasCents: 30000, totalDespesasCents: 5000, resultCents: 25000, accounts: [], totalAccountsCents: 0 } as Balancete;
const receipts: Receipt[] = [{ number: 'R1', date: '2026-10-02', month: '2026-10', payer: 'A', totalCents: 30000, memberSlugs: ['ana'],
  items: [{ beneficiary: 'Ana', memberSlug: 'ana', description: 'd', category: 'Mensalidade', complement: '', cents: 10000 }, { beneficiary: 'Ana', memberSlug: 'ana', description: 'd', category: 'Bazar', complement: '', cents: 20000 }] }];
const expenses: Expense[] = [{ number: 'D1', date: '2026-10-03', month: '2026-10', category: 'Água', docType: '', docNumber: '', supplier: 'F', cents: 5000, notes: '' }];
const bundle = (): MonthBundle => ({ month: '2026-10', balancete: bal, receipts: structuredClone(receipts), expenses: structuredClone(expenses), bank: { accountId: '1', start: '2026-10-01', end: '2026-10-31', txs: [{ fitid: 'F1', date: '2026-10-02', month: '2026-10', cents: 100, type: 'CREDIT', memo: 'm' }] }, attachments: [], problems: [], warnings: [] });
const sum = () => buildMonthSummary(bal, receipts, expenses, { x: 'h' }, '2026-11-01T00:00:00Z');
const count = async () => (await Promise.all(['months', 'receipts', 'expenses', 'bankTx', 'members'].map(c => getDocs(collection(db, c))))).reduce((n, s) => n + s.size, 0);
const wipe = () => fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-tesouraria/databases/(default)/documents', { method: 'DELETE' });

beforeAll(async () => {
  const u = await post('accounts:signUp', { email: EMAIL, password: PASS, returnSecureToken: true });
  await post('accounts:update', { localId: u.localId, emailVerified: true }); // 'Bearer owner' = admin do emulador
  await signInWithEmailAndPassword(auth, EMAIL, PASS);
  await auth.currentUser!.getIdToken(true);
});
beforeEach(async () => { await wipe(); await seedDefaults(); });

describe('repo (emulador)', () => {
  it('reimportação remove itens ausentes do novo pacote, só dos tipos presentes', async () => {
    const b0 = bundle();
    b0.receipts!.push({ ...receipts[0], number: 'R2' });
    b0.expenses!.push({ ...expenses[0], number: 'D2' });
    b0.bank!.txs.push({ fitid: 'F2', date: '2026-10-03', month: '2026-10', cents: 5, type: 'CREDIT', memo: 'm' });
    await saveMonthBundle(b0, sum());
    const b1 = bundle(); // sem R2, D2, F2
    await saveMonthBundle(b1, sum());
    expect((await listReceipts({ month: '2026-10' })).map(r => r.number)).toEqual(['R1']);
    expect((await listExpenses('2026-10')).map(e => e.number)).toEqual(['D1']);
    expect((await listBankTx('2026-10')).map(t => t.fitid)).toEqual(['F1']);
    // reimport sem OFX mantém bankTx existente
    const b2 = bundle(); delete b2.bank;
    await saveMonthBundle(b2, sum());
    expect(await listBankTx('2026-10')).toHaveLength(1);
    // totais do mês continuam corretos após reapplyAllRules
    await reapplyAllRules();
    expect((await getMonth('2026-10'))!.check.xlsxReceitasCents).toBe(30000);
  });

  it('Real Valor antigo: conta sem código não grava; nomes novos entram sem sobrescrever o mapeamento', async () => {
    const legacy = { ...bal, lines: [{ code: '', name: 'Repasse', level: 0, kind: 'receita' as const, cents: 30000 }] };
    await expect(saveMonthBundle({ ...bundle(), balancete: legacy }, sum())).rejects.toThrow(/Real Valor antigo/);
    expect(await getMonth('2026-10')).toBeNull();
    await noteAccountNames([{ key: 'receita-repasse', name: 'Repasse', kind: 'receita', code: '', month: '2024-01', cents: 100 }]);
    await saveAccountCode('receita-repasse', '1.1.1.01.0009');
    await noteAccountNames([{ key: 'receita-repasse', name: 'Repasse', kind: 'receita', code: '', month: '2024-02', cents: 200 }, { key: 'receita-bazar', name: 'Bazar', kind: 'receita', code: '1.1.1.03.0001', month: '2024-02', cents: 5 }]);
    expect(await listAccountMap()).toEqual({
      'receita-repasse': { name: 'Repasse', kind: 'receita', code: '1.1.1.01.0009', auto: false, seen: { '2024-01': 100, '2024-02': 200 } },
      'receita-bazar': { name: 'Bazar', kind: 'receita', code: '1.1.1.03.0001', auto: true, seen: { '2024-02': 5 } },
    });
  });

  it('Real Valor antigo: item com categoria antiga mapeada cai na caixa pela regra atual; sem mapeamento não grava', async () => {
    const legacyR: Receipt[] = [{ ...receipts[0], items: receipts[0].items.map((i, k) => ({ ...i, category: '', legacyCategory: k ? 'Bazar Interno' : 'Mensalidade' })) }];
    const legacyE: Expense[] = [{ ...expenses[0], category: '', legacyCategory: 'Água e Esgoto' }];
    await expect(saveMonthBundle({ ...bundle(), receipts: legacyR, expenses: legacyE }, sum())).rejects.toThrow(/Real Valor antigo/);
    const map = {
      'receita-mensalidade': { name: 'Mensalidade', kind: 'receita' as const, code: '1.1.1.01.0001' },
      'receita-bazar-interno': { name: 'Bazar Interno', kind: 'receita' as const, code: '1.1.1.03.0001' },
      'despesa-agua-e-esgoto': { name: 'Água e Esgoto', kind: 'despesa' as const, code: '2.1.1.03.0039' },
    };
    const { bundle: b, unmapped } = resolveLegacyBundle({ ...bundle(), receipts: legacyR, expenses: legacyE }, map, chartOf());
    expect(unmapped).toEqual([]);
    await saveMonthBundle(b, sum());
    const [r] = await listReceipts({ month: '2026-10' });
    expect(r.items.map(i => [i.category, i.complement, i.cashboxId])).toEqual([['Mensalidades', 'Mensalidade', 'nucleo'], ['Bazar', 'Bazar Interno', 'brecho']]);
    expect(r.items.some(i => 'legacyCategory' in i)).toBe(false);
    const [e] = await listExpenses('2026-10');
    expect(e).toMatchObject({ category: 'Outras Despesas Administrativas', notes: 'Real Valor antigo: Água e Esgoto' });
    expect((await getMonth('2026-10'))!.receitasByCashbox).toEqual({ nucleo: 10000, brecho: 20000 });
  });

  it('forma de pagamento só de receitas fica registrada no mês até chegar outro relatório', async () => {
    const pag = { month: '2026-10', receitas: [{ number: 'R1', method: 'PIX', cents: 30000 }], despesas: [], scope: 'receitas' as const };
    await saveMonthBundle({ ...bundle(), pagamentos: pag }, sum());
    expect((await getMonth('2026-10'))!.paymentsScope).toBe('receitas');
    await saveMonthBundle(bundle(), sum());
    expect((await getMonth('2026-10'))!.paymentsScope).toBe('receitas');
    await saveMonthBundle({ ...bundle(), pagamentos: { ...pag, scope: undefined } }, sum());
    expect((await getMonth('2026-10'))!.paymentsScope).toBeUndefined();
  });

  it('A7 (receitas) e C3 (despesas) importados em separado somam o escopo ambos', async () => {
    const pag = { month: '2026-10', receitas: [{ number: 'R1', method: 'PIX', cents: 30000 }], despesas: [], scope: 'receitas' as const };
    await saveMonthBundle({ ...bundle(), pagamentos: pag }, sum());
    await saveMonthBundle({ ...bundle(), pagamentos: { month: '2026-10', receitas: [], despesas: [], scope: 'despesas' as const } }, sum());
    expect((await getMonth('2026-10'))!.paymentsScope).toBe('ambos');
  });

  it('A7, C3 sozinho, A7 de novo e XLSX por cima: hashes por escopo e confirmação só no XLSX', async () => {
    const pg = (scope?: 'receitas' | 'despesas') => ({ month: '2026-10', receitas: [], despesas: [], scope });
    const src = (name: string, sha256: string, scope?: 'receitas' | 'despesas') => ({ name, sha256, kind: 'pagamentos' as const, month: '2026-10' as const, data: pg(scope), buf: new ArrayBuffer(0) });
    const save = (a: ReturnType<typeof src>, o: { kind: 'pagamentos'; reason: 'substitui-arquivo'; at: string }[] = []) => saveMonthBundle({ ...bundle(), pagamentos: a.data, sources: [a] }, { ...sum(), sourceHashes: { [sourceKey(a)]: a.sha256 } }, o as never);
    await save(src('A7.pdf', 'hA7', 'receitas'));
    await save(src('C3.pdf', 'hC3', 'despesas')); // sem confirmação
    expect((await getMonth('2026-10'))!.sourceHashes).toMatchObject({ pagamentos: 'hA7', pagamentos2: 'hC3' });
    await save(src('A7.pdf', 'hA7', 'receitas')); // mesmo A7: sem confirmação
    await expect(save(src('X.xlsx', 'hX'))).rejects.toThrow(/confirme a substituição/);
    await save(src('X.xlsx', 'hX'), [{ kind: 'pagamentos', reason: 'substitui-arquivo', at: '' }]);
    const h = (await getMonth('2026-10'))!.sourceHashes;
    expect(h.pagamentos).toBe('hX');
    expect(h.pagamentos2).toBeUndefined();
  });

  it('saveMonthBundle duas vezes não duplica documentos', async () => {
    await saveMonthBundle(bundle(), sum());
    const n = await count();
    await saveMonthBundle(bundle(), sum());
    expect(await count()).toBe(n);
  });

  it('registra os arquivos de origem em documents com nome, tipo, mês e data da importação', async () => {
    const b = bundle();
    b.sources = [{ name: 'Despesas Out.xlsx', sha256: 'sha-d', kind: 'despesas', month: null, buf: new ArrayBuffer(0) }];
    await saveMonthBundle(b, sum());
    const d = (await getDocs(collection(db, 'documents'))).docs.find(x => x.id === 'sha-d')!.data();
    expect(d).toEqual({ name: 'Despesas Out.xlsx', kind: 'despesas', month: '2026-10', importedAt: '2026-11-01T00:00:00Z' });
  });

  it('reimportação preserva caixa manual alterada entre importações', async () => {
    await saveMonthBundle(bundle(), sum());
    const b = bundle();
    b.receipts![0].items[0] = { ...b.receipts![0].items[0], cashboxId: 'jovens', manualCashbox: true };
    await saveMonthBundle(b, sum()); // simula edição manual gravada
    await saveMonthBundle(bundle(), sum()); // reimport "limpo"
    const [r] = await listReceipts({ month: '2026-10' });
    expect(r.items[0]).toMatchObject({ cashboxId: 'jovens', manualCashbox: true });
    expect(r.items[1].cashboxId).toBe('brecho'); // regra Bazar
  });

  it('caixa manual segue o item pela chave estável, não pela posição', async () => {
    await saveMonthBundle(bundle(), sum());
    const b = bundle();
    b.receipts![0].items[0] = { ...b.receipts![0].items[0], cashboxId: 'jovens', manualCashbox: true }; // item de 10000
    await saveMonthBundle(b, sum());
    const b2 = bundle();
    b2.receipts![0].items.reverse(); // ordem trocada no novo arquivo
    await saveMonthBundle(b2, sum());
    const [r] = await listReceipts({ month: '2026-10' });
    expect(r.items.find(i => i.cents === 10000)).toMatchObject({ cashboxId: 'jovens', manualCashbox: true });
    expect(r.items.find(i => i.cents === 20000)).toMatchObject({ cashboxId: 'brecho' });
    expect(r.items.find(i => i.cents === 20000)!.manualCashbox).toBeFalsy();
  });

  it('itens idênticos casam por ocorrência', async () => {
    const dup = (): MonthBundle => { const b = bundle(); b.receipts![0].items = [0, 1].map(() => ({ ...receipts[0].items[0] })); b.receipts![0].totalCents = 20000; return b; };
    await saveMonthBundle(dup(), sum());
    const b = dup();
    b.receipts![0].items[1] = { ...b.receipts![0].items[1], cashboxId: 'jovens', manualCashbox: true };
    await saveMonthBundle(b, sum());
    await saveMonthBundle(dup(), sum());
    const [r] = await listReceipts({ month: '2026-10' });
    expect(r.items.map(i => !!i.manualCashbox)).toEqual([false, true]);
  });

  it('mês não gravado: recusa pacote sem balancete, receitas ou despesas; gravado: completa com o que está gravado', async () => {
    for (const k of ['balancete', 'receipts', 'expenses'] as const) {
      const b = bundle(); delete b[k];
      await expect(saveMonthBundle(b, sum())).rejects.toThrow(/incompleto/);
    }
    expect(await getMonth('2026-10')).toBeNull();
    await saveMonthBundle(bundle(), sum());
    for (const k of ['balancete', 'receipts', 'expenses'] as const) {
      const b = bundle(); delete b[k];
      await saveMonthBundle(b, sum());
    }
    expect((await getMonth('2026-10'))!.check.xlsxReceitasCents).toBe(30000);
    expect((await listReceipts({ month: '2026-10' })).map(r => r.number)).toEqual(['R1']);
  });

  it('listReceipts filtra por sócio', async () => {
    await saveMonthBundle(bundle(), sum());
    expect(await listReceipts({ memberSlug: 'ana' })).toHaveLength(1);
    expect(await listReceipts({ memberSlug: 'zed' })).toHaveLength(0);
  });

  it('reapplyAllRules após nova regra muda receitasByCashbox', async () => {
    await saveMonthBundle(bundle(), sum());
    expect((await getMonth('2026-10'))!.receitasByCashbox).toEqual({ nucleo: 10000, brecho: 20000 });
    await saveCashbox({ id: 'extra', name: 'Extra', color: '#000', active: true, isDefault: false, openingCents: 0 });
    await saveRule({ id: 'r-mens', kind: 'receita', category: 'Mensalidade', cashboxId: 'extra', priority: 1 });
    expect((await reapplyAllRules()).changed).toBe(1);
    expect((await getMonth('2026-10'))!.receitasByCashbox).toEqual({ extra: 10000, brecho: 20000 });
  });

  it('setManualCashbox move só o item e recalcula o resumo; reimportação preserva', async () => {
    await saveMonthBundle(bundle(), sum());
    await setManualCashbox('receita', 'R1', 'jovens', 0);
    expect((await getMonth('2026-10'))!.receitasByCashbox).toEqual({ jovens: 10000, brecho: 20000 });
    await setManualCashbox('despesa', 'D1', 'feirinha');
    expect((await getMonth('2026-10'))!.despesasByCashbox).toEqual({ feirinha: 5000 });
    await saveMonthBundle(bundle(), sum());
    expect((await getMonth('2026-10'))!.receitasByCashbox).toEqual({ jovens: 10000, brecho: 20000 });
  });

  it('reimportação sem relatório de formas preserva as formas de pagamento já gravadas', async () => {
    const b0 = bundle();
    b0.receipts![0].payments = [{ method: 'PIX', cents: 30000 }];
    await saveMonthBundle(b0, sum());
    await saveMonthBundle(bundle(), sum());
    expect((await listReceipts({ month: '2026-10' }))[0].payments).toEqual([{ method: 'PIX', cents: 30000 }]);
  });

  it('saveDues troca só os meses cobertos e grava agregados sem nomes', async () => {
    const item = (month: string, cents: number, paid: number) => ({ month, charge: 'M', origin: 'Mensalidade', installment: '', cents, paidCents: paid, openCents: cents - paid, status: 'x' });
    const inc = (items: ReturnType<typeof item>[], months: string[]) => ({ months, members: new Map([['ana-teste', { name: 'ANA TESTE', items }]]), totals: { expectedCents: 0, paidCents: 0, openCents: 0 } });
    await saveDues(inc([item('2026-09', 100, 100), item('2026-10', 100, 0)], ['2026-09', '2026-10']), 't1');
    await saveDues(inc([item('2026-10', 100, 100)], ['2026-10']), 't2'); // reimporta só outubro
    const d = (await listDues())['ana-teste'];
    expect(d.items.map(i => [i.month, i.paidCents])).toEqual([['2026-09', 100], ['2026-10', 100]]);
    const agg = await listDuesMonthly();
    expect(agg.map(a => [a.month, a.openCents, a.membersWithOpen])).toEqual([['2026-09', 0, 0], ['2026-10', 0, 0]]);
    expect(JSON.stringify(agg)).not.toContain('ana');
  });

  it('reimportação com total do recibo alterado ou com relatório de formas descarta formas antigas', async () => {
    const b0 = bundle();
    b0.receipts![0].payments = [{ method: 'PIX', cents: 30000 }];
    await saveMonthBundle(b0, sum());
    const b1 = bundle();
    b1.receipts![0].totalCents = 31000; b1.receipts![0].items[0].cents = 11000;
    await saveMonthBundle(b1, sum());
    expect((await listReceipts({ month: '2026-10' }))[0].payments).toBeUndefined();
    const b2 = bundle();
    b2.receipts![0].payments = [{ method: 'PIX', cents: 30000 }];
    await saveMonthBundle(b2, sum());
    const b3 = bundle(); // com pagamentos no pacote, recibo sem formas não herda as antigas
    b3.pagamentos = { month: '2026-10', receitas: [], despesas: [] };
    await saveMonthBundle(b3, sum());
    expect((await listReceipts({ month: '2026-10' }))[0].payments).toBeUndefined();
  });

  it('tipos do Real Valor: salvar guarda o anterior e Desfazer volta um passo', async () => {
    const a: [string, 'entrada' | 'saida', string, string][] = [['Preparo', 'saida', '2.1.1.03.0027', 'Preparo']];
    const b: typeof a = [['Preparo', 'saida', '2.1.1.03.0027', 'Preparo'], ['Nova', 'entrada', '1.1.1.01.0099', 'Conta Nova']];
    await saveRealValorTipos(a, []);
    await saveRealValorTipos(b, a);
    expect(await getRealValorTipos()).toEqual(b);
    expect(await undoRealValorTipos()).toEqual(a);
    expect(await getRealValorTipos()).toEqual(a);
    await expect(undoRealValorTipos()).rejects.toThrow(); // um passo só
  });
  it('saveDues remove sócio ausente do arquivo nos meses cobertos e apaga doc vazio', async () => {
    const item = (month: string) => ({ month, charge: 'M', origin: 'Mensalidade', installment: '', cents: 100, paidCents: 0, openCents: 100, status: 'x' });
    const inc = (slugs: string[], months: string[]) => ({ months, members: new Map(slugs.map(s => [s, { name: s, items: months.map(item) }])), totals: { expectedCents: 0, paidCents: 0, openCents: 0 } });
    await saveDues(inc(['a', 'b'], ['2026-10']), 't1');
    await saveDues(inc(['a'], ['2026-10']), 't2');
    expect(Object.keys(await listDues())).toEqual(['a']);
    expect((await listDuesMonthly())[0]).toMatchObject({ month: '2026-10', openCents: 100, membersWithOpen: 1 });
  });

  it('reimportar o mesmo arquivo, agora lido como final, limpa o prévio gravado sem confirmação', async () => {
    const hash = { x: 'h' }, src: ParsedFile[] = [{ name: 'Balancete.pdf', sha256: 'h', kind: 'balancete', month: null, buf: new ArrayBuffer(0) }];
    const pre = bundle(); pre.balancete = { ...bal, preliminary: true }; pre.sources = src;
    await saveMonthBundle(pre, { ...sum(), sourceHashes: { balancete: 'h' } });
    expect((await getMonth('2026-10'))!.balancete.preliminary).toBe(true);
    await saveMonthBundle({ ...bundle(), sources: src }, { ...sum(), sourceHashes: { balancete: 'h', ...hash } }); // sem overrides
    expect((await getMonth('2026-10'))!.balancete.preliminary).toBeUndefined();
  });

  it('balancete prévio não substitui mês final; final substitui prévio', async () => {
    await saveMonthBundle(bundle(), sum());
    const pre = bundle(); pre.balancete = { ...bal, preliminary: true };
    await expect(saveMonthBundle(pre, sum())).rejects.toThrow(/prévio/);
    expect((await getMonth('2026-10'))!.balancete.preliminary).toBeUndefined();
    await wipe(); await seedDefaults();
    await saveMonthBundle(pre, sum());
    await saveMonthBundle(bundle(), sum());
    expect((await getMonth('2026-10'))!.balancete.preliminary).toBeUndefined();
  });

  describe('mês já gravado: arquivo sozinho', () => {
    const only = (p: Partial<MonthBundle>): MonthBundle => ({ month: '2026-10', attachments: [], problems: [], warnings: [], ...p });
    const meta = (h: Record<string, string>) => ({ sourceHashes: h, importedAt: '2026-11-20T00:00:00Z' });

    it('mês não gravado ainda exige os três obrigatórios', async () => {
      await expect(saveMonthBundle(only({ bank: { accountId: '1', start: '2026-10-01', end: '2026-10-31', txs: [] } }), meta({ ofx: 'o' }))).rejects.toThrow(/incompleto/);
    });

    it('OFX sozinho troca as transações do mês e mantém o resto', async () => {
      await saveMonthBundle(bundle(), sum());
      await saveMonthBundle(only({ bank: { accountId: '1', start: '2026-10-01', end: '2026-10-31', txs: [{ fitid: 'F9', date: '2026-10-09', month: '2026-10', cents: 700, type: 'CREDIT', memo: 'm' }] } }), meta({ ofx: 'o2' }));
      expect((await listBankTx('2026-10')).map(t => t.fitid)).toEqual(['F9']);
      expect((await listReceipts({ month: '2026-10' })).map(r => r.number)).toEqual(['R1']);
      const m = (await getMonth('2026-10'))!;
      expect(m.sourceHashes).toEqual({ x: 'h', ofx: 'o2' });
      expect(m.check).toMatchObject({ xlsxReceitasCents: 30000, xlsxDespesasCents: 5000, receitasMatch: true });
    });

    it('Forma de pagamento sozinha entra nos lançamentos gravados e nos totais por forma', async () => {
      await saveMonthBundle(bundle(), sum());
      await saveMonthBundle(only({ pagamentos: { month: '2026-10', receitas: [{ number: 'R1', method: 'PIX', cents: 30000 }], despesas: [{ date: '2026-10-03', supplier: 'F', category: 'Água', method: 'Boleto', cents: 5000 }] } }), meta({ pagamentos: 'p' }));
      expect((await listReceipts({ month: '2026-10' }))[0].payments).toEqual([{ method: 'PIX', cents: 30000 }]);
      expect((await listExpenses('2026-10'))[0].payments).toEqual([{ method: 'Boleto', cents: 5000 }]);
      expect(await getMonth('2026-10')).toMatchObject({ receitasByMethod: { PIX: 30000 }, despesasByMethod: { Boleto: 5000 } });
    });

    it('Receitas sozinhas trocam só as receitas e preservam a caixa manual', async () => {
      await saveMonthBundle(bundle(), sum());
      await setManualCashbox('receita', 'R1', 'jovens', 0);
      await saveMonthBundle(only({ receipts: structuredClone(receipts) }), meta({ receitas: 'r2' }));
      const [r] = await listReceipts({ month: '2026-10' });
      expect(r.items[0]).toMatchObject({ cashboxId: 'jovens', manualCashbox: true });
      expect((await listExpenses('2026-10')).map(e => e.number)).toEqual(['D1']);
      expect(await listBankTx('2026-10')).toHaveLength(1);
      expect((await getMonth('2026-10'))!.check).toMatchObject({ xlsxReceitasCents: 30000, receitasMatch: true, despesasMatch: true });
    });

    it('trocar arquivo já gravado exige a confirmação substitui-arquivo (guarda no repositório)', async () => {
      const src = (sha: string) => [{ name: `D-${sha}.xlsx`, sha256: sha, kind: 'despesas' as const, month: null, buf: new ArrayBuffer(0) }];
      await saveMonthBundle({ ...bundle(), sources: src('d1') }, meta({ despesas: 'd1' }));
      await saveMonthBundle(only({ expenses: structuredClone(expenses), sources: src('d1') }), meta({ despesas: 'd1' })); // mesmo arquivo: sem confirmação
      await expect(saveMonthBundle(only({ expenses: structuredClone(expenses), sources: src('d2') }), meta({ despesas: 'd2' }))).rejects.toThrow(/confirme a substituição/);
      expect((await getMonth('2026-10'))!.sourceHashes.despesas).toBe('d1');
      const ov = [{ kind: 'despesas', reason: 'substitui-arquivo', at: 't' }];
      await saveMonthBundle(only({ expenses: structuredClone(expenses), sources: src('d2') }), meta({ despesas: 'd2' }), ov);
      expect(await getMonth('2026-10')).toMatchObject({ sourceHashes: { despesas: 'd2' }, overrides: ov });
    });

    it('forma de pagamento sozinha devolve os avisos de divergência', async () => {
      await saveMonthBundle(bundle(), sum());
      const r = await saveMonthBundle(only({ pagamentos: { month: '2026-10', receitas: [{ number: 'R1', method: 'PIX', cents: 100 }], despesas: [] } }), meta({ pagamentos: 'p' }));
      expect(r.warnings.join('|')).toMatch(/R1 soma 100/);
    });

    it('arquivo sozinho não reaplica regras de caixa ao que veio do gravado', async () => {
      await saveMonthBundle(bundle(), sum());
      const [r] = await listReceipts({ month: '2026-10' });
      await setDoc(doc(db, 'receipts', 'R1'), { ...r, items: r.items.map((i, k) => (k === 1 ? { ...i, cashboxId: 'feirinha' } : i)), bundleMonth: '2026-10' }); // regra Bazar diria brecho
      await saveMonthBundle(only({ bank: { accountId: '1', start: '2026-10-01', end: '2026-10-31', txs: [] } }), meta({ ofx: 'o' }));
      expect((await listReceipts({ month: '2026-10' }))[0].items[1].cashboxId).toBe('feirinha');
    });

    it('recusa arquivo sozinho se os lançamentos gravados não puderem ser lidos', async () => {
      await saveMonthBundle(bundle(), sum());
      await deleteDoc(doc(db, 'receipts', 'R1'));
      await expect(saveMonthBundle(only({ bank: { accountId: '1', start: '2026-10-01', end: '2026-10-31', txs: [] } }), meta({ ofx: 'o' }))).rejects.toThrow(/lançamentos gravados/);
    });

    it('data de importação por tipo: só o tipo importado muda', async () => {
      await saveMonthBundle(bundle(), sum());
      await saveMonthBundle(only({ bank: { accountId: '1', start: '2026-10-01', end: '2026-10-31', txs: [] } }), meta({ ofx: 'o' }));
      expect((await getMonth('2026-10'))!.importedAtByKind).toMatchObject({ balancete: '2026-11-01T00:00:00Z', receitas: '2026-11-01T00:00:00Z', ofx: '2026-11-20T00:00:00Z' });
    });

    it('balancete prévio sobre final só com substituição confirmada, que fica registrada', async () => {
      await saveMonthBundle(bundle(), sum());
      // o prévio é sempre outro arquivo (hash diferente do final gravado)
      const pre = only({ balancete: { ...bal, preliminary: true }, sources: [{ name: 'Balancete prévio.pdf', sha256: 'b2', kind: 'balancete', month: null, buf: new ArrayBuffer(0) }] });
      await expect(saveMonthBundle(pre, meta({ balancete: 'b2' }))).rejects.toThrow(/confirme a substituição|prévio/);
      await expect(saveMonthBundle({ ...pre, sources: [] }, meta({ balancete: 'b2' }))).rejects.toThrow(/prévio/);
      const ov = [{ kind: 'balancete', reason: 'previo-sobre-final', at: '2026-11-20T00:00:00Z' }];
      await saveMonthBundle(pre, meta({ balancete: 'b2' }), ov);
      const m = (await getMonth('2026-10'))!;
      expect(m.balancete.preliminary).toBe(true);
      expect(m.overrides).toEqual(ov);
      expect(m.sourceHashes.balancete).toBe('b2');
      expect((await listReceipts({ month: '2026-10' })).map(r => r.number)).toEqual(['R1']);
      await reapplyAllRules();
      expect((await getMonth('2026-10'))!.overrides).toEqual(ov);
    });
  });
});
