// Requer emuladores (pnpm test:emulator)
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { collection, getDocs } from 'firebase/firestore';
import { auth, db } from './firebase';
import { getMonth, listReceipts, reapplyAllRules, saveCashbox, saveMonthBundle, saveRule, seedDefaults } from './repo';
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
const bundle = (): MonthBundle => ({ month: '2026-10', balancete: bal, receipts: structuredClone(receipts), expenses: structuredClone(expenses), bank: { accountId: '1', start: '2026-10-01', end: '2026-10-31', txs: [{ fitid: 'F1', date: '2026-10-02', month: '2026-10', cents: 100, type: 'CREDIT', memo: 'm' }] }, attachments: [], problems: [] });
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
  it('saveMonthBundle duas vezes não duplica documentos', async () => {
    await saveMonthBundle(bundle(), sum());
    const n = await count();
    await saveMonthBundle(bundle(), sum());
    expect(await count()).toBe(n);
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
});
