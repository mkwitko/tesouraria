import { useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CalendarClock, FlaskConical, HeartPulse, LineChart, ListChecks, Pencil, Plus, ShieldCheck, Table2, Trash2, Wallet, X, XCircle } from 'lucide-react';
import { SeasonalityTab } from './Seasonality';
import { monthLong, monthShort, num, tickBRL } from '../components/format';
import { Alert, BRLTooltip, CHART, Card, Empty, EmptyState, Kpis, Loading, PageHeader, StatusBadge, Summary, Table, btn, btnGhost, btnPrimary, field, pill } from '../components/ui';
import { deleteScenario, getDuesTargetBp, getHealthSettings, listAliases, listDues, listMonths, listScenarios, saveScenario } from '../data/repo';
import { useAsync } from '../data/useAsync';
import { chartOf } from '../domain/accounts';
import { monthHealth, type HealthStatus } from '../domain/health';
import { duesBasis, memberIndex, overview } from '../domain/memberAnalytics';
import { formatBRL, parseBRL } from '../domain/money';
import { addMonths, baseline, compareRuns, duesDeltaCents, goalEvents, isNeutral, resolveDues, simulate, under, type Baseline, type ScenarioInput, type SimPoint } from '../domain/simulator';
import type { Cents, HealthSettings, Month, MonthSummary, Scenario, ScenarioAdjustment } from '../domain/types';

const TABS = [['cenarios', 'Cenários'], ['sazonalidade', 'Sazonalidade']] as const;
const HORIZONS = [6, 12, 18, 24, 36];
const MAX_COMPARE = 3;
// base em Graphite; cenários em verde, azul e âmbar (o nome vem sempre junto, na legenda e no texto)
const COLORS = [CHART.accent, CHART.blue, 'var(--color-warn)'];
type Shown = HealthStatus | 'negativo';
const STATUS_WORD: Record<Shown, string> = { saudavel: 'Saudável', atencao: 'Atenção', critico: 'Crítico', negativo: 'Saldo negativo' };
/** Só nesta tela: mês projetado com saldo em contas abaixo de zero aparece como "Saldo negativo" (a regra da saúde não muda). */
const shown = (p: SimPoint): Shown => (p.balanceCents < 0 ? 'negativo' : p.status);
function Health({ p }: { p: SimPoint }) {
  const st = shown(p);
  return st === 'negativo'
    ? <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-bad-soft px-3 py-1 text-sm font-semibold text-bad"><XCircle aria-hidden className="size-4" strokeWidth={2} />Saldo negativo</span>
    : <StatusBadge status={st} />;
}
/** Valor em reais com o sinal de menos tipográfico (−R$), sem quebrar linha. */
const brl = (c: Cents) => (c < 0 ? `−${formatBRL(-c)}` : formatBRL(c));
const Brl = ({ c, className = '' }: { c: Cents; className?: string }) => <span className={`whitespace-nowrap tabular-nums ${c < 0 ? 'text-bad' : ''} ${className}`}>{brl(c)}</span>;
type Basis = { expectedCents: Cents; rateBp: number } | null;
const kindOf = (code: string) => (code.startsWith('1.') ? 'receita' : 'despesa') as ScenarioAdjustment['kind'];
const signed = (c: Cents) => `${c > 0 ? '+' : c < 0 ? '−' : ''}${formatBRL(Math.abs(c))}`;
const months_ = (r: number) => `${r < 0 ? '−' : ''}${num(Math.abs(r))} ${Math.abs(r) === 1 ? 'mês' : 'meses'}`;
const reserveText = (r: number | null) => (r === null ? 'reserva não calculável' : `${months_(r)} de reserva`);
const cappedText = (pts: SimPoint[]) => { const c = pts.reduce((t, p) => t + p.cappedCents, 0); return c > 0 ? ` Redução limitada ao total da categoria: ${formatBRL(c)} pedidos no período não couberam.` : ''; };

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
  const [months, settings, { scenarios, skipped }, dues, aliases, targetBp] = data;
  if (!months.length) return <>{head}<Empty /></>;
  if (tab === 'sazonalidade') return <>{head}<SeasonalityTab months={months} settings={settings} /></>;
  const b = baseline(months, settings);
  if (!b) return <>{head}<Alert tone="warn">Nenhum mês fechado: o simulador parte do saldo do último mês com balancete final (não prévio) antes do mês corrente.</Alert></>;
  const basis = duesBasis(overview(memberIndex(months, dues, aliases), 24));
  return <>{head}{skipped > 0 && <div className="mb-5"><Alert tone="warn">{skipped === 1 ? '1 cenário salvo está com formato inválido e foi ignorado.' : `${skipped} cenários salvos estão com formato inválido e foram ignorados.`} Recrie-o pelo editor.</Alert></div>}<Scenarios b={b} months={months} settings={settings} scenarios={scenarios} onChanged={reload} basis={basis} targetBp={targetBp} /></>;
}

