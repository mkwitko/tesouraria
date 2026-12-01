import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Activity, CalendarClock, Download, Hourglass, LineChart as LineIcon, ShieldAlert, Target, TrendingDown, UserMinus, UserPlus, Users } from 'lucide-react';
import { addMonths, monthLong, monthShort, num, tickBRL } from '../components/format';
import { Money } from '../components/Money';
import { Alert, BRLTooltip, CHART, Card, EmptyState, Kpis, SortHead, Table, Tag, btnGhost, btnPrimary, field, sortBy, type Sort } from '../components/ui';
import { logExport, saveDuesTargetBp } from '../data/repo';
import { monthHealth } from '../domain/health';
import { BUCKET_LABEL, aging, agingCsv, duesBasis, movement, risk, withDuesScenario, type Bucket, type MemberIndex, type MovementEvent, type OverviewPoint } from '../domain/memberAnalytics';
import { DEFAULT_SCENARIOS, goalStatus, project } from '../domain/projection';
import type { ForecastItem, HealthSettings, MonthSummary } from '../domain/types';

/** Abas de análise da página Sócios (admin). Nada daqui vai para apresentação. */

const pct = (bp: number) => `${num(bp / 100)}%`;
const count = (v: number) => (Number.isFinite(v) ? <span className="font-medium tabular-nums">{num(v, 0)}</span> : '—');
const tick = { fontSize: 12, fill: CHART.tick };
const legendText = (v: string) => <span style={{ color: CHART.tick }}>{v}</span>;
const sinceFirst = (ov: OverviewPoint[]) => ov.slice(Math.max(0, ov.findIndex(p => (p.payers ?? 0) > 0 || p.expectedCents > 0)));
/** Plural real: 1 sócio, 2 sócios. */
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const gapLabel = (missing: Set<string>) => (m: string) => `${monthLong(m)}${missing.has(m) ? ' · não importado' : ''}`;
const memberLink = (slug: string, name: string) => <Link className="font-medium text-accent underline" to={`/socios/${slug}`}>{name}</Link>;
const noDuesNote = (n: number) => n > 0 && <p className="mt-3 text-xs text-muted">{n === 1 ? '1 sócio só com recibos, sem dados na planilha de Mensalidades, não entra' : `${n} sócios só com recibos, sem dados na planilha de Mensalidades, não entram`} nesta lista.</p>;
const futureNote = (n: number, ref: string | null) => n > 0 && ref && <p className="mt-3 text-xs text-muted">{plural(n, 'item', 'itens')} da planilha do mês em andamento ou depois de {monthShort(ref)} (parcelas futuras, mês não importado) não {n === 1 ? 'conta' : 'contam'} como atraso.</p>;

