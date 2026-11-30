import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { tickBRL } from '../../components/format';
import type { PresentationSnapshot as S } from '../../domain/types';
import { axis, brl, C, chartBox, Slide, tooltipStyle, useReducedMotion } from './shared';

export default function PorCaixa({ s }: { s: S }) {
  const anim = !useReducedMotion();
  const d = s.byCashbox.map(c => ({ nome: c.name, Receitas: c.receitaCents, Despesas: c.despesaCents }));
  return (
    <Slide title="Por caixa" sub="Destinação gerencial dos recursos do mês">
      {d.length === 0 ? <p className="text-2xl text-slate-400">Sem movimento por caixa neste mês.</p> : (
        <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
          <div className={chartBox} role="img" aria-label="Gráfico de barras de receitas e despesas por caixa">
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
          <ul className="space-y-3 text-[clamp(1rem,1.5vw,1.8rem)]">
            {s.byCashbox.map(c => (
              <li key={c.name} className="rounded-xl border border-white/10 bg-white/5 p-4">
                <p className="flex items-center gap-3 font-medium text-white"><span aria-hidden className="size-4 rounded-full" style={{ background: c.color }} />{c.name}</p>
                <p className="mt-1 tabular-nums" style={{ color: C.receita }}>+ {brl(c.receitaCents)}</p>
                <p className="tabular-nums" style={{ color: C.despesa }}>− {brl(c.despesaCents)}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Slide>
  );
}
