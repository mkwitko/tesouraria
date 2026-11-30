import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { tickBRL } from '../../components/format';
import type { PresentationSnapshot as S } from '../../domain/types';
import { axis, legend, brl, C, chartBox, Slide, tooltipStyle, useReducedMotion } from './shared';

export default function PorCaixa({ s }: { s: S }) {
  const anim = !useReducedMotion();
  const d = s.byCashbox.map(c => ({ nome: c.name, Receitas: c.receitaCents, Despesas: c.despesaCents }));
  return (
    <Slide title="Por caixa" sub="Destinação gerencial dos recursos do mês">
      {d.length === 0 ? <p className="text-[clamp(1.5rem,2.2vw,2.5rem)] font-medium text-[#374151]">Sem movimento por caixa neste mês.</p> : (
        <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
          <div className={chartBox} role="img" aria-label="Gráfico de barras de receitas e despesas por caixa">
            <ResponsiveContainer>
              <BarChart data={d} margin={{ top: 8, right: 16, left: 8, bottom: 0 }}>
                <CartesianGrid stroke={C.grid} vertical={false} />
                <XAxis dataKey="nome" {...axis} />
                <YAxis tickFormatter={tickBRL} width={96} {...axis} />
                <Tooltip {...tooltipStyle} />
                <Legend {...legend} />
                <Bar dataKey="Receitas" fill={C.receita} radius={[8, 8, 0, 0]} isAnimationActive={anim} animationDuration={900} />
                <Bar dataKey="Despesas" fill={C.despesa} radius={[8, 8, 0, 0]} isAnimationActive={anim} animationDuration={900} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <ul className="space-y-4 text-[clamp(1.25rem,1.8vw,2.25rem)]">
            {s.byCashbox.map(c => (
              <li key={c.name} className="rounded-3xl border-2 border-line bg-canvas p-5">
                <p className="flex items-center gap-3 font-bold text-ink"><span aria-hidden className="size-5 rounded-full" style={{ background: c.color }} />{c.name}</p>
                <p className="mt-1 font-semibold tabular-nums" style={{ color: C.receita }}>Receitas {brl(c.receitaCents)}</p>
                <p className="font-semibold tabular-nums" style={{ color: C.despesa }}>Despesas {brl(c.despesaCents)}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Slide>
  );
}
