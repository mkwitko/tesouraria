import { useState } from 'react';
import { Alert, Card, Loading, PageHeader, Table, btnGhost, btnPrimary, field } from '../components/ui';
import { deleteRule, listCashboxes, listExpenses, listReceipts, listRules, reapplyAllRules, saveCashbox, saveRule } from '../data/repo';
import { useAsync } from '../data/useAsync';
import { matchRule } from '../domain/cashboxes';
import { memberSlug } from '../domain/members';
import { formatBRL, parseBRL } from '../domain/money';
import type { Cashbox, CashboxRule } from '../domain/types';

function BoxRow({ box, others, onSaved }: { box: Cashbox; others: Cashbox[]; onSaved: () => void }) {
  const [d, setD] = useState(box), [opening, setOpening] = useState(formatBRL(box.openingCents)), [err, setErr] = useState('');
  async function save() {
    setErr('');
    try {
      const openingCents = parseBRL(opening);
      if (d.isDefault && !d.active) throw new Error('O caixa padrão precisa estar ativo.');
      if (!d.name.trim()) throw new Error('Informe o nome.');
      await saveCashbox({ ...d, name: d.name.trim(), openingCents });
      if (d.isDefault) await Promise.all(others.filter(o => o.isDefault).map(o => saveCashbox({ ...o, isDefault: false })));
      onSaved();
    } catch (e) { setErr((e as Error).message); }
  }
  return (
    <li className="flex flex-wrap items-end gap-3 py-3">
      <label className="text-xs font-medium">Nome<input className={`${field} mt-1 w-40`} value={d.name} onChange={e => setD({ ...d, name: e.target.value })} /></label>
      <label className="text-xs font-medium">Cor<input type="color" className="mt-1 block h-9 w-12 rounded-lg border border-line-strong bg-white" value={d.color} onChange={e => setD({ ...d, color: e.target.value })} /></label>
      <label className="text-xs font-medium">Saldo inicial (jan/2024)<input className={`${field} mt-1 w-36`} inputMode="decimal" value={opening} onChange={e => setOpening(e.target.value)} /></label>
      <label className="flex items-center gap-1.5 pb-2 text-sm"><input type="checkbox" className="size-4" checked={d.active} onChange={e => setD({ ...d, active: e.target.checked })} />Ativo</label>
      <label className="flex items-center gap-1.5 pb-2 text-sm"><input type="radio" name="padrao" className="size-4" checked={d.isDefault} onChange={() => setD({ ...d, isDefault: true })} />Padrão</label>
      <button className={btnPrimary} onClick={() => void save()}>Salvar</button>
      {err && <p role="alert" className="basis-full text-sm text-bad">{err}</p>}
    </li>
  );
}

