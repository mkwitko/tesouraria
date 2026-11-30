import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CashboxSelect } from '../components/CashboxSelect';
import { dateBR } from '../components/format';
import { Money } from '../components/Money';
import { Alert, Card, Empty, Loading, MonthSelect, PageHeader, Table, field } from '../components/ui';
import { listCashboxes, listMonths, listReceipts, setManualCashbox } from '../data/repo';
import { useAsync } from '../data/useAsync';

export default function Receipts() {
  const [sp, setSp] = useSearchParams();
  const months = useAsync(listMonths);
  const list = months.data?.map(m => m.month) ?? [];
  const month = sp.get('month') ?? list[list.length - 1];
  const rows = useAsync(() => (month ? Promise.all([listReceipts({ month }), listCashboxes()]) : Promise.resolve(null)), [month]);
  const [cat, setCat] = useState(''), [box, setBox] = useState(''), [err, setErr] = useState('');

  const items = useMemo(() => (rows.data?.[0] ?? []).flatMap(r => r.items.map((i, index) => ({ r, i, index }))).sort((a, b) => a.r.date.localeCompare(b.r.date) || a.r.number.localeCompare(b.r.number, 'pt-BR', { numeric: true })), [rows.data]);
  if (!months.data) return <><PageHeader title="Receitas" /><Loading {...months} /></>;
  if (!list.length) return <><PageHeader title="Receitas" /><Empty /></>;
  const boxes = rows.data?.[1] ?? [];
  const cats = [...new Set(items.map(x => x.i.category))].sort();
  const shown = items.filter(x => (!cat || x.i.category === cat) && (!box || x.i.cashboxId === box));
  const total = shown.reduce((s, x) => s + x.i.cents, 0);

  async function change(number: string, index: number, id: string) {
    setErr('');
    try { await setManualCashbox('receita', number, id, index); rows.reload(); } catch (e) { setErr((e as Error).message); }
  }
  return (
    <>
      <PageHeader title="Receitas" sub="Itens dos recibos do mês. A troca de caixa é manual e preservada nas reimportações." actions={<MonthSelect months={list} value={month} onChange={m => setSp({ month: m })} />} />
      <Card>
        <div className="mb-3 flex flex-wrap items-end gap-3">
          <label className="text-sm font-medium">Categoria<select className={`${field} mt-1 w-auto`} value={cat} onChange={e => setCat(e.target.value)}><option value="">Todas</option>{cats.map(c => <option key={c}>{c}</option>)}</select></label>
          <label className="text-sm font-medium">Caixa<select className={`${field} mt-1 w-auto`} value={box} onChange={e => setBox(e.target.value)}><option value="">Todos</option>{boxes.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          <p className="ml-auto text-sm text-muted">{shown.length} itens · <Money cents={total} className="font-semibold text-ink" /></p>
        </div>
        {err && <Alert tone="bad">{err}</Alert>}
        <Loading loading={rows.loading} error={rows.error} />
        <Table caption="Itens de receita do mês" head={['Data', 'Recibo', 'Beneficiário', 'Categoria', 'Complemento', 'Valor', 'Caixa']}>
          {shown.map(({ r, i, index }) => (
            <tr key={`${r.number}-${index}`}>
              <td className="px-2 py-1.5 whitespace-nowrap">{dateBR(r.date)}</td><td className="px-2 py-1.5">{r.number}</td><td className="px-2 py-1.5">{i.beneficiary}</td><td className="px-2 py-1.5">{i.category}</td>
              <td className="max-w-56 truncate px-2 py-1.5 text-muted" title={i.complement}>{i.complement}</td><td className="px-2 py-1.5"><Money cents={i.cents} /></td>
              <td className="px-2 py-1.5"><CashboxSelect boxes={boxes} value={i.cashboxId} manual={i.manualCashbox} label={`Caixa do recibo ${r.number}, item ${index + 1}`} onChange={id => void change(r.number, index, id)} /></td>
            </tr>
          ))}
        </Table>
        {!rows.loading && !shown.length && <p className="py-4 text-center text-sm text-muted">Nenhum item para os filtros.</p>}
      </Card>
    </>
  );
}
