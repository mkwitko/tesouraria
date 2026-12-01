import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FileText, ListChecks, ReceiptText, Scale } from 'lucide-react';
import { dateBR, monthShort } from '../components/format';
import { Money } from '../components/Money';
import { Card, Empty, Kpis, Loading, PageHeader, SortHead, Table, field, sortBy, type Sort } from '../components/ui';
import { listMonths, listReceipts } from '../data/repo';
import { useAsync } from '../data/useAsync';

type Key = 'date' | 'cents';

export default function Receipts() {
  const [sp] = useSearchParams();
  const months = useAsync(listMonths);
  const list = months.data?.map(m => m.month) ?? [];
  const month = sp.get('month') ?? list[list.length - 1];
  const rows = useAsync(() => (month ? listReceipts({ month }) : Promise.resolve(null)), [month]);
  const [cat, setCat] = useState('');
  const [sort, setSort] = useState<Sort<Key>>(null);

  const items = useMemo(() => (rows.data ?? []).flatMap(r => r.items.map((i, index) => ({ r, i, index }))).sort((a, b) => a.r.date.localeCompare(b.r.date) || a.r.number.localeCompare(b.r.number, 'pt-BR', { numeric: true })), [rows.data]);
  if (!months.data) return <><PageHeader title="Receitas" /><Loading {...months} /></>;
  if (!list.length) return <><PageHeader title="Receitas" /><Empty /></>;
  const summary = months.data.find(m => m.month === month);
  const cats = [...new Set(items.map(x => x.i.category))].sort();
  const shown = sortBy(items.filter(x => (!cat || x.i.category === cat)), sort, { date: x => x.r.date, cents: x => x.i.cents });
  const total = shown.reduce((s, x) => s + x.i.cents, 0);
  const filtered = !!cat;
  // colunas sem nenhum valor no mês não ocupam espaço
  const hasBenef = items.some(x => x.i.beneficiary.trim()), hasCompl = items.some(x => x.i.complement.trim());

  return (
    <>
      <PageHeader title="Receitas" sub="Itens dos recibos do mês." />
      <div className="space-y-5">
        <Kpis items={[
          { label: filtered ? 'Total dos recibos (filtro)' : 'Total dos recibos', icon: ReceiptText, cents: total, hint: `Soma dos itens de recibo de ${month ? monthShort(month) : ''}` },
          { label: 'Itens de recibo', icon: ListChecks, value: shown.length, hint: (() => { const n = new Set(shown.map(x => x.r.number)).size; return `${shown.length} ${shown.length === 1 ? 'item' : 'itens'} em ${n} ${n === 1 ? 'recibo' : 'recibos'}`; })() },
          ...(summary ? [{ label: 'Receitas no balancete', icon: Scale, cents: summary.balancete.totalReceitasCents, hint: summary.check.receitasMatch ? 'Confere com a soma dos recibos' : 'Difere da soma dos recibos: veja o mês' }] : []),
        ]} />
        <Card icon={FileText} title={`Itens de ${month ? monthShort(month) : ''}`} note="Ordene por data ou valor no cabeçalho da tabela." actions={
          <>
            <label className="text-sm font-medium">Categoria<select className={`${field} mt-1 block w-48`} value={cat} onChange={e => setCat(e.target.value)}><option value="">Todas</option>{cats.map(c => <option key={c}>{c}</option>)}</select></label>
          </>
        }>
          <Loading loading={rows.loading} error={rows.error} />
          <Table caption="Itens de receita do mês" head={[<SortHead key="d" k="date" label="Data" sort={sort} set={setSort} />, 'Recibo', ...(hasBenef ? ['Beneficiário'] : []), 'Categoria', ...(hasCompl ? ['Complemento'] : []), <span key="v" className="block text-right"><SortHead k="cents" label="Valor" sort={sort} set={setSort} /></span>]}>
            {shown.map(({ r, i, index }) => (
              <tr key={`${r.number}-${index}`}>
                <td className="whitespace-nowrap">{dateBR(r.date)}</td><td className="m-hide text-muted">{r.number}</td>
                {hasBenef && <td>{i.beneficiary}</td>}<td>{i.category}</td>
                {hasCompl && <td className="m-hide max-w-56 truncate text-muted" title={i.complement}>{i.complement || '—'}</td>}
                <td className="text-right font-semibold"><Money cents={i.cents} /></td>
              </tr>
            ))}
          </Table>
          {!rows.loading && !shown.length && <p className="py-4 text-center text-sm text-muted">Nenhum item para os filtros.</p>}
        </Card>
      </div>
    </>
  );
}
