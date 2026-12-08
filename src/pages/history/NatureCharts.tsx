import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Layers } from 'lucide-react';
import { monthLong, monthShort, tickBRL } from '../../components/format';
import { Money } from '../../components/Money';
import { BRLTooltip, CHART, Card, NATURE_COLOR, PreliminaryBadge, Table, pill } from '../../components/ui';
import { NATURES, NATURE_LABEL, type Area, type Nature } from '../../domain/areas';
import { DEFAULT_META_SOBRA } from '../../domain/budget';
import { formatBRL } from '../../domain/money';
import { monthlyByNature, sumOf } from '../../domain/nature';
import type { MonthSummary } from '../../domain/types';

export interface NatureParams { sel: Nature[]; range: 12 | 0; repasses: boolean }

/** Filtros na URL: `n` = naturezas marcadas (ausente = todas, vazio = nenhuma), `p=tudo`, `r=1`. Valores inválidos são ignorados. */
export function parseNatureParams(sp: URLSearchParams): NatureParams {
  const n = sp.get('n');
  const sel = n === null ? NATURES : NATURES.filter(x => n.split(',').includes(x));
  return { sel, range: sp.get('p') === 'tudo' ? 0 : 12, repasses: sp.get('r') === '1' };
}
export function natureParams(v: NatureParams): URLSearchParams {
  const sp = new URLSearchParams();
  if (v.sel.length !== NATURES.length) sp.set('n', NATURES.filter(x => v.sel.includes(x)).join(','));
  if (v.range === 0) sp.set('p', 'tudo');
  if (v.repasses) sp.set('r', '1');
  return sp;
}

const GREY = CHART.expense;
const tickShort = (c: number) => tickBRL(c).replace(/^R\$\s*/, ''); // eixo sem R$ para sobrar largura no celular (valores em reais)
const EXTRA: Nature[] = ['planejado', 'imprevisto'];

