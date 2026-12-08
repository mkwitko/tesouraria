import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc, type Firestore } from 'firebase/firestore';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';

const ADMIN = 'tes.mestrejosecarvalho@udv.org.br';
let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-tesouraria', firestore: { rules: readFileSync('firestore.rules', 'utf8') } });
});
afterAll(() => env.cleanup());

const as = (email: string, verified: boolean) => env.authenticatedContext('u1', { email, email_verified: verified }).firestore();

describe('firestore.rules', () => {
  it('anônimo nega leitura e escrita', async () => {
    const db = env.unauthenticatedContext().firestore();
    await assertFails(db.doc('months/2026-10').get());
    await assertFails(db.doc('months/2026-10').set({ a: 1 }));
  });
  it('admin sem e-mail verificado nega', async () => {
    const db = as(ADMIN, false);
    await assertFails(db.doc('months/2026-10').get());
    await assertFails(db.doc('months/2026-10').set({ a: 1 }));
  });
  it('e-mail fora da lista nega, mesmo verificado', async () => {
    const db = as('outro@udv.org.br', true);
    await assertFails(db.doc('months/2026-10').get());
    await assertFails(db.doc('months/2026-10').set({ a: 1 }));
  });
  it('admin verificado lê e escreve months', async () => {
    const db = as(ADMIN, true);
    await assertSucceeds(db.doc('months/2026-10').set({ a: 1 }));
    await assertSucceeds(db.doc('months/2026-10').get());
  });
  it('admin cria snapshot, mas update e delete negam', async () => {
    const db = as(ADMIN, true);
    await assertSucceeds(db.doc('snapshots/s1').set({ a: 1 }));
    await assertSucceeds(db.doc('snapshots/s1').get());
    await assertFails(db.doc('snapshots/s1').update({ a: 2 }));
    await assertFails(db.doc('snapshots/s1').delete());
  });
  it('snapshotMeta: admin arquiva e desarquiva com o próprio e-mail e a hora do servidor; nunca apaga', async () => {
    const db = as(ADMIN, true);
    await assertSucceeds(setDoc(doc(db, 'snapshots/m1'), { a: 1 }));
    await assertSucceeds(setDoc(doc(db, 'snapshotMeta/m1'), { archived: true, at: serverTimestamp(), by: ADMIN }));
    await assertSucceeds(setDoc(doc(db, 'snapshotMeta/m1'), { archived: false, at: serverTimestamp(), by: ADMIN }));
    await assertFails(setDoc(doc(db, 'snapshotMeta/m1'), { archived: true, at: serverTimestamp(), by: 'outro@udv.org.br' }));
    await assertFails(setDoc(doc(db, 'snapshotMeta/m1'), { archived: true, at: serverTimestamp(), by: ADMIN, extra: 1 }));
    await assertFails(setDoc(doc(db, 'snapshotMeta/nao-existe'), { archived: true, at: serverTimestamp(), by: ADMIN }));
    await assertFails(deleteDoc(doc(db, 'snapshotMeta/m1')));
    await assertFails(setDoc(doc(as('outro@udv.org.br', true), 'snapshotMeta/m1'), { archived: true, at: serverTimestamp(), by: 'outro@udv.org.br' }));
  });
  it('snapshot não pode ser sobrescrito nem por não-admin', async () => {
    await assertFails(as('outro@udv.org.br', true).doc('snapshots/s1').set({ a: 3 }));
  });
  it('dues e duesMonthly: só admin verificado lê e escreve', async () => {
    const ok = as(ADMIN, true);
    for (const p of ['dues/ana-teste', 'duesMonthly/2026-11']) {
      await assertSucceeds(ok.doc(p).set({ a: 1 }));
      await assertSucceeds(ok.doc(p).get());
      await assertFails(as('outro@udv.org.br', true).doc(p).get());
      await assertFails(as('outro@udv.org.br', true).doc(p).set({ a: 2 }));
      await assertFails(as(ADMIN, false).doc(p).get());
      await assertFails(env.unauthenticatedContext().firestore().doc(p).get());
    }
  });
  it('settings/realValorTipos: só admin verificado lê e escreve', async () => {
    const row = { descricao: 'Preparo', tipo: 'saida', code: '2.1.1.03.0027', nome: 'Preparo' };
    await assertSucceeds(as(ADMIN, true).doc('settings/realValorTipos').set({ rows: [row] }));
    await assertSucceeds(as(ADMIN, true).doc('settings/realValorTiposAnterior').set({ rows: [row] }));
    await assertSucceeds(as(ADMIN, true).doc('settings/realValorTipos').get());
    await assertFails(as('outro@udv.org.br', true).doc('settings/realValorTipos').set({ rows: [] }));
    await assertFails(as('outro@udv.org.br', true).doc('settings/realValorTiposAnterior').get());
    await assertFails(as(ADMIN, false).doc('settings/realValorTipos').get());
    await assertFails(env.unauthenticatedContext().firestore().doc('settings/realValorTipos').get());
  });
  it('scenarios: admin cria, altera e apaga; demais negam', async () => {
    const ok = as(ADMIN, true), sc = { name: 'Alimentação −10%', adjustments: [], items: [], horizon: 12, updatedAt: '2026-12-01T00:00:00Z' };
    await assertSucceeds(ok.doc('scenarios/c1').set(sc));
    await assertSucceeds(ok.doc('scenarios/c1').update({ horizon: 24 }));
    await assertSucceeds(ok.doc('scenarios/c1').get());
    for (const db of [as('outro@udv.org.br', true), as(ADMIN, false), env.unauthenticatedContext().firestore()]) {
      await assertFails(db.doc('scenarios/c1').get());
      await assertFails(db.doc('scenarios/c2').set(sc));
      await assertFails(db.doc('scenarios/c1').update({ horizon: 6 }));
      await assertFails(db.doc('scenarios/c1').delete());
    }
    await assertSucceeds(ok.doc('scenarios/c1').delete());
  });
  it('exportLog: admin só cria (próprio e-mail, hora do servidor); ninguém altera nem apaga', async () => {
    const fs = (email: string, verified = true) => as(email, verified) as unknown as Firestore;
    const ok = fs(ADMIN);
    const log = (byEmail = ADMIN, extra = {}) => ({ kind: 'inadimplencia-csv', at: serverTimestamp(), rowCount: 3, byEmail, ...extra });
    await assertSucceeds(setDoc(doc(ok, 'exportLog/e1'), log()));
    await assertSucceeds(getDoc(doc(ok, 'exportLog/e1')));
    await assertFails(updateDoc(doc(ok, 'exportLog/e1'), { rowCount: 9 }));
    await assertFails(setDoc(doc(ok, 'exportLog/e1'), log()));
    await assertFails(deleteDoc(doc(ok, 'exportLog/e1')));
    await assertFails(setDoc(doc(ok, 'exportLog/e2'), log('outro@udv.org.br')));
    await assertFails(setDoc(doc(ok, 'exportLog/e3'), { ...log(), at: '2020-01-01T00:00:00Z' }));
    await assertFails(setDoc(doc(ok, 'exportLog/e4'), log(ADMIN, { nomes: ['Ana'] })));
    await assertFails(setDoc(doc(ok, 'exportLog/e8'), log(ADMIN, { kind: 'outro' })));
    await assertFails(setDoc(doc(ok, 'exportLog/e9'), log(ADMIN, { rowCount: -1 })));
    await assertFails(setDoc(doc(ok, 'exportLog/e10'), log(ADMIN, { rowCount: 1.5 })));
    await assertFails(setDoc(doc(ok, 'exportLog/e5'), { kind: 'x', at: serverTimestamp(), byEmail: ADMIN }));
    await assertFails(setDoc(doc(fs('outro@udv.org.br'), 'exportLog/e6'), log('outro@udv.org.br')));
    await assertFails(setDoc(doc(fs(ADMIN, false), 'exportLog/e7'), log()));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore() as unknown as Firestore, 'exportLog/e1')));
  });
  it('budgets: admin verificado grava e apaga; outro não apaga', async () => {
    await assertSucceeds(as(ADMIN, true).doc('budgets/2027').set({ year: 2027 }));
    await assertFails(as('outro@udv.org.br', true).doc('budgets/2027').delete());
    await assertSucceeds(as(ADMIN, true).doc('budgets/2027').delete());
  });
  it('aiLog: admin só cria (chaves exatas, próprio e-mail, hora do servidor); nada altera, apaga ou escreve pelo curinga', async () => {
    const ok = as(ADMIN, true) as unknown as Firestore;
    const log = (byEmail = ADMIN, extra = {}) => ({ prompt: 'mover cartão', ops: [{ op: 'rename' }], message: 'ok', at: serverTimestamp(), byEmail, ...extra });
    await assertSucceeds(setDoc(doc(ok, 'aiLog/a1'), log()));
    await assertSucceeds(getDoc(doc(ok, 'aiLog/a1')));
    await assertFails(setDoc(doc(ok, 'aiLog/a2'), log('outro@udv.org.br')));
    await assertFails(updateDoc(doc(ok, 'aiLog/a1'), { message: 'x' }));
    await assertFails(deleteDoc(doc(ok, 'aiLog/a1')));
    await assertFails(setDoc(doc(ok, 'aiLog/a3'), log(ADMIN, { extra: 1 })));
    await assertFails(setDoc(doc(ok, 'aiLog/a4'), log(ADMIN, { prompt: 'x'.repeat(2001) })));
    await assertFails(setDoc(doc(ok, 'aiLog/a6'), log(ADMIN, { message: 'x'.repeat(5001) })));
    await assertFails(setDoc(doc(ok, 'aiLog/a7'), log(ADMIN, { ops: Array(51).fill({}) })));
    await assertFails(setDoc(doc(ok, 'aiLog/a5'), { ...log(), at: '2020-01-01T00:00:00Z' }));
  });
});
