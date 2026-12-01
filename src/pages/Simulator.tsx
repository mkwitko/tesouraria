import { useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CalendarClock, FlaskConical, HeartPulse, LineChart, ListChecks, Pencil, Plus, ShieldCheck, Table2, Trash2, Wallet, X } from 'lucide-react';
import { SeasonalityTab } from './Seasonality';
import { monthLong, monthShort, num, tickBRL } from '../components/format';
import { Money } from '../components/Money';
import { Alert, BRLTooltip, CHART, Card, Empty, EmptyState, Kpis, Loading, PageHeader, StatusBadge, Table, btnGhost, btnPrimary, field, pill } from '../components/ui';
import { deleteScenario, getDuesTargetBp, getHealthSettings, listAliases, listDues, listMonths, listScenarios, saveScenario } from '../data/repo';
import { useAsync } from '../data/useAsync';
import { chartOf } from '../domain/accounts';
import { monthHealth, type HealthStatus } from '../domain/health';
import { duesBasis, memberIndex, overview } from '../domain/memberAnalytics';
import { formatBRL, parseBRL } from '../domain/money';
import { addMonths, baseline, compareRuns, goalEvents, isNeutral, simulate, type Baseline, type ScenarioInput, type SimPoint } from '../domain/simulator';
import type { Cents, HealthSettings, Month, MonthSummary, Scenario, ScenarioAdjustment } from '../domain/types';

const TABS = [['cenarios', 'Cenários'], ['sazonalidade', 'Sazonalidade']] as const;
const HORIZONS = [6, 12, 18, 24, 36];
const MAX_COMPARE = 3;
// base em Graphite; cenários em verde, azul e âmbar (o nome vem sempre junto, na legenda e no texto)
const COLORS = [CHART.accent, CHART.blue, 'var(--color-warn)'];
const STATUS_WORD: Record<HealthStatus, string> = { saudavel: 'Saudável', atencao: 'Atenção', critico: 'Crítico' };
const kindOf = (code: string) => (code.startsWith('1.') ? 'receita' : 'despesa') as ScenarioAdjustment['kind'];
const signed = (c: Cents) => `${c > 0 ? '+' : c < 0 ? '−' : ''}${formatBRL(Math.abs(c))}`;
const reserveText = (r: number | null) => (r === null ? 'reserva não calculável' : `${num(r)} ${r === 1 ? 'mês' : 'meses'} de reserva`);

export default function Simulator() {
  const { data, error, loading, reload } = useAsync(() => Promise.all([listMonths(), getHealthSettings(), listScenarios(), listDues(), listAliases(), getDuesTargetBp()]));
  const [params, setParams] = useSearchParams();
  const tab = params.get('aba') === 'sazonalidade' ? 'sazonalidade' : 'cenarios';

  const head = (
    <>
      <PageHeader title="Simulador" sub={<>E se a receita e os gastos seguirem como hoje, ou mudarem numa categoria? E em que meses do ano se gasta e se arrecada mais? Só o administrador vê; nada desta página entra na apresentação. Para os cenários conservador, base e otimista, veja <Link className="font-medium text-accent underline" to="/projecao">Projeção</Link>.</>} />
      <nav aria-label="Seções do simulador" className="-mx-4 mb-5 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <ul className="flex w-max gap-2 sm:w-auto sm:flex-wrap">
          {TABS.map(([k, label]) => <li key={k}><Link to={k === 'cenarios' ? '/simulador' : `/simulador?aba=${k}`} aria-current={tab === k ? 'page' : undefined} onClick={e => { e.preventDefault(); setParams(k === 'cenarios' ? {} : { aba: k }); }} className={pill(tab === k)}>{label}</Link></li>)}
        </ul>
      </nav>
    </>
  );
  if (!data) return <>{head}<Loading loading={loading} error={error} /></>;
  const [months, settings, scenarios, dues, aliases, targetBp] = data;
  if (!months.length) return <>{head}<Empty /></>;
  if (tab === 'sazonalidade') return <>{head}<SeasonalityTab months={months} settings={settings} /></>;
  const b = baseline(months, settings);
  if (!b) return <>{head}<Alert tone="warn">Nenhum mês fechado: o simulador parte do saldo do último mês com balancete final (não prévio) antes do mês corrente.</Alert></>;
  const basis = duesBasis(overview(memberIndex(months, dues, aliases), 24));
  const duesCents = basis && targetBp > basis.rateBp ? Math.round((basis.expectedCents * targetBp) / 10000) - Math.round((basis.expectedCents * basis.rateBp) / 10000) : 0;
  return <>{head}<Scenarios b={b} months={months} settings={settings} scenarios={scenarios} onChanged={reload} dues={duesCents > 0 ? { cents: duesCents, targetBp } : null} /></>;
}

