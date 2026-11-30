import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { monthLong, monthShort, tickBRL } from '../../components/format';
import type { PresentationSnapshot as S } from '../../domain/types';
import { axis, legend, C, chartBox, Slide, tooltipStyle, useReducedMotion } from './shared';

export default function Evolucao({ s }: { s: S }) {
  const anim = !useReducedMotion();
  const d = s.series.map(p => ({ month: p.month, Receitas: p.ownReceitaCents, Despesas: p.ownDespesaCents, 'Saldo em contas': p.accountsCents }));
  return (
    <Slide title="Evolução" sub={`Últimos ${d.length} meses · receitas e despesas próprias, saldo em contas`}>
      <div className={chartBox} role="img" aria-label="Gráfico de linhas da evolução mensal">
        <ResponsiveContainer>
          <LineChart data={d} margin={{ top: 8, right: 16, left: 8, bottom: 0 }}>
            <CartesianGrid stroke={C.grid} vertical={false} />
            <XAxis dataKey="month" tickFormatter={monthShort} {...axis} />
            <YAxis tickFormatter={tickBRL} width={96} {...axis} />
            <Tooltip {...tooltipStyle} labelFormatter={l => monthLong(String(l))} />
            <Legend {...legend} />
            <Line dataKey="Receitas" stroke={C.receita} strokeWidth={5} dot={false} isAnimationActive={anim} animationDuration={1200} />
            <Line dataKey="Despesas" stroke={C.despesa} strokeWidth={5} dot={false} isAnimationActive={anim} animationDuration={1200} />
            <Line dataKey="Saldo em contas" stroke={C.saldo} strokeWidth={5} strokeDasharray="10 7" dot={false} isAnimationActive={anim} animationDuration={1200} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </Slide>
  );
}