export function NatureCharts({ months, areas, metaCents }: { months: MonthSummary[]; areas: Area[]; metaCents?: number }) {
  const [sp, setSp] = useSearchParams();
  const v = parseNatureParams(sp);
  const set = (p: Partial<NatureParams>) => setSp(natureParams({ ...v, ...p }), { replace: true });
  const toggle = (n: Nature[]) => { const all = n.every(x => v.sel.includes(x)); set({ sel: NATURES.filter(x => (n.includes(x) ? !all : v.sel.includes(x))) }); };
  const meta = metaCents ?? DEFAULT_META_SOBRA;

  const all = useMemo(() => monthlyByNature(months, areas), [months, areas]);
  if (!all.length) return null;
  const shown = v.range ? all.slice(-v.range) : all;
  const rows = shown.map(m => ({
    month: m.month, preliminary: m.preliminary,
    ent: { ...m.entrada, Repasses: m.fundosEntrada }, sai: { ...m.saida, Repasses: m.fundosSaida },
    entrada: sumOf(m.entrada, v.sel), saida: sumOf(m.saida, v.sel), sobra: sumOf(m.entrada, v.sel) - sumOf(m.saida, v.sel),
  }));
  const flat = (k: 'ent' | 'sai') => rows.map(r => ({ month: r.month, ...r[k] }));
  const avg = (f: (r: (typeof rows)[number]) => number) => Math.round(rows.reduce((t, r) => t + f(r), 0) / rows.length);
  const prelim = new Set(rows.filter(r => r.preliminary).map(r => r.month));
  const labelFmt = (m: string) => monthLong(m) + (prelim.has(m) ? ' (prévio)' : '');
  const none = v.sel.length === 0;
  const extra = EXTRA.every(x => v.sel.includes(x));
  const range = `de ${monthShort(shown[0].month)} a ${monthShort(shown.at(-1)!.month)}`;
  const names = v.sel.map(n => NATURE_LABEL[n].toLowerCase()).join(', ');

  const stack = (title: string, k: 'ent' | 'sai') => (
    <div>
      <h3 className="text-sm font-semibold">{title}</h3>
      <div role="img" aria-label={`Barras empilhadas de ${title.toLowerCase()} (${names}${v.repasses ? ', repasses' : ''}) ${range}`} className="mt-2 h-64 w-full">
        <ResponsiveContainer>
          <BarChart data={flat(k)} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="12%">
            <CartesianGrid vertical={false} stroke={CHART.grid} />
            <XAxis dataKey="month" tickFormatter={monthShort} tick={{ fontSize: 12, fill: CHART.tick }} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={16} />
            <YAxis tickFormatter={tickShort} tick={{ fontSize: 12, fill: CHART.tick }} axisLine={false} tickLine={false} width={64} />
            <Tooltip content={<BRLTooltip labelFmt={labelFmt} />} cursor={{ fill: CHART.cursor }} />
            {v.sel.map(n => <Bar key={n} dataKey={n} name={NATURE_LABEL[n]} stackId="s" fill={NATURE_COLOR[n]} stroke={CHART.white} strokeWidth={1} isAnimationActive={false} />)}
            {v.repasses && <Bar dataKey="Repasses" name="Repasses" stackId="s" fill={GREY} fillOpacity={0.45} isAnimationActive={false} />}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );

  return (
    <Card icon={Layers} title="Fixo, recorrente e extraordinário" note="Marque o que quer ver. A sobra considera só o que está marcado." actions={
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="O que mostrar">
        {NATURES.map(n => <button key={n} type="button" aria-pressed={v.sel.includes(n)} onClick={() => toggle([n])} className={pill(v.sel.includes(n))}><span aria-hidden className="size-2.5 rounded-full ring-1 ring-white" style={{ background: NATURE_COLOR[n] }} />{NATURE_LABEL[n]}</button>)}
        <button type="button" aria-pressed={extra} onClick={() => toggle(EXTRA)} className={pill(extra)}>Extraordinário</button>
        <button type="button" aria-pressed={v.repasses} onClick={() => set({ repasses: !v.repasses })} className={pill(v.repasses)}>Repasses</button>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Período">
        {([[12, '12 meses'], [0, 'Tudo']] as const).map(([n, l]) => <button key={l} type="button" aria-pressed={v.range === n} onClick={() => set({ range: n })} className={pill(v.range === n)}>{l}</button>)}
      </div>
      </div>
    }>
      {none ? <p role="status" className="py-8 text-center text-muted">Marque ao menos uma natureza.</p> : <>
        <p className="mb-4 text-base font-medium" role="status">Média por mês: entradas <Money cents={avg(r => r.entrada)} /> · saídas <Money cents={avg(r => r.saida)} /> · sobra <Money cents={avg(r => r.sobra)} /></p>
        <div className="grid gap-6 lg:grid-cols-2">{stack('Saídas por mês', 'sai')}{stack('Entradas por mês', 'ent')}</div>
        <h3 className="mt-6 text-sm font-semibold">Sobra do que está marcado</h3>
        <div role="img" aria-label={`Barras da sobra mensal (entradas menos saídas marcadas) ${range}, com a meta de ${formatBRL(meta)}`} className="mt-2 h-64 w-full">
          <ResponsiveContainer>
            <BarChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="12%">
              <CartesianGrid vertical={false} stroke={CHART.grid} />
              <XAxis dataKey="month" tickFormatter={monthShort} tick={{ fontSize: 12, fill: CHART.tick }} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={16} />
              <YAxis tickFormatter={tickShort} tick={{ fontSize: 12, fill: CHART.tick }} axisLine={false} tickLine={false} width={64} />
              <Tooltip content={<BRLTooltip labelFmt={labelFmt} />} cursor={{ fill: CHART.cursor }} />
              <ReferenceLine y={0} stroke={CHART.ink} strokeOpacity={0.5} />
              <ReferenceLine y={meta} stroke={CHART.ink} strokeDasharray="6 4" ifOverflow="extendDomain" label={{ value: `Meta ${tickBRL(meta)}`, position: 'insideTopLeft', fontSize: 12, fill: CHART.tick }} />
              <Bar dataKey="sobra" name="Sobra" radius={[6, 6, 0, 0]} isAnimationActive={false}>
                {rows.map(r => <Cell key={r.month} fill={r.sobra >= 0 ? CHART.accent : CHART.red} fillOpacity={r.preliminary ? 0.45 : 1} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
          {v.sel.map(n => <li key={n} className="flex items-center gap-2"><span aria-hidden className="size-3 rounded-sm" style={{ background: NATURE_COLOR[n] }} />{NATURE_LABEL[n]}</li>)}
          {v.repasses && <li className="flex items-center gap-2"><span aria-hidden className="size-3 rounded-sm bg-muted/45" />Repasses</li>}
          {prelim.size > 0 && <li className="flex items-center gap-2 text-muted"><span aria-hidden className="size-3 rounded-sm bg-accent/45" />Barra clara na sobra: mês prévio</li>}
        </ul>
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-medium">Ver os meses em lista</summary>
          <Table className="mt-3" caption="Entradas, saídas e sobra por natureza" head={['Mês', ...v.sel.map(n => <span key={`e${n}`} className="block text-right">Entrou · {NATURE_LABEL[n]}</span>), ...v.sel.map(n => <span key={`s${n}`} className="block text-right">Saiu · {NATURE_LABEL[n]}</span>), ...(v.repasses ? [<span key="re" className="block text-right">Repasses recebidos</span>, <span key="rs" className="block text-right">Repasses feitos</span>] : []), <span key="so" className="block text-right">Sobra</span>]}>
            {[...rows].reverse().map(r => (
              <tr key={r.month}>
                <td className="font-medium">{monthLong(r.month)} {r.preliminary && <PreliminaryBadge />}</td>
                {v.sel.map(n => <td key={`e${n}`} className="text-right"><Money cents={r.ent[n]} /></td>)}
                {v.sel.map(n => <td key={`s${n}`} className="text-right"><Money cents={r.sai[n]} /></td>)}
                {v.repasses && <><td className="text-right"><Money cents={r.ent.Repasses} /></td><td className="text-right"><Money cents={r.sai.Repasses} /></td></>}
                <td className={`text-right font-medium ${r.sobra < 0 ? 'text-bad' : ''}`}><Money cents={r.sobra} /></td>
              </tr>
            ))}
          </Table>
        </details>
      </>}
    </Card>
  );
}
