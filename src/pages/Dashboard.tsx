import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Cell, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowRight, HeartPulse, Landmark, ReceiptText, Scale, Search, TrendingDown, TrendingUp, Wallet, BarChart3, Users } from 'lucide-react';
import { dateBR, monthLong, monthShort, num, tickBRL } from '../components/format';
import { Money } from '../components/Money';
import { Alert, CHART, Card, CardLink, Empty, IconTile, Loading, MethodBreakdown, PageHeader, PreliminaryBadge, StatusBadge, Table, Tag, field, pill } from '../components/ui';
import { getHealthSettings, listCashboxes, listDuesMonthly, listExpenses, listMonths, listReceipts } from '../data/repo';
import { useAsync } from '../data/useAsync';
import { cashboxBalances } from '../domain/cashboxes';
import { duesRate } from '../domain/dues';
import { monthHealth } from '../domain/health';
import type { Cashbox } from '../domain/types';

const RANGES = [12, 24, 36];
const RECENT = 8;
type FlowPoint = { month: string; Receitas: number; Despesas: number; Resultado: number };

/** Meses de reserva desenhados como segmentos contra a meta. */
function ReserveMeter({ months, goal }: { months: number | null; goal: number }) {
  const n = Math.min(12, Math.max(Math.ceil(goal), Math.ceil(months ?? 0)));
  const below = months === null || months < goal;
  const text = months === null ? 'Sem despesa fixa registrada' : `${num(months)} ${months === 1 ? 'mês' : 'meses'} de reserva`;
  return (
    <div>
      <p className="flex items-baseline justify-between gap-2 text-sm"><span className="font-semibold">{text}</span><span className="text-muted">meta {num(goal)} meses</span></p>
      <div role="meter" aria-label="Meses de reserva em relação à meta" aria-valuemin={0} aria-valuemax={n} aria-valuenow={months ?? 0} aria-valuetext={`${text}; meta ${num(goal)} meses`} className="mt-2.5 flex gap-1.5">
        {Array.from({ length: n }, (_, i) => {
          const fill = months === null ? 0 : Math.max(0, Math.min(1, months - i));
          return (
            <span key={i} className={`relative h-3 flex-1 overflow-hidden rounded-full ${i < goal ? 'bg-line' : 'bg-canvas'}`}>
              <span className={`absolute inset-y-0 left-0 rounded-full ${below ? 'bg-warn' : 'bg-accent'}`} style={{ width: `${fill * 100}%` }} />
            </span>
          );
        })}
      </div>
      <p className="mt-1.5 text-xs text-muted">{below ? 'Abaixo da meta de reserva' : 'Meta de reserva atingida'} · cada segmento = 1 mês de despesa fixa</p>
    </div>
  );
}

/** Leitura fixa do mês selecionado (não cobre as barras). */
function FlowReadout({ p }: { p: FlowPoint }) {
  return (
    <div className="mb-4 flex flex-wrap items-baseline gap-x-6 gap-y-1 rounded-xl bg-night px-4 py-3 text-sm text-white" aria-live="polite">
      <p className="font-semibold">{monthLong(p.month)}</p>
      <p><span className="text-white/80">Receita própria </span><Money cents={p.Receitas} className="font-medium" /></p>
      <p><span className="text-white/80">Despesa própria </span><Money cents={p.Despesas} className="font-medium" /></p>
      <p className="font-semibold"><span className="text-white/80 font-normal">Resultado </span><Money cents={p.Resultado} /></p>
    </div>
  );
}

function FlowTip({ active, payload }: { active?: boolean; payload?: readonly { payload?: FlowPoint }[] }) {
  const p = active ? payload?.[0]?.payload : undefined;
  if (!p) return null;
  return (
    <div className="min-w-48 rounded-xl bg-night px-3.5 py-3 text-xs text-white shadow-pop">
      <p className="mb-2 font-semibold">{monthLong(p.month)}</p>
      <p className="flex justify-between gap-4"><span className="text-white/80">Receita própria</span><Money cents={p.Receitas} /></p>
      <p className="flex justify-between gap-4"><span className="text-white/80">Despesa própria</span><Money cents={p.Despesas} /></p>
      <p className="mt-1.5 flex justify-between gap-4 border-t border-white/15 pt-1.5 font-semibold"><span>Resultado</span><Money cents={p.Resultado} /></p>
    </div>
  );
}

