import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, History, Landmark, PieChart, Scale } from 'lucide-react';
import { monthLong, monthShort, num } from '../components/format';
import { Money } from '../components/Money';
import { Alert, Card, CardLink, Empty, IconTile, Loading, PageHeader, PreliminaryBadge, StatusBadge } from '../components/ui';
import { getAreas, getBudget, getHealthSettings, listMonths } from '../data/repo';
import { useAsync } from '../data/useAsync';
import { monthHealth } from '../domain/health';
import { monthVsBudget, type AreaCompare } from '../domain/history';

/** Hoje: quanto temos (com a reserva marcada), como fechou o mês e o gasto de cada área contra o orçamento. */
export default function Dashboard() {
  const [sp] = useSearchParams();
  const { data, error, loading } = useAsync(() => Promise.all([listMonths(), getHealthSettings(), getAreas()]));
  const sel = useMemo(() => {
    if (!data || !data[0].length) return null;
    const months = data[0], found = months.findIndex(m => m.month === sp.get('month'));
    return found >= 0 ? found : months.length - 1;
  }, [data, sp]);
  const year = data && sel !== null ? Number(data[0][sel].month.slice(0, 4)) : null;
  const budget = useAsync(() => (year ? getBudget(year) : Promise.resolve(null)), [year]);

  if (!data || sel === null) return <><PageHeader title="Hoje" /><Loading loading={loading} error={error} />{data && <Empty />}</>;
  const [months, settings, areas] = data;
  const m = months[sel], prev = sel > 0 ? months[sel - 1] : null;
  const h = monthHealth(m, months, settings);
  const saldo = m.balancete.totalAccountsCents, reserva = Math.round(settings.reserveMonths * h.fixedAvgCents), livre = saldo - reserva;
  const rows = monthVsBudget(m, areas, budget.data?.months ?? null);
  const over = rows.filter(r => r.orcado !== null && r.orcado > 0 && r.realizado > r.orcado);
  const negAccounts = m.balancete.accounts.filter(a => a.cents < 0);
  const mismatch = !m.check.receitasMatch || !m.check.despesasMatch;
  const prevSurplus = prev ? monthHealth(prev, months, settings).surplusCents : null;
  const sobrou = h.surplusCents >= 0;

  return (
    <>
      <PageHeader title="Hoje" sub={<>Como o núcleo está em {monthLong(m.month)} {m.balancete.preliminary && <PreliminaryBadge />}</>} />
      {(negAccounts.length > 0 || mismatch || m.balancete.preliminary || livre < 0 || over.length > 0) && (
        <ul className="mb-5 space-y-2" aria-label="Pontos de atenção">
          {negAccounts.map(a => <li key={a.name}><Alert tone="bad">A conta {a.name} está negativa: <Money cents={a.cents} />.</Alert></li>)}
          {livre < 0 && <li><Alert tone="warn">O saldo está abaixo da reserva mínima: faltam <Money cents={-livre} />.</Alert></li>}
          {over.length > 0 && <li><Alert tone="warn">Gastou acima do orçado em {over.map(r => r.name).join(', ')}.</Alert></li>}
          {m.balancete.preliminary && <li><Alert tone="info">Balancete prévio: os números ainda podem mudar no fechamento do mês.</Alert></li>}
          {mismatch && <li><Alert tone="warn">As planilhas não batem com o balancete deste mês. <Link className="font-medium underline" to={`/meses/${m.month}`}>Conferir o mês</Link>.</Alert></li>}
        </ul>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <section aria-labelledby="hoje-saldo" className="flex flex-col overflow-hidden rounded-[var(--radius-card)] bg-[radial-gradient(120%_90%_at_100%_0%,var(--color-accent-glow)_0%,transparent_55%),linear-gradient(160deg,var(--color-accent)_0%,var(--color-accent-strong)_100%)] text-white shadow-card">
          <div className="flex flex-1 flex-col gap-5 p-5 sm:p-6">
            <div className="flex items-center gap-3"><IconTile icon={Landmark} tone="onAccent" /><div><h2 id="hoje-saldo" className="text-[1.0625rem] font-semibold">Quanto temos</h2><p className="text-sm text-white/85">Soma das contas no fim de {monthLong(m.month)}</p></div></div>
            <p className="text-[2.25rem] font-semibold leading-none tracking-tight"><Money cents={saldo} /></p>
            <ReserveBar saldo={saldo} reserva={reserva} />
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div><dt className="text-white/85">Reserva mínima</dt><dd className="font-semibold"><Money cents={reserva} /></dd><dd className="text-xs text-white/85">{num(settings.reserveMonths)} meses do gasto do dia a dia</dd></div>
              <div><dt className="text-white/85">{livre >= 0 ? 'Livre para obra' : 'Falta para a reserva'}</dt><dd className={`font-semibold ${livre < 0 ? 'w-fit rounded bg-white px-1.5 text-bad' : ''}`}><Money cents={Math.abs(livre)} /></dd></div>
            </dl>
          </div>
          <CardLink to="/futuro" onAccent>Ver para onde vamos</CardLink>
        </section>

        <section aria-labelledby="hoje-mes" className="flex flex-col rounded-[var(--radius-card)] border border-line bg-white shadow-card">
          <div className="flex-1 p-5 sm:p-6">
            <div className="flex items-center gap-3"><IconTile icon={Scale} /><div><h2 id="hoje-mes" className="text-[1.0625rem] font-semibold">Como fechou o mês</h2><p className="text-sm text-muted">Sem contar os fundos, que só passam pelo caixa</p></div></div>
            <dl className="mt-5 space-y-2.5 text-[0.9375rem]">
              <div className="flex justify-between gap-3"><dt>Entrou</dt><dd className="font-medium"><Money cents={h.ownReceitaCents} /></dd></div>
              <div className="flex justify-between gap-3"><dt>Saiu</dt><dd className="font-medium"><Money cents={h.ownDespesaCents} /></dd></div>
              <div className="flex justify-between gap-3 border-t border-line pt-2.5 font-semibold"><dt>{sobrou ? 'Sobrou' : 'Faltou'}</dt><dd className={sobrou ? 'text-ok' : 'text-bad'}><Money cents={Math.abs(h.surplusCents)} /></dd></div>
            </dl>
            <div className="mt-5 flex flex-wrap items-center gap-3 text-sm">
              <StatusBadge status={h.status} />
              <span className="text-muted">{statusText(h.surplusCents > 0, livre >= 0)}</span>
            </div>
            {prevSurplus !== null && prev && <p className="mt-3 text-sm text-muted">Em {monthShort(prev.month)} {prevSurplus >= 0 ? 'sobrou' : 'faltou'} <Money cents={Math.abs(prevSurplus)} />.</p>}
          </div>
          <CardLink to={`/meses/${m.month}`}>Ver o mês em detalhe</CardLink>
        </section>
      </div>

      <Card className="mt-5" icon={PieChart} title="Onde o dinheiro foi" note={budget.data ? `Gasto de cada área em ${monthLong(m.month)}. O traço escuro marca o valor orçado para o mês.` : `Gasto de cada área em ${monthLong(m.month)}.`}>
        {budget.loading ? <Loading loading error={budget.error} /> : !budget.data && <p className="mb-4 text-sm text-muted">Sem orçamento aprovado para {year}. <Link className="font-medium text-accent underline" to="/orcamento">Aprovar o orçamento</Link> para comparar.</p>}
        {rows.length ? <ul className="space-y-4">{rows.map(r => <AreaBar key={r.id} r={r} max={Math.max(...rows.map(x => Math.max(x.realizado, x.orcado ?? 0)))} />)}</ul> : <p className="text-sm text-muted">Nenhum gasto do dia a dia neste mês.</p>}
      </Card>

      <Link to="/historico" className="group mt-5 flex items-center justify-between gap-3 rounded-[var(--radius-card)] border border-line bg-white p-5 shadow-card hover:bg-canvas sm:p-6">
        <span className="flex items-center gap-3"><IconTile icon={History} /><span><span className="block text-[1.0625rem] font-semibold">Histórico</span><span className="block text-sm text-muted">Todos os meses, e em quais meses a entrada e o gasto sobem ou descem</span></span></span>
        <ArrowRight aria-hidden className="size-5 shrink-0 transition-transform group-hover:translate-x-0.5" />
      </Link>
    </>
  );
}

const statusText = (sobra: boolean, reserva: boolean) =>
  sobra && reserva ? 'Sobrou dinheiro e a reserva está completa.' : sobra ? 'Sobrou dinheiro, mas a reserva ainda não está completa.' : reserva ? 'A reserva está completa, mas o mês gastou mais do que entrou.' : 'O mês gastou mais do que entrou e a reserva está incompleta.';

/** Barra do saldo: parte guardada como reserva mínima e o que fica livre (ou o que falta). */
function ReserveBar({ saldo, reserva }: { saldo: number; reserva: number }) {
  const total = Math.max(saldo, reserva, 1), res = (Math.min(saldo, reserva) / total) * 100, free = (Math.max(0, saldo - reserva) / total) * 100;
  return (
    <div role="img" aria-label={saldo >= reserva ? 'Saldo cobre a reserva mínima e sobra uma parte livre para obra' : 'Saldo ainda não cobre a reserva mínima'}>
      <div className="flex h-3.5 overflow-hidden rounded-full bg-white/15">
        <span className="h-full bg-white/55" style={{ width: `${res}%` }} />
        <span className="h-full bg-white" style={{ width: `${free}%` }} />
      </div>
      <p className="mt-1.5 flex justify-between text-xs text-white/85"><span>Reserva</span><span>{saldo >= reserva ? 'Livre' : 'Falta'}</span></p>
    </div>
  );
}

function AreaBar({ r, max }: { r: AreaCompare; max: number }) {
  const over = r.orcado !== null && r.orcado > 0 && r.realizado > r.orcado;
  const pct = r.orcado ? Math.round((r.realizado / r.orcado) * 100) : null;
  const w = (c: number) => `${max > 0 ? (c / max) * 100 : 0}%`;
  return (
    <li>
      <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span className="font-medium">{r.name}</span>
        <span><Money cents={r.realizado} />{r.orcado !== null && <span className={over ? 'font-medium text-bad' : 'text-muted'}> de <Money cents={r.orcado} />{pct !== null && ` (${pct}%${over ? ', acima' : ''})`}</span>}</span>
      </p>
      <div className="relative mt-1.5 h-2.5 rounded-full bg-canvas" aria-hidden>
        <div className={`h-full rounded-full ${over ? 'bg-bad' : 'bg-accent'}`} style={{ width: w(r.realizado) }} />
        {r.orcado !== null && r.orcado > 0 && <span className="absolute -top-1 h-[1.125rem] w-0.5 rounded bg-ink" style={{ left: `calc(${w(r.orcado)} - 1px)` }} title="Orçado" />}
      </div>
    </li>
  );
}
