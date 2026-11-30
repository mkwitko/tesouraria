import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, it } from 'vitest';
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
});
