import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BarChart3, CalendarRange, TableProperties } from 'lucide-react';
import { monthLong, monthShort, tickBRL } from '../components/format';
import { Money } from '../components/Money';
import { BRLTooltip, CHART, Card, Empty, Loading, PageHeader, PreliminaryBadge, Table, field, pill } from '../components/ui';
import { getAreas, getHealthSettings, listMonths } from '../data/repo';
import { useAsync } from '../data/useAsync';
import { budgeted } from '../domain/areas';
import { monthHealth } from '../domain/health';
import { areaMonthly, swingSentence, swings, yearByArea } from '../domain/history';
import { monthlyValues } from '../domain/seasonality';

const RANGES: [number, string][] = [[12, '12 meses'], [24, '24 meses'], [0, 'Tudo']];
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MES_LONGO = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export default function History() {
  const { data, error, loading } = useAsync(() => Promise.all([listMonths(), getHealthSettings(), getAreas()]));
  const [range, setRange] = useState(12);
  const [key, setKey] = useState('despesa'); // 'receita' | 'despesa' | id de área
  const nav = useNavigate();

  const view = useMemo(() => {
    if (!data || !data[0].length) return null;
    const [months, settings, areas] = data;
    const flows = months.map(m => { const h = monthHealth(m, months, settings); return { month: m.month, Entrou: h.ownReceitaCents, Saiu: h.ownDespesaCents, Saldo: m.balancete.totalAccountsCents, preliminary: !!m.balancete.preliminary }; });
    const entradas = swingSentence('Entradas', swings(monthlyValues(months, settings, 'receita')));
    const saidas = swingSentence('Saídas', swings(monthlyValues(months, settings, 'despesa')));
    return { months, settings, areas, flows, years: yearByArea(months, areas), entradas, saidas };
  }, [data]);

  const pick = useMemo(() => {
    if (!view) return null;
    const area = view.areas.find(a => a.id === key);
    const v = area ? areaMonthly(view.months, view.areas, key) : monthlyValues(view.months, view.settings, key);
    const label = area ? area.name : key === 'receita' ? 'Entradas' : 'Saídas';
    const s = swings(v);
    return { label, s, sentence: swingSentence(label, s) };
  }, [view, key]);

  if (!view || !pick) return <><PageHeader title="Histórico" /><Loading loading={loading} error={error} />{data && <Empty />}</>;
  const { flows, areas, years } = view;
  const shown = range ? flows.slice(-range) : flows;
  const listed = areas.filter(a => budgeted(a) || a.group === 'investimento');
  const ins = listed.filter(a => a.side === 'entrada'), outs = listed.filter(a => a.side === 'saida');
  const recentYears = years.slice(-4);

  return (
    <>
      <PageHeader title="Histórico" sub="O que entrou e saiu em cada mês, e em quais meses costuma subir ou descer." />
      <div className="space-y-5">
        <Card icon={BarChart3} title="Entrou e saiu por mês" note="Sem os fundos, que só passam pelo caixa. Toque num mês para ver o detalhe." actions={
          <div className="flex gap-1.5" role="group" aria-label="Período do gráfico">
            {RANGES.map(([n, l]) => <button key={l} type="button" aria-pressed={range === n} onClick={() => setRange(n)} className={pill(range === n)}>{l}</button>)}
          </div>
        }>
          <div role="img" aria-label={`Barras do que entrou e saiu em ${shown.length} meses, de ${monthShort(shown[0].month)} a ${monthShort(shown.at(-1)!.month)}`} className="h-80 w-full">
            <ResponsiveContainer>
              <ComposedChart data={shown} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="22%" onClick={e => { const i = Number(e?.activeTooltipIndex); if (Number.isInteger(i) && shown[i]) nav(`/meses/${shown[i].month}`); }} className="cursor-pointer">
                <CartesianGrid vertical={false} stroke={CHART.grid} />
                <XAxis dataKey="month" tickFormatter={monthShort} tick={{ fontSize: 12, fill: CHART.tick }} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={16} />
                <YAxis tickFormatter={tickBRL} tick={{ fontSize: 12, fill: CHART.tick }} axisLine={false} tickLine={false} width={84} />
                <Tooltip content={<BRLTooltip labelFmt={monthLong} />} cursor={{ fill: CHART.cursor }} />
                <Bar dataKey="Entrou" fill={CHART.accent} radius={[6, 6, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="Saiu" fill={CHART.expense} fillOpacity={0.55} radius={[6, 6, 0, 0]} isAnimationActive={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
            <li className="flex items-center gap-2"><span aria-hidden className="size-3 rounded-sm bg-accent" />Entrou</li>
            <li className="flex items-center gap-2"><span aria-hidden className="size-3 rounded-sm bg-muted/55" />Saiu</li>
          </ul>
          <details className="mt-4">
            <summary className="cursor-pointer text-sm font-medium">Ver os meses em lista</summary>
            <Table className="mt-3" caption="Entrou, saiu e sobrou por mês" head={['Mês', <span key="e" className="block text-right">Entrou</span>, <span key="s" className="block text-right">Saiu</span>, <span key="r" className="block text-right">Sobrou</span>, <span key="b" className="block text-right">Saldo no fim</span>]}>
              {[...shown].reverse().map(p => (
                <tr key={p.month}>
                  <td><Link className="font-medium text-accent underline" to={`/meses/${p.month}`}>{monthLong(p.month)}</Link> {p.preliminary && <PreliminaryBadge />}</td>
                  <td className="text-right"><Money cents={p.Entrou} /></td>
                  <td className="text-right"><Money cents={p.Saiu} /></td>
                  <td className={`text-right font-medium ${p.Entrou - p.Saiu < 0 ? 'text-bad' : ''}`}><Money cents={p.Entrou - p.Saiu} /></td>
                  <td className="text-right text-muted"><Money cents={p.Saldo} /></td>
                </tr>
              ))}
            </Table>
          </details>
        </Card>

        <Card icon={CalendarRange} title="Meses fortes e fracos" note="Cada mês do ano comparado à média dos meses: acima de zero, o mês costuma ser maior; abaixo, menor." actions={
          <label className="flex items-center gap-2 text-sm"><span className="text-muted">Ver</span>
            <select className={`${field} min-h-10 w-auto`} value={key} onChange={e => setKey(e.target.value)}>
              <option value="receita">Todas as entradas</option>
              <option value="despesa">Todas as saídas</option>
              <optgroup label="Entradas">{ins.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</optgroup>
              <optgroup label="Saídas">{outs.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</optgroup>
            </select>
          </label>
        }>
          <div className="mb-4 space-y-1 text-[0.9375rem]" role="status">
            <p className="font-medium">{pick.sentence}</p>
            {(key === 'receita' || key === 'despesa') && <p className="text-muted">{key === 'receita' ? view.saidas : view.entradas}</p>}
          </div>
          <div role="img" aria-label={pick.sentence} className="h-64 w-full">
            <ResponsiveContainer>
              <BarChart data={pick.s.map(x => ({ mes: MES[x.mm - 1], mm: x.mm, pct: x.pct ?? 0, avg: x.avg, known: x.pct !== null }))} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="20%">
                <CartesianGrid vertical={false} stroke={CHART.grid} />
                <XAxis dataKey="mes" tick={{ fontSize: 12, fill: CHART.tick }} axisLine={false} tickLine={false} interval={0} />
                <YAxis tickFormatter={(v: number) => `${v > 0 ? '+' : ''}${v}%`} tick={{ fontSize: 12, fill: CHART.tick }} axisLine={false} tickLine={false} width={52} />
                <ReferenceLine y={0} stroke={CHART.ink} strokeOpacity={0.5} />
                <Tooltip cursor={{ fill: CHART.cursor }} content={({ active, payload }) => {
                  const p = active ? payload?.[0]?.payload as { mm: number; pct: number; avg: number | null; known: boolean } | undefined : undefined;
                  if (!p) return null;
                  return <div className="rounded-xl bg-night px-3.5 py-2.5 text-xs text-white shadow-pop"><p className="font-semibold">{MES_LONGO[p.mm - 1]}</p>{p.known ? <><p>{p.pct > 0 ? '+' : p.pct < 0 ? '−' : ''}{Math.abs(p.pct)}% em relação à média</p><p className="text-white/80">Média do mês: <Money cents={p.avg ?? 0} /></p></> : <p className="text-white/80">Sem dados deste mês</p>}</div>;
                }} />
                <Bar dataKey="pct" name={pick.label} radius={[4, 4, 4, 4]} isAnimationActive={false}>
                  {pick.s.map(x => <Cell key={x.mm} fill={(x.pct ?? 0) >= 0 ? CHART.accent : CHART.expense} fillOpacity={(x.pct ?? 0) >= 0 ? 0.85 : 0.5} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
            <li className="flex items-center gap-2"><span aria-hidden className="size-3 rounded-sm bg-accent/85" />Mês acima da média</li>
            <li className="flex items-center gap-2"><span aria-hidden className="size-3 rounded-sm bg-muted/50" />Mês abaixo da média</li>
          </ul>
          <p className="mt-2 text-xs text-muted">Média de cada mês do ano nos anos importados; só meses fechados.</p>
        </Card>

        {recentYears.length > 0 && <Card icon={TableProperties} title="Por ano e área" note="Total de cada ano por área. Anos incompletos mostram quantos meses têm.">
          <Table caption="Total por ano e área" head={['Área', ...recentYears.map(y => <span key={y.year} className="block text-right">{y.year}{y.months < 12 && <span className="block font-normal">{y.months} {y.months === 1 ? 'mês' : 'meses'}</span>}</span>)]}>
            <tr className="bg-canvas/60"><td colSpan={recentYears.length + 1} className="font-semibold">Entradas</td></tr>
            {ins.map(a => <YearRow key={a.id} name={a.name} vals={recentYears.map(y => y.byArea[a.id] ?? 0)} />)}
            <tr className="bg-canvas/60"><td colSpan={recentYears.length + 1} className="font-semibold">Saídas</td></tr>
            {outs.map(a => <YearRow key={a.id} name={a.name} vals={recentYears.map(y => y.byArea[a.id] ?? 0)} />)}
          </Table>
        </Card>}
      </div>
    </>
  );
}

function YearRow({ name, vals }: { name: string; vals: number[] }) {
  if (vals.every(v => v === 0)) return null;
  return <tr><td>{name}</td>{vals.map((v, i) => <td key={i} className="text-right"><Money cents={v} /></td>)}</tr>;
}
