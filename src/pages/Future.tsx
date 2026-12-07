import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Area as ChartArea, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Hammer, Landmark, ShieldCheck, SlidersHorizontal, TrendingUp } from 'lucide-react';
import { monthLong, monthShort, niceTicks, tickBRL } from '../components/format';
import { Money } from '../components/Money';
import { Alert, BRLTooltip, CHART, Card, EmptyState, Kpis, Loading, PageHeader, btnGhost, pill } from '../components/ui';
import { getAreas, getBudget, getHealthSettings, listAliases, listDues, listMonths } from '../data/repo';
import { useAsync } from '../data/useAsync';
import { budgeted } from '../domain/areas';
import { DEFAULT_IMPREVISTOS_PCT, avgMonthly, budgetTotals, duesSuggestion, suggestBudget, type BudgetData } from '../domain/budget';
import { capacitySentence, capacitySeries, monthReaching, type CapPoint } from '../domain/capacity';
import { monthHealth } from '../domain/health';
import { currentMonth } from '../domain/memberAnalytics';
import { formatBRL } from '../domain/money';
import { baseline, budgetFor, simulate, type BudgetInput } from '../domain/simulator';

const NOW = currentMonth();
const THIS_YEAR = Number(NOW.slice(0, 4));
const HORIZON = 24;
const CUTS = [0, 10, 20];