function Movements({ month, boxes }: { month: string; boxes: Cashbox[] }) {
  const { data, error, loading } = useAsync(() => Promise.all([listReceipts({ month }), listExpenses(month)]), [month]);
  const [q, setQ] = useState(''), [kind, setKind] = useState('');
  const rows = useMemo(() => {
    if (!data) return [];
    const [rs, es] = data;
    return [
      ...rs.flatMap(r => r.items.map((i, k) => ({ key: `r-${r.number}-${k}`, date: r.date, kind: 'Receita', ref: r.number, category: i.category, box: i.cashboxId, cents: i.cents }))),
      ...es.map(e => ({ key: `d-${e.number}`, date: e.date, kind: 'Despesa', ref: e.number, category: e.category, box: e.cashboxId, cents: e.cents })),
    ].sort((a, b) => b.date.localeCompare(a.date) || b.ref.localeCompare(a.ref, 'pt-BR', { numeric: true }));
  }, [data]);
  const shown = rows.filter(r => (!kind || r.kind === kind) && (!q || `${r.category} ${r.ref}`.toLowerCase().includes(q.toLowerCase()))).slice(0, RECENT);
  const box = (id?: string) => boxes.find(b => b.id === id);
  return (
    <Card icon={ReceiptText} title="Movimentos recentes" note={`Últimos lançamentos de ${monthLong(month)}.`} actions={
      <>
        <label className="relative"><span className="sr-only">Buscar movimentos</span><Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><input className={`${field} min-h-10 w-full pl-9 sm:w-56`} placeholder="Categoria ou documento" value={q} onChange={e => setQ(e.target.value)} /></label>
        <label><span className="sr-only">Tipo de movimento</span><select className={`${field} min-h-10 w-auto`} value={kind} onChange={e => setKind(e.target.value)}><option value="">Todos</option><option value="Receita">Receitas</option><option value="Despesa">Despesas</option></select></label>
      </>
    }>
      <Loading loading={loading} error={error} />
      {data && shown.length > 0 && (
        <ul className="divide-y divide-line rounded-xl border border-line sm:hidden" aria-label={`Movimentos recentes de ${monthLong(month)}`}>
          {shown.map(r => (
            <li key={r.key} className="px-3 py-2.5 text-sm">
              <p className="flex justify-between gap-3"><span>{dateBR(r.date)}</span><span className={`inline-flex items-center gap-1 font-medium ${r.kind === 'Receita' ? 'text-ok' : 'text-ink'}`}>{r.kind === 'Receita' ? <TrendingUp aria-hidden className="size-4" /> : <TrendingDown aria-hidden className="size-4" />}{r.kind}</span></p>
              <p className="mt-0.5 flex justify-between gap-3"><span className="truncate text-muted">{r.ref} · {r.category || '—'}{box(r.box) ? ` · ${box(r.box)!.name}` : ''}</span><Money cents={r.cents} className="shrink-0 font-semibold" /></p>
            </li>
          ))}
        </ul>
      )}
      {data && (shown.length ? (
        <Table className="hidden sm:block" caption={`Movimentos recentes de ${monthLong(month)}`} head={['Data', 'Tipo', 'Documento', 'Categoria', 'Caixa', <span key="v" className="block text-right">Valor</span>]}>
          {shown.map(r => (
            <tr key={r.key}>
              <td className="whitespace-nowrap">{dateBR(r.date)}</td>
              <td><span className={`inline-flex items-center gap-1.5 font-medium ${r.kind === 'Receita' ? 'text-ok' : 'text-ink'}`}>{r.kind === 'Receita' ? <TrendingUp aria-hidden className="size-4" /> : <TrendingDown aria-hidden className="size-4" />}{r.kind}</span></td>
              <td className="text-muted">{r.ref}</td>
              <td><Tag>{r.category || '—'}</Tag></td>
              <td>{box(r.box) ? <Tag color={box(r.box)!.color}>{box(r.box)!.name}</Tag> : <span className="text-muted">—</span>}</td>
              <td className="text-right font-medium"><Money cents={r.cents} /></td>
            </tr>
          ))}
        </Table>
      ) : <p className="py-6 text-center text-sm text-muted">{rows.length ? 'Nenhum movimento para a busca.' : 'Sem lançamentos importados neste mês.'}</p>)}
      <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-sm"><Link className="font-medium text-accent underline" to={`/receitas?month=${month}`}>Todas as receitas</Link><Link className="font-medium text-accent underline" to={`/despesas?month=${month}`}>Todas as despesas</Link></p>
    </Card>
  );
}

