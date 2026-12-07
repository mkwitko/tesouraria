import { useId, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Area as ChartArea, CartesianGrid, ComposedChart, Line, ReferenceDot, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Hammer, Landmark, ShieldCheck, SlidersHorizontal, TrendingUp } from 'lucide-react';
import { monthLong, monthShort, niceTicks, tickBRL } from '../components/format';
import { Money } from '../components/Money';
import { Alert, BRLTooltip, CHART, Card, EmptyState, Kpis, Loading, PageHeader, btnGhost, field, pill } from '../components/ui';
import { getAreas, getBudget, getHealthSettings, listAliases, listDues, listMonths } from '../data/repo';
import { useAsync } from '../data/useAsync';
import { budgeted } from '../domain/areas';
import { DEFAULT_IMPREVISTOS_PCT, avgMonthly, budgetTotals, duesSuggestion, suggestBudget, type BudgetData } from '../domain/budget';
import { capacitySentence, capacitySeries, monthReaching, type CapPoint } from '../domain/capacity';
import { monthHealth } from '../domain/health';
import { currentMonth } from '../domain/memberAnalytics';
import { formatBRL, parseBRL } from '../domain/money';
import { baseline, budgetFor, simulate, type BudgetInput } from '../domain/simulator';

const NOW = currentMonth();
const THIS_YEAR = Number(NOW.slice(0, 4));
const HORIZON = 24;
const CUTS = [10, 20];

