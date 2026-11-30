import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { monthLong, monthShort } from '../../components/format';
import type { PresentationSnapshot as S } from '../../domain/types';
import { brl, legend, C, Slide, tooltipStyle, useReducedMotion, xAxis, yAxis } from './shared';

/** Dois painéis: o saldo em contas tem outra escala e achataria receitas e despesas num eixo único. */
export default function Evolucao({ s }: { s: S }) {
  const anim = !useReducedMotion();
  const d = s.series.map(p => ({ month: p.month, Receitas: p.ownReceitaCents, Despesas: p.ownDespesaCents, 'Saldo em contas': p.accountsCents }));
  const last = d[d.length - 1];
  const panel = (title: string, note: string, h: string, lines: [string, string, string?][], showLegend: boolean) => (
    <div className="min-w-0">
      <p className="mb-2 flex flex-wrap items-baseline justify-between gap-x-6 text-[clamp(1.25rem,1.9vw,2.25rem)] font-bold text-ink">{title}<span className="font-semibold text-ink-soft">{note}</span></p>
      <div className={h} role="img" aria-label={`Gráfico de linhas: ${title.toLowerCase()}`}>
        <ResponsiveContainer>
          <LineChart data={d} margin={{ top: 22, right: 64, left: 8, bottom: 0 }}>
            <CartesianGrid stroke={C.grid} vertical={false} />
            <XAxis dataKey="month" tickFormatter={monthShort} {...xAxis} interval={0} ticks={d.filter((_, i) => (d.length - 1 - i) % 2 === 0).map(p => p.month)} />
            <YAxis {...yAxis(Math.max(0, ...d.flatMap(p => lines.map(([k]) => Number(p[k as keyof typeof p]) || 0))), 2)} />
            <Tooltip {...tooltipStyle} labelFormatter={l => monthLong(String(l))} />
            {showLegend && <Legend {...legend} />}
            {lines.map(([k, color, dash]) => <Line key={k} dataKey={k} stroke={color} strokeWidth={5} strokeDasharray={dash} dot={false} isAnimationActive={anim} animationDuration={1200} />)}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
  return (
    <Slide title="Evolução" sub={`Últimos ${d.length} meses`}>
      <div className="grid gap-8">
        {panel('Receitas e despesas próprias', last ? `${monthShort(last.month)}: ${brl(last.Receitas)} × ${brl(last.Despesas)}` : '', 'h-[28vh] min-h-48', [['Receitas', C.receita], ['Despesas', C.despesa]], true)}
        {panel('Saldo em contas', last ? `${monthShort(last.month)}: ${brl(last['Saldo em contas'])}` : '', 'h-[22vh] min-h-44', [['Saldo em contas', C.saldo]], false)}
      </div>
    </Slide>
  );
}
