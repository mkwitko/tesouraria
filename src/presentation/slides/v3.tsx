import { Bar, CartesianGrid, Cell, ComposedChart, LabelList, Legend, Line, Area as ChartArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { monthLong, monthShort, niceTicks, tickBRL } from '../../components/format';
import { NATURES, NATURE_LABEL, type Nature } from '../../domain/areas';
import type { Cents, PresentationSnapshotV3 as S, SnapArea } from '../../domain/types';
import { axis, brl, C, legend, Slide, labelBRL, tooltipStyle, useReducedMotion, xAxis, yAxis } from './shared';

const text = 'text-[clamp(1.25rem,1.9vw,2.25rem)]';
const small = 'text-[clamp(1rem,1.4vw,1.75rem)]';
const signed = (c: number) => `${c > 0 ? '+' : c < 0 ? '−' : ''}${labelBRL(Math.abs(c))}`;

/** 1. Onde estamos: saldo numa barra só, com a reserva mínima marcada e o que fica livre para obra. */
export function Onde({ s }: { s: S }) {
  const { saldoCents: saldo, reservaCents: reserva, livreCents: livre } = s.onde;
  const total = Math.max(saldo, reserva, 1), res = (Math.min(Math.max(saldo, 0), reserva) / total) * 100, free = (Math.max(0, livre) / total) * 100;
  return (
    <Slide title={`Temos ${brl(saldo)}; a reserva mínima é ${brl(reserva)}.`} sub={`Soma das contas no fim de ${monthLong(s.month)}${s.preliminary ? ' (balancete prévio)' : ''}`}>
      <div role="img" aria-label={livre >= 0 ? `Saldo cobre a reserva mínima e sobram ${brl(livre)} livres para obra` : `Faltam ${brl(-livre)} para completar a reserva mínima`}>
        <div className="flex h-[9vh] min-h-16 overflow-hidden rounded-2xl border-4 border-ink bg-white">
          <span className="h-full bg-[repeating-linear-gradient(135deg,var(--color-line-strong)_0_14px,var(--color-canvas)_14px_28px)]" style={{ width: `${res}%` }} />
          <span className="h-full bg-accent" style={{ width: `${free}%` }} />
        </div>
      </div>
      <dl className="grid gap-6 sm:grid-cols-2">
        <div className="rounded-3xl border-2 border-line bg-canvas p-6 lg:p-9">
          <dt className={`${text} flex items-center gap-3 font-semibold text-ink-soft`}><span aria-hidden className="size-[0.9em] rounded bg-[repeating-linear-gradient(135deg,var(--color-line-strong)_0_5px,var(--color-canvas)_5px_10px)] ring-2 ring-ink" />Reserva mínima</dt>
          <dd className="mt-2 text-[clamp(2rem,4vw,5rem)] font-bold leading-none tabular-nums">{brl(reserva)}</dd>
          <dd className={`${small} mt-3 font-medium text-ink-soft`}>{s.health.goalMonths.toLocaleString('pt-BR')} meses do gasto do dia a dia</dd>
        </div>
        <div className={`rounded-3xl p-6 lg:p-9 ${livre >= 0 ? 'bg-[linear-gradient(160deg,var(--color-accent),var(--color-accent-strong))] text-white' : 'border-4 border-bad bg-bad-soft'}`}>
          <dt className={`${text} flex items-center gap-3 font-semibold`}>{livre >= 0 ? <><span aria-hidden className="size-[0.9em] rounded bg-white" />Livre para obra</> : 'Falta para a reserva'}</dt>
          <dd className={`mt-2 text-[clamp(2rem,4vw,5rem)] font-bold leading-none tabular-nums ${livre < 0 ? 'text-bad' : ''}`}>{brl(Math.abs(livre))}</dd>
        </div>
      </dl>
    </Slide>
  );
}

function Bars({ title, rows, fundos, max, tone }: { title: string; rows: SnapArea[]; fundos: Cents | null; max: number; tone: string }) {
  const w = (c: number) => `${max > 0 ? Math.max(1, (c / max) * 100) : 0}%`;
  return (
    <section className="min-w-0">
      <h2 className={`${text} mb-4 font-bold`}>{title}</h2>
      <ul className="space-y-[1.6vh]">
        {[...rows.map(r => ({ ...r, fundo: false })), ...(fundos !== 0 ? [{ name: 'Fundos e repasses', cents: fundos, fundo: true }] : [])].map(r => (
          <li key={r.name} className={r.fundo ? 'border-t-2 border-dashed border-line-strong pt-[1.6vh]' : ''}>
            <p className={`${small} flex items-baseline justify-between gap-4 font-semibold`}><span className="min-w-0">{r.name}</span><span className="shrink-0 tabular-nums">{r.cents === null ? <span className="text-ink-soft">suprimido</span> : brl(r.cents)}</span></p>
            {r.cents !== null && <div className="mt-1.5 h-[1.6vh] min-h-3 rounded-full bg-canvas" aria-hidden><div className="h-full rounded-full" style={{ width: w(r.cents), background: r.fundo ? 'repeating-linear-gradient(135deg,var(--color-ink-soft) 0 6px,transparent 6px 12px)' : tone }} /></div>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** 2. De onde vem e para onde vai: entradas e saídas do mês por área; fundos e repasses dos dois lados (entram e saem). */
export function Fluxo({ s }: { s: S }) {
  const { entradas, saidas, fundosEntradaCents: fe, fundosSaidaCents: fs } = s.fluxo;
  const max = Math.max(1, ...[...entradas, ...saidas].map(r => r.cents ?? 0), fe ?? 0, fs ?? 0);
  const own = s.summary.ownReceitaCents, title = own === null ? `Saíram ${brl(s.summary.ownDespesaCents)} em ${monthLong(s.month)}.` : `Entraram ${brl(own)} e saíram ${brl(s.summary.ownDespesaCents)}.`;
  const suppressed = [...entradas, ...saidas].some(r => r.cents === null) || fe === null;
  return (
    <Slide title={title} sub={`${monthLong(s.month)} · sem contar os fundos, que só passam pelo núcleo`}>
      <div className="grid gap-10 lg:grid-cols-2 lg:gap-16">
        <Bars title="De onde veio" rows={entradas} fundos={fe} max={max} tone={C.receita} />
        <Bars title="Para onde foi" rows={saidas} fundos={fs} max={max} tone={C.saldo} />
      </div>
      {suppressed && <p className={`${small} font-medium text-ink-soft`}>“suprimido” = contribuição de menos de 5 sócios, somada em “agrupadas” ou oculta.</p>}
    </Slide>
  );
}

const NATURE_FILL: Record<Nature, string> = { fixo: C.saldo, recorrente: C.accent, planejado: C.otim, imprevisto: C.cons };

/** Como se divide o que entra e o que sai: saídas por natureza em cada mês, sem fundos; o título é a sobra normal frente à meta. */
export function Natureza({ s }: { s: S }) {
  const anim = !useReducedMotion();
  const n = s.natureza;
  if (!n) return null;
  const d = n.months.map(m => ({ month: m.month, ...m.saidas }));
  const max = Math.max(1, ...d.map(m => NATURES.reduce((t, k) => t + m[k], 0)));
  return (
    <Slide title={n.sentence} sub="Fixo e recorrente são o dia a dia; planejado e imprevisto são extraordinários. Sem os fundos.">
      <div className="h-[44vh] min-h-64 w-full" role="img" aria-label={`Saídas por mês divididas em fixo, recorrente, planejado e imprevisto, ${d.length ? `de ${monthShort(d[0].month)} a ${monthShort(d.at(-1)!.month)}` : ''}. ${n.sentence}`}>
        <ResponsiveContainer>
          <ComposedChart data={d} margin={{ top: 16, right: 24, left: 8, bottom: 0 }}>
            <CartesianGrid stroke={C.grid} vertical={false} />
            <XAxis dataKey="month" tickFormatter={monthShort} {...xAxis} interval={0} />
            <YAxis {...yAxis(max)} />
            <Tooltip {...tooltipStyle} labelFormatter={l => monthLong(String(l))} />
            <Legend {...legend} />
            {NATURES.map(k => <Bar key={k} dataKey={k} name={NATURE_LABEL[k]} stackId="s" fill={NATURE_FILL[k]} stroke={C.white} strokeWidth={2} isAnimationActive={anim} animationDuration={900} />)}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </Slide>
  );
}

/** 3. Como foi o ano: sobra ou falta de cada mês (com sinal e valor, não só cor) e o saldo; meses que costumam subir ou descer. */
export function Ano({ s }: { s: S }) {
  const anim = !useReducedMotion();
  const d = s.series.map(p => ({ month: p.month, v: p.ownReceitaCents === null ? null : p.ownReceitaCents - p.ownDespesaCents, saldo: p.accountsCents }));
  const known = d.filter(p => p.v !== null), up = known.filter(p => p.v! >= 0).length;
  const vals = known.map(p => p.v!), hi = Math.max(0, ...vals), lo = Math.max(0, ...vals.map(v => -v));
  const step = niceTicks(Math.max(hi, lo), 2)[1] ?? 1, ticks = Array.from({ length: Math.ceil(hi / step) + Math.ceil(lo / step) + 1 }, (_, k) => (k - Math.ceil(lo / step)) * step);
  return (
    <Slide title={known.length ? `Sobrou dinheiro em ${up} de ${known.length} meses.` : 'Como foi o ano'} sub="O que sobrou (+) ou faltou (−) em cada mês, sem os fundos.">
      <div className="h-[32vh] min-h-56 w-full" role="img" aria-label={`Sobra ou falta por mês: ${d.map(p => `${monthShort(p.month)} ${p.v === null ? 'suprimido' : signed(p.v)}`).join(', ')}`}>
        <ResponsiveContainer>
          <ComposedChart data={d} margin={{ top: 40, right: 24, left: 8, bottom: 0 }}>
            <CartesianGrid stroke={C.grid} vertical={false} />
            <XAxis dataKey="month" tickFormatter={monthShort} {...xAxis} interval={0} />
            <YAxis {...axis} width={170} tickFormatter={v => tickBRL(v).replace('-', '−')} domain={[ticks[0], ticks.at(-1)!]} ticks={ticks} interval={0} />
            <Tooltip {...tooltipStyle} labelFormatter={l => monthLong(String(l))} />
            <ReferenceLine y={0} stroke={C.text} strokeWidth={2} />
            <Bar dataKey="v" name="Sobra ou falta" radius={[6, 6, 6, 6]} isAnimationActive={anim} animationDuration={900}>
              {d.map(p => <Cell key={p.month} fill={(p.v ?? 0) >= 0 ? C.receita : C.cons} />)}
              <LabelList dataKey="v" position="top" style={{ fontSize: 20, fontWeight: 700, fill: C.text }} formatter={(v: unknown) => (v === null || v === undefined ? '' : signed(Number(v)))} />
            </Bar>
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <div className="min-w-0">
        <p className={`${small} font-semibold`}>Saldo nas contas: de {brl(d[0]?.saldo ?? 0)} em {monthShort(d[0]?.month ?? s.month)} para {brl(d.at(-1)?.saldo ?? 0)} em {monthShort(s.month)}</p>
        <div className="h-[13vh] min-h-28 w-full" role="img" aria-label={`Saldo nas contas de ${monthShort(d[0]?.month ?? s.month)} a ${monthShort(s.month)}: de ${brl(d[0]?.saldo ?? 0)} para ${brl(d.at(-1)?.saldo ?? 0)}`}>
          <ResponsiveContainer>
            <ComposedChart data={d} margin={{ top: 10, right: 24, left: 186, bottom: 4 }}>
              <XAxis dataKey="month" hide />
              <YAxis hide domain={[0, 'dataMax']} />
              <Tooltip {...tooltipStyle} labelFormatter={l => monthLong(String(l))} />
              <Line dataKey="saldo" name="Saldo nas contas" stroke={C.saldo} strokeWidth={5} dot={false} isAnimationActive={anim} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>
      <ul className={`${small} space-y-1 font-medium`}>{s.sazonal.map(t => <li key={t}>{t}</li>)}</ul>
    </Slide>
  );
}

/** 4. Orçamento × realizado: uma barra por área do dia a dia, orçado marcado; acima ou abaixo escrito. */
export function Orcamento({ s }: { s: S }) {
  const rows = s.orcamento, hasBudget = rows.some(r => r.orcadoCents !== null);
  const over = rows.filter(r => r.orcadoCents !== null && r.orcadoCents > 0 && r.realizadoCents > r.orcadoCents);
  const max = Math.max(1, ...rows.map(r => Math.max(r.realizadoCents, r.orcadoCents ?? 0)));
  const w = (c: number) => `${(c / max) * 100}%`;
  const title = !hasBudget ? 'Ainda sem orçamento aprovado para o ano.' : over.length ? `Gastou acima do orçado em ${over.length === 1 ? '1 área' : `${over.length} áreas`}.` : 'Todas as áreas dentro do orçado.';
  return (
    <Slide title={title} sub={`Gasto de cada área em ${monthLong(s.month)}${hasBudget ? '; o traço marca o orçado para o mês' : ''}`}>
      {rows.length === 0 ? <p className={`${text} font-medium text-ink-soft`}>Nenhum gasto do dia a dia neste mês.</p> : (
        <ul className="max-w-[90rem] space-y-[2.2vh]">
          {rows.map(r => {
            const o = r.orcadoCents, bad = o !== null && o > 0 && r.realizadoCents > o;
            return (
              <li key={r.name}>
                <p className={`${small} flex flex-wrap items-baseline justify-between gap-x-6 font-semibold`}>
                  <span>{r.name}</span>
                  <span className="tabular-nums">{brl(r.realizadoCents)}{o !== null && o > 0 && <span className={bad ? 'text-bad' : 'text-ink-soft'}> de {brl(o)} · {bad ? 'acima' : 'dentro'} ({Math.round((r.realizadoCents / o) * 100)}%)</span>}</span>
                </p>
                <div className="relative mt-2 h-[2vh] min-h-4 rounded-full bg-canvas" aria-hidden>
                  <div className="h-full rounded-full" style={{ width: w(r.realizadoCents), background: bad ? C.cons : C.receita }} />
                  {o !== null && o > 0 && <span className="absolute -top-1.5 h-[calc(100%+0.75rem)] w-1.5 rounded bg-ink" style={{ left: `calc(${w(o)} - 3px)` }} />}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Slide>
  );
}

/** 5. Para onde vamos: saldo projetado pelo orçamento, com a reserva mínima e o livre para obra. */
export function Futuro({ s }: { s: S }) {
  const anim = !useReducedMotion();
  const f = s.futuro;
  if (!f || !f.points.length) return <Slide title="Para onde vamos"><p className={`${text} font-medium text-ink-soft`}>Ainda não há meses fechados suficientes para projetar.</p></Slide>;
  const [first, ...rest] = f.sentence.split(/(?<=\.)\s+/);
  const d = f.points.map(p => ({ month: p.month, Reserva: Math.min(Math.max(0, p.saldoCents), p.reservaCents), Livre: Math.max(0, p.saldoCents - p.reservaCents), Saldo: p.saldoCents }));
  return (
    <Slide title={first} sub={`${rest.join(' ')} A parte listrada é a reserva mínima; a verde fica livre para obra.`.trim()}>
      <div className="h-[48vh] min-h-64 w-full" role="img" aria-label={`Saldo projetado de ${monthShort(d[0].month)} a ${monthShort(d.at(-1)!.month)}: ${brl(d.at(-1)!.Saldo)} no fim`}>
        <ResponsiveContainer>
          <ComposedChart data={d} margin={{ top: 22, right: 64, left: 8, bottom: 0 }}>
            <defs><pattern id="res3" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="16" height="16" fill="var(--color-canvas)" /><rect width="7" height="16" fill="var(--color-line-strong)" /></pattern></defs>
            <CartesianGrid stroke={C.grid} vertical={false} />
            <XAxis dataKey="month" tickFormatter={monthShort} {...xAxis} interval={0} ticks={d.filter((_, i) => (d.length - 1 - i) % 3 === 0).map(p => p.month)} />
            <YAxis {...yAxis(Math.max(...d.map(p => p.Saldo), ...f.points.map(p => p.reservaCents)))} />
            <Tooltip {...tooltipStyle} labelFormatter={l => monthLong(String(l))} />
            <ChartArea dataKey="Reserva" name="Reserva mínima" stackId="a" stroke="none" fill="url(#res3)" isAnimationActive={anim} />
            <ChartArea dataKey="Livre" name="Livre para obra" stackId="a" stroke="none" fill={C.accent} fillOpacity={0.85} isAnimationActive={anim} />
            <Line dataKey="Saldo" stroke={C.saldo} strokeWidth={5} dot={false} isAnimationActive={anim} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </Slide>
  );
}