type Run = { id: string; name: string; color: string; pts: SimPoint[] };

function Scenarios({ b, months, settings, scenarios, onChanged, basis, targetBp }: { b: Baseline; months: MonthSummary[]; settings: HealthSettings; scenarios: Scenario[]; onChanged: () => void; basis: Basis; targetBp: number }) {
  const [horizon, setHorizon] = useState(12);
  const [picked, setPicked] = useState<string[] | null>(null); // null = os primeiros salvos
  const [tableOf, setTableOf] = useState('base');
  const [editing, setEditing] = useState<Scenario | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const compareKey = (picked ?? scenarios.slice(0, MAX_COMPARE).map(s => s.id)).filter(id => scenarios.some(s => s.id === id)).join('|');
  const compare = useMemo(() => (compareKey ? compareKey.split('|') : []), [compareKey]);
  const startH = useMemo(() => monthHealth(b.start, b.closed, settings), [b, settings]);
  const base = useMemo(() => simulate(b, settings, { adjustments: [], items: [] }, horizon), [b, settings, horizon]);
  const runs: Run[] = useMemo(() => compare.map((id, k) => {
    const s = scenarios.find(x => x.id === id)!;
    return { id, name: s.name, color: COLORS[k], pts: simulate(b, settings, resolveDues(s, basis), horizon) };
  }), [compare, scenarios, b, settings, horizon, basis]);
  const chart = useMemo(() => chartOf(months.flatMap(m => m.balancete.lines)), [months]);
  const end = base[base.length - 1];
  const goal = settings.reserveMonths;
  const ev = goalEvents(startH.reserveMonths, base, goal);
  const avgSurplus = Math.round(base.reduce((t, p) => t + p.surplusCents, 0) / base.length);
  const table = tableOf === 'base' ? null : runs.find(r => r.id === tableOf) ?? null;
  const tablePts = table?.pts ?? base;

  async function remove(s: Scenario) {
    await deleteScenario(s.id);
    setConfirmDel(null);
    if (editing?.id === s.id) setEditing(null);
    onChanged();
  }
  const toggle = (id: string) => setPicked(compare.includes(id) ? compare.filter(x => x !== id) : [...compare, id].slice(-MAX_COMPARE));

  const chartData = base.map((p, k) => ({
    month: p.month, 'Como está hoje': p.balanceCents, 'Meta de reserva': p.fixedAvgCents > 0 ? p.fixedAvgCents * goal : undefined,
    ...Object.fromEntries(runs.map(r => [r.name, r.pts[k]?.balanceCents])),
  }));
  const lows = [0, ...base.map(p => p.balanceCents), ...runs.flatMap(r => r.pts.map(p => p.balanceCents))];
  const low = Math.min(...lows);

  return (
    <div className="space-y-5">
      <Kpis items={[
        { label: `Mantendo como está, em ${monthShort(end.month)}`, icon: Wallet, value: brl(end.balanceCents), cents: end.balanceCents, hint: `Saldo em contas; hoje ${brl(b.startCents)} (${monthShort(b.start.month)})` },
        { label: 'Reserva', icon: ShieldCheck, value: end.reserveMonths === null ? '—' : months_(end.reserveMonths), hint: `Meta: ${goal} meses de gasto do dia a dia` },
        { label: 'Saúde', icon: HeartPulse, value: <Health p={end} />, hint: shown(end) === 'negativo' ? `Em ${monthShort(end.month)}: a conta ficaria no vermelho` : `Em ${monthShort(end.month)}, pelas regras da saúde financeira` },
        { label: 'Superávit médio', icon: CalendarClock, value: brl(avgSurplus), cents: avgSurplus, hint: 'Receita − despesa próprias, por mês' },
      ]} />

      <Card icon={LineChart} title="Comparação" note={`Saldo em contas mês a mês, de ${monthShort(base[0].month)} a ${monthShort(end.month)}. A tracejada escura é a meta de reserva (${goal} × gasto médio do dia a dia) da base.`} actions={
        <label className="flex items-center gap-2 text-sm font-medium">Horizonte<select className={`${field} w-auto`} value={horizon} onChange={e => setHorizon(Number(e.target.value))}>{HORIZONS.map(h => <option key={h} value={h}>{h} meses</option>)}</select></label>
      }>
        <ul className="mb-5 max-w-[75ch] space-y-2 text-sm" aria-label="Respostas">
          <li className="flex gap-2.5"><span aria-hidden className="mt-2 h-0.5 w-4 shrink-0 rounded-full bg-expense" />
            <p><strong>Mantendo como está</strong>, em {monthLong(end.month)} o saldo em contas seria <Brl c={end.balanceCents} className="font-semibold" /> ({reserveText(end.reserveMonths)}, <span className={shown(end) === 'negativo' ? 'font-semibold text-bad' : ''}>{STATUS_WORD[shown(end)]}</span>).
              {ev.length > 0 && <> {ev.map(e => `A meta de reserva é ${e.kind === 'reached' ? 'atingida' : 'perdida'} em ${monthShort(e.month)}`).join('; ')}.</>}
              {!ev.length && <> {startH.reserveMonths !== null && startH.reserveMonths >= goal ? 'A meta de reserva se mantém no período.' : 'A meta de reserva não é atingida no período.'}</>}<Negative pts={base} /></p></li>
          {runs.map(r => {
            const c = compareRuns(base, r.pts), z = r.pts[r.pts.length - 1], e = goalEvents(startH.reserveMonths, r.pts, goal);
            return (
              <li key={r.id} className="flex gap-2.5"><span aria-hidden className="mt-2 h-0.5 w-4 shrink-0 rounded-full" style={{ background: r.color }} />
                <p><strong>Com {r.name}</strong>: <span className={`font-semibold tabular-nums ${c.endCents < 0 ? 'text-bad' : c.endCents > 0 ? 'text-ok' : ''}`}>{signed(c.endCents)}</span> no período; em {monthShort(z.month)}, <Brl c={z.balanceCents} /> ({reserveText(z.reserveMonths)}{c.endReserve !== null && c.endReserve !== 0 ? `, ${c.endReserve > 0 ? '+' : '−'}${num(Math.abs(c.endReserve))} vs base` : ''}, <span className={shown(z) === 'negativo' ? 'font-semibold text-bad' : ''}>{STATUS_WORD[shown(z)]}</span>).
                  {e.length > 0 && <> {e.map(x => `Meta ${x.kind === 'reached' ? 'atingida' : 'perdida'} em ${monthShort(x.month)}`).join('; ')}.</>}<Negative pts={r.pts} />{cappedText(r.pts)}</p></li>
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
              <YAxis tickFormatter={tickBRL} tick={{ fontSize: 12, fill: CHART.tick }} axisLine={false} tickLine={false} width={88} domain={[low < 0 ? 'auto' : 0, 'auto']} />
              <Tooltip content={<BRLTooltip labelFmt={monthLong} />} />
              {low < 0 && <ReferenceArea y1={low * 10} y2={0} ifOverflow="hidden" fill="var(--color-bad-soft)" fillOpacity={0.7} stroke="none" />}
              {low < 0 && <ReferenceLine y={0} stroke="var(--color-ink-soft)" strokeWidth={1.5} label={{ value: 'R$ 0', position: 'insideBottomRight', fontSize: 12, fill: 'var(--color-bad)' }} />}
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
          {low < 0 && <li className="flex items-center gap-2"><span aria-hidden className="h-3 w-5 rounded-sm bg-bad-soft" />Abaixo de zero: saldo negativo</li>}
        </ul>
        <p className="mt-3 text-xs text-muted">Base: média dos últimos {b.used.length} meses fechados por conta do plano{b.seasonal ? ', com fator sazonal por mês do ano' : ' (sem fator sazonal: menos de 24 meses fechados)'}; meses não importados ficam fora da média. Repasses e adiantamentos são neutros. Saúde, reserva e gasto do dia a dia de cada mês pelas mesmas regras do painel. Difere da base da <Link className="font-medium text-accent underline" to="/projecao">Projeção</Link>, que projeta o total pela média de 12 meses e parte do último mês importado, mesmo prévio.</p>
      </Card>

      <Card icon={Table2} title="Mês a mês" actions={
        <div className="flex flex-wrap gap-2" role="group" aria-label="Tabela de">
          <button type="button" aria-pressed={!table} onClick={() => setTableOf('base')} className={pill(!table)}>Como está hoje</button>
          {runs.map(r => <button key={r.id} type="button" aria-pressed={table?.id === r.id} onClick={() => setTableOf(r.id)} className={pill(table?.id === r.id)}>{r.name}</button>)}
        </div>
      }>
        <p className="mb-3 max-w-[75ch] text-xs text-muted">Atenção no mês = despesa maior que a receita naquele mês, mesmo com a reserva acima da meta (regra da saúde do painel). Saldo negativo = a conta ficaria no vermelho.</p>
        <ul className="divide-y divide-line rounded-xl border border-line sm:hidden" aria-label={`Mês a mês: ${table?.name ?? 'como está hoje'}`}>
          {tablePts.map((p, k) => (
            <li key={p.month}>
              <details className="group">
                <Summary className="items-center px-3 py-2.5 text-sm"><span className="flex w-full items-center justify-between gap-2"><span className="font-medium">{monthShort(p.month)}</span><Brl c={p.balanceCents} className="ml-auto font-medium" /><Health p={p} /></span></Summary>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1 px-3 pb-3 pl-9 text-sm">
                  <dt className="text-muted">Receita própria</dt><dd className="text-right"><Brl c={p.ownReceitaCents} /></dd>
                  <dt className="text-muted">Despesa própria</dt><dd className="text-right"><Brl c={p.ownDespesaCents} /></dd>
                  <dt className="text-muted">Superávit</dt><dd className="text-right"><Brl c={p.surplusCents} /></dd>
                  {table && <><dt className="text-muted">Diferença vs base</dt><dd className="text-right tabular-nums">{signed(p.balanceCents - base[k].balanceCents)}</dd></>}
                  <dt className="text-muted">Reserva</dt><dd className="text-right tabular-nums">{p.reserveMonths === null ? '—' : months_(p.reserveMonths)}</dd>
                </dl>
              </details>
            </li>
          ))}
        </ul>
        <div className="max-sm:hidden"><Table caption={`Mês a mês: ${table?.name ?? 'como está hoje'}`} head={['Mês', 'Receita própria', 'Despesa própria', 'Superávit', 'Saldo em contas', ...(table ? ['Diferença vs base'] : []), 'Reserva', 'Saúde']}>
          {tablePts.map((p, k) => (
            <tr key={p.month}>
              <td>{monthShort(p.month)}</td><td><Brl c={p.ownReceitaCents} /></td><td><Brl c={p.ownDespesaCents} /></td>
              <td><Brl c={p.surplusCents} /></td><td className="font-medium"><Brl c={p.balanceCents} /></td>
              {table && <td className="tabular-nums">{signed(p.balanceCents - base[k].balanceCents)}</td>}
              <td className="tabular-nums">{p.reserveMonths === null ? '—' : months_(p.reserveMonths)}</td><td><Health p={p} /></td>
            </tr>
          ))}
        </Table></div>
      </Card>

      <Card icon={ListChecks} title="Cenários salvos" note="Cada cenário ajusta categorias do plano de contas (em % ou R$ por mês, num período) e pode ter entradas ou saídas pontuais. A base não muda." actions={
        !editing && <button className={btnPrimary} onClick={() => setEditing({ id: crypto.randomUUID(), name: '', adjustments: [], items: [], horizon, updatedAt: '' })}><Plus aria-hidden className="size-4" />Novo cenário</button>
      }>
        {!scenarios.length && !editing && <EmptyState compact icon={FlaskConical} title="Nenhum cenário salvo">Crie um cenário, por exemplo “Alimentação −10%”, para comparar com a base.</EmptyState>}
        {scenarios.length > 0 && (
          <ul className="divide-y divide-line rounded-xl border border-line">
            {scenarios.map(s => {
              const run = runs.find(r => r.id === s.id)?.pts ?? simulate(b, settings, resolveDues(s, basis), horizon);
              const d = compareRuns(base, run).endCents;
              return (
                <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="font-medium">{s.name}</p>
                    <p className="text-xs text-muted">{describe(s, chart, basis)}</p>
                  </div>
                  <p className="text-sm"><span className="text-muted">Em {horizon} meses: </span><span className={`font-semibold tabular-nums ${d < 0 ? 'text-bad' : d > 0 ? 'text-ok' : ''}`}>{signed(d)}</span></p>
                  {confirmDel === s.id ? (
                    <div role="group" aria-label={`Confirmar exclusão de ${s.name}`} className="flex basis-full flex-wrap items-center gap-2 rounded-xl border border-bad/25 bg-bad-soft px-3 py-2 text-sm text-bad">
                      <span className="mr-auto">Excluir “{s.name}”? O cenário salvo some; a base e os outros cenários não mudam.</span>
                      <button className={`${btnGhost}`} onClick={() => setConfirmDel(null)}>Manter</button>
                      <button className={`${btn} bg-bad text-white hover:opacity-90`} onClick={() => void remove(s)}><Trash2 aria-hidden className="size-4" />Excluir de vez</button>
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <button className={btnGhost} onClick={() => { setEditing(s); setHorizon(s.horizon); }} aria-label={`Editar ${s.name}`}><Pencil aria-hidden className="size-4" />Editar</button>
                      <button className={btnGhost} onClick={() => setConfirmDel(s.id)} aria-label={`Excluir ${s.name}`}><Trash2 aria-hidden className="size-4" />Excluir</button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {editing && <Editor key={editing.id} initial={editing} b={b} settings={settings} base={base} horizon={horizon} chart={chart} basis={basis} targetBp={targetBp}
        onClose={() => setEditing(null)} onSaved={id => { setEditing(null); setPicked([...compare.filter(x => x !== id), id].slice(-MAX_COMPARE)); onChanged(); }} />}
    </div>
  );
}

/** Saldo negativo é vedado por padrão: o cenário que leva a ele ganha um aviso em texto. */
function Negative({ pts }: { pts: SimPoint[] }) {
  const neg = pts.find(p => p.balanceCents < 0);
  return neg ? <strong className="text-bad"> O saldo em contas ficaria negativo a partir de {monthShort(neg.month)}.</strong> : null;
}

function describe(s: Scenario, chart: Map<string, string>, basis: Basis) {
  const parts = s.adjustments.map(a => a.duesTargetBp !== undefined
    ? `Mensalidades a ${num(a.duesTargetBp / 100)}% de adimplência (${signed(duesDeltaCents(basis, a.duesTargetBp))}/mês hoje)`
    : `${chart.get(a.code) ?? a.code} ${a.mode === 'pct' ? `${a.value > 0 ? '+' : a.value < 0 ? '−' : ''}${num(Math.abs(a.value))}%` : `${signed(a.value)}/mês`}${a.startMonth || a.endMonth ? ` (${a.startMonth ? monthShort(a.startMonth) : 'início'}–${a.endMonth ? monthShort(a.endMonth) : 'fim'})` : ''}`);
  if (s.items.length) parts.push(s.items.length === 1 ? '1 item pontual' : `${s.items.length} itens pontuais`);
  return parts.join(' · ') || 'Sem ajustes';
}

type DraftAdj = { code: string; mode: 'pct' | 'cents'; value: string; startMonth: Month; endMonth: Month; duesTargetBp?: number };
type DraftItem = { month: Month; kind: 'receita' | 'despesa'; value: string; description: string };
const pctOf = (v: string) => Number(v.replace('−', '-').replace(',', '.'));
const centsOf = (v: string) => parseBRL(v.replace('−', '-'));
type Checked = ScenarioInput & { errors: { name: string | null; adj: (string | null)[]; items: (string | null)[] } };

/**
 * Converte o rascunho e diz o que está errado em cada linha. A prévia usa só as linhas válidas.
 * `hasBase(code)`: a categoria tem conta com histórico na base; `isGroup(code)`: a categoria tem contas filhas no plano.
 */
function check(name: string, adj: DraftAdj[], items: DraftItem[], basis: Basis, hasBase: (c: string) => boolean, isGroup: (c: string) => boolean): Checked {
  const out: Checked = { adjustments: [], items: [], errors: { name: name.trim() ? null : 'Dê um nome ao cenário.', adj: [], items: [] } };
  for (const a of adj) {
    let e: string | null = null, value = 0;
    if (!a.code) e = 'Escolha a categoria.';
    else if (a.duesTargetBp !== undefined) value = duesDeltaCents(basis, a.duesTargetBp);
    else if (a.mode === 'pct') { value = pctOf(a.value); if (!a.value.trim() || !Number.isFinite(value) || value < -100 || value > 1000) e = 'Informe a variação em %, entre −100 e 1000 (ex.: -10).'; }
    else {
      try { value = centsOf(a.value); } catch { e = 'Valor em R$ inválido: use, por exemplo, -500,00 ou 1.200,00.'; }
      if (!e && isGroup(a.code) && !hasBase(a.code)) e = 'Esta categoria não tem histórico: em R$ por mês, escolha uma conta específica dela.';
    }
    if (!e && a.startMonth && a.endMonth && a.endMonth < a.startMonth) e = 'O fim não pode ser antes do início.';
    out.errors.adj.push(e);
    if (!e) out.adjustments.push({ code: a.code, kind: kindOf(a.code), mode: a.mode, value, ...(a.startMonth && { startMonth: a.startMonth }), ...(a.endMonth && { endMonth: a.endMonth }), ...(a.duesTargetBp !== undefined && { duesTargetBp: a.duesTargetBp }) });
  }
  for (const i of items) {
    let e: string | null = null, cents = 0;
    try { cents = centsOf(i.value); } catch { e = 'Valor em R$ inválido (ex.: 15.000,00).'; }
    if (!e && (!i.month || cents <= 0)) e = 'Informe o mês e um valor positivo.';
    out.errors.items.push(e);
    if (!e) out.items.push({ month: i.month, kind: i.kind, cents, description: i.description.trim() || (i.kind === 'receita' ? 'Entrada pontual' : 'Saída pontual') });
  }
  return out;
}

const RowError = ({ id, msg }: { id: string; msg: string | null }) => (msg ? <p id={id} className="basis-full text-sm font-medium text-bad lg:col-span-full sm:col-span-full"><XCircle aria-hidden className="mr-1.5 inline size-4 align-[-3px]" />{msg}</p> : null);

function Editor({ initial, b, settings, base, horizon, chart, basis, targetBp, onClose, onSaved }: { initial: Scenario; b: Baseline; settings: HealthSettings; base: SimPoint[]; horizon: number; chart: Map<string, string>; basis: Basis; targetBp: number; onClose: () => void; onSaved: (id: string) => void }) {
  const [name, setName] = useState(initial.name);
  const [adj, setAdj] = useState<DraftAdj[]>(initial.adjustments.map(a => ({ code: a.code, mode: a.mode, value: a.mode === 'pct' ? num(a.value, 2) : brl(a.value).replace('R$ ', ''), startMonth: a.startMonth ?? '', endMonth: a.endMonth ?? '', ...(a.duesTargetBp !== undefined && { duesTargetBp: a.duesTargetBp }) })));
  const [items, setItems] = useState<DraftItem[]>(initial.items.map(i => ({ month: i.month, kind: i.kind, value: formatBRL(i.cents).replace('R$ ', ''), description: i.description })));
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false), [tried, setTried] = useState(false);
  const first = addMonths(b.start.month, 1), last = addMonths(b.start.month, 36);
  const options = useMemo(() => {
    const o = [...chart].filter(([c]) => c.split('.').length >= 4 && !isNeutral(c, settings)).sort(([x], [y]) => x.localeCompare(y));
    return { receita: o.filter(([c]) => kindOf(c) === 'receita'), despesa: o.filter(([c]) => kindOf(c) === 'despesa') };
  }, [chart, settings]);
  const checked = useMemo(() => check(name, adj, items, basis, c => [...b.codes.keys()].some(x => under(x, c)), c => [...chart.keys()].some(x => x.startsWith(c + '.'))), [name, adj, items, basis, b, chart]);
  const preview = useMemo(() => simulate(b, settings, checked, horizon), [b, settings, checked, horizon]);
  const delta = compareRuns(base, preview);
  const z = preview[preview.length - 1];
  const nErr = [checked.errors.name, ...checked.errors.adj, ...checked.errors.items].filter(Boolean).length;
  const duesNow = duesDeltaCents(basis, targetBp);
  const setA = (k: number, p: Partial<DraftAdj>) => setAdj(a => a.map((x, i) => (i === k ? { ...x, ...p } : x)));
  const setI = (k: number, p: Partial<DraftItem>) => setItems(a => a.map((x, i) => (i === k ? { ...x, ...p } : x)));
  const show = (m: string | null) => (tried ? m : null);
  const inv = (m: string | null, id: string) => (show(m) ? { 'aria-invalid': true as const, 'aria-describedby': id } : {});

  async function save(e: FormEvent) {
    e.preventDefault(); setErr(''); setTried(true);
    if (nErr) return;
    setBusy(true);
    try { await saveScenario({ id: initial.id, name: name.trim(), adjustments: checked.adjustments, items: checked.items, horizon, updatedAt: new Date().toISOString() }); onSaved(initial.id); }
    catch (x) { setErr(`Não foi possível salvar: ${(x as Error).message}`); setBusy(false); }
  }

  const opt = (list: [string, string][]) => list.map(([c, n]) => <option key={c} value={c}>{c.split('.').length > 4 ? '\u2003' : ''}{n} · {c}</option>);
  return (
    <Card icon={FlaskConical} title={initial.updatedAt ? `Editar “${initial.name}”` : 'Novo cenário'} note={`Ajustes valem de ${monthShort(first)} em diante, sobre a base de cada categoria. Valores em R$ são por mês (use sinal de menos para reduzir) e, numa categoria com várias contas, são repartidos na proporção de cada uma.`} actions={<button type="button" className={btnGhost} onClick={onClose}><X aria-hidden className="size-4" />Cancelar</button>}>
      <form noValidate onSubmit={e => void save(e)} className="space-y-5" aria-label="Editor de cenário">
        <div className="max-w-sm">
          <label className="block text-sm font-medium">Nome<input autoFocus className={`${field} mt-1 block w-full`} value={name} onChange={e => setName(e.target.value)} placeholder="Ex.: Alimentação −10%" maxLength={80} {...inv(checked.errors.name, 'err-nome')} /></label>
          <RowError id="err-nome" msg={show(checked.errors.name)} />
        </div>

        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold">Ajustes por categoria</legend>
          {!adj.length && <p className="text-sm text-muted">Nenhum ajuste: o cenário segue a base.</p>}
          {adj.map((a, k) => {
            const e = checked.errors.adj[k], id = `err-aj-${k}`;
            return (
              <div key={k} className={`grid gap-3 rounded-xl bg-canvas p-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] lg:grid-cols-[minmax(0,1fr)_auto_auto_auto_auto_auto] lg:items-end ${show(e) ? 'ring-1 ring-bad/40' : ''}`}>
                <label className="min-w-0 text-xs font-medium">Categoria<select className={`${field} mt-1 block w-full`} value={a.code} disabled={a.duesTargetBp !== undefined} onChange={ev => setA(k, { code: ev.target.value })} {...inv(!a.code ? e : null, id)}>
                  <option value="">Escolha…</option><optgroup label="Receitas">{opt(options.receita)}</optgroup><optgroup label="Despesas">{opt(options.despesa)}</optgroup></select></label>
                {a.duesTargetBp !== undefined ? (
                  <p className="text-sm sm:col-span-2 lg:col-span-4 lg:self-center">Mensalidades a {num(a.duesTargetBp / 100)}% de adimplência: <strong className="tabular-nums">{signed(duesDeltaCents(basis, a.duesTargetBp))}/mês</strong> hoje, recalculado com a planilha de Mensalidades sempre que o cenário é aberto.</p>
                ) : <>
                  <label className="text-xs font-medium">Tipo<select className={`${field} mt-1 block w-full`} value={a.mode} onChange={ev => setA(k, { mode: ev.target.value as DraftAdj['mode'], value: '' })}><option value="pct">%</option><option value="cents">R$ por mês</option></select></label>
                  <label className="text-xs font-medium">{a.mode === 'pct' ? 'Variação (%)' : 'Valor (R$/mês)'}<input inputMode="decimal" className={`${field} mt-1 block w-full sm:w-32 text-right tabular-nums`} value={a.value} placeholder={a.mode === 'pct' ? '-10' : '-500,00'} onChange={ev => setA(k, { value: ev.target.value })} {...inv(a.code ? e : null, id)} /></label>
                  <label className="text-xs font-medium">Início (opcional)<input type="month" min={first} max={last} className={`${field} mt-1 block w-full`} value={a.startMonth} onChange={ev => setA(k, { startMonth: ev.target.value })} /></label>
                  <label className="text-xs font-medium">Fim (opcional)<input type="month" min={first} max={last} className={`${field} mt-1 block w-full`} value={a.endMonth} onChange={ev => setA(k, { endMonth: ev.target.value })} /></label>
                </>}
                <button type="button" className={`${btnGhost} self-end`} onClick={() => setAdj(x => x.filter((_, i) => i !== k))} aria-label={`Remover ajuste ${k + 1}`}><Trash2 aria-hidden className="size-4" />Remover</button>
                <RowError id={id} msg={show(e)} />
              </div>
            );
          })}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btnGhost} onClick={() => setAdj(a => [...a, { code: '', mode: 'pct', value: '', startMonth: '', endMonth: '' }])}><Plus aria-hidden className="size-4" />Adicionar ajuste</button>
            {duesNow > 0 && !adj.some(a => a.duesTargetBp !== undefined) && <button type="button" className={btnGhost} onClick={() => setAdj(a => [...a, { code: '1.1.1.01.0001', mode: 'cents', value: '', startMonth: '', endMonth: '', duesTargetBp: targetBp }])}><Plus aria-hidden className="size-4" />Mensalidades a {num(targetBp / 100)}% de adimplência</button>}
          </div>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold">Itens pontuais</legend>
          {items.map((i, k) => {
            const e = checked.errors.items[k], id = `err-it-${k}`;
            return (
              <div key={k} className={`grid gap-3 rounded-xl bg-canvas p-3 sm:grid-cols-[auto_auto_auto_minmax(0,1fr)_auto] sm:items-end ${show(e) ? 'ring-1 ring-bad/40' : ''}`}>
                <label className="text-xs font-medium">Mês<input type="month" min={first} max={last} className={`${field} mt-1 block w-full`} value={i.month} onChange={ev => setI(k, { month: ev.target.value })} /></label>
                <label className="text-xs font-medium">Tipo<select className={`${field} mt-1 block w-full`} value={i.kind} onChange={ev => setI(k, { kind: ev.target.value as DraftItem['kind'] })}><option value="despesa">Saída</option><option value="receita">Entrada</option></select></label>
                <label className="text-xs font-medium">Valor (R$)<input inputMode="decimal" className={`${field} mt-1 block w-full sm:w-32 text-right tabular-nums`} value={i.value} placeholder="15.000,00" onChange={ev => setI(k, { value: ev.target.value })} {...inv(e, id)} /></label>
                <label className="min-w-0 text-xs font-medium">Descrição<input className={`${field} mt-1 block w-full`} value={i.description} placeholder="Ex.: reforma do telhado" maxLength={80} onChange={ev => setI(k, { description: ev.target.value })} /></label>
                <button type="button" className={`${btnGhost} self-end`} onClick={() => setItems(x => x.filter((_, n) => n !== k))} aria-label={`Remover item ${k + 1}`}><Trash2 aria-hidden className="size-4" />Remover</button>
                <RowError id={id} msg={show(e)} />
              </div>
            );
          })}
          <button type="button" className={btnGhost} onClick={() => setItems(a => [...a, { month: first, kind: 'despesa', value: '', description: '' }])}><Plus aria-hidden className="size-4" />Adicionar item pontual</button>
        </fieldset>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/25 bg-accent-soft px-4 py-3 text-sm" role="status" aria-live="polite">
          <p>Prévia{nErr ? ' (só as linhas válidas)' : ''}: em {monthShort(z.month)}, <Brl c={z.balanceCents} className="font-semibold" /> <span className={`font-semibold tabular-nums ${delta.endCents < 0 ? 'text-bad' : 'text-accent-strong'}`}>({signed(delta.endCents)} vs base)</span>, {reserveText(z.reserveMonths)}, {STATUS_WORD[shown(z)]}.{cappedText(preview)}</p>
          <button className={btnPrimary} disabled={busy}>{busy ? 'Salvando…' : 'Salvar cenário'}</button>
        </div>
        {tried && nErr > 0 && <p role="alert" className="text-sm font-medium text-bad">{nErr === 1 ? 'Corrija o campo marcado para salvar.' : `Corrija os ${nErr} campos marcados para salvar.`}</p>}
        {err && <p role="alert" className="text-sm text-bad">{err}</p>}
      </form>
    </Card>
  );
}
