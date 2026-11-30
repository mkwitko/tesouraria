import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { monthLong, monthShort } from '../../components/format';
import type { PresentationSnapshot as S } from '../../domain/types';
import { brl, C, chartBox, Slide, tooltipStyle, useReducedMotion, xAxis, yAxis } from './shared';

/** Projeção no cenário base, com a meta de reserva tracejada (quando o snapshot a traz). */
export default function Projecao({ s }: { s: S }) {
  const anim = !useReducedMotion();
  const pts = s.projection.base;
  const end = pts[pts.length - 1];
  const goal = s.health.goalCents;
  return (
    <Slide title="Projeção do saldo em contas" sub={end ? `${brl(end.saldoCents)} em ${monthLong(end.month)}` : 'Sem projeção disponível'}>
      <p className="flex flex-wrap items-center gap-x-8 gap-y-2 text-[clamp(1.25rem,1.9vw,2.25rem)] font-semibold text-ink">
        <span className="inline-flex items-center gap-3"><span aria-hidden className="h-2 w-12 rounded-full" style={{ background: C.accent }} />Cenário base</span>
        {goal !== undefined && <span className="inline-flex items-center gap-3"><span aria-hidden className="w-12 border-t-[5px] border-dashed border-ink" />Meta de reserva {brl(goal)}</span>}
      </p>
      <div className={chartBox} role="img" aria-label={`Gráfico de área do saldo projetado no cenário base${goal !== undefined ? ', com a meta de reserva' : ''}`}>
        <ResponsiveContainer>
          <AreaChart data={pts} margin={{ top: 22, right: 64, left: 8, bottom: 0 }}>
            <defs><linearGradient id="proj" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={C.accent} stopOpacity={0.28} /><stop offset="100%" stopColor={C.accent} stopOpacity={0} /></linearGradient></defs>
            <CartesianGrid stroke={C.grid} vertical={false} />
            <XAxis dataKey="month" tickFormatter={monthShort} {...xAxis} interval={0} ticks={pts.filter((_, i) => (pts.length - 1 - i) % 2 === 0).map(p => p.month)} />
            <YAxis {...yAxis(Math.max(goal ?? 0, ...pts.map(p => p.saldoCents)))} />
            <Tooltip {...tooltipStyle} labelFormatter={l => monthLong(String(l))} />
            {goal !== undefined && <ReferenceLine y={goal} stroke={C.text} strokeWidth={4} strokeDasharray="14 10" />}
            <Area name="Saldo" dataKey="saldoCents" stroke={C.accent} strokeWidth={5} fill="url(#proj)" isAnimationActive={anim} animationDuration={900} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </Slide>
  );
}
