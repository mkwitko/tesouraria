import { useId, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Area as ChartArea, Bar, CartesianGrid, ComposedChart, Line, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Scale, SlidersHorizontal, TrendingUp } from 'lucide-react';
import { monthLong, monthShort, niceTicks, tickBRL } from '../components/format';
import { Money } from '../components/Money';
import { Alert, BRLTooltip, CHART, Card, EmptyState, Loading, NATURE_COLOR, PageHeader, Table, btnGhost, field, pill } from '../components/ui';
import { getAreas, getBudget, getHealthSettings, listAliases, listDues, listMonths } from '../data/repo';
import { useAsync } from '../data/useAsync';
import { NATURES, NATURE_LABEL } from '../domain/areas';
import { avgMonthly } from '../domain/budget';
import { capacitySentence, monthReaching, type CapPoint } from '../domain/capacity';
import { planFuture } from '../domain/future';
import { currentMonth } from '../domain/memberAnalytics';
import { formatBRL, parseBRL } from '../domain/money';
import { sobraNormal } from '../domain/nature';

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
    const f = planFuture({ months, settings, areas, dues, aliases, budgets: { [THIS_YEAR - 1]: prev, [THIS_YEAR]: cur, [THIS_YEAR + 1]: next }, now: NOW, horizon: HORIZON });
    return f ? { empty: false as const, settings, ...f } : { empty: true as const };
  }, [data]);

  const whatIf = useMemo(() => {
    if (!view || view.empty || !Object.values(cut).some(Boolean)) return null;
    return view.run(Object.fromEntries(Object.entries(cut).map(([id, p]) => [id, 1 - p / 100])));
  }, [view, cut]);

  if (!data || !view) return <><PageHeader title="Futuro" /><Loading loading={loading} error={error} /></>;
  if (view.empty) return <><PageHeader title="Futuro" /><EmptyState icon={TrendingUp} title="Ainda não dá para projetar" action={<Link className={btnGhost} to="/importar">Importar balancete</Link>}>Importe ao menos um mês fechado para ver para onde o caixa vai.</EmptyState></>;

  const { settings, budget, today, cap, cuttable, saved, sobra, history, natureza } = view;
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
      <PageHeader title="Futuro" sub={`Para onde o caixa vai nos próximos ${HORIZON} meses se o orçamento for seguido.`} />
      <div className="space-y-5">
        <section aria-label="Resumo" className="rounded-[var(--radius-card)] bg-[radial-gradient(120%_90%_at_100%_0%,var(--color-accent-glow)_0%,transparent_55%),linear-gradient(160deg,var(--color-accent)_0%,var(--color-accent-strong)_100%)] p-5 text-white shadow-card sm:p-6">
          <p className="max-w-[48ch] text-[clamp(1.25rem,2.4vw,1.625rem)] font-semibold leading-snug tracking-tight text-balance" role="status">{sentence}</p>
        </section>
        {(!saved || history < 12) && <div className="space-y-3">
          {!saved && <Alert tone="warn">Orçamento ainda não aprovado: a projeção usa a média dos meses fechados. <Link className="font-medium underline" to="/orcamento">Revisar e salvar o orçamento</Link>.</Alert>}
          {history < 12 && <Alert tone="info">Baseado em {history === 1 ? '1 mês fechado' : `${history} meses fechados`}. Com 12 meses a projeção fica mais confiável.</Alert>}
        </div>}

        <Card icon={TrendingUp} title="Saldo seguindo o orçamento" note="Quanto o núcleo terá, mês a mês.">
          <div role="img" aria-label={`Saldo projetado: hoje ${formatBRL(today.balanceCents)}, em ${monthShort(end.month)} ${formatBRL(end.balanceCents)}; reserva mínima ${formatBRL(end.reserveCents)}; livre para obra ${formatBRL(Math.max(0, end.livreCents))}.`} className="h-80 w-full">
            <ResponsiveContainer>
              <ComposedChart data={rows} margin={{ top: 12, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={CHART.grid} />
                <XAxis dataKey="month" tickFormatter={monthShort} tick={{ fontSize: 12, fill: CHART.tick }} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={24} />
                <YAxis tickFormatter={(c: number) => tickBRL(c).replace(/^R\$\s*/, '')} tick={{ fontSize: 12, fill: CHART.tick }} axisLine={false} tickLine={false} width={60} domain={[0, ticks.at(-1)!]} ticks={ticks} />
                <Tooltip content={<BRLTooltip labelFmt={monthLong} />} />
                <ChartArea type="monotone" stackId="s" dataKey="Reserva" name="Reserva mínima" stroke="none" fill={CHART.expense} fillOpacity={0.38} isAnimationActive={false} />
                <ChartArea type="monotone" stackId="s" dataKey="Livre" name="Livre para obra" stroke="none" fill={CHART.accent} fillOpacity={0.35} isAnimationActive={false} />
                <Line type="monotone" dataKey="Saldo" name="Saldo em contas" stroke={CHART.accent} strokeWidth={3} dot={false} isAnimationActive={false} />
                {short && <Line type="monotone" dataKey="Mínima" name="Reserva mínima (alvo)" stroke={CHART.ink} strokeDasharray="6 4" strokeWidth={1.5} dot={false} isAnimationActive={false} />}
                {alt && <Line type="monotone" dataKey="Com o corte" stroke={CHART.accent} strokeDasharray="2 5" strokeLinecap="round" strokeWidth={2.5} dot={false} isAnimationActive={false} />}
                <ReferenceDot x={end.month} y={end.balanceCents} r={5} fill={CHART.white} stroke={CHART.accent} strokeWidth={3} />
                {meta && <Line type="monotone" dataKey="Meta" name="Reserva + obra" stroke={CHART.ink} strokeDasharray="6 4" strokeWidth={1.5} dot={false} isAnimationActive={false} />}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
            <li className="flex items-center gap-2"><span aria-hidden className="size-3 rounded-sm bg-muted/40" />Reserva mínima</li>
            <li className="flex items-center gap-2"><span aria-hidden className="size-3 rounded-sm bg-accent/40" />Livre para obra</li>
            {meta && <li className="flex items-center gap-2"><span aria-hidden className="h-0 w-4 border-t-2 border-dashed border-ink" />Reserva + custo da obra</li>}
            {alt && <li className="flex items-center gap-2"><span aria-hidden className="h-0 w-4 border-t-[3px] border-dotted border-accent" />Com o corte</li>}
          </ul>
          <div className="mt-4 border-t border-line pt-4">
            <label htmlFor={custoId} className="flex items-center gap-2 text-sm"><span className="font-medium">Quanto custa a obra? <span className="font-normal text-muted">(opcional)</span></span>
              <span className="relative"><span aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted">R$</span>
                <input id={custoId} inputMode="decimal" placeholder={budget.metaObra ? formatBRL(budget.metaObra.cents).replace(/^R\$\s*/, '') : '0,00'} aria-invalid={badCusto || undefined} className={`${field} w-36 pl-9 text-right tabular-nums ${badCusto ? 'border-bad' : ''}`} value={custo} onChange={e => setCusto(e.target.value)} /></span>
            </label>
            {badCusto && <span role="alert" className="text-xs text-bad">Digite um valor, ex.: 40.000,00</span>}
          </div>
          <details className="mt-3 text-sm text-muted"><summary className="cursor-pointer font-medium text-ink">Como calculamos</summary>
            <p className="mt-1 max-w-[75ch]">Parte do saldo de {monthLong(today.month)}, o último mês fechado. Cada área segue o valor orçado; fundos entram e saem iguais; a reserva para imprevistos conta como gasto; obras não entram. A reserva mínima é {settings.reserveMonths} meses do gasto do dia a dia (sem eventos, departamentos e doações) e acompanha o gasto projetado.</p>
          </details>
        </Card>

        <NaturezaCard n={natureza} />

        {cuttable.length > 0 && <Card icon={SlidersHorizontal} title="E se gastarmos menos?" note="Toque para testar um corte; toque de novo para desfazer. Nada é salvo." actions={Object.values(cut).some(Boolean) && <button type="button" className={btnGhost} onClick={() => setCut({})}>Limpar</button>}>
          <ul className="divide-y divide-line">
            {cuttable.map(a => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
                <span className="min-w-0"><span className="font-medium">{a.name}</span><span className="block text-sm text-muted"><Money cents={avgMonthly(budget.months[a.id] ?? [])} /> por mês no orçamento</span></span>
                <span className="flex gap-2" role="group" aria-label={`Corte em ${a.name}`}>
                  {CUTS.map(p => <button key={p} type="button" aria-pressed={cut[a.id] === p} className={pill(cut[a.id] === p)} onClick={() => setCut(c => ({ ...c, [a.id]: c[a.id] === p ? 0 : p }))}>−{p}%</button>)}
                </span>
              </li>
            ))}
          </ul>
          <WhatIfResult base={cap} alt={whatIf} meta={meta} short={short} />
        </Card>}
      </div>
    </>
  );
}

