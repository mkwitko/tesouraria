import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Rectangle, ResponsiveContainer, Tooltip, XAxis, YAxis, type BarShapeProps } from 'recharts';
import { ArrowDownUp, BarChart3, CalendarRange, Grid3x3, Shuffle } from 'lucide-react';
import { num, tickBRL } from '../components/format';
import { Money } from '../components/Money';
import { CHART, Card, Table, field, pill } from '../components/ui';
import { formatBRL } from '../domain/money';
import { byCalendarMonth, categoryVariation, heatmap, monthlyValues, yearOverYear, yoyPct } from '../domain/seasonality';
import { isNeutral } from '../domain/simulator';
import type { HealthSettings, MonthSummary } from '../domain/types';

const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MES_LONGO = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const compact = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });
const pct = (p: number) => `${p > 0 ? '+' : p < 0 ? '−' : ''}${num(Math.abs(p))}%`;

export function SeasonalityTab({ months, settings }: { months: MonthSummary[]; settings: HealthSettings }) {
  const [key, setKey] = useState<string>('despesa');
  const cats = useMemo(() => {
    const m = new Map<string, string>();
    for (const x of months) if (!x.balancete.preliminary) for (const l of x.balancete.lines) if (l.code.split('.').length >= 4 && !isNeutral(l.code, settings)) m.set(l.code, l.name);
    return [...m].sort(([a], [b]) => a.localeCompare(b));
  }, [months, settings]);
  const kind = key === 'receita' || key.startsWith('1.') ? 'receita' : 'despesa';
  const label = key === 'receita' ? 'Receita própria' : key === 'despesa' ? 'Despesa própria' : cats.find(([c]) => c === key)?.[1] ?? key;
  const v = useMemo(() => monthlyValues(months, settings, key), [months, settings, key]);
  const rows = heatmap(v), cal = byCalendarMonth(v), yoy = yearOverYear(v);
  const variation = useMemo(() => categoryVariation(months, settings, kind), [months, settings, kind]);
  const pre = new Set(months.filter(m => m.balancete.preliminary).map(m => m.month));
  const known = [...v.values()];
  const lo = Math.min(...known), hi = Math.max(...known);
  // receita em verde (mais é bom); despesa em âmbar (mais é gasto): verde não pinta o mês mais caro como "bom".
  // Até 70% (verde) / 60% (âmbar) sobre branco, o texto Ink fica acima de 4,5:1.
  const hue = kind === 'receita' ? 'var(--color-accent)' : 'var(--color-warn)', top = kind === 'receita' ? 64 : 54;
  const mix = (c: number) => Math.round(6 + (hi > lo ? (c - lo) / (hi - lo) : 0.5) * top);
  const tint = (pctMix: number) => `color-mix(in srgb, ${hue} ${pctMix}%, white)`;
  const ranked = cal.filter(c => c.n > 0).sort((a, b) => b.avg! - a.avg!);
  const verb = kind === 'receita' ? ['mais arrecadam', 'menos arrecadam'] : ['mais gastam', 'menos gastam'];
  const chartData = cal.map(c => ({ mes: MES[c.mm - 1], Média: c.avg, c }));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3" role="group" aria-label="Série analisada">
        <button type="button" aria-pressed={key === 'despesa'} onClick={() => setKey('despesa')} className={pill(key === 'despesa')}>Despesa própria</button>
        <button type="button" aria-pressed={key === 'receita'} onClick={() => setKey('receita')} className={pill(key === 'receita')}>Receita própria</button>
        <label className="text-xs font-medium">Ou uma categoria<select className={`${field} mt-1 block w-full max-w-xs`} value={key === 'receita' || key === 'despesa' ? '' : key} onChange={e => setKey(e.target.value || 'despesa')}>
          <option value="">Escolha…</option>
          <optgroup label="Receitas">{cats.filter(([c]) => c.startsWith('1.')).map(([c, n]) => <option key={c} value={c}>{n} · {c}</option>)}</optgroup>
          <optgroup label="Despesas">{cats.filter(([c]) => !c.startsWith('1.')).map(([c, n]) => <option key={c} value={c}>{n} · {c}</option>)}</optgroup>
        </select></label>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Card icon={Grid3x3} title={`Mapa de calor: ${label}`} note={`Mês × ano, em R$. ${kind === 'receita' ? 'Quanto mais verde, mais se arrecadou.' : 'Quanto mais escuro o âmbar, maior o gasto.'} Passe o cursor ou foque a célula para ver o valor exato e a variação contra o mesmo mês do ano anterior.`}>
          <div className="overflow-x-auto">
            <table className="w-full border-separate border-spacing-1 text-sm">
              <caption className="sr-only">{label} por mês e ano, em reais; meses não importados indicados</caption>
              <thead><tr className="text-xs text-muted"><th scope="col" className="px-1 py-1 text-left font-medium">Mês</th>{rows.map(r => <th key={r.year} scope="col" className="px-1 py-1 font-medium">{r.year}</th>)}<th scope="col" className="px-1 py-1 font-medium">Média</th></tr></thead>
              <tbody>
                {MES.map((m, k) => (
                  <tr key={m}>
                    <th scope="row" className="px-1 text-left text-xs font-medium text-muted">{m}</th>
                    {rows.map(r => {
                      const c = r.cells[k], ym = `${r.year}-${String(k + 1).padStart(2, '0')}`;
                      if (c === null) return <td key={r.year} className="rounded-lg bg-canvas px-1 py-1.5 text-center text-xs leading-tight text-muted">{pre.has(ym) ? 'prévio' : 'não importado'}</td>;
                      const y = yoyPct(v, ym), tip = `${MES_LONGO[k]} de ${r.year}: ${formatBRL(c)}${y === null ? '' : ` (${pct(y)} vs ${r.year - 1})`}`;
                      return <td key={r.year} tabIndex={0} title={tip} aria-label={tip} className="rounded-lg px-1 py-1.5 text-center font-medium tabular-nums text-ink" style={{ background: tint(mix(c)) }}>{compact.format(c / 100)}</td>;
                    })}
                    <td className="px-1 text-center text-xs tabular-nums text-muted">{cal[k].avg === null ? '—' : compact.format(cal[k].avg! / 100)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {known.length > 0 && (
            <div className="mt-3 flex items-center gap-2 text-xs text-muted" aria-hidden>
              <span className="tabular-nums">{compact.format(lo / 100)}</span>
              <span className="h-2.5 w-28 rounded-full" style={{ background: `linear-gradient(90deg, ${tint(6)}, ${tint(6 + top)})` }} />
              <span className="tabular-nums">{compact.format(hi / 100)}</span>
              <span>{kind === 'receita' ? 'menor → maior arrecadação' : 'menor → maior gasto'}</span>
            </div>
          )}
        </Card>

        <Card icon={BarChart3} title="Média por mês do ano" note="Barra = média dos anos importados; o traço vai do menor ao maior valor já registrado naquele mês.">
          <div role="img" aria-label={`Média de ${label} por mês do ano. ${ranked.length ? `Maior: ${MES_LONGO[ranked[0].mm - 1]} (${formatBRL(ranked[0].avg!)}); menor: ${MES_LONGO[ranked[ranked.length - 1].mm - 1]} (${formatBRL(ranked[ranked.length - 1].avg!)}).` : ''}`} className="h-64 w-full">
            <ResponsiveContainer>
              <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={CHART.grid} />
                <XAxis dataKey="mes" tick={{ fontSize: 12, fill: CHART.tick }} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={2} />
                <YAxis tickFormatter={tickBRL} tick={{ fontSize: 12, fill: CHART.tick }} axisLine={false} tickLine={false} width={76} />
                <Tooltip cursor={{ fill: CHART.cursor }} content={({ active, payload }) => {
                  const c = (payload?.[0]?.payload as (typeof chartData)[number] | undefined)?.c;
                  if (!active || !c) return null;
                  return (
                    <div className="rounded-xl bg-night px-3.5 py-2.5 text-xs text-white shadow-pop">
                      <p className="mb-1 font-semibold">{MES_LONGO[c.mm - 1]}</p>
                      {c.n ? <><p>Média: <Money cents={c.avg!} /></p><p className="text-white/80">De <Money cents={c.min!} /> a <Money cents={c.max!} /> · {c.n} {c.n === 1 ? 'ano' : 'anos'}</p></> : <p>Não importado</p>}
                    </div>
                  );
                }} />
                <Bar dataKey="Média" fill={kind === 'receita' ? CHART.pale : tint(22)} radius={8} isAnimationActive={false} shape={Whisker} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          {ranked.length > 1 && (
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {[[verb[0], ranked.slice(0, 3)], [verb[1], ranked.slice(-3).reverse()]].map(([t, list]) => (
                <div key={t as string}>
                  <p className="mb-1.5 text-sm font-semibold">Meses que {t as string}</p>
                  <ol className="space-y-1 text-sm">{(list as typeof ranked).map((c, i) => <li key={c.mm} className="flex justify-between gap-3"><span><span className="text-muted">{i + 1}.</span> {MES_LONGO[c.mm - 1]}</span><Money cents={c.avg!} /></li>)}</ol>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card icon={CalendarRange} title="Ano contra ano" note={yoy ? `Só os meses importados nos dois anos (${yoy.months.map(m => MES[m - 1]).join(', ')}).` : 'Ainda não há o mesmo mês importado em dois anos seguidos.'}>
          {yoy && <>
            <p className="mb-4 text-sm">{label} em {yoy.year}: <Money cents={yoy.cents} className="font-semibold" />, contra <Money cents={yoy.prevCents} /> em {yoy.prevYear}{yoy.prevCents ? <> (<strong>{pct((yoy.cents / yoy.prevCents - 1) * 100)}</strong>)</> : null}.</p>
            {/* tabela simples (não vira cartões no celular): 4 colunas curtas cabem em 390px */}
            <div className="overflow-x-auto rounded-xl border border-line">
              <table className="w-full text-left text-sm [&_td]:px-3 [&_td]:py-2 max-sm:[&_td]:px-2 [&_tbody_tr:hover]:bg-canvas/60">
                <caption className="sr-only">{label}: {yoy.year} contra {yoy.prevYear}</caption>
                <thead><tr className="border-b border-line bg-canvas text-xs text-muted">{['Mês', String(yoy.prevYear), String(yoy.year), 'Variação'].map((h, i) => <th key={h} scope="col" className={`px-3 py-2.5 font-medium max-sm:px-2 ${i ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
                <tbody className="divide-y divide-line">
                  {yoy.months.map(mm => {
                    const a = `${yoy.year}-${String(mm).padStart(2, '0')}`, p = `${yoy.prevYear}-${String(mm).padStart(2, '0')}`, y = yoyPct(v, a);
                    return <tr key={mm}><th scope="row" className="px-3 py-2 font-medium max-sm:px-2"><span className="sm:hidden">{MES[mm - 1]}</span><span className="max-sm:hidden">{MES_LONGO[mm - 1]}</span></th><td className="text-right"><Money cents={v.get(p)!} /></td><td className="text-right"><Money cents={v.get(a)!} /></td><td className="text-right tabular-nums">{y === null ? '—' : pct(y)}</td></tr>;
                  })}
                </tbody>
              </table>
            </div>
          </>}
        </Card>

        <Card icon={Shuffle} title={`Categorias de ${kind} com maior variação`} note="Diferença entre a média do mês do ano mais alto e a do mais baixo, por conta. Toque no nome para ver o mapa dela.">
          {variation.length ? (
            <Table wrap caption="Categorias com maior variação entre meses do ano" head={['Categoria', 'Mês mais alto', 'Mês mais baixo', 'Diferença']}>
              {variation.map(c => (
                <tr key={c.code}>
                  <td><button type="button" className="text-left font-medium text-accent underline" onClick={() => setKey(c.code)}>{c.name}</button></td>
                  <td><span><Money cents={c.highCents} /> <span className="text-muted">({MES[c.highMm - 1]})</span></span></td><td><span><Money cents={c.lowCents} /> <span className="text-muted">({MES[c.lowMm - 1]})</span></span></td>
                  <td className="font-medium"><Money cents={c.amplitudeCents} /></td>
                </tr>
              ))}
            </Table>
          ) : <p className="flex items-center gap-2 text-sm text-muted"><ArrowDownUp aria-hidden className="size-4" />Nenhuma categoria varia entre os meses importados.</p>}
        </Card>
      </div>
    </div>
  );
}

/** Barra da média com o traço mínimo–máximo (escala da própria barra: altura ∝ média). */
function Whisker(p: BarShapeProps) {
  const { x = 0, y = 0, width = 0, height = 0 } = p;
  const c = (p.payload as { c: ReturnType<typeof byCalendarMonth>[number] }).c;
  if (!c.avg || height <= 0) return <Rectangle {...p} />;
  const k = height / c.avg, cx = x + width / 2, at = (v: number) => y + height - v * k;
  return (
    <g>
      <Rectangle {...p} />
      {c.n > 1 && <g stroke="var(--color-ink)" strokeWidth={1.5}><line x1={cx} x2={cx} y1={at(c.min!)} y2={at(c.max!)} /><line x1={cx - 5} x2={cx + 5} y1={at(c.min!)} y2={at(c.min!)} /><line x1={cx - 5} x2={cx + 5} y1={at(c.max!)} y2={at(c.max!)} /></g>}
    </g>
  );
}
