import {
  addDoc, collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where, writeBatch,
  type DocumentData, type Query, type WriteBatch,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import { tipoValido, TIPOS_PADRAO, type Tipo } from '../domain/tipos';
import { hasLegacyPending, type AccountMap, type AccountMapEntry } from '../domain/accounts';
import { applyRules, DEFAULT_CASHBOXES, DEFAULT_RULES } from '../domain/cashboxes';
import { duesMonthly, mergeDues, type DuesImport } from '../domain/dues';
import { buildMonthSummary } from '../domain/summary';
import { migrateHealth } from '../domain/health';
import { AREAS_VERSION, DEFAULT_AREAS, migrateAreas, parseAreas, type Area } from '../domain/areas';
import { parseBudget, withPrevious, type Budget, type BudgetData } from '../domain/budget';
import { DEFAULT_HEALTH } from '../domain/types';
import type {
  BankTx, Cashbox, CashboxRule, DuesDoc, DuesMonthly, Expense, ForecastItem, HealthSettings, Month, MonthOverride, MonthSummary, PresentationSnapshot, Receipt,
} from '../domain/types';
import { completeBundle, type MonthBundle } from '../import/bundle';
import { replacedSources } from '../import/coverage';

const BATCH_MAX = 450;
// documentos guardam o mês do pacote importado, para recalcular o resumo sem depender da data do item
type Stored<T> = T & { bundleMonth?: Month };

const col = (n: string) => collection(db, n);
const data = <T>(q: Query<DocumentData>) => getDocs(q).then(s => s.docs.map(d => d.data() as T));
const all = <T>(n: string) => data<T>(col(n));

async function commit(ops: ((b: WriteBatch) => void)[]) {
  for (let i = 0; i < ops.length; i += BATCH_MAX) {
    const b = writeBatch(db);
    ops.slice(i, i + BATCH_MAX).forEach(o => o(b));
    await b.commit();
  }
}

async function cashboxConfig() {
  const [boxes, rules] = await Promise.all([listCashboxes(), listRules()]);
  const defaultId = (boxes.find(c => c.isDefault) ?? DEFAULT_CASHBOXES.find(c => c.isDefault)!).id;
  return { rules, defaultId };
}

// chave estável do item: beneficiário + descrição + valor + nº da ocorrência entre itens idênticos
const itemKeys = (items: Receipt['items']) => {
  const seen = new Map<string, number>();
  return items.map(i => {
    const base = `${i.memberSlug}|${i.description}|${i.cents}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return `${base}|${n}`;
  });
};

// preserva a caixa manual de itens já gravados, casando pela chave estável (não pela posição)
function keepManual(r: Receipt, old: Receipt | undefined, keepPay: boolean): Receipt {
  if (!old) return r;
  const prev = new Map(itemKeys(old.items).map((k, j) => [k, old.items[j]]));
  const keys = itemKeys(r.items);
  return { ...r, items: r.items.map((i, k) => {
    const o = prev.get(keys[k]);
    return o?.manualCashbox ? { ...i, cashboxId: o.cashboxId, manualCashbox: true } : i;
  }), ...(keepPay && !r.payments && old.payments && old.totalCents === r.totalCents && { payments: old.payments }) };
}

/** Lançamentos gravados de um mês importado (pelo mês do pacote). */
export async function loadMonthEntries(month: Month): Promise<{ receipts: Stored<Receipt>[]; expenses: Stored<Expense>[] }> {
  const [receipts, expenses] = await Promise.all([
    data<Stored<Receipt>>(query(col('receipts'), where('bundleMonth', '==', month))),
    data<Stored<Expense>>(query(col('expenses'), where('bundleMonth', '==', month))),
  ]);
  return { receipts, expenses };
}

/** Campos do mês que não vêm do resumo calculado e precisam sobreviver a cada regravação. */
const monthExtras = (m: MonthSummary) => ({ ...(m.overrides && { overrides: m.overrides }), ...(m.importedAtByKind && { importedAtByKind: m.importedAtByKind }), ...(m.paymentsScope && { paymentsScope: m.paymentsScope }) });

/**
 * Grava o mês. Num mês já gravado o pacote pode ser parcial (um arquivo sozinho): o resto vem do que está gravado,
 * sem reaplicar as regras de caixa ao que não foi importado agora.
 * `overrides` = substituições confirmadas pelo usuário; ficam registradas no mês. Prévio sobre final e troca de um
 * arquivo já gravado exigem a sua (guarda aqui, não só na tela). Devolve os avisos (ex.: forma de pagamento).
 */
export async function saveMonthBundle(input: MonthBundle, summary: Pick<MonthSummary, 'sourceHashes' | 'importedAt'>, overrides: MonthOverride[] = []): Promise<{ warnings: string[] }> {
  const cur = await getMonth(input.month);
  const fromR = !input.receipts, fromE = !input.expenses;
  let b = input;
  if (cur) {
    const unconfirmed = replacedSources(input.sources, cur.sourceHashes).filter(f => !overrides.some(o => o.kind === f.kind && (o.reason === 'substitui-arquivo' || (f.kind === 'balancete' && o.reason === 'previo-sobre-final')))); // prévio sobre final já confirma a troca do balancete
    if (unconfirmed.length) throw new Error(`O mês já tem ${unconfirmed.map(f => f.kind).join(', ')} importado; confirme a substituição para trocar o arquivo`);
  }
  if (!b.balancete || !b.receipts || !b.expenses) {
    if (!cur) throw new Error('Pacote incompleto (balancete, receitas e despesas são obrigatórios): não é possível gravar o mês');
    const { receipts: rs, expenses: es } = await loadMonthEntries(b.month);
    if ((fromR && !rs.length && cur.receiptCount > 0) || (fromE && !es.length && cur.check.xlsxDespesasCents !== 0)) {
      throw new Error('Não foi possível ler os lançamentos gravados deste mês; importe Balancete, Receitas e Despesas juntos');
    }
    b = completeBundle(b, { balancete: cur.balancete, receipts: rs, expenses: es });
  }
  if (!b.balancete || !b.receipts || !b.expenses) throw new Error('Pacote incompleto');
  if (hasLegacyPending(b)) throw new Error('Há contas do Real Valor antigo sem conta atual correspondente; mapeie-as em Configurações');
  if (b.balancete.preliminary && cur && !cur.balancete.preliminary && !overrides.some(o => o.reason === 'previo-sobre-final')) throw new Error('O mês já tem balancete final; um balancete prévio não pode substituí-lo');
  const { rules, defaultId } = await cashboxConfig();
  const oldR = new Map((await Promise.all((b.receipts ?? []).map(r => getDoc(doc(db, 'receipts', r.number))))).filter(s => s.exists()).map(s => [s.id, s.data() as Receipt]));
  const oldE = new Map((await Promise.all((b.expenses ?? []).map(e => getDoc(doc(db, 'expenses', e.number))))).filter(s => s.exists()).map(s => [s.id, s.data() as Expense]));
  const ruled = applyRules(
    (b.receipts ?? []).map(r => keepManual(r, oldR.get(r.number), !b.pagamentos || b.pagamentos.scope === 'despesas')),
    (b.expenses ?? []).map(e => {
      const o = oldE.get(e.number);
      const kept = (!b.pagamentos || b.pagamentos.scope === 'receitas') && !e.payments && o?.payments && o.cents === e.cents ? { ...e, payments: o.payments } : e; // reimportação sem relatório de formas preserva as formas já gravadas
      return o?.manualCashbox && o.cents === e.cents ? { ...kept, cashboxId: o.cashboxId, manualCashbox: true } : kept;
    }),
    rules, defaultId,
  );
  // regras de caixa só para o que foi importado agora; o que veio do gravado mantém a caixa gravada
  const merged = { receipts: fromR ? b.receipts : ruled.receipts, expenses: fromE ? b.expenses : ruled.expenses };
  // arquivos de origem: os novos substituem os do mesmo tipo; os demais continuam valendo
  const sum: MonthSummary = buildMonthSummary(b.balancete, merged.receipts, merged.expenses, { ...cur?.sourceHashes, ...summary.sourceHashes }, summary.importedAt);
  if (input.pagamentos && !input.pagamentos.scope) delete sum.sourceHashes.pagamentos2; // XLSX completo substitui também o C3
  const allOverrides = [...(cur?.overrides ?? []), ...overrides];
  if (allOverrides.length) sum.overrides = allOverrides;
  // data de importação por tipo: só os tipos deste pacote ganham data nova (meses antigos herdam a data do mês)
  const prevAt = cur?.importedAtByKind ?? (cur ? Object.fromEntries([...new Set(['balancete', 'receitas', 'despesas', ...Object.keys(cur.sourceHashes ?? {})])].map(k => [k, cur.importedAt])) : {});
  const nowKinds = [input.balancete && 'balancete', input.receipts && 'receitas', input.expenses && 'despesas', input.bank && 'ofx', input.pagamentos && 'pagamentos'].filter(Boolean) as string[];
  sum.importedAtByKind = { ...prevAt, ...Object.fromEntries(nowKinds.map(k => [k, summary.importedAt])) };
  // forma de pagamento parcial (Real Valor antigo: A7 receitas, C3 despesas): a cobertura confere só o que o escopo cobre; A7 e C3 em importações separadas somam 'ambos'
  const scope = input.pagamentos ? input.pagamentos.scope : cur?.paymentsScope;
  const both = input.pagamentos && scope && cur?.paymentsScope && cur.paymentsScope !== scope ? 'ambos' : scope;
  if (both) sum.paymentsScope = both;
  const members = new Map<string, string>();
  for (const r of merged.receipts) for (const i of r.items) members.set(i.memberSlug, i.beneficiary);

  // remove do mês o que sumiu do novo pacote, apenas para os tipos presentes nele
  const stale = async (name: string, kept: string[] | undefined) => {
    if (!kept) return [];
    const keep = new Set(kept);
    return (await getDocs(query(col(name), where('bundleMonth', '==', b.month)))).docs.filter(d => !keep.has(d.id)).map(d => (w: WriteBatch) => w.delete(d.ref));
  };
  const removals = [
    ...await stale('receipts', b.receipts?.map(r => r.number)),
    ...await stale('expenses', b.expenses?.map(e => e.number)),
    ...await stale('bankTx', b.bank?.txs.map(t => t.fitid)),
  ];
  const ops: ((w: WriteBatch) => void)[] = [
    ...removals,
    ...merged.receipts.map(r => (w: WriteBatch) => w.set(doc(db, 'receipts', r.number), { ...r, bundleMonth: b.month })),
    ...merged.expenses.map(e => (w: WriteBatch) => w.set(doc(db, 'expenses', e.number), { ...e, bundleMonth: b.month })),
    ...(b.bank?.txs ?? []).map(t => (w: WriteBatch) => w.set(doc(db, 'bankTx', t.fitid), { ...t, bundleMonth: b.month })),
    ...[...(b.sources ?? []), ...b.attachments].map(a => (w: WriteBatch) => w.set(doc(db, 'documents', a.sha256), { name: a.name, kind: a.kind, month: b.month, importedAt: sum.importedAt }, { merge: true })),
    ...[...members].map(([slug, name]) => (w: WriteBatch) => w.set(doc(db, 'members', slug), { name }, { merge: true })),
    w => w.set(doc(db, 'months', b.month), sum), // por último: meio-import não aparece como completo
  ];
  await commit(ops);
  return { warnings: b.warnings };
}

export const listMonths = () => all<MonthSummary>('months').then(m => m.sort((a, b) => a.month.localeCompare(b.month)));
export const getMonth = (m: Month) => getDoc(doc(db, 'months', m)).then(s => (s.exists() ? (s.data() as MonthSummary) : null));

export function listReceipts(f: { month?: Month; memberSlug?: string } = {}) {
  const c = [f.month && where('month', '==', f.month), f.memberSlug && where('memberSlugs', 'array-contains', f.memberSlug)].filter(Boolean) as ReturnType<typeof where>[];
  return data<Receipt>(query(col('receipts'), ...c));
}
export const listExpenses = (month?: Month) => data<Expense>(month ? query(col('expenses'), where('month', '==', month)) : col('expenses'));
export const listBankTx = (month: Month) => data<BankTx>(query(col('bankTx'), where('month', '==', month)));
export const listMembers = () => getDocs(col('members')).then(s => s.docs.map(d => ({ slug: d.id, name: d.data().name as string })));
export const mergeMember = (from: string, to: string) => setDoc(doc(db, 'aliases', from), { to });
export const listAliases = () => getDocs(col('aliases')).then(s => Object.fromEntries(s.docs.map(d => [d.id, d.data().to as string])) as Record<string, string>);

export interface DocumentRef { sha256: string; name: string; kind?: string; month: Month; key?: string; size?: number; importedAt?: string }
export const listDocuments = () => getDocs(col('documents')).then(s => s.docs.map(d => ({ sha256: d.id, ...d.data() }) as DocumentRef));

/** Troca manual de caixa de um item (receita: item `index`; despesa: o lançamento) e recalcula o resumo do mês, atomicamente. */
export async function setManualCashbox(kind: 'receita' | 'despesa', number: string, cashboxId: string, index = 0): Promise<void> {
  const ref = doc(db, kind === 'receita' ? 'receipts' : 'expenses', number);
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error('Lançamento não encontrado');
  const cur = snap.data() as Stored<Receipt> & Stored<Expense>;
  const m = cur.bundleMonth ?? cur.month;
  const month = await getMonth(m);
  if (!month) throw new Error('Mês não importado');
  const next = kind === 'receita'
    ? { ...cur, items: cur.items.map((i, k) => (k === index ? { ...i, cashboxId, manualCashbox: true } : i)) }
    : { ...cur, cashboxId, manualCashbox: true };
  const [rs, es] = await Promise.all([
    data<Stored<Receipt>>(query(col('receipts'), where('bundleMonth', '==', m))),
    data<Stored<Expense>>(query(col('expenses'), where('bundleMonth', '==', m))),
  ]);
  const sum = buildMonthSummary(month.balancete, rs.map(r => (kind === 'receita' && r.number === number ? (next as Stored<Receipt>) : r)), es.map(e => (kind === 'despesa' && e.number === number ? (next as Stored<Expense>) : e)), month.sourceHashes, month.importedAt);
  const b = writeBatch(db);
  b.set(ref, next);
  b.set(doc(db, 'months', m), { ...sum, ...monthExtras(month) });
  await b.commit();
}

export const listCashboxes = () => all<Cashbox>('cashboxes');
export const saveCashbox = (c: Cashbox) => setDoc(doc(db, 'cashboxes', c.id), c);
export const listRules = () => all<CashboxRule>('rules');
export const saveRule = (r: CashboxRule) => setDoc(doc(db, 'rules', r.id), r);
export const deleteRule = (id: string) => deleteDoc(doc(db, 'rules', id));

export async function reapplyAllRules(): Promise<{ changed: number }> {
  const { rules, defaultId } = await cashboxConfig();
  const [receipts, expenses] = await Promise.all([all<Stored<Receipt>>('receipts'), all<Stored<Expense>>('expenses')]);
  const next = applyRules(receipts, expenses, rules, defaultId);
  const ops: ((w: WriteBatch) => void)[] = [];
  const nr = next.receipts as Stored<Receipt>[], ne = next.expenses as Stored<Expense>[];
  nr.forEach((r, k) => { if (r.items.some((i, j) => i.cashboxId !== receipts[k].items[j].cashboxId)) ops.push(w => w.set(doc(db, 'receipts', r.number), r)); });
  ne.forEach((e, k) => { if (e.cashboxId !== expenses[k].cashboxId) ops.push(w => w.set(doc(db, 'expenses', e.number), e)); });
  const changed = ops.length;
  for (const m of await listMonths()) {
    const rs = nr.filter(r => (r.bundleMonth ?? r.month) === m.month), es = ne.filter(e => (e.bundleMonth ?? e.month) === m.month);
    const s = buildMonthSummary(m.balancete, rs, es, m.sourceHashes, m.importedAt);
    ops.push(w => w.set(doc(db, 'months', m.month), { ...s, ...monthExtras(m) }));
  }
  await commit(ops);
  return { changed };
}

/** Fornecedores que o tesoureiro liberou para aparecer pelo nome na apresentação (só nomes; settings/fornecedoresPublicos). */
export const getPublicSuppliers = () => getDoc(doc(db, 'settings', 'fornecedoresPublicos')).then(s => (s.exists() ? ((s.data().names as string[]) ?? []) : []));
export const savePublicSuppliers = (names: string[]) => setDoc(doc(db, 'settings', 'fornecedoresPublicos'), { names });
export async function getHealthSettings(): Promise<HealthSettings> {
  const snap = await getDoc(doc(db, 'settings', 'health'));
  if (!snap.exists()) return DEFAULT_HEALTH;
  const { settings, changed } = migrateHealth(snap.data() as HealthSettings);
  if (changed) await setDoc(doc(db, 'settings', 'health'), settings).catch(() => undefined); // repasse passa a ser só os fundos; falha na gravação não impede a leitura
  return settings;
}
export const saveHealthSettings = (s: HealthSettings) => setDoc(doc(db, 'settings', 'health'), s);

/** Áreas do orçamento (settings/areas); ausente ou inválido → padrão. Versão antiga é migrada e regravada (falha na gravação não impede a leitura). */
export async function getAreas(): Promise<Area[]> {
  const snap = await getDoc(doc(db, 'settings', 'areas'));
  const list = snap.exists() ? parseAreas(snap.data().list) : null;
  if (!list) return DEFAULT_AREAS;
  const r = migrateAreas(list, Number(snap.data()?.version) || 1);
  if (r.changed) await updateDoc(doc(db, 'settings', 'areas'), { list: JSON.parse(JSON.stringify(r.list)) as Area[], version: AREAS_VERSION }).catch(() => undefined);
  return r.list;
}
const plain = (list: Area[]) => JSON.parse(JSON.stringify(list)) as Area[];
/** Grava a lista guardando a atual em `previous` (desfazer um passo). */
export async function saveAreas(list: Area[]): Promise<void> {
  const snap = await getDoc(doc(db, 'settings', 'areas'));
  const previous = snap.exists() ? parseAreas(snap.data().list) : null;
  await setDoc(doc(db, 'settings', 'areas'), { list: plain(list), version: AREAS_VERSION, ...(previous && { previous: plain(previous), previousVersion: Number(snap.data()?.version) || 1 }), updatedAt: new Date().toISOString(), updatedBy: auth.currentUser?.email ?? '' });
}
/** Volta para a lista anterior; sem anterior → null. */
export async function undoAreas(): Promise<Area[] | null> {
  const snap = await getDoc(doc(db, 'settings', 'areas'));
  const old = snap.exists() ? parseAreas(snap.data().previous) : null;
  if (!old) return null;
  const previous = migrateAreas(old, Number(snap.data()?.previousVersion) || 1).list; // só migra a anterior se ela for de antes da natureza
  await setDoc(doc(db, 'settings', 'areas'), { list: plain(previous), version: AREAS_VERSION, updatedAt: new Date().toISOString(), updatedBy: auth.currentUser?.email ?? '' });
  return previous;
}
/** Orçamento do ano (budgets/{ano}). */
export const getBudget = (year: number) => getDoc(doc(db, 'budgets', String(year))).then(s => (s.exists() ? parseBudget(s.data()) : null));
/** Grava a nova versão guardando a atual como anterior (desfazer um passo). */
export async function saveBudget(next: BudgetData & { year: number }): Promise<Budget> {
  const by = auth.currentUser?.email;
  if (!by) throw new Error('Sessão sem e-mail: entre novamente');
  const ref = await getDoc(doc(db, 'budgets', String(next.year)));
  const cur = ref.exists() ? parseBudget(ref.data()) : null;
  if (ref.exists() && !cur) throw new Error('o orçamento gravado está ilegível; nada foi sobrescrito');
  const b = withPrevious(cur, { ...next, updatedAt: new Date().toISOString(), updatedBy: by });
  await setDoc(doc(db, 'budgets', String(next.year)), JSON.parse(JSON.stringify(b)) as Budget);
  return b;
}
/** Apaga o orçamento do ano (desfaz a primeira gravação de um ano). */
export const deleteBudget = (year: number) => deleteDoc(doc(db, 'budgets', String(year)));
/** Volta para a versão anterior; sem anterior → null. */
export async function undoBudget(year: number): Promise<Budget | null> {
  const cur = await getBudget(year);
  if (!cur?.previous) return null;
  const b: Budget = { year, ...cur.previous };
  await setDoc(doc(db, 'budgets', String(year)), JSON.parse(JSON.stringify(b)) as Budget);
  return b;
}

/** Tipos do Real Valor atualizados em Configurações (só descrição, tipo, código e nome); sem eles vale o JSON do app. */
export const getRealValorTipos = () => getDoc(doc(db, 'settings', 'realValorTipos')).then(s => {
  const rows = (s.exists() ? s.data().rows : null) as { descricao: string; tipo: string; code: string; nome: string }[] | null;
  const ts = (rows ?? []).map(r => [r.descricao, r.tipo, r.code, r.nome]).filter(tipoValido);
  return ts.length ? ts : TIPOS_PADRAO;
}, () => TIPOS_PADRAO);
const tipoRows = (ts: Tipo[]) => ts.map(([descricao, tipo, code, nome]) => ({ descricao, tipo, code, nome }));
/** Grava o plano e guarda o anterior (settings/realValorTiposAnterior) para um passo de Desfazer. */
export async function saveRealValorTipos(ts: Tipo[], anterior: Tipo[]): Promise<void> {
  const w = writeBatch(db);
  w.set(doc(db, 'settings', 'realValorTiposAnterior'), { rows: tipoRows(anterior) });
  w.set(doc(db, 'settings', 'realValorTipos'), { rows: tipoRows(ts) });
  await w.commit();
}
/** Volta ao plano guardado em realValorTiposAnterior e descarta o anterior (um passo só). */
export async function undoRealValorTipos(): Promise<Tipo[]> {
  const s = await getDoc(doc(db, 'settings', 'realValorTiposAnterior'));
  const rows = (s.exists() ? s.data().rows : []) as { descricao: string; tipo: string; code: string; nome: string }[];
  const ts = rows.map(r => [r.descricao, r.tipo, r.code, r.nome]).filter(tipoValido);
  if (!ts.length) throw new Error('Não há plano anterior guardado.');
  const w = writeBatch(db);
  w.set(doc(db, 'settings', 'realValorTipos'), { rows: tipoRows(ts) });
  w.delete(doc(db, 'settings', 'realValorTiposAnterior'));
  await w.commit();
  return ts;
}

export const listForecastItems = () => all<ForecastItem>('forecastItems');

export async function createSnapshot(s: PresentationSnapshot): Promise<string> {
  const ref = doc(col('snapshots'));
  await setDoc(ref, { ...s, id: ref.id });
  return ref.id;
}
export const getSnapshot = (id: string) => getDoc(doc(db, 'snapshots', id)).then(s => (s.exists() ? (s.data() as PresentationSnapshot) : null));
/** Arquivamento (snapshotMeta/{id}): o snapshot não muda; a marca guarda quem e quando. */
export const listSnapshotMeta = () => getDocs(col('snapshotMeta')).then(s => Object.fromEntries(s.docs.map(d => [d.id, d.data().archived === true])) as Record<string, boolean>);
export async function setSnapshotArchived(id: string, archived: boolean): Promise<void> {
  const by = auth.currentUser?.email;
  if (!by) throw new Error('Sessão sem e-mail: entre novamente');
  await setDoc(doc(db, 'snapshotMeta', id), { archived, at: serverTimestamp(), by });
}
export const listSnapshots = () => all<PresentationSnapshot>('snapshots').then(a => a.sort((x, y) => y.createdAt.localeCompare(x.createdAt)));

export async function seedDefaults(): Promise<void> {
  const ops: ((w: WriteBatch) => void)[] = [];
  const missing = async (path: string, id: string) => !(await getDoc(doc(db, path, id))).exists();
  for (const c of DEFAULT_CASHBOXES) if (await missing('cashboxes', c.id)) ops.push(w => w.set(doc(db, 'cashboxes', c.id), c));
  for (const r of DEFAULT_RULES) if (await missing('rules', r.id)) ops.push(w => w.set(doc(db, 'rules', r.id), r));
  if (await missing('settings', 'health')) ops.push(w => w.set(doc(db, 'settings', 'health'), DEFAULT_HEALTH));
  await commit(ops);
}

/** Mapeamento dos nomes de conta do Real Valor antigo para o código atual (accountMap/{tipo-nome}). */
export const listAccountMap = () => getDocs(col('accountMap')).then(s => Object.fromEntries(s.docs.map(d => [d.id, d.data() as AccountMapEntry])) as AccountMap);
/** Conta atual escolhida para um nome antigo (deixa de ser automática); o resto do documento fica. */
export const saveAccountCode = (key: string, code: string) => setDoc(doc(db, 'accountMap', key), { code, auto: false }, { merge: true });
/**
 * Registra os nomes antigos vistos num pacote: nome novo entra com o código do nome idêntico (auto) ou '' pendente; nome
 * já gravado só ganha o mês e o valor em `seen` (nunca perde o código escolhido).
 */
export async function noteAccountNames(entries: { key: string; name: string; kind: AccountMapEntry['kind']; code: string; via?: string; month: Month; cents: number }[]): Promise<void> {
  const by = new Map<string, typeof entries>();
  for (const e of entries) (by.get(e.key) ?? by.set(e.key, []).get(e.key)!).push(e);
  const ops = await Promise.all([...by].map(async ([key, es]) => {
    const ref = doc(db, 'accountMap', key), seen = Object.fromEntries(es.map(e => [e.month, e.cents]));
    if ((await getDoc(ref)).exists()) return (w: WriteBatch) => w.set(ref, { seen }, { merge: true });
    const { name, kind, code, via } = es[0];
    return (w: WriteBatch) => w.set(ref, { name, kind, code, auto: !!code, ...(via ? { via } : {}), seen });
  }));
  await commit(ops);
}

export const listDues = () => getDocs(col('dues')).then(s => Object.fromEntries(s.docs.map(d => [d.id, d.data() as DuesDoc])) as Record<string, DuesDoc>);
export const listDuesMonthly = () => all<DuesMonthly>('duesMonthly').then(a => a.sort((x, y) => x.month.localeCompare(y.month)));

/** Grava mensalidades: troca os itens dos sócios do arquivo nos meses cobertos e recalcula os agregados desses meses. */
export async function saveDues(inc: DuesImport, now = new Date().toISOString()): Promise<void> {
  const before = await listDues();
  const merged = mergeDues(before, inc, now);
  const agg = duesMonthly(merged, inc.months);
  const same = (a?: DuesDoc, b?: DuesDoc) => !!a && !!b && JSON.stringify(a.items) === JSON.stringify(b.items) && a.name === b.name;
  await commit([
    ...Object.keys(before).filter(s => !merged[s]).map(slug => (w: WriteBatch) => w.delete(doc(db, 'dues', slug))), // arquivo é a fonte completa dos meses cobertos
    ...Object.keys(merged).filter(s => inc.members.has(s) || !same(before[s], merged[s])).map(slug => (w: WriteBatch) => w.set(doc(db, 'dues', slug), merged[slug])),
    ...agg.map(a => (w: WriteBatch) => w.set(doc(db, 'duesMonthly', a.month), a)),
  ]);
}

/** Meta de adimplência das mensalidades (pontos-base), usada como cenário na projeção. */

/** Registro de auditoria de uma exportação; gravado antes do download (as regras exigem o próprio e-mail e a hora do servidor). */
export async function logExport(kind: string, rowCount: number): Promise<void> {
  const byEmail = auth.currentUser?.email;
  if (!byEmail) throw new Error('Sessão sem e-mail: entre novamente para exportar');
  await addDoc(col('exportLog'), { kind, at: serverTimestamp(), rowCount, byEmail });
}

/** Auditoria da IA: pedido, operações propostas e resposta; as regras exigem o próprio e-mail e a hora do servidor. */
export async function logAi(entry: { prompt: string; ops: unknown[]; message: string }): Promise<void> {
  const byEmail = auth.currentUser?.email;
  if (!byEmail) throw new Error('Sessão sem e-mail: entre novamente');
  await addDoc(col('aiLog'), { ...entry, ops: JSON.parse(JSON.stringify(entry.ops)) as unknown[], at: serverTimestamp(), byEmail });
}