export default function Future() {
  const { data, error, loading } = useAsync(() => Promise.all([listMonths(), getHealthSettings(), getAreas(), listDues(), listAliases(), getBudget(THIS_YEAR - 1), getBudget(THIS_YEAR), getBudget(THIS_YEAR + 1)]));
  const [cut, setCut] = useState<Record<string, number>>({}); // "e se": % de corte por área, só nesta tela
  const [custo, setCusto] = useState(''); // custo de obra para testar a data, só nesta tela
  const custoId = useId();

  const view = useMemo(() => {
    if (!data) return null;
    const [months, settings, areas, dues, aliases, prev, cur, next] = data;
    const b = baseline(months, settings, NOW);
    if (!b) return { empty: true as const };
    const dues_ = duesSuggestion(months, dues, aliases);
    const withSuggestion = (y: number, saved: BudgetData | null): BudgetData => {
      const s = suggestBudget(months, settings, areas, y, NOW, dues_);
      return saved ? { ...saved, months: { ...s, ...saved.months } } : { months: s, imprevistosPct: DEFAULT_IMPREVISTOS_PCT };
    };
    const byYear: Record<number, BudgetData> = {};
    if (prev) byYear[THIS_YEAR - 1] = withSuggestion(THIS_YEAR - 1, prev);
    if (cur) byYear[THIS_YEAR] = withSuggestion(THIS_YEAR, cur);
    if (next) byYear[THIS_YEAR + 1] = withSuggestion(THIS_YEAR + 1, next);
    const input: BudgetInput = { areas, byYear, fallback: withSuggestion(THIS_YEAR, null) };
    const budget = budgetFor(byYear, input.fallback, THIS_YEAR);
    const h = monthHealth(b.start, b.closed, settings);
    const reserveHoje = Math.round(settings.reserveMonths * h.fixedAvgCents);
    const today: CapPoint = { month: b.start.month, balanceCents: b.startCents, reserveCents: reserveHoje, livreCents: b.startCents - reserveHoje };
    const run = (scale?: Record<string, number>) => capacitySeries(simulate(b, settings, { adjustments: [], items: [], budget: { ...input, scale } }, HORIZON), settings.reserveMonths);
    const cuttable = areas.filter(a => budgeted(a) && a.side === 'saida' && (a.group === 'dia-a-dia' || a.group === 'extra') && avgMonthly(budget.months[a.id] ?? []) > 0);
    return { empty: false as const, settings, budget, today, cap: run(), run, cuttable, saved: !!(cur || next), sobra: budgetTotals(budget, areas).sobra, history: b.used.length };
  }, [data]);

  const whatIf = useMemo(() => {
    if (!view || view.empty || !Object.values(cut).some(Boolean)) return null;
    return view.run(Object.fromEntries(Object.entries(cut).map(([id, p]) => [id, 1 - p / 100])));
  }, [view, cut]);

  if (!data || !view) return <><PageHeader title="Futuro" /><Loading loading={loading} error={error} /></>;
  if (view.empty) return <><PageHeader title="Futuro" /><EmptyState icon={TrendingUp} title="Ainda não dá para projetar" action={<Link className={btnGhost} to="/importar">Importar balancete</Link>}>Importe ao menos um mês fechado para ver para onde o caixa vai.</EmptyState></>;

  const { settings, budget, today, cap, cuttable, saved, sobra, history } = view;
  const typed = readCents(custo);
  const badCusto = !!custo.trim() && typed === null;
  const meta = typed ? { nome: budget.metaObra?.nome ?? '', cents: typed } : budget.metaObra;
  const end = cap.at(-1)!;
  const sentence = capacitySentence({ livreHoje: today.livreCents, cap, meta, sobraMensal: sobra });
  const alt = whatIf ? [today, ...whatIf] : null;
  const rows = [today, ...cap].map((c, k) => ({ ...(alt && { 'Com o corte': alt[k].balanceCents }), month: c.month, Reserva: Math.min(Math.max(0, c.balanceCents), c.reserveCents), Livre: Math.max(0, c.livreCents), Saldo: c.balanceCents, Meta: meta ? c.reserveCents + meta.cents : undefined, Mínima: c.reserveCents }));
  const ticks = niceTicks(Math.max(...rows.flatMap(r => [r.Saldo, r.Mínima, r.Meta ?? 0])));
  const short = today.livreCents < 0;

  return (
    <>
      <PageHeader title="Futuro" sub={`Para onde o caixa vai nos próximos ${HORIZON} meses se o orçamento for seguido. Obras ainda não entram como gasto.`} />
      <div className="space-y-5">
        <p className="max-w-[60ch] text-[clamp(1.25rem,2.4vw,1.625rem)] font-semibold leading-snug tracking-tight text-balance" role="status">{sentence}</p>
        <Kpis items={[
          { label: short ? 'Falta para a reserva' : 'Livre para obra hoje', icon: Hammer, cents: today.livreCents, ...(short && { value: <Money cents={-today.livreCents} /> }), hint: short ? 'Primeiro completar a reserva mínima' : 'Saldo acima da reserva mínima' },
          { label: 'Saldo em contas', icon: Landmark, cents: today.balanceCents, hint: `Fim de ${monthLong(today.month)}` },
          { label: 'Reserva mínima', icon: ShieldCheck, cents: today.reserveCents, hint: `${settings.reserveMonths} meses do gasto do dia a dia` },
        ]} />
        {(!saved || history < 12) && <div className="space-y-3">
          {!saved && <Alert tone="warn">Orçamento ainda não aprovado: a projeção usa a média dos meses fechados. <Link className="font-medium underline" to="/orcamento">Revisar e salvar o orçamento</Link>.</Alert>}
          {history < 12 && <Alert tone="info">Baseado em {history === 1 ? '1 mês fechado' : `${history} meses fechados`}. Com 12 meses a projeção fica mais confiável.</Alert>}
        </div>}

        <Card icon={TrendingUp} title="Saldo seguindo o orçamento" note="Linha: saldo em contas mês a mês." actions={
          <span className="flex flex-col items-end gap-1">
            <label htmlFor={custoId} className="flex items-center gap-2 text-sm"><span className="text-muted">Custo da obra</span>
              <span className="relative"><span aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted">R$</span>
                <input id={custoId} inputMode="decimal" placeholder={budget.metaObra ? formatBRL(budget.metaObra.cents).replace(/^R\$\s*/, '') : '0,00'} aria-invalid={badCusto || undefined} className={`${field} w-36 pl-9 text-right tabular-nums ${badCusto ? 'border-bad' : ''}`} value={custo} onChange={e => setCusto(e.target.value)} /></span>
            </label>
            {badCusto && <span role="alert" className="text-xs text-bad">Digite um valor, ex.: 40.000,00</span>}
          </span>}>
          <div role="img" aria-label={`Saldo projetado: hoje ${formatBRL(today.balanceCents)}, em ${monthShort(end.month)} ${formatBRL(end.balanceCents)}; reserva mínima ${formatBRL(end.reserveCents)}; livre para obra ${formatBRL(Math.max(0, end.livreCents))}.`} className="h-80 w-full">
            <ResponsiveContainer>
              <ComposedChart data={rows} margin={{ top: 20, right: 48, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={CHART.grid} />
                <XAxis dataKey="month" tickFormatter={monthShort} tick={{ fontSize: 12, fill: CHART.tick }} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={24} />
                <YAxis tickFormatter={tickBRL} tick={{ fontSize: 12, fill: CHART.tick }} axisLine={false} tickLine={false} width={84} domain={[0, ticks.at(-1)!]} ticks={ticks} />
                <Tooltip content={<BRLTooltip labelFmt={monthLong} />} />
                <ChartArea type="monotone" stackId="s" dataKey="Reserva" name="Reserva mínima" stroke="none" fill={CHART.expense} fillOpacity={0.22} isAnimationActive={false} />
                <ChartArea type="monotone" stackId="s" dataKey="Livre" name="Livre para obra" stroke="none" fill={CHART.accent} fillOpacity={0.35} isAnimationActive={false} />
                <Line type="monotone" dataKey="Saldo" name="Saldo em contas" stroke={CHART.accent} strokeWidth={3} dot={false} isAnimationActive={false} />
                {short && <Line type="monotone" dataKey="Mínima" name="Reserva mínima (alvo)" stroke={CHART.ink} strokeDasharray="6 4" strokeWidth={1.5} dot={false} isAnimationActive={false} />}
                {alt && <Line type="monotone" dataKey="Com o corte" stroke={CHART.accent} strokeDasharray="2 5" strokeLinecap="round" strokeWidth={2.5} dot={false} isAnimationActive={false} />}
                <ReferenceDot x={end.month} y={end.balanceCents} r={5} fill={CHART.white} stroke={CHART.accent} strokeWidth={3} label={{ value: tickBRL(end.balanceCents), position: 'top', fontSize: 12, fontWeight: 700, fill: CHART.ink }} />
                {meta && <Line type="monotone" dataKey="Meta" name="Reserva + obra" stroke={CHART.ink} strokeDasharray="6 4" strokeWidth={1.5} dot={false} isAnimationActive={false} />}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
            <li className="flex items-center gap-2"><span aria-hidden className="size-3 rounded-sm bg-muted/30" />Reserva mínima em {monthShort(end.month)}: <Money cents={end.reserveCents} /></li>
            <li className="flex items-center gap-2"><span aria-hidden className="size-3 rounded-sm bg-accent/40" />Livre para obra: <strong><Money cents={Math.max(0, end.livreCents)} /></strong></li>
            {meta && <li className="flex items-center gap-2"><span aria-hidden className="h-0 w-4 border-t-2 border-dashed border-ink" />Reserva + custo da obra</li>}
            {alt && <li className="flex items-center gap-2"><span aria-hidden className="h-0 w-4 border-t-[3px] border-dotted border-accent" />Com o corte</li>}
          </ul>
          <details className="mt-3 text-sm text-muted"><summary className="cursor-pointer font-medium text-ink">Como calculamos</summary>
            <p className="mt-1 max-w-[75ch]">Parte do saldo de {monthLong(today.month)}, o último mês fechado. Cada área segue o valor orçado; fundos entram e saem iguais; a reserva para imprevistos conta como gasto; obras não entram. A reserva mínima é {settings.reserveMonths} meses do gasto do dia a dia (sem eventos, departamentos e doações) e acompanha o gasto projetado.</p>
          </details>
        </Card>

        {cuttable.length > 0 && <Card icon={SlidersHorizontal} title="E se gastarmos menos?" note="Toque em −10% ou −20% numa ou mais áreas; toque de novo para desfazer. Nada é salvo." actions={<button type="button" className={btnGhost} disabled={!Object.values(cut).some(Boolean)} onClick={() => setCut({})}>Limpar</button>}>
          <WhatIfResult base={cap} alt={whatIf} meta={meta} short={short} />
          <ul className="mt-4 divide-y divide-line">
            {cuttable.map(a => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
                <span className="min-w-0"><span className="font-medium">{a.name}</span><span className="block text-sm text-muted"><Money cents={avgMonthly(budget.months[a.id] ?? [])} /> por mês no orçamento</span></span>
                <span className="flex gap-2" role="group" aria-label={`Corte em ${a.name}`}>
                  {CUTS.map(p => <button key={p} type="button" aria-pressed={cut[a.id] === p} className={pill(cut[a.id] === p)} onClick={() => setCut(c => ({ ...c, [a.id]: c[a.id] === p ? 0 : p }))}>−{p}%</button>)}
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
  if (!alt) return <p className="text-sm text-muted">Escolha um corte para ver quanto dinheiro a mais fica no caixa.</p>;
  const end = alt.at(-1)!, gain = end.balanceCents - base.at(-1)!.balanceCents;
  const target = short ? 0 : meta?.cents, label = short ? 'A reserva fica completa' : meta ? (meta.nome ? `A obra "${meta.nome}" fica possível` : 'A obra fica possível') : null;
  const idx = (c: CapPoint[]) => (target === undefined ? -1 : c.findIndex(p => p.livreCents >= target));
  const a = idx(base), z = idx(alt), m = target === undefined ? null : monthReaching(alt, target);
  return (
    <div role="status" className="rounded-xl bg-accent-soft px-4 py-3 text-sm text-accent-strong">
      <p><strong>+<Money cents={gain} /></strong> a mais no caixa em {monthShort(end.month)}.</p>
      {label && m && <p>{label} em {monthShort(m)}{a > z ? `, ${a - z} ${a - z === 1 ? 'mês' : 'meses'} antes` : a < 0 ? ', dentro do prazo (antes não chegava)' : ''}.</p>}
    </div>
  );
}

/** Valor digitado em R$ → centavos; vazio ou ilegível → null. */
function readCents(t: string): number | null {
  if (!t.trim()) return null;
  try { return parseBRL(t.replace(/^R\$\s*/, '')); } catch { return null; }
}
