import { Bar, BarChart, CartesianGrid, LabelList, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { PresentationSnapshot as S } from '../../domain/types';
import { legend, brl, C, Slide, tooltipStyle, useReducedMotion, valueLabel, xAxis, yAxis } from './shared';

export default function PorCaixa({ s }: { s: S }) {
  const anim = !useReducedMotion();
  const d = s.byCashbox.map(c => ({ nome: c.name, Receitas: c.receitaCents, Despesas: c.despesaCents }));
  return (
    <Slide title="Por caixa" sub="Destinação gerencial dos recursos do mês">
      {d.length === 0 ? <p className="text-[clamp(1.5rem,2.2vw,2.5rem)] font-medium text-ink-soft">Sem movimento por caixa neste mês.</p> : (
        <div className="flex flex-col gap-5">
          <div className="h-[34vh] min-h-44 w-full" role="img" aria-label="Gráfico de barras de receitas e despesas por caixa">
            <ResponsiveContainer>
              <BarChart data={d} margin={{ top: 44, right: 16, left: 8, bottom: 0 }} barCategoryGap="10%" barGap={6}>
                <CartesianGrid stroke={C.grid} vertical={false} />
                <XAxis dataKey="nome" {...xAxis} />
                <YAxis {...yAxis(Math.max(0, ...d.flatMap(x => [x.Receitas, x.Despesas])))} />
                <Tooltip {...tooltipStyle} />
                <Legend {...legend} />
                <Bar dataKey="Receitas" fill={C.receita} radius={[8, 8, 0, 0]} isAnimationActive={anim} animationDuration={900}><LabelList dataKey="Receitas" position="top" {...valueLabel} /></Bar>
                <Bar dataKey="Despesas" fill={C.despesa} radius={[8, 8, 0, 0]} isAnimationActive={anim} animationDuration={900}><LabelList dataKey="Despesas" position="top" {...valueLabel} /></Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <ul className="grid gap-3 text-[clamp(1.1rem,1.6vw,2rem)] sm:grid-cols-2">
            {s.byCashbox.map(c => (
              <li key={c.name} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 rounded-2xl border-2 border-line bg-canvas px-5 py-3">
                <p className="flex items-center gap-3 font-bold text-ink"><span aria-hidden className="size-4 rounded-full" style={{ background: c.color }} />{c.name}</p>
                <p className="font-semibold tabular-nums"><span style={{ color: C.receita }}>Receitas {brl(c.receitaCents)}</span> · <span style={{ color: C.despesa }}>Despesas {brl(c.despesaCents)}</span></p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Slide>
  );
}