export default function Future() {
  const { data, error, loading } = useAsync(() => Promise.all([listMonths(), getHealthSettings(), getAreas(), listDues(), listAliases(), getBudget(THIS_YEAR), getBudget(THIS_YEAR + 1)]));
  const [cut, setCut] = useState<Record<string, number>>({}); // "e se": % de corte por área, só nesta tela

  const view = useMemo(() => {
    if (!data) return null;
    const [months, settings, areas, dues, aliases, cur, next] = data;
    const b = baseline(months, settings, NOW);
    if (!b) return { empty: true as const };
    const dues_ = duesSuggestion(months, dues, aliases);
    const withSuggestion = (y: number, saved: BudgetData | null): BudgetData => {
      const s = suggestBudget(months, settings, areas, y, NOW, dues_);
      return saved ? { ...saved, months: { ...s, ...saved.months } } : { months: s, imprevistosPct: DEFAULT_IMPREVISTOS_PCT };
    };
    const byYear: Record<number, BudgetData> = {};
    if (cur) byYear[THIS_YEAR] = withSuggestion(THIS_YEAR, cur);
    if (next) byYear[THIS_YEAR + 1] = withSuggestion(THIS_YEAR + 1, next);
    const input: BudgetInput = { areas, byYear, fallback: withSuggestion(THIS_YEAR, null) };
    const budget = budgetFor(byYear, input.fallback, THIS_YEAR);
    const h = monthHealth(b.start, b.closed, settings);
    const reserveHoje = Math.round(settings.reserveMonths * h.fixedAvgCents);
    const today: CapPoint = { month: b.start.month, balanceCents: b.startCents, reserveCents: reserveHoje, livreCents: b.startCents - reserveHoje };
    const run = (scale?: Record<string, number>) => capacitySeries(simulate(b, settings, { adjustments: [], items: [], budget: { ...input, scale } }, HORIZON), settings.reserveMonths);
    const cuttable = areas.filter(a => budgeted(a) && a.side === 'saida' && a.group === 'dia-a-dia' && avgMonthly(budget.months[a.id] ?? []) > 0);
    return { empty: false as const, settings, budget, today, cap: run(), run, cuttable, saved: !!(cur || next), sobra: budgetTotals(budget, areas).sobra };
  }, [data]);

  const whatIf = useMemo(() => {
    if (!view || view.empty || !Object.values(cut).some(Boolean)) return null;
    return view.run(Object.fromEntries(Object.entries(cut).map(([id, p]) => [id, 1 - p / 100])));
  }, [view, cut]);

  if (!data || !view) return <><PageHeader title="Futuro" /><Loading loading={loading} error={error} /></>;
  if (view.empty) return <><PageHeader title="Futuro" /><EmptyState icon={TrendingUp} title="Ainda não dá para projetar" action={<Link className={btnGhost} to="/importar">Importar balancete</Link>}>Importe ao menos um mês fechado para ver para onde o caixa vai.</EmptyState></>;

  const { settings, budget, today, cap, cuttable, saved, sobra } = view;
  const meta = budget.metaObra;
  const end = cap.at(-1)!;
  const sentence = capacitySentence({ livreHoje: today.livreCents, cap, meta, sobraMensal: sobra });
  const rows = [today, ...cap].map(c => ({ month: c.month, Reserva: Math.min(Math.max(0, c.balanceCents), c.reserveCents), Livre: Math.max(0, c.livreCents), Saldo: c.balanceCents, Meta: meta ? c.reserveCents + meta.cents : undefined, Mínima: c.reserveCents }));
  const ticks = niceTicks(Math.max(...rows.flatMap(r => [r.Saldo, r.Mínima, r.Meta ?? 0])));
  const short = today.livreCents < 0;

  return (
    <>
      <PageHeader title="Futuro" sub={`Para onde o caixa vai nos próximos ${HORIZON} meses se o orçamento for seguido. Obras ainda não entram como gasto.`} />
      <div className="space-y-5">
        <p className="max-w-[60ch] text-[clamp(1.25rem,2.4vw,1.625rem)] font-semibold leading-snug tracking-tight text-balance" role="status">{sentence}</p>
        {!saved && <Alert tone="warn">O orçamento ainda não foi aprovado: a projeção usa a média dos últimos 12 meses. <Link className="font-medium underline" to="/orcamento">Revisar e salvar o orçamento</Link>.</Alert>}
        <Kpis items={[
          { label: short ? 'Falta para a reserva' : 'Livre para obra hoje', icon: Hammer, cents: today.livreCents, ...(short && { value: <Money cents={-today.livreCents} /> }), hint: short ? 'Primeiro completar a reserva mínima' : 'Saldo acima da reserva mínima' },
          { label: 'Saldo em contas', icon: Landmark, cents: today.balanceCents, hint: `Fim de ${monthLong(today.month)}` },
          { label: 'Reserva mínima', icon: ShieldCheck, cents: today.reserveCents, hint: `${settings.reserveMonths} meses do gasto do dia a dia` },
        ]} />

        <Card icon={TrendingUp} title="Saldo seguindo o orçamento" note={<>Cinza: a reserva mínima, que não se usa. Verde: o que fica livre para obra.{meta && <> Tracejada: reserva + obra &quot;{meta.nome}&quot;.</>}</>}>
          <div role="img" aria-label={`Saldo projetado: hoje ${formatBRL(today.balanceCents)}, em ${monthShort(end.month)} ${formatBRL(end.balanceCents)}; reserva mínima ${formatBRL(end.reserveCents)}; livre para obra ${formatBRL(Math.max(0, end.livreCents))}.`} className="h-80 w-full">
            <ResponsiveContainer>
              <ComposedChart data={rows} margin={{ top: 12, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={CHART.grid} />
                <XAxis dataKey="month" tickFormatter={monthShort} tick={{ fontSize: 12, fill: CHART.tick }} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={24} />
                <YAxis tickFormatter={tickBRL} tick={{ fontSize: 12, fill: CHART.tick }} axisLine={false} tickLine={false} width={84} domain={[0, ticks.at(-1)!]} ticks={ticks} />
                <Tooltip content={<BRLTooltip labelFmt={monthLong} />} />
                <ChartArea type="monotone" stackId="s" dataKey="Reserva" name="Reserva mínima" stroke="none" fill={CHART.expense} fillOpacity={0.22} isAnimationActive={false} />
                <ChartArea type="monotone" stackId="s" dataKey="Livre" name="Livre para obra" stroke="none" fill={CHART.accent} fillOpacity={0.35} isAnimationActive={false} />
                <Line type="monotone" dataKey="Saldo" name="Saldo em contas" stroke={CHART.accent} strokeWidth={3} dot={false} isAnimationActive={false} />
                {short && <Line type="monotone" dataKey="Mínima" name="Reserva mínima (alvo)" stroke={CHART.ink} strokeDasharray="6 4" strokeWidth={1.5} dot={false} isAnimationActive={false} />}
                {meta && <Line type="monotone" dataKey="Meta" name={`Reserva + obra ${meta.nome}`} stroke={CHART.ink} strokeDasharray="6 4" strokeWidth={1.5} dot={false} isAnimationActive={false} />}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-3 text-xs text-muted">Parte do saldo de {monthLong(today.month)}, o último mês fechado. Cada área segue o valor orçado; fundos entram e saem iguais; reserva para imprevistos conta como gasto. A reserva mínima acompanha o gasto do dia a dia projetado.</p>
        </Card>

        {cuttable.length > 0 && <Card icon={SlidersHorizontal} title="E se gastarmos menos?" note="Teste cortes por área. Nada é salvo." actions={Object.values(cut).some(Boolean) && <button type="button" className={btnGhost} onClick={() => setCut({})}>Limpar</button>}>
          <WhatIfResult base={cap} alt={whatIf} meta={meta} short={short} />
          <ul className="mt-4 divide-y divide-line">
            {cuttable.map(a => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
                <span className="min-w-0"><span className="font-medium">{a.name}</span><span className="block text-[0.8125rem] text-muted"><Money cents={avgMonthly(budget.months[a.id] ?? [])} /> por mês no orçamento</span></span>
                <span className="flex gap-2" role="group" aria-label={`Corte em ${a.name}`}>
                  {CUTS.map(p => <button key={p} type="button" aria-pressed={(cut[a.id] ?? 0) === p} className={pill((cut[a.id] ?? 0) === p)} onClick={() => setCut(c => ({ ...c, [a.id]: p }))}>{p ? `−${p}%` : 'Como está'}</button>)}
                </span>
              </li>
            ))}
          </ul>
        </Card>}
      </div>
    </>
  );
}

function WhatIfResult({ base, alt, meta, short }: { base: CapPoint[]; alt: CapPoint[] | null; meta?: { nome: string; cents: number }; short: boolean }) {
  if (!alt) return <p className="text-sm text-muted">Escolha um corte para ver quanto a data e o valor livre mudam.</p>;
  const end = alt.at(-1)!, gain = end.livreCents - base.at(-1)!.livreCents;
  const target = short ? 0 : meta?.cents, label = short ? 'A reserva fica completa' : meta ? `A obra "${meta.nome}" fica possível` : null;
  const idx = (c: CapPoint[]) => (target === undefined ? -1 : c.findIndex(p => p.livreCents >= target));
  const a = idx(base), z = idx(alt), m = target === undefined ? null : monthReaching(alt, target);
  return (
    <div role="status" className="rounded-xl bg-accent-soft px-4 py-3 text-sm text-accent-strong">
      <p><strong>+<Money cents={gain} /></strong> livre em {monthShort(end.month)}.</p>
      {label && m && <p>{label} em {monthShort(m)}{a > z ? `, ${a - z} ${a - z === 1 ? 'mês' : 'meses'} antes` : a < 0 ? ', dentro do prazo (antes não chegava)' : ''}.</p>}
    </div>
  );
}
