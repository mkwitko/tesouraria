import { Link, useParams } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { addMonths, dateBR, monthLong, monthShort, tickBRL } from '../components/format';
import { AlertCircle, BarChart3, CalendarCheck, CalendarClock, CalendarX, PieChart, Repeat, ReceiptText } from 'lucide-react';
import { BRLTooltip, CHART, Card, Empty, Kpis, Loading, PageHeader, Table, Tag } from '../components/ui';
import { listAliases, listDues, listMembers, listMonths, listReceipts } from '../data/repo';
import { useAsync } from '../data/useAsync';
import { regularity } from '../domain/memberAnalytics';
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
  // mesma janela da lista de sócios: últimos 12 meses importados
  const window = data.months.map(m => m.month).filter(m => m >= addMonths(last, -11));
  const s = memberStats(data.receipts, data.canon, window);
  const monthly = window.map(m => ({ month: m, Recibos: s.byMonth[m] }));
  const cats = Object.entries(s.byCategory).sort((a, b) => b[1] - a[1]).map(([name, v]) => ({ name, Total: v }));
  const duesMonths = [...new Set(data.duesItems.map(i => i.month))];
  const open = data.duesItems.reduce((t, i) => t + i.openCents, 0);
  const span = `${monthShort(window[0])} a ${monthShort(last)}`;
  const reg = regularity(data.duesItems, s.byMonth);
  const timeline = duesMonths.map(m => { const it = data.duesItems.filter(i => i.month === m); return { month: m, Previsto: it.reduce((t, i) => t + i.cents, 0), Pago: it.reduce((t, i) => t + i.paidCents, 0) }; });

  return (
    <>
      <PageHeader title={data.name} sub={<><Link className="font-medium text-accent underline" to="/socios">Sócios</Link> · recibos de {span} ({window.length} meses importados, mesma janela da lista)</>} />
      <div className="space-y-5">
        <Kpis items={[
          { label: `Recibos em ${window.length} meses`, icon: ReceiptText, cents: s.totalCents, hint: 'Soma dos itens de recibo do sócio' },
          { label: 'Último recibo', icon: CalendarCheck, value: s.lastDate ? dateBR(s.lastDate) : '—' },
          { label: 'Meses sem recibo', icon: CalendarX, value: `${s.monthsWithout.length} de ${window.length}`, hint: 'Meses importados sem item de recibo' },
          { label: 'Regularidade', icon: Repeat, value: reg.pct === null ? '—' : `${reg.pct}%`, hint: reg.basis === 'mensalidades' ? `${reg.paid} de ${reg.of} meses cobrados quitados` : `${reg.paid} de ${reg.of} meses com recibo (sem planilha de Mensalidades)` },
          ...(data.duesItems.length ? [{ label: 'Em aberto', icon: AlertCircle, value: open > 0 ? <span className="text-bad"><Money cents={open} /></span> : <Money cents={0} />, hint: 'Planilha de Mensalidades' }] : []),
        ]} />
        <Card icon={BarChart3} title="Recibos por mês" note={`Soma dos itens de recibo em cada mês, ${span}. Meses sem recibo aparecem marcados abaixo do gráfico.`}>
          <div role="img" aria-label={`Gráfico de barras dos recibos por mês; ${s.monthsWithout.length} de ${window.length} meses sem recibo`} className="h-60 w-full">
            <ResponsiveContainer>
              <BarChart data={monthly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={CHART.grid} />
                <XAxis dataKey="month" tickFormatter={monthShort} tick={{ fontSize: 12, fill: CHART.tick }} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={16} />
                <YAxis tickFormatter={tickBRL} tick={{ fontSize: 12, fill: CHART.tick }} axisLine={false} tickLine={false} width={72} />
                <Tooltip content={<BRLTooltip labelFmt={monthLong} />} cursor={{ fill: CHART.cursor }} />
                <Bar dataKey="Recibos" fill={CHART.accent} radius={[6, 6, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <ul className="mt-4 grid grid-cols-4 gap-1.5 sm:grid-cols-6 lg:grid-cols-12" aria-label="Meses com e sem recibo">
            {window.map(m => {
              const none = s.byMonth[m] <= 0;
              return <li key={m} className={`flex flex-col items-center rounded-lg px-1 py-1.5 text-xs ${none ? 'bg-bad-soft text-bad' : 'bg-accent-soft text-accent-strong'}`}><span className="font-semibold">{monthShort(m)}</span><span>{none ? 'sem recibo' : 'com recibo'}</span></li>;
            })}
          </ul>
        </Card>
        {data.duesItems.length > 0 && (
          <Card icon={CalendarClock} title="Mensalidades: previsto × pago" note={`Por mês, ${monthShort(duesMonths[0])} a ${monthShort(duesMonths[duesMonths.length - 1])} (período da planilha de Mensalidades importada).`}>
            <div role="img" aria-label={`Gráfico de previsto e pago por mês; regularidade ${reg.pct ?? 0}%`} className="mb-4 h-56 w-full">
              <ResponsiveContainer>
                <BarChart data={timeline} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={2}>
                  <CartesianGrid vertical={false} stroke={CHART.grid} />
                  <XAxis dataKey="month" tickFormatter={monthShort} tick={{ fontSize: 12, fill: CHART.tick }} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={16} />
                  <YAxis tickFormatter={tickBRL} tick={{ fontSize: 12, fill: CHART.tick }} axisLine={false} tickLine={false} width={72} />
                  <Tooltip content={<BRLTooltip labelFmt={monthLong} />} cursor={{ fill: CHART.cursor }} />
                  <Legend iconType="circle" formatter={(v: string) => <span style={{ color: CHART.tick }}>{v}</span>} />
                  <Bar dataKey="Previsto" fill={CHART.pale} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                  <Bar dataKey="Pago" fill={CHART.accent} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <Table caption="Mensalidades por mês" head={['Mês', 'Previsto', 'Pago', <span key="a" className="block text-right">Em aberto</span>]}>
              {duesMonths.map(m => {
                const it = data.duesItems.filter(i => i.month === m), sum = (k: 'cents' | 'paidCents' | 'openCents') => it.reduce((t, i) => t + i[k], 0);
                return <tr key={m}><td>{monthShort(m)}</td><td><Money cents={sum('cents')} /></td><td><Money cents={sum('paidCents')} /></td><td className="text-right">{sum('openCents') > 0 ? <Tag tone="bad" dot><Money cents={sum('openCents')} /><span className="sr-only"> em aberto</span></Tag> : <Tag tone="ok" dot>pago</Tag>}</td></tr>;
              })}
              <tr className="bg-canvas/70 font-semibold"><td>Total</td><td><Money cents={data.duesItems.reduce((t, i) => t + i.cents, 0)} /></td><td><Money cents={data.duesItems.reduce((t, i) => t + i.paidCents, 0)} /></td><td className="text-right"><Money cents={open} /></td></tr>
            </Table>
          </Card>
        )}
        <Card icon={PieChart} title="Recibos por categoria" note={`Mesma janela, ${span}. Média por mês = total ÷ ${window.length} meses.`}>
          {cats.length === 0 ? <p className="text-sm text-muted">Sem recibos no período.</p> : (
            <div role="img" aria-label="Gráfico de barras dos recibos por categoria" style={{ height: 40 + cats.length * 40 }} className="w-full">
              <ResponsiveContainer>
                <BarChart data={cats} layout="vertical" margin={{ top: 0, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid horizontal={false} stroke={CHART.grid} />
                  <XAxis type="number" tickFormatter={tickBRL} tick={{ fontSize: 12, fill: CHART.tick }} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="name" width={130} tick={{ fontSize: 12, fill: CHART.tick }} axisLine={false} tickLine={false} />
                  <Tooltip content={<BRLTooltip />} cursor={{ fill: CHART.cursor }} />
                  <Bar dataKey="Total" fill={CHART.accent} radius={[0, 6, 6, 0]} barSize={22} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
          {cats.length > 0 && (
            <Table className="mt-4" caption="Média de contribuição por categoria" head={['Categoria', 'Total', <span key="m" className="block text-right">Média por mês</span>]}>
              {cats.map(c => <tr key={c.name}><td>{c.name}</td><td><Money cents={c.Total} /></td><td className="text-right"><Money cents={Math.round(c.Total / window.length)} /></td></tr>)}
            </Table>
          )}
        </Card>
      </div>
    </>
  );
}