type Natureza = NonNullable<ReturnType<typeof planFuture>>['natureza'];

/** Saídas por natureza (realizado + projetado), sobra normal e a meta de sobra limpa. */
function NaturezaCard({ n }: { n: Natureza }) {
  const rows = [
    ...n.realized.map(r => ({ month: r.month, proj: false, ...r.saida, sobra: sobraNormal(r) })),
    ...n.projected.map(r => ({ month: r.month, proj: true, ...r.saida, sobra: sobraNormal(r) })),
  ];
  const split = (r: (typeof rows)[number]) => Object.fromEntries(NATURES.map(k => [r.proj ? `${k}P` : k, r[k]]));
  const data = rows.map(r => ({ month: r.month, Sobra: r.sobra, ...split(r) }));
  const depois = n.sobraMedia - Math.round(n.projected.reduce((t, p) => t + p.saida.imprevisto, 0) / n.projected.length);
  const hi = Math.max(n.meta, ...rows.map(r => Math.max(r.sobra, NATURES.reduce((t, k) => t + r[k], 0)))), lo = Math.max(0, ...rows.map(r => -r.sobra));
  const step = niceTicks(Math.max(hi, lo))[1] ?? 1, below = Math.ceil(lo / step), ticks = Array.from({ length: Math.ceil(hi / step) + below + 1 }, (_, k) => (k - below) * step); // inclui valores negativos da sobra
  return (
    <Card icon={Scale} title="Sobra normal e meta" note="Só fixo e recorrente entram na sobra normal. Planejado e imprevisto ficam de fora.">
      <p className="text-lg font-semibold leading-snug text-balance" role="status">{n.sentence}</p>
      <p className="mt-1 text-sm text-muted">Depois da reserva de imprevistos: <strong className="text-ink"><Money cents={depois} /> por mês</strong></p>
      <p className="text-xs text-muted">Aqui o imprevisto é o maior entre as áreas imprevistas orçadas e o % de imprevistos sobre fixo e recorrente; por isso pode diferir do Orçamento.</p>
      <div role="img" aria-label={`Saídas por natureza nos últimos ${n.realized.length} meses e nos próximos ${n.projected.length}, com a sobra normal e a meta de ${formatBRL(n.meta)}. ${n.sentence}`} className="mt-4 h-80 w-full">
        <ResponsiveContainer>
          <ComposedChart data={data} margin={{ top: 12, right: 12, left: 0, bottom: 0 }} barCategoryGap="12%">
            <CartesianGrid vertical={false} stroke={CHART.grid} />
            <XAxis dataKey="month" tickFormatter={monthShort} tick={{ fontSize: 12, fill: CHART.tick }} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={24} />
            <YAxis tickFormatter={(c: number) => tickBRL(c).replace(/^R\$\s*/, '')} tick={{ fontSize: 12, fill: CHART.tick }} axisLine={false} tickLine={false} width={60} domain={[ticks[0], ticks.at(-1)!]} ticks={ticks} />
            <ReferenceLine y={0} stroke={CHART.ink} strokeOpacity={0.5} />
            <Tooltip content={<BRLTooltip labelFmt={m => monthLong(m) + (m >= n.projected[0].month ? ' (projetado)' : '')} />} cursor={{ fill: CHART.cursor }} />
            {NATURES.map(k => <Bar key={k} dataKey={k} name={NATURE_LABEL[k]} stackId="s" fill={NATURE_COLOR[k]} isAnimationActive={false} />)}
            {NATURES.map(k => <Bar key={`${k}P`} dataKey={`${k}P`} name={`${NATURE_LABEL[k]} (projetado)`} stackId="s" fill={NATURE_COLOR[k]} fillOpacity={0.45} isAnimationActive={false} />)}
            <Line type="monotone" dataKey="Sobra" legendType="none" stroke={CHART.white} strokeWidth={7} dot={false} activeDot={false} isAnimationActive={false} tooltipType="none" />
            <Line type="monotone" dataKey="Sobra" name="Sobra normal" stroke={CHART.ink} strokeWidth={2.5} dot={{ r: 3.5, fill: CHART.white, stroke: CHART.ink, strokeWidth: 2 }} isAnimationActive={false} />
            <ReferenceLine y={n.meta} stroke={CHART.ink} strokeDasharray="6 4" ifOverflow="extendDomain" label={{ value: `Meta ${tickBRL(n.meta)}`, position: 'insideTopLeft', fontSize: 12, fill: CHART.tick }} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {NATURES.map(k => <li key={k} className="flex items-center gap-2"><span aria-hidden className="size-3 rounded-sm" style={{ background: NATURE_COLOR[k] }} />{NATURE_LABEL[k]}</li>)}
        <li className="flex items-center gap-2"><span aria-hidden className="size-3 rounded-sm bg-muted/45" />Barras claras: projetado</li>
        <li className="flex items-center gap-2"><span aria-hidden className="h-0 w-4 border-t-[3px] border-ink" />Sobra normal (linha)</li>
      </ul>
      <details className="mt-4">
        <summary className="cursor-pointer text-sm font-medium">Ver os meses em lista</summary>
        <Table className="mt-3" caption="Saídas por natureza e sobra normal, por mês" head={['Mês', ...NATURES.map(k => <span key={k} className="block text-right">{NATURE_LABEL[k]}</span>), <span key="s" className="block text-right">Sobra normal</span>]}>
          {rows.map(r => (
            <tr key={r.month}>
              <td className="font-medium">{monthLong(r.month)}{r.proj && <span className="font-normal text-muted"> (projetado)</span>}</td>
              {NATURES.map(k => <td key={k} className="text-right"><Money cents={r[k]} /></td>)}
              <td className={`text-right font-medium ${r.sobra < 0 ? 'text-bad' : ''}`}><Money cents={r.sobra} /></td>
            </tr>
          ))}
        </Table>
      </details>
    </Card>
  );
}

function WhatIfResult({ base, alt, meta, short }: { base: CapPoint[]; alt: CapPoint[] | null; meta?: { nome: string; cents: number }; short: boolean }) {
  if (!alt) return null;
  const end = alt.at(-1)!, gain = end.balanceCents - base.at(-1)!.balanceCents;
  const target = short ? 0 : meta?.cents, label = short ? 'A reserva fica completa' : meta ? (meta.nome ? `A obra "${meta.nome}" fica possível` : 'A obra fica possível') : null;
  const idx = (c: CapPoint[]) => (target === undefined ? -1 : c.findIndex(p => p.livreCents >= target));
  const a = idx(base), z = idx(alt), m = target === undefined ? null : monthReaching(alt, target);
  return (
    <div role="status" className="sticky bottom-3 mt-4 rounded-xl bg-accent-soft px-4 py-3 text-sm text-accent-strong shadow-card">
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
