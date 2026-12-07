import { Link, useParams } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Cell, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { addMonths, dateBR, monthLong, monthShort, tickBRL } from '../components/format';
import { AlertCircle, BarChart3, CalendarClock, HandHeart, PieChart, Repeat, ReceiptText } from 'lucide-react';
import { BRLTooltip, CHART, Card, Empty, Kpis, Loading, PageHeader, Summary, Table, Tag } from '../components/ui';
import { getRealValorTipos, listAliases, listDues, listMembers, listMonths, listReceipts } from '../data/repo';
import { useAsync } from '../data/useAsync';
import { currentMonth, isDonation, refMonth, regularity } from '../domain/memberAnalytics';
import { canonicalSlug, memberStats } from '../domain/memberStats';
import { Money } from '../components/Money';
import type { DuesItem, Receipt } from '../domain/types';

export default function MemberDetail() {
  const { slug = '' } = useParams();
  const { data, error, loading } = useAsync(async () => {
    const [months, members, aliases, dues, tipos] = await Promise.all([listMonths(), listMembers(), listAliases(), listDues(), getRealValorTipos()]);
    const canon = canonicalSlug(slug, aliases);
    const ids = [canon, ...Object.keys(aliases).filter(a => canonicalSlug(a, aliases) === canon)];
    const byNumber = new Map<string, Receipt>();
    for (const r of (await Promise.all(ids.map(id => listReceipts({ memberSlug: id })))).flat()) byNumber.set(r.number, r);
    // resolve aliases: itens dos slugs mesclados passam ao slug canônico
    const receipts = [...byNumber.values()].map(r => ({ ...r, items: r.items.map(i => (ids.includes(i.memberSlug) ? { ...i, memberSlug: canon } : i)) }));
    const duesItems: DuesItem[] = ids.flatMap(id => dues[id]?.items ?? []).sort((a, b) => a.month.localeCompare(b.month));
    return { months, canon, duesItems, donation: isDonation(tipos), name: members.find(m => m.slug === canon)?.name ?? canon, receipts };
  }, [slug]);

  if (!data) return <><PageHeader title="Sócio" /><Loading loading={loading} error={error} /></>;
  if (!data.months.length) return <><PageHeader title="Sócio" /><Empty /></>;
  const last = data.months[data.months.length - 1].month;
  // mesma janela da lista de sócios: últimos 12 meses importados
  const window = data.months.map(m => m.month).filter(m => m >= addMonths(last, -11));
  const s = memberStats(data.receipts, data.canon, window);
  const monthly = window.map(m => ({ month: m, Recibos: s.byMonth[m] }));
  const cats = Object.entries(s.byCategory).sort((a, b) => b[1] - a[1]).map(([name, v]) => ({ name, Total: v, gift: data.donation(name) }));
  const donated = cats.filter(c => c.gift).reduce((t, c) => t + c.Total, 0);
  // mensalidades só até o mês de referência (último importado, até o mês corrente): parcelas futuras não contam
  const now = currentMonth(), ref = refMonth(data.months.map(m => m.month), now);
  const due = data.duesItems.filter(i => ref && i.month <= ref && i.month < now), future = data.duesItems.length - due.length; // mês em andamento também fica de fora
  const duesMonths = [...new Set(due.map(i => i.month))];
  const open = due.reduce((t, i) => t + i.openCents, 0);
  const byDuesMonth = duesMonths.map(m => { const it = due.filter(i => i.month === m), sum = (k: 'cents' | 'paidCents' | 'openCents') => it.reduce((t, i) => t + i[k], 0); return { month: m, cents: sum('cents'), paid: sum('paidCents'), open: sum('openCents') }; });
  const openMonths = byDuesMonth.filter(r => r.open > 0);
  const duesRow = (r: (typeof byDuesMonth)[number]) => <tr key={r.month}><td>{monthShort(r.month)}</td><td><Money cents={r.cents} /></td><td><Money cents={r.paid} /></td><td className="text-right">{r.open > 0 ? <Tag tone="bad" dot><Money cents={r.open} /><span className="sr-only"> em aberto</span></Tag> : <Tag tone="ok" dot>pago</Tag>}</td></tr>;
  const duesHead = ['Mês', 'Previsto', 'Pago', <span key="a" className="block text-right">Em aberto</span>];
  const span = `${monthShort(window[0])} a ${monthShort(last)}`;
  const reg = regularity(data.duesItems, s.byMonth, ref, now);
  const timeline = byDuesMonth.map(r => ({ month: r.month, Previsto: r.cents, Pago: r.paid }));

  return (
    <>
      <PageHeader title={data.name} sub={<><Link className="font-medium text-accent underline" to="/socios">Sócios</Link> · {span} · último recibo em {s.lastDate ? dateBR(s.lastDate) : '—'}</>} />
      <div className="space-y-5">
        <Kpis items={[
          { label: `Recibos em ${window.length} meses`, icon: ReceiptText, cents: s.totalCents, hint: 'Soma dos itens de recibo do sócio' },
          { label: `Doou em ${window.length} meses`, icon: HandHeart, cents: donated, hint: 'Doações, dízimos e contribuições' },
          { label: 'Meses pagos', icon: Repeat, value: reg.pct === null ? '—' : `${reg.pct}%`, hint: reg.basis === 'mensalidades' ? `${reg.paid} de ${reg.of} meses cobrados quitados (mês em andamento fora)` : `${reg.paid} de ${reg.of} meses com recibo (sem planilha de Mensalidades)` },
          ...(due.length ? [{ label: 'Em aberto', icon: AlertCircle, value: open > 0 ? <span className="text-bad"><Money cents={open} /></span> : <Money cents={0} />, hint: `Planilha de Mensalidades, até ${ref ? monthShort(ref) : '—'}` }] : []),
        ]} />
        <Card icon={BarChart3} title="Recibos por mês" note={`Soma dos itens de recibo em cada mês, ${span}.`}>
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
          {s.monthsWithout.length === 0 ? <p className="mt-3 text-sm text-muted">Recibo em todos os {window.length} meses.</p> : (
            <div className="mt-4">
              <p className="mb-2 text-sm font-medium">Meses sem recibo ({s.monthsWithout.length})</p>
              <ul className="flex flex-wrap gap-1.5" aria-label="Meses sem recibo">
                {s.monthsWithout.map(m => <li key={m}><Tag tone="bad" dot>{monthShort(m)}</Tag></li>)}
              </ul>
            </div>
          )}
        </Card>
        {due.length > 0 && (
          <Card icon={CalendarClock} title="Mensalidades: previsto × pago" note={`Por mês, ${monthShort(duesMonths[0])} a ${monthShort(duesMonths[duesMonths.length - 1])} (planilha de Mensalidades, meses fechados até o último importado).${future ? ` ${future === 1 ? '1 item do mês em andamento ou futuro não conta' : `${future} itens do mês em andamento ou futuros não contam`}.` : ''}`}>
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
            {openMonths.length === 0 ? <p className="text-sm text-muted">Nenhum mês em aberto.</p> : (
              <Table caption="Meses com mensalidade em aberto" head={duesHead}>
                {openMonths.map(duesRow)}
                <tr className="bg-canvas/70 font-semibold"><td>Total em aberto</td><td><Money cents={openMonths.reduce((t, r) => t + r.cents, 0)} /></td><td><Money cents={openMonths.reduce((t, r) => t + r.paid, 0)} /></td><td className="text-right"><Money cents={open} /></td></tr>
              </Table>
            )}
            <details className="group mt-4">
              <Summary className="text-sm font-medium">Ver os {byDuesMonth.length} meses</Summary>
              <Table className="mt-3" caption="Mensalidades por mês" head={duesHead}>
                {byDuesMonth.map(duesRow)}
                <tr className="bg-canvas/70 font-semibold"><td>Total</td><td><Money cents={due.reduce((t, i) => t + i.cents, 0)} /></td><td><Money cents={due.reduce((t, i) => t + i.paidCents, 0)} /></td><td className="text-right"><Money cents={open} /></td></tr>
              </Table>
            </details>
          </Card>
        )}
        <Card icon={PieChart} title="Recibos por categoria" note={`Mesma janela, ${span}. Em verde, as doações (doações, dízimos e contribuições). Média por mês = total ÷ ${window.length} meses.`}>
          {cats.length === 0 ? <p className="text-sm text-muted">Sem recibos no período.</p> : (
            <div role="img" aria-label="Gráfico de barras dos recibos por categoria" style={{ height: 40 + cats.length * 40 }} className="w-full">
              <ResponsiveContainer>
                <BarChart data={cats} layout="vertical" margin={{ top: 0, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid horizontal={false} stroke={CHART.grid} />
                  <XAxis type="number" tickFormatter={tickBRL} tick={{ fontSize: 12, fill: CHART.tick }} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="name" width={130} tick={{ fontSize: 12, fill: CHART.tick }} axisLine={false} tickLine={false} />
                  <Tooltip content={<BRLTooltip />} cursor={{ fill: CHART.cursor }} />
                  <Bar dataKey="Total" radius={[0, 6, 6, 0]} barSize={22} isAnimationActive={false}>{cats.map(c => <Cell key={c.name} fill={c.gift ? CHART.accent : CHART.pale} />)}</Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
          {cats.length > 0 && (
            <Table className="mt-4" caption="Média de contribuição por categoria" head={['Categoria', 'Total', <span key="m" className="block text-right">Média por mês</span>]}>
              {cats.map(c => <tr key={c.name}><td>{c.name}{c.gift && <> <Tag tone="ok">doação</Tag></>}</td><td><Money cents={c.Total} /></td><td className="text-right"><Money cents={Math.round(c.Total / window.length)} /></td></tr>)}
            </Table>
          )}
        </Card>
      </div>
    </>
  );
}
