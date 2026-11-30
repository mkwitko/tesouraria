import { Bar, BarChart, CartesianGrid, LabelList, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { PresentationSnapshot as S } from '../../domain/types';
import { legend, C, chartBox, Slide, tooltipStyle, useReducedMotion, valueLabel, xAxis, yAxis } from './shared';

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
          <BarChart data={d} margin={{ top: 48, right: 16, left: 8, bottom: 0 }} barCategoryGap="22%">
            <CartesianGrid stroke={C.grid} vertical={false} />
            <XAxis dataKey="nome" {...xAxis} />
            <YAxis {...yAxis(Math.max(...d.flatMap(x => [x.Receitas, x.Despesas])))} />
            <Tooltip {...tooltipStyle} />
            <Legend {...legend} />
            <Bar dataKey="Receitas" fill={C.receita} radius={[8, 8, 0, 0]} isAnimationActive={anim} animationDuration={900}><LabelList dataKey="Receitas" position="top" {...valueLabel} /></Bar>
            <Bar dataKey="Despesas" fill={C.despesa} radius={[8, 8, 0, 0]} isAnimationActive={anim} animationDuration={900}><LabelList dataKey="Despesas" position="top" {...valueLabel} /></Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Slide>
  );
}
