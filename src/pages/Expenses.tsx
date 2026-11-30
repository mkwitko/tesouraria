import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Building2, FileText, ListChecks, ReceiptText, Scale } from 'lucide-react';
import { CashboxSelect } from '../components/CashboxSelect';
import { dateBR, monthShort } from '../components/format';
import { Money } from '../components/Money';
import { Alert, Card, Empty, Kpis, Loading, PageHeader, SortHead, Table, field, sortBy, type Sort } from '../components/ui';
import { listCashboxes, listExpenses, listMonths, setManualCashbox } from '../data/repo';
import { useAsync } from '../data/useAsync';

type Key = 'date' | 'cents';

export default function Expenses() {
  const [sp] = useSearchParams();
  const months = useAsync(listMonths);
  const list = months.data?.map(m => m.month) ?? [];
  const month = sp.get('month') ?? list[list.length - 1];
  const rows = useAsync(() => (month ? Promise.all([listExpenses(month), listCashboxes()]) : Promise.resolve(null)), [month]);
  const [cat, setCat] = useState(''), [box, setBox] = useState(''), [err, setErr] = useState('');
  const [sort, setSort] = useState<Sort<Key>>(null), [saved, setSaved] = useState<Record<string, 'saving' | 'saved'>>({});

  const items = useMemo(() => [...(rows.data?.[0] ?? [])].sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number, 'pt-BR', { numeric: true })), [rows.data]);
  if (!months.data) return <><PageHeader title="Despesas" /><Loading {...months} /></>;
  if (!list.length) return <><PageHeader title="Despesas" /><Empty /></>;
  const summary = months.data.find(m => m.month === month);
  const boxes = rows.data?.[1] ?? [];
  const cats = [...new Set(items.map(x => x.category))].sort();
  const shown = sortBy(items.filter(x => (!cat || x.category === cat) && (!box || x.cashboxId === box)), sort, { date: x => x.date, cents: x => x.cents });
  const total = shown.reduce((s, x) => s + x.cents, 0);
  const suppliers = [...shown.reduce((m, e) => m.set(e.supplier || '(sem fornecedor)', { n: (m.get(e.supplier || '(sem fornecedor)')?.n ?? 0) + 1, cents: (m.get(e.supplier || '(sem fornecedor)')?.cents ?? 0) + e.cents }), new Map<string, { n: number; cents: number }>())].sort((a, b) => b[1].cents - a[1].cents);
  // fornecedor único no filtro: a coluna repetiria o mesmo nome em todas as linhas
  const oneSupplier = suppliers.length <= 1;

  async function change(number: string, id: string) {
    setErr(''); setSaved(s => ({ ...s, [number]: 'saving' }));
    try { await setManualCashbox('despesa', number, id); setSaved(s => ({ ...s, [number]: 'saved' })); rows.reload(); }
    catch (e) { setErr((e as Error).message); setSaved(s => { const n = { ...s }; delete n[number]; return n; }); }
  }
  return (
    <>
      <PageHeader title="Despesas" sub="Lançamentos do mês e fornecedores agregados. Nomes de fornecedores aparecem só nesta tela." />
      <div className="space-y-5">
        <Kpis items={[
          { label: cat || box ? 'Total de despesas (filtro)' : 'Total de despesas', icon: ReceiptText, cents: total, hint: `Soma dos lançamentos de ${month ? monthShort(month) : ''}` },
          { label: 'Lançamentos', icon: ListChecks, value: shown.length, hint: `${suppliers.length} fornecedor(es)` },
          ...(summary ? [{ label: 'Despesas no balancete', icon: Scale, cents: summary.balancete.totalDespesasCents, hint: summary.check.despesasMatch ? 'Confere com a soma dos lançamentos' : 'Difere da soma dos lançamentos: veja o mês' }] : []),
        ]} />
        <Card icon={FileText} title={`Lançamentos de ${month ? monthShort(month) : ''}`} note={oneSupplier && suppliers[0] ? <>Fornecedor de todos os lançamentos: <span className="font-medium text-ink">{suppliers[0][0]}</span>.</> : 'Ordene por data ou valor no cabeçalho da tabela.'} actions={
          <>
            <label className="text-sm font-medium">Categoria<select className={`${field} mt-1 block w-48`} value={cat} onChange={e => setCat(e.target.value)}><option value="">Todas</option>{cats.map(c => <option key={c}>{c}</option>)}</select></label>
            <label className="text-sm font-medium">Caixa<select className={`${field} mt-1 block w-48`} value={box} onChange={e => setBox(e.target.value)}><option value="">Todas</option>{boxes.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          </>
        }>
          {err && <div className="mb-3"><Alert tone="bad">{err}</Alert></div>}
          <Loading loading={rows.loading} error={rows.error} />
          <Table caption="Despesas do mês" head={[<SortHead key="d" k="date" label="Data" sort={sort} set={setSort} />, 'Nº', 'Categoria', ...(oneSupplier ? [] : ['Fornecedor']), 'Documento', <span key="v" className="block text-right"><SortHead k="cents" label="Valor" sort={sort} set={setSort} /></span>, 'Caixa']}>
            {shown.map(e => (
              <tr key={e.number}>
                <td className="whitespace-nowrap">{dateBR(e.date)}</td><td className="m-hide text-muted">{e.number}</td><td>{e.category}</td>{!oneSupplier && <td>{e.supplier}</td>}
                <td className="m-hide text-muted">{[e.docType, e.docNumber].filter(Boolean).join(' ') || '—'}</td><td className="text-right font-semibold"><Money cents={e.cents} /></td>
                <td><CashboxSelect boxes={boxes} value={e.cashboxId} manual={e.manualCashbox} status={saved[e.number]} label={`Caixa da despesa ${e.number}`} onChange={id => void change(e.number, id)} /></td>
              </tr>
            ))}
          </Table>
          {!rows.loading && !shown.length && <p className="py-4 text-center text-sm text-muted">Nenhuma despesa para os filtros.</p>}
        </Card>
        <Card icon={Building2} title="Fornecedores do mês" note="Agregado pelos filtros acima.">
          <Table caption="Fornecedores agregados" head={['Fornecedor', 'Lançamentos', <span key="t" className="block text-right">Total</span>]}>
            {suppliers.map(([name, s]) => <tr key={name}><td>{name}</td><td>{s.n}</td><td className="text-right font-semibold"><Money cents={s.cents} /></td></tr>)}
          </Table>
        </Card>
      </div>
    </>
  );
}
