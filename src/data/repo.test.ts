// Requer emuladores (pnpm test:emulator)
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { collection, getDocs } from 'firebase/firestore';
import { auth, db } from './firebase';
import { getMonth, listBankTx, listDues, listDuesMonthly, saveDues, listExpenses, listReceipts, reapplyAllRules, saveCashbox, saveMonthBundle, saveRule, seedDefaults, setManualCashbox } from './repo';
import { buildMonthSummary } from '../domain/summary';
import type { Balancete, Expense, Receipt } from '../domain/types';
import type { MonthBundle } from '../import/bundle';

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

  it('saveMonthBundle recusa pacote sem balancete, receitas ou despesas e não altera o mês', async () => {
    await saveMonthBundle(bundle(), sum());
    for (const k of ['balancete', 'receipts', 'expenses'] as const) {
      const b = bundle(); delete b[k];
      await expect(saveMonthBundle(b, sum())).rejects.toThrow();
    }
    expect((await getMonth('2026-10'))!.check.xlsxReceitasCents).toBe(30000);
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

  it('saveDues remove sócio ausente do arquivo nos meses cobertos e apaga doc vazio', async () => {
    const item = (month: string) => ({ month, charge: 'M', origin: 'Mensalidade', installment: '', cents: 100, paidCents: 0, openCents: 100, status: 'x' });
    const inc = (slugs: string[], months: string[]) => ({ months, members: new Map(slugs.map(s => [s, { name: s, items: months.map(item) }])), totals: { expectedCents: 0, paidCents: 0, openCents: 0 } });
    await saveDues(inc(['a', 'b'], ['2026-10']), 't1');
    await saveDues(inc(['a'], ['2026-10']), 't2');
    expect(Object.keys(await listDues())).toEqual(['a']);
    expect((await listDuesMonthly())[0]).toMatchObject({ month: '2026-10', openCents: 100, membersWithOpen: 1 });
  });

  it('balancete prévio não substitui mês final; final substitui prévio', async () => {
    await saveMonthBundle(bundle(), sum());
    const pre = bundle(); pre.balancete = { ...bal, preliminary: true };
    await expect(saveMonthBundle(pre, sum())).rejects.toThrow(/prévio/);
    expect((await getMonth('2026-10'))!.balancete.preliminary).toBeUndefined();
    await wipe(); await seedDefaults();
    await saveMonthBundle(pre, { ...sum(), balancete: pre.balancete });
    await saveMonthBundle(bundle(), sum());
    expect((await getMonth('2026-10'))!.balancete.preliminary).toBeUndefined();
  });
});