function RuleRow({ rule, boxes, count, onChanged }: { rule: CashboxRule; boxes: Cashbox[]; count?: number; onChanged: () => void }) {
  const [d, setD] = useState(rule), [err, setErr] = useState('');
  const dirty = JSON.stringify(d) !== JSON.stringify(rule);
  async function save() {
    setErr('');
    try {
      if (!d.category.trim()) throw new Error('Informe a categoria.');
      const clean = { ...d, category: d.category.trim(), complementContains: d.complementContains?.trim() || undefined };
      await saveRule(clean); onChanged();
    } catch (e) { setErr((e as Error).message); }
  }
  return (
    <tr className="align-top">
      <td className="px-2 py-1.5"><select aria-label="Tipo" className={`${field} w-auto`} value={d.kind} onChange={e => setD({ ...d, kind: e.target.value as CashboxRule['kind'] })}><option value="receita">Receita</option><option value="despesa">Despesa</option></select></td>
      <td className="px-2 py-1.5"><input aria-label="Categoria" className={`${field} w-44`} value={d.category} onChange={e => setD({ ...d, category: e.target.value })} /></td>
      <td className="px-2 py-1.5"><input aria-label="Complemento contém" className={`${field} w-36`} value={d.complementContains ?? ''} onChange={e => setD({ ...d, complementContains: e.target.value })} /></td>
      <td className="px-2 py-1.5"><select aria-label="Caixa" className={`${field} w-auto`} value={d.cashboxId} onChange={e => setD({ ...d, cashboxId: e.target.value })}>{boxes.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></td>
      <td className="px-2 py-1.5"><input aria-label="Prioridade" type="number" className={`${field} w-20`} value={d.priority} onChange={e => setD({ ...d, priority: Number(e.target.value) })} /></td>
      <td className="px-2 py-1.5 text-sm">{count === undefined ? '—' : `${count} itens`}</td>
      <td className="px-2 py-1.5"><div className="flex gap-2"><button className={btnPrimary} disabled={!dirty} onClick={() => void save()}>Salvar</button><button className={btnGhost} onClick={() => { if (window.confirm('Excluir esta regra?')) void deleteRule(rule.id).then(onChanged); }}>Excluir</button></div>{err && <p role="alert" className="mt-1 text-xs text-bad">{err}</p>}</td>
    </tr>
  );
}

export default function Cashboxes() {
  const { data, error, loading, reload } = useAsync(() => Promise.all([listCashboxes(), listRules()]));
  const [preview, setPreview] = useState<Record<string, number> | null>(null), [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  const [newName, setNewName] = useState('');
  if (!data) return <><PageHeader title="Caixas" /><Loading loading={loading} error={error} /></>;
  const [boxes, rules] = data;
  const changed = () => { setPreview(null); reload(); };

  async function addBox() {
    const id = memberSlug(newName);
    if (!id || boxes.some(b => b.id === id)) { setMsg('Informe um nome novo para o caixa.'); return; }
    await saveCashbox({ id, name: newName.trim(), color: '#475569', active: true, isDefault: false, openingCents: 0 });
    setNewName(''); setMsg(''); changed();
  }
  async function addRule() {
    await saveRule({ id: `r-${Date.now().toString(36)}`, kind: 'receita', category: 'Nova categoria', cashboxId: boxes[0].id, priority: 1 });
    changed();
  }
  async function computePreview() {
    setBusy(true);
    try {
      const [rs, es] = await Promise.all([listReceipts(), listExpenses()]);
      const c: Record<string, number> = Object.fromEntries(rules.map(r => [r.id, 0]));
      for (const r of rs) for (const i of r.items) if (!i.manualCashbox) { const w = matchRule('receita', i.category, i.complement, rules); if (w) c[w.id]++; }
      for (const e of es) if (!e.manualCashbox) { const w = matchRule('despesa', e.category, e.notes, rules); if (w) c[w.id]++; }
      setPreview(c);
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }
  async function reapply() {
    if (!window.confirm('Reaplicar as regras a todos os itens sem caixa manual e recalcular os meses?')) return;
    setBusy(true);
    try { const { changed: n } = await reapplyAllRules(); setMsg(`Regras reaplicadas: ${n} lançamento(s) alterado(s).`); setPreview(null); } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <>
      <PageHeader title="Caixas" sub="Caixa é destinação gerencial; conta é custódia. Os saldos nunca se somam." />
      {msg && <div className="mb-4"><Alert tone="info">{msg}</Alert></div>}
      <div className="space-y-4">
        <Card title="Caixas" note="Desativar um caixa o esconde das trocas manuais; não apaga o histórico.">
          <ul className="divide-y divide-line">{boxes.map(b => <BoxRow key={`${b.id}-${JSON.stringify(b)}`} box={b} others={boxes.filter(o => o.id !== b.id)} onSaved={changed} />)}</ul>
          <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-line pt-3">
            <label className="text-xs font-medium">Novo caixa<input className={`${field} mt-1 w-48`} value={newName} onChange={e => setNewName(e.target.value)} /></label>
            <button className={btnGhost} onClick={() => void addBox()}>Criar caixa</button>
          </div>
        </Card>
        <Card title="Regras" note="Comparação sem acento e sem diferença de maiúsculas. Vence a maior prioridade; sem regra, vai ao caixa padrão. Itens com caixa manual não são afetados.">
          <div className="mb-3 flex flex-wrap gap-2">
            <button className={btnGhost} disabled={busy} onClick={() => void computePreview()}>Calcular prévia</button>
            <button className={btnGhost} onClick={() => void addRule()}>Nova regra</button>
            <button className={btnPrimary} disabled={busy} onClick={() => void reapply()}>Reaplicar regras</button>
          </div>
          <Table caption="Regras de caixa" head={['Tipo', 'Categoria', 'Complemento contém', 'Caixa', 'Prioridade', 'Prévia', '']}>
            {[...rules].sort((a, b) => a.kind.localeCompare(b.kind) || a.category.localeCompare(b.category)).map(r => <RuleRow key={`${r.id}-${JSON.stringify(r)}`} rule={r} boxes={boxes} count={preview?.[r.id]} onChanged={changed} />)}
          </Table>
        </Card>
      </div>
    </>
  );
}