export function OverviewTab({ ov, totalOpen, withOpen }: { ov: OverviewPoint[]; totalOpen: number; withOpen: number }) {
  const series = sinceFirst(ov), last = series.at(-1);
  const lastCharged = [...series].reverse().find(p => p.rateBp !== null);
  if (!last) return null;
  const missing = new Set(series.filter(p => !p.imported).map(p => p.month));
  const chart = series.map(p => ({ month: p.month, Pagantes: p.payers ?? undefined, Ativos: p.active ?? undefined, 'Em aberto': p.openCents ?? undefined, Adimplência: p.rateBp ?? undefined }));
  const gapNote = missing.size ? ` ${plural(missing.size, 'mês não importado aparece', 'meses não importados aparecem')} como lacuna.` : '';
  return (
    <div className="space-y-5">
      <Kpis items={[
        { label: 'Sócios ativos', icon: Users, value: last.active ?? '—', hint: `Recibo nos meses importados dos 12 até ${monthShort(last.month)} ou mensalidade cobrada no mês` },
        { label: `Pagantes em ${monthShort(last.month)}`, icon: Activity, value: last.payers ?? '—', hint: 'Com ao menos um recibo no mês' },
        { label: lastCharged ? `Adimplência em ${monthShort(lastCharged.month)}` : 'Adimplência', icon: Target, value: lastCharged ? pct(lastCharged.rateBp!) : '—', hint: lastCharged ? 'Pago ÷ previsto no mês (mês em andamento não conta)' : 'Sem planilha de Mensalidades' },
        { label: 'Inadimplência', icon: CalendarClock, value: <span className={totalOpen > 0 ? 'text-bad' : ''}><Money cents={totalOpen} /></span>, hint: `${plural(withOpen, 'sócio', 'sócios')} com pendência até ${monthShort(last.month)}` },
        { label: 'Ticket médio', icon: Hourglass, value: last.ticketCents === null ? '—' : <Money cents={last.ticketCents} />, hint: `Recibos ÷ pagantes em ${monthShort(last.month)}` },
      ]} />
      <div className="grid gap-5 xl:grid-cols-2">
        <Card icon={Users} title="Pagantes e ativos" note={`Por mês, ${monthShort(series[0].month)} a ${monthShort(last.month)}. O mês mais recente em verde.${gapNote}`}>
          <div role="img" aria-label={`Gráfico de pagantes por mês e linha de sócios ativos; ${monthShort(last.month)}: ${last.payers} pagantes de ${last.active} ativos`} className="h-64 w-full">
            <ResponsiveContainer>
              <ComposedChart data={chart} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={CHART.grid} />
                <XAxis dataKey="month" tickFormatter={monthShort} tick={tick} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={16} />
                <YAxis allowDecimals={false} tick={tick} axisLine={false} tickLine={false} width={36} />
                <Tooltip content={<BRLTooltip labelFmt={gapLabel(missing)} fmt={count} />} cursor={{ fill: CHART.cursor }} />
                <Legend iconType="plainline" formatter={legendText} />
                <Bar dataKey="Pagantes" fill={CHART.pale} radius={[6, 6, 0, 0]} isAnimationActive={false}>{chart.map((p, i) => <Cell key={p.month} fill={i === chart.length - 1 ? CHART.accent : CHART.pale} />)}</Bar>
                <Line dataKey="Ativos" stroke={CHART.ink} strokeWidth={2} dot={false} isAnimationActive={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card icon={Target} title="Adimplência e inadimplência" note="Barras: em aberto no mês. Linha: pago ÷ previsto. Só meses da planilha de Mensalidades; o mês em andamento não entra na linha.">
          {lastCharged ? (
            <div role="img" aria-label={`Gráfico de valor em aberto e adimplência por mês; ${monthShort(lastCharged.month)}: ${pct(lastCharged.rateBp!)}`} className="h-64 w-full">
              <ResponsiveContainer>
                <ComposedChart data={chart} margin={{ top: 16, right: 0, left: 0, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke={CHART.grid} />
                  <XAxis dataKey="month" tickFormatter={monthShort} tick={tick} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={16} />
                  <YAxis yAxisId="c" tickFormatter={tickBRL} tick={tick} axisLine={false} tickLine={false} width={84} />
                  <YAxis yAxisId="p" orientation="right" domain={[0, 10000]} ticks={[0, 2500, 5000, 7500, 10000]} tickFormatter={v => `${v / 100}%`} tick={tick} axisLine={false} tickLine={false} width={44} />
                  <Tooltip content={<BRLTooltip labelFmt={gapLabel(missing)} fmt={(v, n) => (n === 'Adimplência' ? (Number.isFinite(v) ? <span className="font-medium tabular-nums">{pct(v)}</span> : '—') : undefined)} />} cursor={{ fill: CHART.cursor }} />
                  <Legend iconType="plainline" formatter={legendText} />
                  <Bar yAxisId="c" dataKey="Em aberto" fill={CHART.badPale} radius={[6, 6, 0, 0]} isAnimationActive={false} />
                  <Line yAxisId="p" dataKey="Adimplência" stroke={CHART.accent} strokeWidth={2.5} dot={false} connectNulls isAnimationActive={false} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          ) : <EmptyState compact icon={Target} title="Sem planilha de Mensalidades">Importe a planilha em Importar para ver previsto, pago e em aberto.</EmptyState>}
        </Card>
      </div>
    </div>
  );
}

const BUCKET_TONE: Record<Bucket, 'warn' | 'bad'> = { '1': 'warn', '2-3': 'warn', '4-6': 'bad', '7+': 'bad' };

export function AgingTab({ ix, lastMonth, noDues }: { ix: MemberIndex; lastMonth: string; noDues: number }) {
  const { rows, buckets } = useMemo(() => aging(ix), [ix]);
  const closed = ix.ref && ix.ref >= ix.now ? addMonths(ix.now, -1) : ix.ref;
  const [only, setOnly] = useState<Bucket | null>(null);
  const [sort, setSort] = useState<Sort<'name' | 'since' | 'months' | 'open' | 'last'>>(null);
  const [msg, setMsg] = useState<{ tone: 'info' | 'bad'; text: string } | null>(null), [busy, setBusy] = useState(false);
  const shown = sortBy(rows.filter(r => !only || r.bucket === only), sort, { name: r => r.name, since: r => r.since, months: r => r.openMonths, open: r => r.openCents, last: r => r.lastPaid });
  const head = (k: NonNullable<typeof sort>['key'], label: string) => <SortHead k={k} label={label} sort={sort} set={setSort} />;

  async function exportCsv() {
    setBusy(true); setMsg(null);
    try {
      await logExport('inadimplencia-csv', shown.length); // registro antes do download: sem registro, não há arquivo
      const url = URL.createObjectURL(new Blob([agingCsv(shown)], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url; a.download = `inadimplencia-${lastMonth}${only ? `-${only}` : ''}.csv`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 0);
      setMsg({ tone: 'info', text: `CSV com ${plural(shown.length, 'sócio', 'sócios')} exportado. A exportação ficou registrada com o seu e-mail e a hora.` });
    } catch (e) { setMsg({ tone: 'bad', text: `Não foi possível exportar: ${(e as Error).message}. Nada foi baixado.` }); } finally { setBusy(false); }
  }

  if (!ix.dues.size) return <Card><EmptyState icon={CalendarClock} title="Sem planilha de Mensalidades" action={<Link to="/importar" className={btnPrimary}>Importar planilha</Link>}>A inadimplência vem do previsto, pago e em aberto da planilha de Mensalidades.</EmptyState></Card>;
  return (
    <div className="space-y-5">
      <Card icon={Hourglass} title="Em atraso desde" note={`Faixa pelo mês em aberto mais antigo, contado até ${closed ? monthShort(closed) : '—'} (último mês fechado; o mês em andamento não conta). Toque numa faixa para filtrar a lista.`}>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" role="group" aria-label="Filtrar por faixa">
          {buckets.map(b => {
            const on = only === b.bucket;
            return (
              <button key={b.bucket} type="button" aria-pressed={on} onClick={() => setOnly(on ? null : b.bucket)}
                className={`flex min-w-0 flex-col items-start gap-1 rounded-xl border p-3.5 text-left transition-colors sm:p-4 ${on ? 'border-accent bg-accent-soft' : 'border-transparent bg-canvas hover:border-line-strong'}`}>
                <span className="flex w-full flex-wrap items-center justify-between gap-x-2 gap-y-1 text-sm font-medium"><span className="whitespace-nowrap">{BUCKET_LABEL[b.bucket]}</span><Tag tone={BUCKET_TONE[b.bucket]} dot>{plural(b.count, 'sócio', 'sócios')}</Tag></span>
                <span className={`text-[clamp(1.125rem,5vw,1.5rem)] font-semibold tracking-tight ${b.cents > 0 ? 'text-bad' : ''}`}><Money cents={b.cents} /></span>
              </button>
            );
          })}
        </div>
      </Card>
      <Card icon={CalendarClock} title={only ? `Devedores · ${BUCKET_LABEL[only]}` : 'Devedores'} note="Lista nominal de acesso restrito. Em atraso desde: o mês em aberto mais antigo. Último pagamento: o mês mais recente com recibo ou mensalidade paga."
        actions={<button className={btnGhost} disabled={busy || !shown.length} onClick={() => void exportCsv()}><Download aria-hidden className="size-4" />{busy ? 'Registrando…' : 'Exportar CSV'}</button>}>
        {msg && <div className="mb-3"><Alert tone={msg.tone}>{msg.text}</Alert></div>}
        {shown.length === 0 ? <EmptyState compact icon={CalendarClock} title="Ninguém nesta faixa" /> : (
          <>
          <ul className="divide-y divide-line rounded-xl border border-line sm:hidden" aria-label="Devedores, lista compacta">
            {shown.map(r => (
              <li key={r.slug} className="flex items-center gap-3 px-3.5 py-3">
                <div className="min-w-0 flex-1">
                  {memberLink(r.slug, r.name)}
                  <p className="mt-0.5 text-xs text-muted">Desde {monthShort(r.since)} · {plural(r.openMonths, 'mês em aberto', 'meses em aberto')} · pagou {r.lastPaid ? monthShort(r.lastPaid) : 'nunca'}</p>
                </div>
                <span className="text-right"><span className="block font-medium text-bad"><Money cents={r.openCents} /></span><Tag tone={BUCKET_TONE[r.bucket]} dot>{BUCKET_LABEL[r.bucket]}</Tag></span>
              </li>
            ))}
          </ul>
          <div className="max-sm:hidden">
          <Table caption="Devedores por faixa de atraso" head={[head('name', 'Nome'), 'Faixa', head('since', 'Em atraso desde'), head('months', 'Meses em aberto'), head('last', 'Último pagamento'), <span key="o" className="block text-right">{head('open', 'Em aberto')}</span>]}>
            {shown.map(r => (
              <tr key={r.slug}>
                <td>{memberLink(r.slug, r.name)}</td>
                <td><Tag tone={BUCKET_TONE[r.bucket]} dot>{BUCKET_LABEL[r.bucket]}</Tag></td>
                <td>{monthShort(r.since)}</td>
                <td className="tabular-nums">{r.openMonths}</td>
                <td>{r.lastPaid ? monthShort(r.lastPaid) : 'nenhum'}</td>
                <td className="text-right font-medium text-bad"><Money cents={r.openCents} /></td>
              </tr>
            ))}
          </Table>
          </div>
          </>
        )}
        <p className="mt-3 text-xs text-muted">Cada exportação grava quem exportou, quando e quantas linhas. O arquivo sai com nomes: guarde-o com o mesmo cuidado.</p>
        {noDuesNote(noDues)}
        {futureNote(ix.futureItems, ix.ref)}
      </Card>
    </div>
  );
}

export function MovementTab({ ix }: { ix: MemberIndex }) {
  const m = useMemo(() => movement(ix), [ix]);
  const series = m.series.slice(-24), last = series.at(-1);
  if (!last) return null;
  const from12 = addMonths(last.month, -11);
  const ev = m.events.filter(e => e.month >= from12);
  const stopped = ev.filter(e => e.kind === 'parou'), joined = ev.filter(e => e.kind !== 'parou');
  const n = (k: MovementEvent['kind']) => ev.filter(e => e.kind === k).length;
  const missing = new Set(series.filter(p => !p.imported).map(p => p.month));
  const chart = series.map(p => ({ month: p.month, Novos: p.newCount, Reativados: p.reactivated, Pararam: p.stopped }));
  const top = Math.max(1, ...chart.map(p => Math.max(p.Novos, p.Reativados, p.Pararam))) + 1;
  const backNow = new Set(stopped.filter(e => e.back).map(e => e.slug)).size;
  return (
    <div className="space-y-5">
      <Kpis items={[
        { label: 'Novos em 12 meses', icon: UserPlus, value: n('novo'), hint: 'Primeiro recibo no período' },
        { label: 'Reativados em 12 meses', icon: Activity, value: n('reativado'), hint: 'Voltaram depois de 3+ meses sem recibo' },
        { label: 'Pararam em 12 meses', icon: UserMinus, value: n('parou'), hint: `Completaram 3 meses sem recibo; ${plural(backNow, 'sócio voltou', 'sócios voltaram')} depois` },
      ]} />
      <Card icon={LineIcon} title="Entradas e saídas por mês" note={`Pelos recibos, ${monthShort(series[0].month)} a ${monthShort(last.month)}. Só há evento quando os 3 meses da janela foram importados${missing.size ? `; ${plural(missing.size, 'mês não importado', 'meses não importados')} no período` : ''}.`}>
        <div role="img" aria-label={`Gráfico de novos, reativados e que pararam por mês; em 12 meses: ${n('novo')} novos, ${n('reativado')} reativados, ${n('parou')} pararam`} className="h-56 w-full">
          <ResponsiveContainer>
            <BarChart data={chart} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={CHART.grid} />
              <XAxis dataKey="month" tickFormatter={monthShort} tick={tick} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={16} />
              <YAxis allowDecimals={false} domain={[0, top]} tick={tick} axisLine={false} tickLine={false} width={32} />
              <Tooltip content={<BRLTooltip labelFmt={gapLabel(missing)} fmt={count} />} cursor={{ fill: CHART.cursor }} />
              <Legend iconType="circle" formatter={legendText} />
              <Bar dataKey="Novos" fill={CHART.accent} radius={[4, 4, 0, 0]} maxBarSize={14} isAnimationActive={false} />
              <Bar dataKey="Reativados" fill={CHART.ink} radius={[4, 4, 0, 0]} maxBarSize={14} isAnimationActive={false} />
              <Bar dataKey="Pararam" fill={CHART.red} radius={[4, 4, 0, 0]} maxBarSize={14} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>
      <div className="grid gap-5 xl:grid-cols-2">
        <Card icon={UserMinus} title={`Pararam em 12 meses (${stopped.length})`} note={`${monthShort(from12)} a ${monthShort(last.month)}: mês em que completaram 3 meses sem recibo e se voltaram depois.`}>
          {stopped.length === 0 ? <EmptyState compact icon={UserMinus} title="Ninguém parou de pagar" /> : (
            <Table caption="Sócios que pararam de pagar em 12 meses" head={['Nome', 'Parou em', <span key="s" className="block text-right">Situação</span>]}>
              {stopped.map(e => <tr key={`${e.slug}-${e.month}`}><td>{memberLink(e.slug, e.name)}</td><td>{monthShort(e.month)}</td><td className="text-right">{e.back ? <Tag tone="ok" dot>voltou em {monthShort(e.back)}</Tag> : <Tag tone="bad" dot>ainda sem recibo</Tag>}</td></tr>)}
            </Table>
          )}
        </Card>
        <Card icon={UserPlus} title={`Novos e reativados em 12 meses (${joined.length})`} note={`${monthShort(from12)} a ${monthShort(last.month)}.`}>
          {joined.length === 0 ? <EmptyState compact icon={UserPlus} title="Nenhum novo ou reativado" /> : (
            <Table caption="Sócios novos e reativados em 12 meses" head={['Nome', 'Movimento', <span key="m" className="block text-right">Mês</span>]}>
              {joined.map(e => <tr key={`${e.slug}-${e.month}`}><td>{memberLink(e.slug, e.name)}</td><td><Tag tone={e.kind === 'novo' ? 'ok' : undefined} dot>{e.kind}</Tag></td><td className="text-right">{monthShort(e.month)}</td></tr>)}
            </Table>
          )}
        </Card>
      </div>
    </div>
  );
}

type Sc = { key: 'atual' | 'mais5' | 'meta'; label: string; bp: number; color: string };

export function DuesForecastTab({ ov, months, settings, items, targetBp, onSaved }: { ov: OverviewPoint[]; months: MonthSummary[]; settings: HealthSettings; items: ForecastItem[]; targetBp: number; onSaved: () => void }) {
  const basis = duesBasis(ov);
  const [val, setVal] = useState(String(targetBp / 100).replace('.', ',')), [err, setErr] = useState(''), [ok, setOk] = useState('');
  const view = useMemo(() => {
    if (!basis || !months.length) return null;
    const last = months[months.length - 1];
    const h = monthHealth(last, months, settings);
    const base = project(months, items, DEFAULT_SCENARIOS.find(s => s.name === 'base')!, 12);
    const scs: Sc[] = [
      { key: 'atual', label: 'Adimplência média 6 meses', bp: basis.rateBp, color: CHART.ink },
      { key: 'mais5', label: '+5 pontos', bp: Math.min(10000, basis.rateBp + 500), color: CHART.blue },
      { key: 'meta', label: 'Meta', bp: targetBp, color: CHART.accent },
    ];
    const runs = scs.map(s => ({ ...s, pts: withDuesScenario(base, basis.expectedCents, basis.rateBp, s.bp) }));
    return { last, start: last.balancete.totalAccountsCents, fixedAvg: h.fixedAvgCents, goal: settings.reserveMonths * h.fixedAvgCents, runs };
  }, [basis, months, settings, items, targetBp]);

  async function save(e: FormEvent) {
    e.preventDefault(); setErr(''); setOk('');
    const n = Number(val.replace(',', '.'));
    if (!Number.isFinite(n) || n < 0 || n > 100) { setErr('Informe um percentual entre 0 e 100.'); return; }
    try { await saveDuesTargetBp(Math.round(n * 100)); setOk('Meta salva; a Projeção passa a usá-la.'); onSaved(); } catch (x) { setErr((x as Error).message); }
  }

  if (!basis || !view) return <Card><EmptyState icon={LineIcon} title="Sem planilha de Mensalidades" action={<Link to="/importar" className={btnPrimary}>Importar planilha</Link>}>A projeção usa o previsto e a adimplência dos últimos 6 meses da planilha de Mensalidades.</EmptyState></Card>;
  const { runs, start, goal, fixedAvg, last } = view;
  const atual = runs[0], H = atual.pts.length;
  // eixo recortado na faixa dos cenários: a diferença entre eles é pequena perto do saldo; a meta só aparece se cair na faixa
  const vals = [start, ...runs.flatMap(r => r.pts.map(p => p.saldoCents))], step = 500_000, lo = Math.floor(Math.min(...vals) / step) * step, hi = Math.ceil(Math.max(...vals) / step) * step; // R$ 5 mil
  const showGoal = fixedAvg > 0 && goal >= lo && goal <= hi;
  const chart = atual.pts.map((p, k) => ({ month: p.month, ...Object.fromEntries(runs.map(r => [`${r.label} (${pct(r.bp)})`, r.pts[k].saldoCents])) }));
  const per = (bp: number) => Math.round((basis.expectedCents * bp) / 10000);
  return (
    <div className="space-y-5">
      <Card icon={LineIcon} title="Mensalidades nos próximos 12 meses" note={`Previsto de ${monthShort(basis.month)} (${tickBRL(basis.expectedCents)} por mês) × adimplência. Adimplência atual = média ponderada dos últimos 6 meses cobrados.`}
        actions={<form onSubmit={e => void save(e)} className="flex flex-wrap items-end gap-2">
          <label className="text-xs font-medium">Meta de adimplência<span className="relative mt-1 block"><input inputMode="decimal" aria-describedby="meta-help" className={`${field} w-28 pr-8 text-right tabular-nums`} value={val} onChange={e => setVal(e.target.value)} /><span aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted">%</span></span></label>
          <button className={btnPrimary}>Salvar meta</button>
        </form>}>
        <p id="meta-help" className="sr-only">Percentual de 0 a 100; a meta também aparece como cenário na Projeção.</p>
        {err && <div className="mb-3"><Alert tone="bad">{err}</Alert></div>}
        {ok && <div className="mb-3"><Alert>{ok}</Alert></div>}
        <Table caption="Cenários de mensalidades" head={['Cenário', 'Adimplência', 'Por mês', `Em ${H} meses`, 'Diferença', `Saldo em ${monthShort(atual.pts[H - 1].month)}`, 'Meta de reserva']}>
          {runs.map(r => {
            const st = goalStatus(start, r.pts, fixedAvg, settings.reserveMonths), d = (per(r.bp) - per(atual.bp)) * H;
            return (
              <tr key={r.key}>
                <td><span className="inline-flex items-center gap-2 font-medium"><span aria-hidden className="h-0.5 w-4 rounded-full" style={{ background: r.color }} />{r.label}</span></td>
                <td className="tabular-nums">{pct(r.bp)}</td>
                <td><Money cents={per(r.bp)} /></td>
                <td><Money cents={per(r.bp) * H} /></td>
                <td className={d > 0 ? 'text-ok' : d < 0 ? 'text-bad' : 'text-muted'}>{d === 0 ? '—' : <>{d > 0 ? '+' : '−'}<Money cents={Math.abs(d)} /></>}</td>
                <td className="font-medium"><Money cents={r.pts[H - 1].saldoCents} /></td>
                <td>{st.kind === 'na' ? <span className="text-muted">sem meta</span> : st.kind === 'met' ? <Tag tone="ok" dot>já atingida</Tag> : st.kind === 'hit' ? <Tag tone="ok" dot>em {monthShort(st.month)}</Tag> : <Tag tone="warn" dot>não atinge</Tag>}</td>
              </tr>
            );
          })}
        </Table>
      </Card>
      <Card icon={Target} title="Efeito no saldo projetado" note={<>Projeção base da página <Link className="font-medium text-accent underline" to="/projecao">Projeção</Link>, partindo de {monthLong(last.month)}, com só a diferença de mensalidades de cada cenário. Eixo recortado na faixa dos cenários{showGoal ? '; a linha tracejada é a meta de reserva' : ''}.</>}>
        <div role="img" aria-label={`Gráfico do saldo projetado por cenário de adimplência; ${runs.map(r => `${r.label} ${pct(r.bp)}: ${tickBRL(r.pts[H - 1].saldoCents)}`).join('; ')}`} className="h-72 w-full">
          <ResponsiveContainer>
            <LineChart data={chart} margin={{ top: 16, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={CHART.grid} />
              <XAxis dataKey="month" tickFormatter={monthShort} tick={tick} axisLine={false} tickLine={false} interval="preserveStartEnd" />
              <YAxis tickFormatter={tickBRL} tick={tick} axisLine={false} tickLine={false} width={96} domain={[lo, hi]} ticks={Array.from({ length: (hi - lo) / step + 1 }, (_, k) => lo + k * step).filter((_, k, a) => a.length <= 7 || k % Math.ceil(a.length / 6) === 0)} />
              <Tooltip content={<BRLTooltip labelFmt={monthLong} />} />
              <Legend iconType="plainline" formatter={legendText} />
              {showGoal && <ReferenceLine y={goal} stroke={CHART.ink} strokeDasharray="6 4" label={{ value: 'Meta de reserva', position: 'insideTopLeft', fontSize: 12, fontWeight: 600, fill: CHART.ink }} />}
              {runs.map(r => <Line key={r.key} dataKey={`${r.label} (${pct(r.bp)})`} stroke={r.color} strokeWidth={r.key === 'meta' ? 3 : 1.75} dot={false} isAnimationActive={false} />)}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Card>
    </div>
  );
}

export function RiskTab({ ix, noDues }: { ix: MemberIndex; noDues: number }) {
  const { rows, complete } = useMemo(() => risk(ix), [ix]);
  const [sort, setSort] = useState<Sort<'name' | 'months' | 'open' | 'trend' | 'last'>>({ key: 'open', dir: 'desc' });
  const shown = sortBy(rows, sort, { name: r => r.name, months: r => r.openMonths, open: r => r.openCents, trend: r => r.trendPct, last: r => r.lastPaid });
  const head = (k: NonNullable<typeof sort>['key'], label: string) => <SortHead k={k} label={label} sort={sort} set={setSort} />;
  const last = ix.ref;
  if (!ix.dues.size) return <Card><EmptyState icon={ShieldAlert} title="Sem planilha de Mensalidades">O risco cruza meses em aberto da planilha de Mensalidades com a tendência dos recibos.</EmptyState></Card>;
  if (!complete) return <Card><EmptyState icon={ShieldAlert} title="Faltam meses importados">O risco compara os recibos dos últimos 3 meses com os 3 anteriores; importe os 6 meses até {last ? monthShort(last) : 'o último mês'} para calcular.</EmptyState></Card>;
  return (
    <Card icon={ShieldAlert} title="Sócios em risco" note={`2 ou mais meses em aberto e recibos dos últimos 3 meses${last ? ` (até ${monthShort(last)})` : ''} abaixo dos 3 anteriores. Lista para acompanhamento pessoal da tesouraria; o painel não envia mensagens.`}>
      <p className="mb-4 max-w-[75ch] text-sm text-muted">Quem não paga nada há 6 meses ou mais não tem queda a medir e não aparece aqui: veja <Link className="font-medium text-accent underline" to="/socios?aba=inadimplencia">Inadimplência (7+ meses)</Link>.</p>
      {shown.length === 0 ? <EmptyState compact icon={TrendingDown} title="Nenhum sócio em risco">Ninguém com 2+ meses em aberto está com recibos em queda.</EmptyState> : (
        <>
        <ul className="divide-y divide-line rounded-xl border border-line sm:hidden" aria-label="Sócios em risco, lista compacta">
          {shown.map(r => (
            <li key={r.slug} className="flex items-center gap-3 px-3.5 py-3">
              <div className="min-w-0 flex-1">
                {memberLink(r.slug, r.name)}
                <p className="mt-0.5 text-xs text-muted">{plural(r.openMonths, 'mês em aberto', 'meses em aberto')} · recibos <Money cents={r.previousCents} /> → <Money cents={r.recentCents} /></p>
              </div>
              <span className="text-right"><span className="block font-medium text-bad"><Money cents={r.openCents} /></span><Tag tone="bad"><TrendingDown aria-hidden className="size-3.5" />{r.trendPct === null ? 'queda' : `${num(r.trendPct, 0).replace('-', '−')}%`}</Tag></span>
            </li>
          ))}
        </ul>
        <div className="max-sm:hidden">
        <Table caption="Sócios em risco, ordenáveis" head={[head('name', 'Nome'), head('months', 'Meses em aberto'), head('open', 'Em aberto'), 'Recibos últimos 3 meses', 'Recibos 3 meses anteriores', head('trend', 'Tendência'), head('last', 'Último pagamento')]}>
          {shown.map(r => (
            <tr key={r.slug}>
              <td>{memberLink(r.slug, r.name)}</td>
              <td className="tabular-nums">{r.openMonths}</td>
              <td className="font-medium text-bad"><Money cents={r.openCents} /></td>
              <td><Money cents={r.recentCents} /></td>
              <td><Money cents={r.previousCents} /></td>
              <td><Tag tone="bad"><TrendingDown aria-hidden className="size-3.5" />{r.trendPct === null ? 'queda' : `${num(r.trendPct, 0).replace('-', '−')}%`}</Tag></td>
              <td>{r.lastPaid ? monthShort(r.lastPaid) : 'nenhum'}</td>
            </tr>
          ))}
        </Table>
        </div>
        </>
      )}
      {noDuesNote(noDues)}
    </Card>
  );
}