export default function Dashboard() {
  const { data, error, loading } = useAsync(() => Promise.all([listMonths(), getHealthSettings(), listCashboxes(), listDuesMonthly()]));
  const [sp, setSp] = useSearchParams();
  const [range, setRange] = useState(12);
  const view = useMemo(() => {
    if (!data || !data[0].length) return null;
    const [months, settings, boxes, dues] = data;
    const found = months.findIndex(m => m.month === sp.get('month'));
    const at = found >= 0 ? found : months.length - 1;
    const last = months[at];
    const health = monthHealth(last, months, settings);
    const prev = at > 0 ? monthHealth(months[at - 1], months, settings) : null;
    const series: FlowPoint[] = months.map(m => {
      const h = monthHealth(m, months, settings);
      return { month: m.month, Receitas: h.ownReceitaCents, Despesas: h.ownDespesaCents, Resultado: h.surplusCents };
    });
    const mismatches = months.filter(m => !m.check.receitasMatch || !m.check.despesasMatch);
    const active = new Map(boxes.map(b => [b.id, b.active]));
    const cashboxes = cashboxBalances(months.slice(0, at + 1), boxes).map(c => ({ ...c, active: active.get(c.id) ?? true }));
    const isLatest = at === months.length - 1;
    return { prevAccounts: at > 0 ? months[at - 1].balancete.totalAccountsCents : null, last, prevMonth: at > 0 ? months[at - 1].month : null, health, prev, series, mismatches, goal: settings.reserveMonths, boxes, cashboxes, dues: dues.find(d => d.month === last.month) ?? (isLatest ? dues.at(-1) : undefined) };
  }, [data, sp]);

  if (!data || !view) return <><PageHeader title="Painel" /><Loading loading={loading} error={error} />{data && <Empty />}</>;
  const { prevAccounts, last, prevMonth, health, prev, series, mismatches, goal, boxes, cashboxes, dues } = view;
  const negAccounts = last.balancete.accounts.filter(a => a.cents < 0);
  const negBoxes = cashboxes.filter(c => c.balanceCents < 0);
  const end = series.findIndex(p => p.month === last.month) + 1;
  const shown = series.slice(Math.max(0, end - range), end);
  const selIdx = shown.length - 1;
  const delta = prev && prev.surplusCents !== 0 ? ((health.surplusCents - prev.surplusCents) / Math.abs(prev.surplusCents)) * 100 : null;
  const up = delta !== null && delta >= 0;
  const accDelta = prevAccounts ? ((last.balancete.totalAccountsCents - prevAccounts) / Math.abs(prevAccounts)) * 100 : null;
  const accounts = last.balancete.accounts;

  return (
    <>
      <PageHeader title="Painel" sub={<>Situação em {monthLong(last.month)} {last.balancete.preliminary && <PreliminaryBadge />}</>} />
      {(negAccounts.length > 0 || negBoxes.length > 0 || mismatches.length > 0) && (
        <div className="mb-6 space-y-3">
          {negAccounts.map(a => <Alert key={a.name} tone="bad">Saldo negativo na conta {a.name}: <Money cents={a.cents} />.</Alert>)}
          {negBoxes.map(c => <Alert key={c.id} tone="bad">Saldo gerencial negativo na caixa {c.name}: <Money cents={c.balanceCents} />.</Alert>)}
          {mismatches.length > 0 && (
            <Alert tone="warn">Conferência: as planilhas não batem com o balancete em {mismatches.map(m => <Link key={m.month} className="mr-2 font-medium underline" to={`/meses/${m.month}`}>{monthShort(m.month)}</Link>)}</Alert>
          )}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <section className="flex flex-col overflow-hidden rounded-[var(--radius-card)] bg-[radial-gradient(120%_90%_at_100%_0%,var(--color-accent-glow)_0%,transparent_55%),linear-gradient(160deg,var(--color-accent)_0%,var(--color-accent-strong)_100%)] text-white shadow-card">
          <div className="flex flex-1 flex-col justify-between gap-6 p-5 sm:p-6">
            <div className="flex items-center gap-3"><IconTile icon={Landmark} tone="onAccent" /><div><h2 className="text-[1.0625rem] font-semibold">Saldo em contas</h2><p className="text-sm text-white/85">Custódia: onde o dinheiro está guardado</p></div></div>
            <div>
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-[2.25rem] font-semibold leading-none tracking-tight"><Money cents={last.balancete.totalAccountsCents} /></p>
              {accDelta !== null && prevMonth && <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-medium">{accDelta >= 0 ? <TrendingUp aria-hidden className="size-3.5" /> : <TrendingDown aria-hidden className="size-3.5" />}{accDelta >= 0 ? '+' : '−'}{num(Math.abs(accDelta))}% vs {monthShort(prevMonth)}</span>}
            </div>
            {accounts.length === 1 ? <p className="mt-3 text-sm text-white/85">Tudo em {accounts[0].name}</p> : (
            <ul className="mt-4 space-y-1.5 text-sm">
              {accounts.map(a => <li key={a.name} className="flex justify-between gap-3"><span className="truncate text-white/85">{a.name}</span><Money cents={a.cents} className={`font-medium ${a.cents < 0 ? 'rounded bg-white px-1.5 text-bad' : ''}`} /></li>)}
            </ul>)}
            </div>
          </div>
          <CardLink to={`/meses/${last.month}`} onAccent>Ver balancete</CardLink>
        </section>

        <section className="flex flex-col rounded-[var(--radius-card)] border border-line bg-white shadow-card">
          <div className="flex-1 p-5 sm:p-6">
            <div className="flex items-center gap-3"><IconTile icon={Scale} /><div><h2 className="text-[1.0625rem] font-semibold">Resultado do mês</h2><p className="text-sm text-muted">Receita própria − despesa própria</p></div></div>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <p className={`text-[2.25rem] font-semibold leading-none tracking-tight ${health.surplusCents < 0 ? 'text-bad' : ''}`}><Money cents={health.surplusCents} /></p>
              {delta !== null && prevMonth && <Tag tone={up ? 'ok' : 'bad'}>{up ? <TrendingUp aria-hidden className="size-3.5" /> : <TrendingDown aria-hidden className="size-3.5" />}{up ? '+' : '−'}{num(Math.abs(delta))}% vs {monthShort(prevMonth)}</Tag>}
            </div>
            <dl className="mt-5 grid grid-cols-2 gap-3 text-sm">
              <div><dt className="text-muted">Receita própria</dt><dd className="font-medium"><Money cents={health.ownReceitaCents} /></dd></div>
              <div><dt className="text-muted">Despesa própria</dt><dd className="font-medium"><Money cents={health.ownDespesaCents} /></dd></div>
            </dl>
          </div>
          <CardLink to={`/receitas?month=${last.month}`}>Ver receitas do mês</CardLink>
        </section>

        <section className="flex flex-col rounded-[var(--radius-card)] border border-line bg-white shadow-card">
          <div className="flex-1 p-5 sm:p-6">
            <div className="flex items-center gap-3"><IconTile icon={HeartPulse} /><div><h2 className="text-[1.0625rem] font-semibold">Saúde financeira</h2><p className="text-sm text-muted">Meta: superávit e {num(goal)} meses de reserva</p></div></div>
            <div className="mt-6"><StatusBadge status={health.status} /></div>
            <p className="mt-2 text-sm">{health.surplusCents > 0 ? 'Mês fechou com superávit.' : 'Mês fechou sem superávit.'}</p>
            <div className="mt-4"><ReserveMeter months={health.reserveMonths} goal={goal} /></div>
          </div>
          <CardLink to="/projecao">Ver projeção</CardLink>
        </section>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-5" icon={Wallet} title="Caixas" note={`Destinação gerencial — não somar às contas. Movimento de ${monthShort(last.month)} em cada caixa.`}>
          <ul className="grid grid-cols-2 gap-3">
            {cashboxes.map(c => (
              <li key={c.id} className="flex flex-col justify-between rounded-xl bg-canvas p-4">
                <p className="flex items-center gap-2 text-sm font-medium"><span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: c.color }} /><span className="truncate">{c.name}</span></p>
                <p className={`mt-3 whitespace-nowrap text-lg font-semibold tracking-tight sm:text-xl ${c.balanceCents < 0 ? 'text-bad' : ''}`}><Money cents={c.balanceCents} /></p>
                <dl className="mt-3 space-y-1 border-t border-line-strong/60 pt-3 text-xs">
                  <div className="flex flex-wrap justify-between gap-x-2"><dt className="text-muted">Receitas</dt><dd className="whitespace-nowrap"><Money cents={last.receitasByCashbox[c.id] ?? 0} className="font-medium" /></dd></div>
                  <div className="flex flex-wrap justify-between gap-x-2"><dt className="text-muted">Despesas</dt><dd className="whitespace-nowrap"><Money cents={last.despesasByCashbox[c.id] ?? 0} className="font-medium" /></dd></div>
                </dl>
                <p className={`mt-3 text-xs font-medium ${c.active ? 'text-ok' : 'text-muted'}`}>{c.active ? 'Ativa' : 'Inativa'}</p>
              </li>
            ))}
          </ul>
          <Link to="/caixas" className="group mt-4 inline-flex min-h-9 items-center gap-1.5 rounded-lg text-sm font-medium text-ink hover:text-accent">Ver caixas e regras<ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5" /></Link>
        </Card>

        <Card className="lg:col-span-7" icon={BarChart3} title="Fluxo de caixa" note="Resultado próprio por mês. Toque numa barra para ver o mês." actions={
          <div className="flex gap-1.5" role="group" aria-label="Período do gráfico">
            {RANGES.map(r => <button key={r} aria-pressed={range === r} onClick={() => setRange(r)} className={pill(range === r)}>{r} meses</button>)}
          </div>
        }>
          {shown[selIdx] && <FlowReadout p={shown[selIdx]} />}
          <div role="img" aria-label={`Gráfico de barras do resultado próprio dos últimos ${shown.length} meses; ${monthLong(last.month)} em destaque`} className="h-72 w-full">
            <ResponsiveContainer>
              <BarChart data={shown} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} barCategoryGap="18%">
                <defs>
                  <linearGradient id="sel-bar" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={CHART.selTop} /><stop offset="100%" stopColor={CHART.selEnd} /></linearGradient>
                  <linearGradient id="pale-bar" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={CHART.pale} /><stop offset="100%" stopColor={CHART.paleEnd} /></linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke={CHART.grid} />
                <XAxis dataKey="month" tickFormatter={monthShort} tick={{ fontSize: 12, fill: CHART.tick }} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={12} />
                <YAxis tickFormatter={tickBRL} tick={{ fontSize: 12, fill: CHART.tick }} axisLine={false} tickLine={false} width={88} />
                <ReferenceLine y={0} stroke={CHART.tick} strokeOpacity={0.4} />
                <Tooltip content={<FlowTip />} cursor={{ fill: CHART.cursor }} />
                <Bar dataKey="Resultado" radius={[8, 8, 8, 8]} onClick={(_, i) => setSp({ month: shown[i].month })} className="cursor-pointer" isAnimationActive={false}>
                  {shown.map((p, i) => <Cell key={p.month} className={i === selIdx ? 'bar-lift' : ''} fill={i === selIdx ? (p.Resultado < 0 ? CHART.red : 'url(#sel-bar)') : p.Resultado < 0 ? CHART.badPale : 'url(#pale-bar)'} />)}
                </Bar>
                {shown[selIdx] && <ReferenceDot x={shown[selIdx].month} y={shown[selIdx].Resultado} r={6} fill={CHART.white} stroke={CHART.accent} strokeWidth={3} ifOverflow="extendDomain" />}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <div className="mt-5"><Movements month={last.month} boxes={boxes} /></div>

      {(dues || last.receitasByMethod) && (
        <div className={`mt-5 grid gap-5 ${dues && last.receitasByMethod ? 'lg:grid-cols-2' : ''}`}>
          {dues && (
            <Card icon={Users} title={`Mensalidades · ${monthLong(dues.month)}`} note="Previsto × recebido nas mensalidades e cobranças do mês (planilha de Mensalidades)." actions={<Link to="/socios" className="group inline-flex min-h-9 items-center gap-1.5 rounded-lg text-sm font-medium text-ink hover:text-accent">Ver sócios<ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5" /></Link>}>
              <dl className={`grid grid-cols-2 gap-x-4 gap-y-5 ${last.receitasByMethod ? '' : 'lg:grid-cols-4'}`}>
                <div><dt className="text-sm text-muted">Taxa de recebimento</dt><dd className="mt-1 text-2xl font-semibold tracking-tight">{num(duesRate(dues))}%</dd><dd className="mt-0.5 text-xs text-muted">pago ÷ previsto</dd></div>
                <div><dt className="text-sm text-muted">Previsto</dt><dd className="mt-1 text-2xl font-semibold tracking-tight"><Money cents={dues.expectedCents} /></dd><dd className="mt-0.5 text-xs text-muted">{dues.chargedCount} cobrança(s)</dd></div>
                <div><dt className="text-sm text-muted">Recebido</dt><dd className="mt-1 text-2xl font-semibold tracking-tight"><Money cents={dues.paidCents} /></dd></div>
                <div><dt className="text-sm text-muted">Em aberto</dt><dd className={`mt-1 text-2xl font-semibold tracking-tight ${dues.openCents > 0 ? 'text-bad' : ''}`}><Money cents={dues.openCents} /></dd><dd className="mt-0.5 text-xs text-muted">{dues.membersWithOpen} sócio(s) com pendência</dd></div>
              </dl>
            </Card>
          )}
          {last.receitasByMethod && <MethodBreakdown title={`Receitas por forma de pagamento · ${monthShort(last.month)}`} byMethod={last.receitasByMethod} walletCents={last.balancete.accounts.find(a => a.name.toLowerCase() === 'carteira')?.cents} />}
        </div>
      )}
    </>
  );
}
