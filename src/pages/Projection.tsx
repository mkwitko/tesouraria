import { useMemo, useState, type FormEvent } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { dateBR, monthLong, monthShort, tickBRL } from '../components/format';
import { Money } from '../components/Money';
import { Alert, BRLTooltip, Card, Empty, Loading, PageHeader, Table, btnGhost, btnPrimary, field } from '../components/ui';
import { deleteForecastItem, getHealthSettings, listForecastItems, listMonths, saveForecastItem } from '../data/repo';
import { useAsync } from '../data/useAsync';
import { monthHealth } from '../domain/health';
import { parseBRL } from '../domain/money';
import { DEFAULT_SCENARIOS, monthsToGoal, project, type ScenarioParams } from '../domain/projection';
import type { ForecastItem } from '../domain/types';

const HORIZON = 12;
const SC = ['conservador', 'base', 'otimista'] as const;
const LABEL = { conservador: 'Conservador', base: 'Base', otimista: 'Otimista' };
const COLOR = { conservador: '#b91c1c', base: '#0f766e', otimista: '#1d4ed8' };

export default function Projection() {
  const { data, error, loading, reload } = useAsync(() => Promise.all([listMonths(), getHealthSettings(), listForecastItems()]));
  const [params, setParams] = useState<ScenarioParams[]>(DEFAULT_SCENARIOS);
  const [sel, setSel] = useState<ScenarioParams['name']>('base');
  const view = useMemo(() => {
    if (!data || !data[0].length) return null;
    const [months, settings, items] = data;
    const last = months[months.length - 1];
    const h = monthHealth(last, months, settings);
    const runs = Object.fromEntries(params.map(p => [p.name, project(months, items, p, HORIZON)])) as Record<ScenarioParams['name'], ReturnType<typeof project>>;
    return { last, goal: settings.reserveMonths * h.fixedAvgCents, fixedAvg: h.fixedAvgCents, reserve: settings.reserveMonths, runs, items, historyLen: months.length };
  }, [data, params]);

  if (!data || !view) return <><PageHeader title="Projeção" /><Loading loading={loading} error={error} />{data && <Empty />}</>;
  const { last, goal, fixedAvg, reserve, runs, items } = view;
  const pts = runs[sel];
  const hit = monthsToGoal(pts, fixedAvg, reserve);
  const start = last.balancete.totalAccountsCents;
  const needed = Math.max(0, Math.ceil((goal - start) / HORIZON));
  const chart = pts.map((p, k) => ({ month: p.month, ...Object.fromEntries(SC.map(n => [LABEL[n], runs[n][k]?.saldoCents])) }));
  const setPct = (name: string, key: 'receitaPct' | 'despesaPct', v: number) => setParams(ps => ps.map(p => (p.name === name ? { ...p, [key]: v } : p)));

  return (
    <>
      <PageHeader title="Projeção" sub={`Saldo em contas nos próximos ${HORIZON} meses, a partir de ${monthLong(last.month)}.`} />
      <div className="space-y-4">
        <Card title="Saldo projetado" note="Soma de contas (custódia). A linha tracejada é a meta de reserva.">
          <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Cenário em destaque">
            {SC.map(n => <button key={n} aria-pressed={sel === n} onClick={() => setSel(n)} className={`${btnGhost} ${sel === n ? 'border-accent bg-accent-soft text-accent-strong' : ''}`}>{LABEL[n]}</button>)}
          </div>
          {fixedAvg <= 0 ? <Alert tone="warn">Sem despesa fixa média no histórico: a meta de reserva não pode ser calculada.</Alert> : (
            <p className="mb-3 text-sm">
              {hit ? <><strong>Meta atingida em {monthLong(hit)}</strong> no cenário {LABEL[sel].toLowerCase()}.</> : <>Meta não atingida em {HORIZON} meses. <strong>Superávit mensal necessário: <Money cents={needed} /></strong>.</>}
              {' '}Meta = {reserve} meses × despesa fixa média (<Money cents={fixedAvg} />) = <Money cents={goal} />.
            </p>
          )}
          <div role="img" aria-label="Gráfico de linhas do saldo projetado por cenário" className="h-72 w-full">
            <ResponsiveContainer>
              <LineChart data={chart} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="month" tickFormatter={monthShort} tick={{ fontSize: 12, fill: '#475569' }} interval="preserveStartEnd" />
                <YAxis tickFormatter={tickBRL} tick={{ fontSize: 12, fill: '#475569' }} width={80} domain={[(min: number) => Math.min(min, goal), (max: number) => Math.max(max, goal)]} />
                <Tooltip content={<BRLTooltip labelFmt={monthLong} />} />
                <Legend />
                {fixedAvg > 0 && <ReferenceLine y={goal} stroke="#0f172a" strokeDasharray="6 4" label={{ value: 'Meta', position: 'insideTopRight', fontSize: 12, fill: '#0f172a' }} />}
                {SC.map(n => <Line key={n} type="monotone" dataKey={LABEL[n]} stroke={COLOR[n]} strokeWidth={sel === n ? 3 : 1.5} strokeOpacity={sel === n ? 1 : 0.55} dot={false} isAnimationActive={false} />)}
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-3 text-xs text-muted">Projeção gerada em {dateBR(new Date().toISOString().slice(0, 10))} · método v1 (média dos últimos 12 meses{view.historyLen >= 24 ? ' com fator sazonal' : ', sem sazonalidade: histórico menor que 24 meses'}) · {items.length} premissa(s) manual(is).</p>
        </Card>

        <Card title="Cenários" note="Variação percentual sobre a média de receitas e de despesas. Alterações valem só nesta tela.">
          <Table caption="Percentuais por cenário" head={['Cenário', 'Receitas (%)', 'Despesas (%)']}>
            {params.map(p => (
              <tr key={p.name}><td className="px-2 py-1.5 font-medium">{LABEL[p.name]}</td>
                <td className="px-2 py-1.5"><input aria-label={`Receitas ${LABEL[p.name]} em %`} type="number" step="1" className={`${field} w-24`} value={p.receitaPct} onChange={e => setPct(p.name, 'receitaPct', Number(e.target.value))} /></td>
                <td className="px-2 py-1.5"><input aria-label={`Despesas ${LABEL[p.name]} em %`} type="number" step="1" className={`${field} w-24`} value={p.despesaPct} onChange={e => setPct(p.name, 'despesaPct', Number(e.target.value))} /></td></tr>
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
    <Card title="Premissas manuais" note="Receitas ou despesas esperadas que não estão no histórico (ex.: obra, doação). Valores mensais se recorrentes.">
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
        <label className="text-xs font-medium">Descrição<input required className={`${field} mt-1 w-48`} value={f.description} onChange={e => setF({ ...f, description: e.target.value })} /></label>
        <label className="text-xs font-medium">Tipo<select className={`${field} mt-1 w-auto`} value={f.kind} onChange={e => setF({ ...f, kind: e.target.value as ForecastItem['kind'] })}><option value="despesa">Despesa</option><option value="receita">Receita</option></select></label>
        <label className="text-xs font-medium">Valor (R$)<input required inputMode="decimal" placeholder="1.500,00" className={`${field} mt-1 w-32`} value={f.value} onChange={e => setF({ ...f, value: e.target.value })} /></label>
        <label className="text-xs font-medium">Início<input required type="month" className={`${field} mt-1 w-auto`} value={f.startMonth} onChange={e => setF({ ...f, startMonth: e.target.value })} /></label>
        <label className="flex items-center gap-1.5 pb-2 text-sm"><input type="checkbox" className="size-4" checked={f.recurring} onChange={e => setF({ ...f, recurring: e.target.checked })} />Recorrente</label>
        {f.recurring && <label className="text-xs font-medium">Fim (opcional)<input type="month" className={`${field} mt-1 w-auto`} value={f.endMonth} onChange={e => setF({ ...f, endMonth: e.target.value })} /></label>}
        <fieldset className="flex gap-3 pb-2 text-sm"><legend className="sr-only">Cenários</legend>
          {SC.map(n => <label key={n} className="flex items-center gap-1"><input type="checkbox" className="size-4" checked={f.scenarios.includes(n)} onChange={e => setF({ ...f, scenarios: e.target.checked ? [...f.scenarios, n] : f.scenarios.filter(x => x !== n) })} />{LABEL[n]}</label>)}
        </fieldset>
        <button className={btnPrimary}>Adicionar</button>
        {err && <p role="alert" className="basis-full text-sm text-bad">{err}</p>}
      </form>
    </Card>
  );
}
