import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Area, CartesianGrid, ComposedChart, Legend, Line, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CheckCircle2, ClipboardList, FlaskConical, SlidersHorizontal, Target, TrendingUp } from 'lucide-react';
import { dateBR, monthLong, monthShort, niceTicks, num, tickBRL } from '../components/format';
import { Money } from '../components/Money';
import { Alert, BRLTooltip, CHART, Card, Empty, Loading, PageHeader, Table, btnGhost, btnPrimary, field, pill } from '../components/ui';
import { deleteForecastItem, getDuesTargetBp, getHealthSettings, listAliases, listDues, listForecastItems, listMonths, saveForecastItem } from '../data/repo';
import { useAsync } from '../data/useAsync';
import { monthHealth } from '../domain/health';
import { duesBasis, memberIndex, overview, withDuesScenario } from '../domain/memberAnalytics';
import { formatBRL, parseBRL } from '../domain/money';
import { DEFAULT_SCENARIOS, goalStatus, project, type ScenarioParams } from '../domain/projection';
import type { ForecastItem } from '../domain/types';

const HORIZON = 12;
const SC = ['conservador', 'base', 'otimista'] as const;
const LABEL = { conservador: 'Conservador', base: 'Base', otimista: 'Otimista' };
const COLOR = { conservador: CHART.red, base: CHART.accent, otimista: CHART.blue };

