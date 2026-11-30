import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CashboxSelect } from '../components/CashboxSelect';
import { dateBR } from '../components/format';
import { Money } from '../components/Money';
import { Alert, Card, Empty, Loading, MonthSelect, PageHeader, Table, field } from '../components/ui';
import { listCashboxes, listExpenses, listMonths, setManualCashbox } from '../data/repo';
import { useAsync } from '../data/useAsync';

export default function Expenses() {
  const [sp, setSp] = useSearchParams();
  const months = useAsync(listMonths);
  const list = months.data?.map(m => m.month) ?? [];
  const month = sp.get('month') ?? list[list.length - 1];
  const rows = useAsync(() => (month ? Promise.all([listExpenses(month), listCashboxes()]) : Promise.resolve(null)), [month]);
  const [cat, setCat] = useState(''), [box, setBox] = useState(''), [err, setErr] = useState('');

  const items = useMemo(() => [...(rows.data?.[0] ?? [])].sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number, 'pt-BR', { numeric: true })), [rows.data]);
  if (!months.data) return <><PageHeader title="Despesas" /><Loading {...months} /></>;
  if (!list.length) return <><PageHeader title="Despesas" /><Empty /></>;
  const boxes = rows.data?.[1] ?? [];
  const cats = [...new Set(items.map(x => x.category))].sort();
  const shown = items.filter(x => (!cat || x.category === cat) && (!box || x.cashboxId === box));
  const total = shown.reduce((s, x) => s + x.cents, 0);
  const suppliers = [...shown.reduce((m, e) => m.set(e.supplier || '(sem fornecedor)', { n: (m.get(e.supplier || '(sem fornecedor)')?.n ?? 0) + 1, cents: (m.get(e.supplier || '(sem fornecedor)')?.cents ?? 0) + e.cents }), new Map<string, { n: number; cents: number }>())].sort((a, b) => b[1].cents - a[1].cents);

  async function change(number: string, id: string) {
    setErr('');
    try { await setManualCashbox('despesa', number, id); rows.reload(); } catch (e) { setErr((e as Error).message); }
  }
  return (
    <>
      <PageHeader title="Despesas" sub="Lançamentos do mês e fornecedores agregados. Nomes de fornecedores aparecem só nesta tela." actions={<MonthSelect months={list} value={month} onChange={m => setSp({ month: m })} />} />
      <div className="space-y-4">
        <Card>
          <div className="mb-3 flex flex-wrap items-end gap-3">
            <label className="text-sm font-medium">Categoria<select className={`${field} mt-1 w-auto`} value={cat} onChange={e => setCat(e.target.value)}><option value="">Todas</option>{cats.map(c => <option key={c}>{c}</option>)}</select></label>
            <label className="text-sm font-medium">Caixa<select className={`${field} mt-1 w-auto`} value={box} onChange={e => setBox(e.target.value)}><option value="">Todos</option>{boxes.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
            <p className="ml-auto text-sm text-muted">{shown.length} despesas · <Money cents={total} className="font-semibold text-ink" /></p>
          </div>
          {err && <Alert tone="bad">{err}</Alert>}
          <Loading loading={rows.loading} error={rows.error} />
          <Table caption="Despesas do mês" head={['Data', 'Nº', 'Categoria', 'Fornecedor', 'Documento', 'Valor', 'Caixa']}>
            {shown.map(e => (
              <tr key={e.number}>
                <td className="px-2 py-1.5 whitespace-nowrap">{dateBR(e.date)}</td><td className="px-2 py-1.5">{e.number}</td><td className="px-2 py-1.5">{e.category}</td><td className="px-2 py-1.5">{e.supplier}</td>
                <td className="px-2 py-1.5 text-muted">{[e.docType, e.docNumber].filter(Boolean).join(' ')}</td><td className="px-2 py-1.5"><Money cents={e.cents} /></td>
                <td className="px-2 py-1.5"><CashboxSelect boxes={boxes} value={e.cashboxId} manual={e.manualCashbox} label={`Caixa da despesa ${e.number}`} onChange={id => void change(e.number, id)} /></td>
              </tr>
            ))}
          </Table>
          {!rows.loading && !shown.length && <p className="py-4 text-center text-sm text-muted">Nenhuma despesa para os filtros.</p>}
        </Card>
        <Card title="Fornecedores do mês" note="Agregado pelos filtros acima.">
          <Table caption="Fornecedores agregados" head={['Fornecedor', 'Lançamentos', 'Total']}>
            {suppliers.map(([name, s]) => <tr key={name}><td className="px-2 py-1.5">{name}</td><td className="px-2 py-1.5">{s.n}</td><td className="px-2 py-1.5"><Money cents={s.cents} /></td></tr>)}
          </Table>
        </Card>
      </div>
    </>
  );
}
