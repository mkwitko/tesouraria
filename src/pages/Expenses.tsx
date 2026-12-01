import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Building2, FileText, ListChecks, ReceiptText, Scale } from 'lucide-react';
import { dateBR, monthShort } from '../components/format';
import { Money } from '../components/Money';
import { Card, Empty, Kpis, Loading, PageHeader, SortHead, Table, field, sortBy, type Sort } from '../components/ui';
import { listExpenses, listMonths } from '../data/repo';
import { useAsync } from '../data/useAsync';

type Key = 'date' | 'cents';

export default function Expenses() {
  const [sp] = useSearchParams();
  const months = useAsync(listMonths);
  const list = months.data?.map(m => m.month) ?? [];
  const month = sp.get('month') ?? list[list.length - 1];
  const rows = useAsync(() => (month ? listExpenses(month) : Promise.resolve(null)), [month]);
  const [cat, setCat] = useState('');
  const [sort, setSort] = useState<Sort<Key>>(null);

  const items = useMemo(() => [...(rows.data ?? [])].sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number, 'pt-BR', { numeric: true })), [rows.data]);
  if (!months.data) return <><PageHeader title="Despesas" /><Loading {...months} /></>;
  if (!list.length) return <><PageHeader title="Despesas" /><Empty /></>;
  const summary = months.data.find(m => m.month === month);
  const cats = [...new Set(items.map(x => x.category))].sort();
  const shown = sortBy(items.filter(x => (!cat || x.category === cat)), sort, { date: x => x.date, cents: x => x.cents });
  const total = shown.reduce((s, x) => s + x.cents, 0);
  const suppliers = [...shown.reduce((m, e) => m.set(e.supplier || '(sem fornecedor)', { n: (m.get(e.supplier || '(sem fornecedor)')?.n ?? 0) + 1, cents: (m.get(e.supplier || '(sem fornecedor)')?.cents ?? 0) + e.cents }), new Map<string, { n: number; cents: number }>())].sort((a, b) => b[1].cents - a[1].cents);
  // fornecedor único no filtro: a coluna repetiria o mesmo nome em todas as linhas
  const oneSupplier = suppliers.length <= 1;

  return (
    <>
      <PageHeader title="Despesas" sub="Lançamentos do mês e fornecedores agregados. Nomes de fornecedores aparecem só nesta tela." />
      <div className="space-y-5">
        <Kpis items={[
          { label: cat ? 'Total de despesas (filtro)' : 'Total de despesas', icon: ReceiptText, cents: total, hint: `Soma dos lançamentos de ${month ? monthShort(month) : ''}` },
          { label: 'Lançamentos', icon: ListChecks, value: shown.length, hint: `${suppliers.length} fornecedor(es)` },
          ...(summary ? [{ label: 'Despesas no balancete', icon: Scale, cents: summary.balancete.totalDespesasCents, hint: summary.check.despesasMatch ? 'Confere com a soma dos lançamentos' : 'Difere da soma dos lançamentos: veja o mês' }] : []),
        ]} />
        <Card icon={FileText} title={`Lançamentos de ${month ? monthShort(month) : ''}`} note={oneSupplier && suppliers[0] ? <>Fornecedor de todos os lançamentos: <span className="font-medium text-ink">{suppliers[0][0]}</span>.</> : 'Ordene por data ou valor no cabeçalho da tabela.'} actions={
          <>
            <label className="text-sm font-medium">Categoria<select className={`${field} mt-1 block w-48`} value={cat} onChange={e => setCat(e.target.value)}><option value="">Todas</option>{cats.map(c => <option key={c}>{c}</option>)}</select></label>
          </>
        }>
          <Loading loading={rows.loading} error={rows.error} />
          <Table caption="Despesas do mês" head={[<SortHead key="d" k="date" label="Data" sort={sort} set={setSort} />, 'Nº', 'Categoria', ...(oneSupplier ? [] : ['Fornecedor']), 'Documento', <span key="v" className="block text-right"><SortHead k="cents" label="Valor" sort={sort} set={setSort} /></span>]}>
            {shown.map(e => (
              <tr key={e.number}>
                <td className="whitespace-nowrap">{dateBR(e.date)}</td><td className="m-hide text-muted">{e.number}</td><td>{e.category}</td>{!oneSupplier && <td>{e.supplier}</td>}
                <td className="m-hide text-muted">{[e.docType, e.docNumber].filter(Boolean).join(' ') || '—'}</td><td className="text-right font-semibold"><Money cents={e.cents} /></td>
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