export default function Projection() {
  const { data, error, loading, reload } = useAsync(() => Promise.all([listMonths(), getHealthSettings(), listForecastItems(), listDues(), listAliases(), getDuesTargetBp()]));
  const [params, setParams] = useState<ScenarioParams[]>(DEFAULT_SCENARIOS);
  const [sel, setSel] = useState<ScenarioParams['name']>('base');
  const view = useMemo(() => {
    if (!data || !data[0].length) return null;
    const [months, settings, items, dues, aliases, targetBp] = data;
    const last = months[months.length - 1];
    const h = monthHealth(last, months, settings);
    const runs = Object.fromEntries(params.map(p => [p.name, project(months, items, p, HORIZON)])) as Record<ScenarioParams['name'], ReturnType<typeof project>>;
    // cenário adicional: base com as mensalidades na meta de adimplência (só a diferença; a fórmula da projeção não muda)
    const basis = duesBasis(overview(memberIndex(months, dues, aliases), 24));
    const dues12 = basis && basis.rateBp !== targetBp ? { ...basis, targetBp, pts: withDuesScenario(runs.base, basis.expectedCents, basis.rateBp, targetBp) } : null;
    return { last, goal: settings.reserveMonths * h.fixedAvgCents, fixedAvg: h.fixedAvgCents, reserve: settings.reserveMonths, runs, items, historyLen: months.length, dues12 };
  }, [data, params]);

  if (!data || !view) return <><PageHeader title="Projeção" /><Loading loading={loading} error={error} />{data && <Empty />}</>;
  const { last, goal, fixedAvg, reserve, runs, items, dues12 } = view;
  const DUES = dues12 ? `Base + mensalidades a ${num(dues12.targetBp / 100)}%` : '';
  const duesEnd = dues12?.pts.at(-1);
  const pts = runs[sel];
  const start = last.balancete.totalAccountsCents;
  const st = goalStatus(start, pts, fixedAvg, reserve);
  const top = Math.max(goal, start, ...SC.flatMap(n => runs[n].map(p => p.saldoCents)), ...(dues12?.pts.map(p => p.saldoCents) ?? []));
  const ticks = niceTicks(top);
  const end = pts[pts.length - 1];
  const needed = Math.max(0, Math.ceil((goal - start) / HORIZON));
  const chart = pts.map((p, k) => ({ month: p.month, ...Object.fromEntries(SC.map(n => [LABEL[n], runs[n][k]?.saldoCents])), ...(dues12 && { [DUES]: dues12.pts[k]?.saldoCents }) }));
  const setPct = (name: string, key: 'receitaPct' | 'despesaPct', v: number) => setParams(ps => ps.map(p => (p.name === name ? { ...p, [key]: v } : p)));

  return (
    <>
      <PageHeader title="Projeção" actions={<Link to="/simulador" className={btnGhost}><FlaskConical aria-hidden className="size-4" />Simular por categoria</Link>} sub={pts.length ? `Saldo em contas de ${monthShort(pts[0].month)} a ${monthShort(pts[pts.length - 1].month)}, partindo do saldo de ${monthLong(last.month)} (${formatBRL(start)}).` : `Sem projeção a partir de ${monthLong(last.month)}.`} />
      <div className="space-y-5">
        <Card icon={TrendingUp} title="Saldo projetado" note="Soma de contas (custódia). A linha tracejada é a meta de reserva." actions={
          <div className="flex flex-wrap gap-2" role="group" aria-label="Cenário em destaque">
            {SC.map(n => <button key={n} aria-pressed={sel === n} onClick={() => setSel(n)} className={pill(sel === n)}>{LABEL[n]}</button>)}
          </div>
        }>
          {st.kind === 'na' ? <div className="mb-4"><Alert tone="warn">Sem gasto médio do dia a dia no histórico: a meta de reserva não pode ser calculada.</Alert></div> : (
            <div className={`mb-4 flex items-start gap-3 rounded-xl px-4 py-3 text-sm ${st.kind === 'miss' ? 'bg-warn-soft text-warn' : 'bg-accent-soft text-accent-strong'}`} role="status">
              {st.kind === 'miss' ? <Target aria-hidden className="mt-0.5 size-4 shrink-0" /> : <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0" />}
              <p>
                {st.kind === 'met' && <><strong>Meta de reserva já atingida:</strong> saldo de <Money cents={start} /> em {monthShort(last.month)} ≥ meta de <Money cents={goal} />.</>}
                {st.kind === 'hit' && <><strong>Meta atingida em {monthLong(st.month)}</strong> no cenário {LABEL[sel].toLowerCase()}.</>}
                {st.kind === 'miss' && <>Meta não atingida em {HORIZON} meses no cenário {LABEL[sel].toLowerCase()}. <strong>Superávit mensal necessário: <Money cents={needed} /></strong>.</>}
                <span className="block text-ink/80">Meta = {reserve} meses × gasto médio do dia a dia (<Money cents={fixedAvg} />) = <Money cents={goal} />.</span>
              </p>
            </div>
          )}
          <div role="img" aria-label={`Gráfico do saldo projetado por cenário; ${LABEL[sel]} em destaque${end ? `, ${monthShort(end.month)}: ${formatBRL(end.saldoCents)}` : ''}`} className="h-80 w-full">
            <ResponsiveContainer>
              <ComposedChart data={chart} margin={{ top: 20, right: 56, left: 0, bottom: 0 }}>
                <defs><linearGradient id="proj-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={COLOR[sel]} stopOpacity={0.22} /><stop offset="100%" stopColor={COLOR[sel]} stopOpacity={0} /></linearGradient></defs>
                <CartesianGrid vertical={false} stroke={CHART.grid} />
                <XAxis dataKey="month" tickFormatter={monthShort} tick={{ fontSize: 12, fill: CHART.tick }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
                <YAxis tickFormatter={tickBRL} tick={{ fontSize: 12, fill: CHART.tick }} axisLine={false} tickLine={false} width={84} domain={[0, ticks[ticks.length - 1]]} ticks={ticks} />
                <Tooltip content={<BRLTooltip labelFmt={monthLong} />} />
                <Legend iconType="plainline" />
                {fixedAvg > 0 && <ReferenceLine y={goal} stroke={CHART.ink} strokeDasharray="6 4" label={{ value: 'Meta', position: 'insideTopLeft', fontSize: 12, fontWeight: 600, fill: CHART.ink }} />}
                <Area type="monotone" dataKey={LABEL[sel]} stroke="none" fill="url(#proj-fill)" legendType="none" tooltipType="none" isAnimationActive={false} />
                {SC.map(n => <Line key={n} type="monotone" dataKey={LABEL[n]} stroke={COLOR[n]} strokeWidth={sel === n ? 3 : 1.5} strokeOpacity={sel === n ? 1 : 0.6} dot={false} isAnimationActive={false} />)}
                {dues12 && <Line type="monotone" dataKey={DUES} stroke={CHART.accent} strokeWidth={3} strokeDasharray="0.5 6" strokeLinecap="round" dot={false} isAnimationActive={false} />}
                {end && <ReferenceDot x={end.month} y={end.saldoCents} r={5} fill={CHART.white} stroke={COLOR[sel]} strokeWidth={3} label={{ value: tickBRL(end.saldoCents), position: duesEnd && duesEnd.saldoCents > end.saldoCents ? 'bottom' : 'top', fontSize: 12, fontWeight: 700, fill: CHART.ink }} />}
                {duesEnd && <ReferenceDot x={duesEnd.month} y={duesEnd.saldoCents} r={4} fill={CHART.accent} stroke={CHART.white} strokeWidth={2} label={{ value: tickBRL(duesEnd.saldoCents), position: end && duesEnd.saldoCents <= end.saldoCents ? 'bottom' : 'top', fontSize: 12, fontWeight: 700, fill: CHART.accent }} />}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          {dues12 && (
            <p className="mt-3 max-w-[75ch] text-sm text-muted">
              <span className="font-medium text-ink">{DUES}</span> (verde, pontilhada; a tracejada escura é a meta de reserva): a projeção base com a adimplência das mensalidades em {num(dues12.targetBp / 100)}% em vez de {num(dues12.rateBp / 100)}% (média de 6 meses), {(dues12.targetBp > dues12.rateBp ? '+' : '−')}<Money cents={Math.abs(dues12.pts[0].receitaCents - runs.base[0].receitaCents)} /> por mês; em {monthShort(dues12.pts[dues12.pts.length - 1].month)}: <Money cents={dues12.pts[dues12.pts.length - 1].saldoCents} />. Meta definida em <Link className="font-medium text-accent underline" to="/socios?aba=projecao">Sócios → Projeção de mensalidades</Link>.
            </p>
          )}
          <p className="mt-3 text-xs text-muted">Projeção gerada em {dateBR(new Date().toISOString().slice(0, 10))} · método v1 (média dos últimos 12 meses{view.historyLen >= 24 ? ' com fator sazonal' : ', sem sazonalidade: histórico menor que 24 meses'}) · {items.length === 1 ? '1 premissa manual' : `${items.length} premissas manuais`}. O <Link className="font-medium text-accent underline" to="/simulador">Simulador</Link> projeta conta a conta, parte do último mês fechado (não prévio) e não repete picos pontuais; por isso a base dele pode diferir desta.</p>
        </Card>

        <Card icon={SlidersHorizontal} title="Cenários" note="Variação percentual sobre a média de receitas e de despesas, entre −50% e +50%. Alterações valem só nesta tela.">
          <Table caption="Percentuais por cenário" head={['Cenário', 'Receitas', 'Despesas']}>
            {params.map(p => (
              <tr key={p.name}><td><span className="inline-flex items-center gap-2 font-medium"><span aria-hidden className="h-0.5 w-4 rounded-full" style={{ background: COLOR[p.name] }} />{LABEL[p.name]}</span></td>
                {(['receitaPct', 'despesaPct'] as const).map(k => (
                  <td key={k}><span className="relative inline-block"><input aria-label={`${k === 'receitaPct' ? 'Receitas' : 'Despesas'} ${LABEL[p.name]} em %`} type="number" step="1" min={-50} max={50} className={`${field} w-24 pr-8 text-right tabular-nums`} value={p[k]} onChange={e => setPct(p.name, k, Math.max(-50, Math.min(50, Number(e.target.value))))} /><span aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted">%</span></span></td>
                ))}</tr>
            ))}
          </Table>
        </Card>

        <Premissas items={items} onChanged={reload} />
      </div>
    </>
  );
}

function Premissas({ items, onChanged }: { items: ForecastItem[]; onChanged: () => void }) {
  const blank = { description: '', kind: 'despesa' as ForecastItem['kind'], value: '', startMonth: '', endMonth: '', recurring: false, scenarios: [...SC] as ForecastItem['scenarios'] };
  const [f, setF] = useState(blank), [err, setErr] = useState('');
  async function add(e: FormEvent) {
    e.preventDefault(); setErr('');
    try {
      const cents = parseBRL(f.value);
      if (cents <= 0) throw new Error('O valor deve ser positivo.');
      if (f.endMonth && f.endMonth < f.startMonth) throw new Error('O fim não pode ser antes do início.');
      if (!f.scenarios.length) throw new Error('Escolha ao menos um cenário.');
      await saveForecastItem({ id: crypto.randomUUID(), description: f.description.trim(), kind: f.kind, cents, startMonth: f.startMonth, endMonth: f.recurring && f.endMonth ? f.endMonth : undefined, recurring: f.recurring, scenarios: f.scenarios });
      setF(blank); onChanged();
    } catch (x) { setErr((x as Error).message); }
  }
  return (
    <Card icon={ClipboardList} title="Premissas manuais" note="Receitas ou despesas esperadas que não estão no histórico (ex.: obra, doação). Valores mensais se recorrentes.">
      {items.length > 0 && (
        <Table className="mb-4" caption="Premissas cadastradas" head={['Descrição', 'Tipo', 'Valor', 'Período', 'Cenários', '']}>
          {items.map(i => (
            <tr key={i.id}><td className="px-2 py-1.5">{i.description}</td><td className="px-2 py-1.5">{i.kind === 'receita' ? 'Receita' : 'Despesa'}</td><td className="px-2 py-1.5"><Money cents={i.cents} /></td>
              <td className="px-2 py-1.5">{i.recurring ? `${monthShort(i.startMonth)} a ${i.endMonth ? monthShort(i.endMonth) : 'sem fim'}` : monthShort(i.startMonth)}</td>
              <td className="px-2 py-1.5">{i.scenarios.map(s => LABEL[s]).join(', ')}</td>
              <td className="px-2 py-1.5"><button className={btnGhost} onClick={() => { if (window.confirm('Excluir esta premissa?')) void deleteForecastItem(i.id).then(onChanged); }}>Excluir</button></td></tr>
          ))}
        </Table>
      )}
      <form onSubmit={e => void add(e)} className="flex flex-wrap items-end gap-3">
        <label className="text-xs font-medium">Descrição<input required className={`${field} mt-1 block w-48`} value={f.description} onChange={e => setF({ ...f, description: e.target.value })} /></label>
        <label className="text-xs font-medium">Tipo<select className={`${field} mt-1 block w-auto`} value={f.kind} onChange={e => setF({ ...f, kind: e.target.value as ForecastItem['kind'] })}><option value="despesa">Despesa</option><option value="receita">Receita</option></select></label>
        <label className="text-xs font-medium">Valor (R$)<input required inputMode="decimal" placeholder="1.500,00" className={`${field} mt-1 block w-32`} value={f.value} onChange={e => setF({ ...f, value: e.target.value })} /></label>
        <label className="text-xs font-medium">Início<input required type="month" className={`${field} mt-1 block w-auto`} value={f.startMonth} onChange={e => setF({ ...f, startMonth: e.target.value })} /></label>
        <label className="flex items-center gap-1.5 pb-2 text-sm"><input type="checkbox" className="size-4" checked={f.recurring} onChange={e => setF({ ...f, recurring: e.target.checked })} />Recorrente</label>
        {f.recurring && <label className="text-xs font-medium">Fim (opcional)<input type="month" className={`${field} mt-1 block w-auto`} value={f.endMonth} onChange={e => setF({ ...f, endMonth: e.target.value })} /></label>}
        <fieldset className="flex gap-3 pb-2 text-sm"><legend className="sr-only">Cenários</legend>
          {SC.map(n => <label key={n} className="flex items-center gap-1"><input type="checkbox" className="size-4" checked={f.scenarios.includes(n)} onChange={e => setF({ ...f, scenarios: e.target.checked ? [...f.scenarios, n] : f.scenarios.filter(x => x !== n) })} />{LABEL[n]}</label>)}
        </fieldset>
        <button className={btnPrimary}>Adicionar</button>
        {err && <p role="alert" className="basis-full text-sm text-bad">{err}</p>}
      </form>
    </Card>
  );
}
