import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { monthLong, monthShort, num, tickBRL } from '../components/format';
import { Money } from '../components/Money';
import { Alert, BRLTooltip, Card, Empty, Loading, MethodBreakdown, PageHeader, PreliminaryBadge, Stat, StatusBadge, btnGhost } from '../components/ui';
import { getHealthSettings, listCashboxes, listDuesMonthly, listMonths } from '../data/repo';
import { useAsync } from '../data/useAsync';
import { cashboxBalances } from '../domain/cashboxes';
import { duesRate } from '../domain/dues';
import { monthHealth } from '../domain/health';

const RANGES = [12, 24, 36];

export default function Dashboard() {
  const { data, error, loading } = useAsync(() => Promise.all([listMonths(), getHealthSettings(), listCashboxes(), listDuesMonthly()]));
  const [range, setRange] = useState(12);
  const view = useMemo(() => {
    if (!data || !data[0].length) return null;
    const [months, settings, boxes, dues] = data;
    const last = months[months.length - 1];
    const health = monthHealth(last, months, settings);
    const series = months.map(m => {
      const h = monthHealth(m, months, settings);
      return { month: m.month, Receitas: h.ownReceitaCents, Despesas: h.ownDespesaCents };
    });
    const mismatches = months.filter(m => !m.check.receitasMatch || !m.check.despesasMatch);
    return { last, health, series, mismatches, goal: settings.reserveMonths, cashboxes: cashboxBalances(months, boxes), dues: dues.find(d => d.month === last.month) ?? dues.at(-1) };
  }, [data]);

  if (!data || !view) return <><PageHeader title="Painel" /><Loading loading={loading} error={error} />{data && <Empty />}</>;
  const { last, health, series, mismatches, goal, cashboxes, dues } = view;
  const negAccounts = last.balancete.accounts.filter(a => a.cents < 0);
  const negBoxes = cashboxes.filter(c => c.balanceCents < 0);
  const shown = series.slice(-range);

  return (
    <>
      <PageHeader title="Painel" sub={<>Situação em {monthLong(last.month)} {last.balancete.preliminary && <PreliminaryBadge />} · <Link className="text-accent underline" to={`/meses/${last.month}`}>ver balancete</Link></>} />
      <div className="space-y-3">
        {negAccounts.map(a => <Alert key={a.name} tone="bad">Saldo negativo na conta {a.name}: <Money cents={a.cents} />.</Alert>)}
        {negBoxes.map(c => <Alert key={c.id} tone="bad">Saldo gerencial negativo no caixa {c.name}: <Money cents={c.balanceCents} />.</Alert>)}
        {mismatches.length > 0 && (
          <Alert tone="warn">Conferência: as planilhas não batem com o balancete em {mismatches.map(m => <Link key={m.month} className="mr-2 font-medium underline" to={`/meses/${m.month}`}>{monthShort(m.month)}</Link>)}</Alert>
        )}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card title="Saúde financeira" className="lg:col-span-1">
          <StatusBadge status={health.status} />
          <dl className="mt-4 space-y-3 text-sm">
            <div><dt className="text-muted">Superávit do mês (receita própria − despesa própria)</dt><dd className={`text-lg font-semibold ${health.surplusCents > 0 ? 'text-ok' : 'text-bad'}`}><Money cents={health.surplusCents} /></dd></div>
            <div><dt className="text-muted">Reserva em contas ÷ despesa fixa média (meta {goal} meses)</dt><dd className="text-lg font-semibold">{health.reserveMonths === null ? 'Sem despesa fixa registrada' : `${num(health.reserveMonths)} meses`}</dd></div>
          </dl>
        </Card>

        <Card title="Saldos em contas" note="Custódia: onde o dinheiro está guardado." className="lg:col-span-1">
          <ul className="divide-y divide-line text-sm">
            {last.balancete.accounts.map(a => <li key={a.name} className="flex justify-between gap-3 py-2"><span>{a.name}</span><Money cents={a.cents} className={`font-medium ${a.cents < 0 ? 'text-bad' : ''}`} /></li>)}
          </ul>
          <div className="mt-2 border-t border-line pt-3"><Stat label="Total em contas" cents={last.balancete.totalAccountsCents} /></div>
        </Card>

        <Card title="Saldos por caixa" note="Destinação gerencial (abertura + receitas − despesas). Caixa ≠ conta: não some com os saldos das contas." className="lg:col-span-1">
          <ul className="divide-y divide-line text-sm">
            {cashboxes.map(c => <li key={c.id} className="flex items-center justify-between gap-3 py-2"><span className="flex items-center gap-2"><span aria-hidden className="size-3 rounded-full" style={{ background: c.color }} />{c.name}</span><Money cents={c.balanceCents} className={`font-medium ${c.balanceCents < 0 ? 'text-bad' : ''}`} /></li>)}
          </ul>
        </Card>
      </div>

      {(dues || last.receitasByMethod) && (
        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          {dues && (
            <Card title={`Mensalidades · ${monthLong(dues.month)}`} note="Previsto × recebido nas mensalidades e cobranças do mês (planilha de Mensalidades).">
              <div className="grid grid-cols-2 gap-4">
                <div><p className="text-xs font-medium uppercase tracking-wide text-muted">Taxa de recebimento</p><p className="mt-1 text-2xl font-semibold">{num(duesRate(dues))}%</p><p className="mt-0.5 text-xs text-muted">pago ÷ previsto</p></div>
                <Stat label="Total em aberto" cents={dues.openCents} hint={`${dues.membersWithOpen} sócio(s) com pendência`} />
              </div>
            </Card>
          )}
          {last.receitasByMethod && <MethodBreakdown title={`Receitas por forma de pagamento · ${monthShort(last.month)}`} byMethod={last.receitasByMethod} walletCents={last.balancete.accounts.find(a => a.name.toLowerCase() === 'carteira')?.cents} />}
        </div>
      )}

      <Card className="mt-4" title="Receitas × despesas próprias" note="Sem repasses e adiantamentos (configuráveis em Configurações).">
        <div className="mb-2 flex gap-2" role="group" aria-label="Período do gráfico">
          {RANGES.map(r => <button key={r} aria-pressed={range === r} onClick={() => setRange(r)} className={`${btnGhost} py-1 ${range === r ? 'border-accent bg-accent-soft text-accent-strong' : ''}`}>{r} meses</button>)}
        </div>
        <div role="img" aria-label={`Gráfico de barras de receitas e despesas próprias dos últimos ${shown.length} meses`} className="h-72 w-full">
          <ResponsiveContainer>
            <BarChart data={shown} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
              <XAxis dataKey="month" tickFormatter={monthShort} tick={{ fontSize: 12, fill: '#475569' }} interval="preserveStartEnd" minTickGap={16} />
              <YAxis tickFormatter={tickBRL} tick={{ fontSize: 12, fill: '#475569' }} width={80} />
              <Tooltip content={<BRLTooltip labelFmt={monthLong} />} cursor={{ fill: '#f1f5f9' }} />
              <Legend />
              <Bar dataKey="Receitas" fill="#0f766e" radius={[3, 3, 0, 0]} />
              <Bar dataKey="Despesas" fill="#c2410c" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>
    </>
  );
}
