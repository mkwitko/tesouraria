import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { monthLong, monthShort, niceTicks, tickBRL } from '../../components/format';
import type { SnapshotBase as S } from '../../domain/types';
import { axis, brl, C, Slide, tooltipStyle, useReducedMotion, xAxis, yAxis } from './shared';

/** Superávit próprio mês a mês em barras (verde acima de zero, vermelho abaixo) e o saldo em contas numa escala própria. */
export default function Evolucao({ s }: { s: S }) {
  const anim = !useReducedMotion();
  const d = s.series.map(p => ({ month: p.month, Superávit: p.ownReceitaCents === null ? null : p.ownReceitaCents - p.ownDespesaCents, 'Saldo em contas': p.accountsCents }));
  const last = d[d.length - 1];
  const ticks = d.filter((_, i) => (d.length - 1 - i) % 2 === 0).map(p => p.month);
  // um passo só para os dois lados do zero (escala honesta para superávit e déficit)
  const vals = d.map(p => p.Superávit ?? 0), up = Math.max(0, ...vals), down = Math.max(0, ...vals.map(v => -v));
  const stepC = niceTicks(Math.max(up, down), 2)[1] ?? 1, yTicks = Array.from({ length: Math.ceil(up / stepC) + Math.ceil(down / stepC) + 1 }, (_, k) => (k - Math.ceil(down / stepC)) * stepC);
  const head = 'mb-2 flex flex-wrap items-baseline justify-between gap-x-6 text-[clamp(1.25rem,1.9vw,2.25rem)] font-bold text-ink';
  return (
    <Slide title="Evolução" sub={`Últimos ${d.length} meses · próprias = sem repasses e adiantamentos`}>
      <div className="grid gap-8">
        <div className="min-w-0">
          <p className={head}>Superávit próprio por mês{last && <span style={{ color: last.Superávit === null ? C.muted : last.Superávit >= 0 ? C.receita : C.cons }}>{monthShort(last.month)}: {last.Superávit === null ? 'suprimido' : brl(last.Superávit).replace('-', '−')}</span>}</p>
          <div className="h-[28vh] min-h-48" role="img" aria-label="Gráfico de barras do superávit próprio por mês, verde acima de zero e vermelho abaixo">
            <ResponsiveContainer>
              <BarChart data={d} margin={{ top: 16, right: 64, left: 8, bottom: 0 }}>
                <CartesianGrid stroke={C.grid} vertical={false} />
                <XAxis dataKey="month" tickFormatter={monthShort} {...xAxis} interval={0} ticks={ticks} />
                <YAxis {...axis} width={170} tickFormatter={v => tickBRL(v).replace('-', '−')} domain={[yTicks[0], yTicks[yTicks.length - 1]]} ticks={yTicks} interval={0} />
                <Tooltip {...tooltipStyle} labelFormatter={l => monthLong(String(l))} />
                <ReferenceLine y={0} stroke={C.text} strokeWidth={2} />
                <Bar dataKey="Superávit" radius={[6, 6, 6, 6]} isAnimationActive={anim} animationDuration={900}>
                  {d.map(p => <Cell key={p.month} fill={(p.Superávit ?? 0) >= 0 ? C.receita : C.cons} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="min-w-0">
          <p className={head}>Saldo em contas{last && <span className="font-semibold text-ink-soft">{monthShort(last.month)}: {brl(last['Saldo em contas'])}</span>}</p>
          <div className="h-[22vh] min-h-44" role="img" aria-label="Gráfico de linha do saldo em contas">
            <ResponsiveContainer>
              <LineChart data={d} margin={{ top: 22, right: 64, left: 8, bottom: 0 }}>
                <CartesianGrid stroke={C.grid} vertical={false} />
                <XAxis dataKey="month" tickFormatter={monthShort} {...xAxis} interval={0} ticks={ticks} />
                <YAxis {...yAxis(Math.max(0, ...d.map(p => p['Saldo em contas'])), 2)} />
                <Tooltip {...tooltipStyle} labelFormatter={l => monthLong(String(l))} />
                <Line dataKey="Saldo em contas" stroke={C.saldo} strokeWidth={5} dot={false} isAnimationActive={anim} animationDuration={1200} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </Slide>
  );
}
