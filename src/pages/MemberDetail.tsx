import { Link, useParams } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { addMonths, dateBR, monthLong, monthShort, tickBRL } from '../components/format';
import { Alert, BRLTooltip, CHART, Card, Empty, Loading, PageHeader, Stat, Table } from '../components/ui';
import { listAliases, listDues, listMembers, listMonths, listReceipts } from '../data/repo';
import { useAsync } from '../data/useAsync';
import { canonicalSlug, memberStats } from '../domain/memberStats';
import { Money } from '../components/Money';
import type { DuesItem, Receipt } from '../domain/types';

export default function MemberDetail() {
  const { slug = '' } = useParams();
  const { data, error, loading } = useAsync(async () => {
    const [months, members, aliases, dues] = await Promise.all([listMonths(), listMembers(), listAliases(), listDues()]);
    const canon = canonicalSlug(slug, aliases);
    const ids = [canon, ...Object.keys(aliases).filter(a => canonicalSlug(a, aliases) === canon)];
    const byNumber = new Map<string, Receipt>();
    for (const r of (await Promise.all(ids.map(id => listReceipts({ memberSlug: id })))).flat()) byNumber.set(r.number, r);
    // resolve aliases: itens dos slugs mesclados passam ao slug canônico
    const receipts = [...byNumber.values()].map(r => ({ ...r, items: r.items.map(i => (ids.includes(i.memberSlug) ? { ...i, memberSlug: canon } : i)) }));
    const duesItems: DuesItem[] = ids.flatMap(id => dues[id]?.items ?? []).sort((a, b) => a.month.localeCompare(b.month));
    return { months, canon, duesItems, name: members.find(m => m.slug === canon)?.name ?? canon, receipts };
  }, [slug]);

  if (!data) return <><PageHeader title="Sócio" /><Loading loading={loading} error={error} /></>;
  if (!data.months.length) return <><PageHeader title="Sócio" /><Empty /></>;
  const last = data.months[data.months.length - 1].month;
  const window = data.months.map(m => m.month).filter(m => m > addMonths(last, -24));
  const s = memberStats(data.receipts, data.canon, window);
  const monthly = window.map(m => ({ month: m, Contribuição: s.byMonth[m] }));
  const cats = Object.entries(s.byCategory).sort((a, b) => b[1] - a[1]).map(([name, v]) => ({ name, Total: v }));

  return (
    <>
      <PageHeader title={data.name} sub={<><Link className="text-accent underline" to="/socios">Sócios</Link> · últimos {window.length} meses importados</>} />
      <div className="mb-5 grid grid-cols-2 gap-5 rounded-[var(--radius-card)] border border-line bg-white p-5 shadow-card sm:p-6 sm:grid-cols-3">
        <Stat label="Total no período" cents={s.totalCents} />
        <div><p className="text-sm text-muted">Última contribuição</p><p className="mt-1 text-2xl font-semibold tracking-tight">{s.lastDate ? dateBR(s.lastDate) : '—'}</p></div>
        <div><p className="text-sm text-muted">Meses sem contribuição</p><p className="mt-1 text-2xl font-semibold tracking-tight">{s.monthsWithout.length} de {window.length}</p></div>
      </div>
      <div className="space-y-4">
        {data.duesItems.length > 0 && (
          <Card title="Mensalidades" note="Previsto, pago e em aberto por mês (planilha de Mensalidades).">
            <Table caption="Mensalidades por mês" head={['Mês', 'Previsto', 'Pago', 'Em aberto']}>
              {[...new Set(data.duesItems.map(i => i.month))].map(m => {
                const it = data.duesItems.filter(i => i.month === m), sum = (k: 'cents' | 'paidCents' | 'openCents') => it.reduce((s, i) => s + i[k], 0);
                return <tr key={m}><td className="px-2 py-1.5">{monthShort(m)}</td><td className="px-2 py-1.5"><Money cents={sum('cents')} /></td><td className="px-2 py-1.5"><Money cents={sum('paidCents')} /></td><td className={`px-2 py-1.5 ${sum('openCents') > 0 ? 'font-semibold text-bad' : ''}`}><Money cents={sum('openCents')} />{sum('openCents') > 0 && <span className="sr-only"> em aberto</span>}</td></tr>;
              })}
              <tr className="font-semibold"><td className="px-2 py-1.5">Total</td><td className="px-2 py-1.5"><Money cents={data.duesItems.reduce((s, i) => s + i.cents, 0)} /></td><td className="px-2 py-1.5"><Money cents={data.duesItems.reduce((s, i) => s + i.paidCents, 0)} /></td><td className="px-2 py-1.5"><Money cents={data.duesItems.reduce((s, i) => s + i.openCents, 0)} /></td></tr>
            </Table>
          </Card>
        )}
        <Card title="Contribuição por mês">
          <div role="img" aria-label="Gráfico de barras da contribuição mensal" className="h-64 w-full">
            <ResponsiveContainer>
              <BarChart data={monthly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={CHART.grid} />
                <XAxis dataKey="month" tickFormatter={monthShort} tick={{ fontSize: 12, fill: CHART.tick }} interval="preserveStartEnd" minTickGap={16} />
                <YAxis tickFormatter={tickBRL} tick={{ fontSize: 12, fill: CHART.tick }} width={80} />
                <Tooltip content={<BRLTooltip labelFmt={monthLong} />} cursor={{ fill: CHART.cursor }} />
                <Bar dataKey="Contribuição" fill={CHART.accent} radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title="Por categoria">
          {cats.length === 0 ? <p className="text-sm text-muted">Sem contribuições no período.</p> : (
            <div role="img" aria-label="Gráfico de barras por categoria" style={{ height: 48 + cats.length * 36 }} className="w-full">
              <ResponsiveContainer>
                <BarChart data={cats} layout="vertical" margin={{ top: 0, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={CHART.grid} />
                  <XAxis type="number" tickFormatter={tickBRL} tick={{ fontSize: 12, fill: CHART.tick }} />
                  <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 12, fill: CHART.tick }} />
                  <Tooltip content={<BRLTooltip />} cursor={{ fill: CHART.cursor }} />
                  <Bar dataKey="Total" fill={CHART.accent} radius={[0, 3, 3, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
        <Card title="Meses sem contribuição">
          {s.monthsWithout.length ? <p className="text-sm">{s.monthsWithout.map(monthShort).join(', ')}</p> : <Alert tone="info">Contribuiu em todos os meses do período.</Alert>}
        </Card>
      </div>
    </>
  );
}
