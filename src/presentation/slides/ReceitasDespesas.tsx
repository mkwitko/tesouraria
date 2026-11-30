import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { tickBRL } from '../../components/format';
import type { PresentationSnapshot as S } from '../../domain/types';
import { axis, C, chartBox, Slide, tooltipStyle, useReducedMotion } from './shared';

export default function ReceitasDespesas({ s }: { s: S }) {
  const anim = !useReducedMotion();
  const d = [
    { nome: 'Total do balancete', Receitas: s.summary.receitaCents, Despesas: s.summary.despesaCents },
    { nome: 'Próprias (sem repasses)', Receitas: s.summary.ownReceitaCents, Despesas: s.summary.ownDespesaCents },
  ];
  return (
    <Slide title="Receitas × despesas" sub="Próprias = sem repasses e adiantamentos">
      <div className={chartBox} role="img" aria-label="Gráfico de barras de receitas e despesas do mês">
        <ResponsiveContainer>
          <BarChart data={d} margin={{ top: 8, right: 16, left: 8, bottom: 0 }}>
            <CartesianGrid stroke={C.grid} vertical={false} />
            <XAxis dataKey="nome" {...axis} />
            <YAxis tickFormatter={tickBRL} width={96} {...axis} />
            <Tooltip {...tooltipStyle} />
            <Legend wrapperStyle={{ fontSize: 18, color: C.text }} />
            <Bar dataKey="Receitas" fill={C.receita} radius={[8, 8, 0, 0]} isAnimationActive={anim} animationDuration={900} />
            <Bar dataKey="Despesas" fill={C.despesa} radius={[8, 8, 0, 0]} isAnimationActive={anim} animationDuration={900} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Slide>
  );
}