type Run = { id: string; name: string; color: string; pts: SimPoint[] };

function Scenarios({ b, months, settings, scenarios, onChanged, dues }: { b: Baseline; months: MonthSummary[]; settings: HealthSettings; scenarios: Scenario[]; onChanged: () => void; dues: { cents: Cents; targetBp: number } | null }) {
  const [horizon, setHorizon] = useState(12);
  const [picked, setPicked] = useState<string[] | null>(null); // null = os primeiros salvos
  const [tableOf, setTableOf] = useState('base');
  const [editing, setEditing] = useState<Scenario | null>(null);
  const compareKey = (picked ?? scenarios.slice(0, MAX_COMPARE).map(s => s.id)).filter(id => scenarios.some(s => s.id === id)).join('|');
  const compare = useMemo(() => (compareKey ? compareKey.split('|') : []), [compareKey]);
  const startH = useMemo(() => monthHealth(b.start, b.closed, settings), [b, settings]);
  const base = useMemo(() => simulate(b, settings, { adjustments: [], items: [] }, horizon), [b, settings, horizon]);
  const runs: Run[] = useMemo(() => compare.map((id, k) => {
    const s = scenarios.find(x => x.id === id)!;
    return { id, name: s.name, color: COLORS[k], pts: simulate(b, settings, s, horizon) };
  }), [compare, scenarios, b, settings, horizon]);
  const chart = useMemo(() => chartOf(months.flatMap(m => m.balancete.lines)), [months]);
  const end = base[base.length - 1];
  const goal = settings.reserveMonths;
  const ev = goalEvents(startH.reserveMonths, base, goal);
  const avgSurplus = Math.round(base.reduce((t, p) => t + p.surplusCents, 0) / base.length);
  const table = tableOf === 'base' ? null : runs.find(r => r.id === tableOf) ?? null;
  const tablePts = table?.pts ?? base;

  async function remove(s: Scenario) {
    if (!window.confirm(`Excluir o cenário "${s.name}"?`)) return;
    await deleteScenario(s.id);
    if (editing?.id === s.id) setEditing(null);
    onChanged();
  }
  const toggle = (id: string) => setPicked(compare.includes(id) ? compare.filter(x => x !== id) : [...compare, id].slice(-MAX_COMPARE));

  const chartData = base.map((p, k) => ({
    month: p.month, 'Como está hoje': p.balanceCents, 'Meta de reserva': p.fixedAvgCents > 0 ? p.fixedAvgCents * goal : undefined,
    ...Object.fromEntries(runs.map(r => [r.name, r.pts[k]?.balanceCents])),
  }));
  const lows = [0, ...base.map(p => p.balanceCents), ...runs.flatMap(r => r.pts.map(p => p.balanceCents))];

  return (
    <div className="space-y-5">
      <Kpis items={[
        { label: `Mantendo como está, em ${monthShort(end.month)}`, icon: Wallet, cents: end.balanceCents, hint: `Saldo em contas; hoje ${formatBRL(b.startCents)} (${monthShort(b.start.month)})` },
        { label: 'Reserva', icon: ShieldCheck, value: end.reserveMonths === null ? '—' : `${num(end.reserveMonths)} meses`, hint: `Meta: ${goal} meses de despesa fixa` },
        { label: 'Saúde', icon: HeartPulse, value: <StatusBadge status={end.status} />, hint: `Em ${monthShort(end.month)}, pelas regras da saúde financeira` },
        { label: 'Superávit médio', icon: CalendarClock, cents: avgSurplus, hint: 'Receita − despesa próprias, por mês' },
      ]} />

      <Card icon={LineChart} title="Comparação" note={`Saldo em contas mês a mês, de ${monthShort(base[0].month)} a ${monthShort(end.month)}. A tracejada escura é a meta de reserva (${goal} × despesa fixa média) da base.`} actions={
        <label className="flex items-center gap-2 text-sm font-medium">Horizonte<select className={`${field} w-auto`} value={horizon} onChange={e => setHorizon(Number(e.target.value))}>{HORIZONS.map(h => <option key={h} value={h}>{h} meses</option>)}</select></label>
      }>
        <ul className="mb-5 max-w-[75ch] space-y-2 text-sm" aria-label="Respostas">
          <li className="flex gap-2.5"><span aria-hidden className="mt-2 h-0.5 w-4 shrink-0 rounded-full bg-expense" />
            <p><strong>Mantendo como está</strong>, em {monthLong(end.month)} o saldo em contas seria <Money cents={end.balanceCents} className="font-semibold" /> ({reserveText(end.reserveMonths)}, {STATUS_WORD[end.status]}).
              {ev.length > 0 && <> {ev.map(e => `A meta de reserva é ${e.kind === 'reached' ? 'atingida' : 'perdida'} em ${monthShort(e.month)}`).join('; ')}.</>}
              {!ev.length && <> {startH.reserveMonths !== null && startH.reserveMonths >= goal ? 'A meta de reserva se mantém no período.' : 'A meta de reserva não é atingida no período.'}</>}<Negative pts={base} /></p></li>
          {runs.map(r => {
            const c = compareRuns(base, r.pts), z = r.pts[r.pts.length - 1], e = goalEvents(startH.reserveMonths, r.pts, goal);
            return (
              <li key={r.id} className="flex gap-2.5"><span aria-hidden className="mt-2 h-0.5 w-4 shrink-0 rounded-full" style={{ background: r.color }} />
                <p><strong>Com {r.name}</strong>: <span className={`font-semibold tabular-nums ${c.endCents < 0 ? 'text-bad' : c.endCents > 0 ? 'text-ok' : ''}`}>{signed(c.endCents)}</span> no período; em {monthShort(z.month)}, <Money cents={z.balanceCents} /> ({reserveText(z.reserveMonths)}{c.endReserve !== null && c.endReserve !== 0 ? `, ${c.endReserve > 0 ? '+' : '−'}${num(Math.abs(c.endReserve))} vs base` : ''}, {STATUS_WORD[z.status]}).
                  {e.length > 0 && <> {e.map(x => `Meta ${x.kind === 'reached' ? 'atingida' : 'perdida'} em ${monthShort(x.month)}`).join('; ')}.</>}<Negative pts={r.pts} /></p></li>
            );
          })}
        </ul>
        {scenarios.length > 0 && (
          <fieldset className="mb-4"><legend className="mb-2 text-xs font-medium text-muted">Comparar com a base (até {MAX_COMPARE})</legend>
            <div className="flex flex-wrap gap-2">{scenarios.map(s => <button key={s.id} type="button" aria-pressed={compare.includes(s.id)} onClick={() => toggle(s.id)} className={pill(compare.includes(s.id))}>{s.name}</button>)}</div>
          </fieldset>
        )}
        <div role="img" aria-label={`Gráfico do saldo em contas: como está hoje termina em ${formatBRL(end.balanceCents)}${runs.map(r => `; ${r.name}: ${formatBRL(r.pts[r.pts.length - 1].balanceCents)}`).join('')}`} className="h-72 w-full sm:h-80">
          <ResponsiveContainer>
            <ComposedChart data={chartData} margin={{ top: 12, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={CHART.grid} />
              <XAxis dataKey="month" tickFormatter={monthShort} tick={{ fontSize: 12, fill: CHART.tick }} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={16} />
              <YAxis tickFormatter={tickBRL} tick={{ fontSize: 12, fill: CHART.tick }} axisLine={false} tickLine={false} width={88} domain={[Math.min(...lows) < 0 ? 'auto' : 0, 'auto']} />
              <Tooltip content={<BRLTooltip labelFmt={monthLong} />} />
              <Line type="stepAfter" dataKey="Meta de reserva" stroke={CHART.ink} strokeDasharray="6 4" strokeWidth={1.5} dot={false} isAnimationActive={false} />
              <Line type="monotone" dataKey="Como está hoje" stroke="var(--color-expense)" strokeWidth={2.5} dot={false} isAnimationActive={false} />
              {runs.map(r => <Line key={r.id} type="monotone" dataKey={r.name} stroke={r.color} strokeWidth={2.5} dot={false} isAnimationActive={false} />)}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-expense" aria-label="Legenda">
          <li className="flex items-center gap-2"><span aria-hidden className="h-0.5 w-5 rounded-full bg-expense" />Como está hoje</li>
          {runs.map(r => <li key={r.id} className="flex items-center gap-2"><span aria-hidden className="h-0.5 w-5 rounded-full" style={{ background: r.color }} />{r.name}</li>)}
          <li className="flex items-center gap-2"><span aria-hidden className="w-5 border-t-2 border-dashed border-ink" />Meta de reserva</li>
        </ul>
        <p className="mt-3 text-xs text-muted">Base: média dos últimos {b.used.length} meses fechados por conta do plano{b.seasonal ? ', com fator sazonal por mês do ano' : ' (sem fator sazonal: menos de 24 meses fechados)'}; meses não importados ficam fora da média. Repasses e adiantamentos são neutros. Saúde, reserva e despesa fixa de cada mês pelas mesmas regras do painel.</p>
      </Card>

      <Card icon={Table2} title="Mês a mês" actions={
        <div className="flex flex-wrap gap-2" role="group" aria-label="Tabela de">
          <button type="button" aria-pressed={!table} onClick={() => setTableOf('base')} className={pill(!table)}>Como está hoje</button>
          {runs.map(r => <button key={r.id} type="button" aria-pressed={table?.id === r.id} onClick={() => setTableOf(r.id)} className={pill(table?.id === r.id)}>{r.name}</button>)}
        </div>
      }>
        <Table caption={`Mês a mês: ${table?.name ?? 'como está hoje'}`} head={['Mês', 'Receita própria', 'Despesa própria', 'Superávit', 'Saldo em contas', ...(table ? ['Diferença vs base'] : []), 'Reserva', 'Saúde']}>
          {tablePts.map((p, k) => (
            <tr key={p.month}>
              <td>{monthShort(p.month)}</td><td className="m-hide"><Money cents={p.ownReceitaCents} /></td><td className="m-hide"><Money cents={p.ownDespesaCents} /></td>
              <td className={p.surplusCents < 0 ? 'text-bad' : ''}><Money cents={p.surplusCents} /></td><td className="font-medium"><Money cents={p.balanceCents} /></td>
              {table && <td className="tabular-nums">{signed(p.balanceCents - base[k].balanceCents)}</td>}
              <td className="tabular-nums">{p.reserveMonths === null ? '—' : `${num(p.reserveMonths)} m`}</td><td><StatusBadge status={p.status} /></td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card icon={ListChecks} title="Cenários salvos" note="Cada cenário ajusta categorias do plano de contas (em % ou R$ por mês, num período) e pode ter entradas ou saídas pontuais. A base não muda." actions={
        !editing && <button className={btnPrimary} onClick={() => setEditing({ id: crypto.randomUUID(), name: '', adjustments: [], items: [], horizon, updatedAt: '' })}><Plus aria-hidden className="size-4" />Novo cenário</button>
      }>
        {!scenarios.length && !editing && <EmptyState compact icon={FlaskConical} title="Nenhum cenário salvo">Crie um cenário, por exemplo “Alimentação −10%”, para comparar com a base.</EmptyState>}
        {scenarios.length > 0 && (
          <ul className="divide-y divide-line rounded-xl border border-line">
            {scenarios.map(s => {
              const run = runs.find(r => r.id === s.id)?.pts ?? simulate(b, settings, s, horizon);
              const d = compareRuns(base, run).endCents;
              return (
                <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="font-medium">{s.name}</p>
                    <p className="text-xs text-muted">{describe(s, chart)}</p>
                  </div>
                  <p className="text-sm"><span className="text-muted">Em {horizon} meses: </span><span className={`font-semibold tabular-nums ${d < 0 ? 'text-bad' : d > 0 ? 'text-ok' : ''}`}>{signed(d)}</span></p>
                  <div className="flex gap-2">
                    <button className={btnGhost} onClick={() => { setEditing(s); setHorizon(s.horizon); }} aria-label={`Editar ${s.name}`}><Pencil aria-hidden className="size-4" />Editar</button>
                    <button className={btnGhost} onClick={() => void remove(s)} aria-label={`Excluir ${s.name}`}><Trash2 aria-hidden className="size-4" />Excluir</button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {editing && <Editor key={editing.id} initial={editing} b={b} settings={settings} base={base} horizon={horizon} chart={chart} dues={dues}
        onClose={() => setEditing(null)} onSaved={id => { setEditing(null); setPicked([...compare.filter(x => x !== id), id].slice(-MAX_COMPARE)); onChanged(); }} />}
    </div>
  );
}

/** Saldo negativo é vedado por padrão: o cenário que leva a ele ganha um aviso em texto. */
function Negative({ pts }: { pts: SimPoint[] }) {
  const neg = pts.find(p => p.balanceCents < 0);
  return neg ? <strong className="text-bad"> O saldo em contas ficaria negativo a partir de {monthShort(neg.month)}.</strong> : null;
}

function describe(s: Scenario, chart: Map<string, string>) {
  const parts = s.adjustments.map(a => `${chart.get(a.code) ?? a.code} ${a.mode === 'pct' ? `${a.value > 0 ? '+' : a.value < 0 ? '−' : ''}${num(Math.abs(a.value))}%` : `${signed(a.value)}/mês`}${a.startMonth || a.endMonth ? ` (${a.startMonth ? monthShort(a.startMonth) : 'início'}–${a.endMonth ? monthShort(a.endMonth) : 'fim'})` : ''}`);
  if (s.items.length) parts.push(s.items.length === 1 ? '1 item pontual' : `${s.items.length} itens pontuais`);
  return parts.join(' · ') || 'Sem ajustes';
}

type DraftAdj = { code: string; mode: 'pct' | 'cents'; value: string; startMonth: Month; endMonth: Month };
type DraftItem = { month: Month; kind: 'receita' | 'despesa'; value: string; description: string };
const pctOf = (v: string) => Number(v.replace('−', '-').replace(',', '.'));
const centsOf = (v: string) => parseBRL(v.replace('−', '-'));

/** Converte o rascunho; com `strict`, erros viram mensagem; sem, linhas incompletas ficam fora (prévia). */
function parse(name: string, adj: DraftAdj[], items: DraftItem[], strict: boolean): ScenarioInput & { error?: string } {
  const out: ScenarioInput = { adjustments: [], items: [] };
  const fail = (error: string) => ({ ...out, error });
  if (strict && !name.trim()) return fail('Dê um nome ao cenário.');
  for (const a of adj) {
    try {
      if (!a.code) throw new Error('Escolha a categoria de cada ajuste.');
      const value = a.mode === 'pct' ? pctOf(a.value) : centsOf(a.value);
      if (a.mode === 'pct' && (!Number.isFinite(value) || value < -100 || value > 1000 || !a.value.trim())) throw new Error('Percentual inválido: use um número entre −100 e 1000.');
      if (a.startMonth && a.endMonth && a.endMonth < a.startMonth) throw new Error('O fim de um ajuste não pode ser antes do início.');
      out.adjustments.push({ code: a.code, kind: kindOf(a.code), mode: a.mode, value, ...(a.startMonth && { startMonth: a.startMonth }), ...(a.endMonth && { endMonth: a.endMonth }) });
    } catch (e) { if (strict) return fail(a.mode === 'cents' && a.code && !(e as Error).message.startsWith('O fim') ? 'Valor em R$ inválido: use, por exemplo, -500,00 ou 1.200,00.' : (e as Error).message); }
  }
  for (const i of items) {
    try {
      const cents = centsOf(i.value);
      if (!i.month || cents <= 0) throw new Error('Cada item pontual precisa de mês e valor positivo.');
      out.items.push({ month: i.month, kind: i.kind, cents, description: i.description.trim() || (i.kind === 'receita' ? 'Entrada pontual' : 'Saída pontual') });
    } catch { if (strict) return fail('Cada item pontual precisa de mês e valor positivo (ex.: 15.000,00).'); }
  }
  return out;
}

function Editor({ initial, b, settings, base, horizon, chart, dues, onClose, onSaved }: { initial: Scenario; b: Baseline; settings: HealthSettings; base: SimPoint[]; horizon: number; chart: Map<string, string>; dues: { cents: Cents; targetBp: number } | null; onClose: () => void; onSaved: (id: string) => void }) {
  const [name, setName] = useState(initial.name);
  const [adj, setAdj] = useState<DraftAdj[]>(initial.adjustments.map(a => ({ code: a.code, mode: a.mode, value: a.mode === 'pct' ? num(a.value, 2) : formatBRL(a.value).replace('R$ ', ''), startMonth: a.startMonth ?? '', endMonth: a.endMonth ?? '' })));
  const [items, setItems] = useState<DraftItem[]>(initial.items.map(i => ({ month: i.month, kind: i.kind, value: formatBRL(i.cents).replace('R$ ', ''), description: i.description })));
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const first = addMonths(b.start.month, 1), last = addMonths(b.start.month, 36);
  const options = useMemo(() => {
    const o = [...chart].filter(([c]) => c.split('.').length >= 4 && !isNeutral(c, settings)).sort(([x], [y]) => x.localeCompare(y));
    return { receita: o.filter(([c]) => kindOf(c) === 'receita'), despesa: o.filter(([c]) => kindOf(c) === 'despesa') };
  }, [chart, settings]);
  const preview = useMemo(() => simulate(b, settings, parse(name, adj, items, false), horizon), [b, settings, name, adj, items, horizon]);
  const delta = compareRuns(base, preview);
  const z = preview[preview.length - 1];
  const setA = (k: number, p: Partial<DraftAdj>) => setAdj(a => a.map((x, i) => (i === k ? { ...x, ...p } : x)));
  const setI = (k: number, p: Partial<DraftItem>) => setItems(a => a.map((x, i) => (i === k ? { ...x, ...p } : x)));

  async function save(e: FormEvent) {
    e.preventDefault(); setErr('');
    const p = parse(name, adj, items, true);
    if (p.error) { setErr(p.error); return; }
    setBusy(true);
    try { await saveScenario({ id: initial.id, name: name.trim(), adjustments: p.adjustments, items: p.items, horizon, updatedAt: new Date().toISOString() }); onSaved(initial.id); }
    catch (x) { setErr(`Não foi possível salvar: ${(x as Error).message}`); setBusy(false); }
  }

  const opt = (list: [string, string][]) => list.map(([c, n]) => <option key={c} value={c}>{c.split('.').length > 4 ? ' ' : ''}{n} · {c}</option>);
  return (
    <Card icon={FlaskConical} title={initial.updatedAt ? `Editar “${initial.name}”` : 'Novo cenário'} note={`Ajustes valem de ${monthShort(first)} em diante, sobre a base de cada categoria. Valores em R$ são por mês; use sinal de menos para reduzir.`} actions={<button type="button" className={btnGhost} onClick={onClose}><X aria-hidden className="size-4" />Cancelar</button>}>
      <form onSubmit={e => void save(e)} className="space-y-5" aria-label="Editor de cenário">
        <label className="block max-w-sm text-sm font-medium">Nome<input autoFocus className={`${field} mt-1 block w-full`} value={name} onChange={e => setName(e.target.value)} placeholder="Ex.: Alimentação −10%" maxLength={80} /></label>

        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold">Ajustes por categoria</legend>
          {!adj.length && <p className="text-sm text-muted">Nenhum ajuste: o cenário segue a base.</p>}
          {adj.map((a, k) => (
            <div key={k} className="grid gap-3 rounded-xl bg-canvas p-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] lg:grid-cols-[minmax(0,1fr)_auto_auto_auto_auto_auto] lg:items-end">
              <label className="min-w-0 text-xs font-medium">Categoria<select className={`${field} mt-1 block w-full`} value={a.code} onChange={e => setA(k, { code: e.target.value })}>
                <option value="">Escolha…</option><optgroup label="Receitas">{opt(options.receita)}</optgroup><optgroup label="Despesas">{opt(options.despesa)}</optgroup></select></label>
              <label className="text-xs font-medium">Tipo<select className={`${field} mt-1 block w-full`} value={a.mode} onChange={e => setA(k, { mode: e.target.value as DraftAdj['mode'], value: '' })}><option value="pct">%</option><option value="cents">R$ por mês</option></select></label>
              <label className="text-xs font-medium">{a.mode === 'pct' ? 'Variação (%)' : 'Valor (R$/mês)'}<input inputMode="decimal" className={`${field} mt-1 block w-full sm:w-32 text-right tabular-nums`} value={a.value} placeholder={a.mode === 'pct' ? '-10' : '-500,00'} onChange={e => setA(k, { value: e.target.value })} /></label>
              <label className="text-xs font-medium">Início (opcional)<input type="month" min={first} max={last} className={`${field} mt-1 block w-full`} value={a.startMonth} onChange={e => setA(k, { startMonth: e.target.value })} /></label>
              <label className="text-xs font-medium">Fim (opcional)<input type="month" min={first} max={last} className={`${field} mt-1 block w-full`} value={a.endMonth} onChange={e => setA(k, { endMonth: e.target.value })} /></label>
              <button type="button" className={`${btnGhost} self-end`} onClick={() => setAdj(x => x.filter((_, i) => i !== k))} aria-label={`Remover ajuste ${k + 1}`}><Trash2 aria-hidden className="size-4" />Remover</button>
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btnGhost} onClick={() => setAdj(a => [...a, { code: '', mode: 'pct', value: '', startMonth: '', endMonth: '' }])}><Plus aria-hidden className="size-4" />Adicionar ajuste</button>
            {dues && <button type="button" className={btnGhost} onClick={() => setAdj(a => [...a, { code: '1.1.1.01.0001', mode: 'cents', value: formatBRL(dues.cents).replace('R$ ', ''), startMonth: '', endMonth: '' }])}><Plus aria-hidden className="size-4" />Mensalidades a {num(dues.targetBp / 100)}% de adimplência</button>}
          </div>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold">Itens pontuais</legend>
          {items.map((i, k) => (
            <div key={k} className="grid gap-3 rounded-xl bg-canvas p-3 sm:grid-cols-[auto_auto_auto_minmax(0,1fr)_auto] sm:items-end">
              <label className="text-xs font-medium">Mês<input type="month" required min={first} max={last} className={`${field} mt-1 block w-full`} value={i.month} onChange={e => setI(k, { month: e.target.value })} /></label>
              <label className="text-xs font-medium">Tipo<select className={`${field} mt-1 block w-full`} value={i.kind} onChange={e => setI(k, { kind: e.target.value as DraftItem['kind'] })}><option value="despesa">Saída</option><option value="receita">Entrada</option></select></label>
              <label className="text-xs font-medium">Valor (R$)<input inputMode="decimal" required className={`${field} mt-1 block w-full sm:w-32 text-right tabular-nums`} value={i.value} placeholder="15.000,00" onChange={e => setI(k, { value: e.target.value })} /></label>
              <label className="min-w-0 text-xs font-medium">Descrição<input className={`${field} mt-1 block w-full`} value={i.description} placeholder="Ex.: reforma do telhado" maxLength={80} onChange={e => setI(k, { description: e.target.value })} /></label>
              <button type="button" className={`${btnGhost} self-end`} onClick={() => setItems(x => x.filter((_, n) => n !== k))} aria-label={`Remover item ${k + 1}`}><Trash2 aria-hidden className="size-4" />Remover</button>
            </div>
          ))}
          <button type="button" className={btnGhost} onClick={() => setItems(a => [...a, { month: first, kind: 'despesa', value: '', description: '' }])}><Plus aria-hidden className="size-4" />Adicionar item pontual</button>
        </fieldset>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/25 bg-accent-soft px-4 py-3 text-sm" role="status" aria-live="polite">
          <p>Prévia: em {monthShort(z.month)}, <Money cents={z.balanceCents} className="font-semibold" /> <span className={`font-semibold tabular-nums ${delta.endCents < 0 ? 'text-bad' : 'text-accent-strong'}`}>({signed(delta.endCents)} vs base)</span>, {reserveText(z.reserveMonths)}, {STATUS_WORD[z.status]}.</p>
          <button className={btnPrimary} disabled={busy}>{busy ? 'Salvando…' : 'Salvar cenário'}</button>
        </div>
        {err && <p role="alert" className="text-sm text-bad">{err}</p>}
      </form>
    </Card>
  );
}
