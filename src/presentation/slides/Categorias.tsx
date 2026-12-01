import { Bar, BarChart, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { tickBRL } from '../../components/format';
import type { PresentationSnapshotV1 as S } from '../../domain/types';
import { axis, C, Slide, tooltipStyle, useReducedMotion, valueLabel } from './shared';

export default function Categorias({ s }: { s: S }) {
  const anim = !useReducedMotion();
  const panel = (kind: 'receita' | 'despesa', title: string, color: string) => {
    const d = s.topCategories.filter(c => c.kind === kind).map(c => ({ nome: c.name, Valor: c.cents }));
    return (
      <div className="min-w-0">
        <h2 className="mb-3 text-[clamp(1.5rem,2.2vw,2.75rem)] font-bold" style={{ color }}>{title}</h2>
        <div style={{ height: `${Math.max(d.length, 1) * 7.5}vh`, minHeight: 200 }} role="img" aria-label={`Gráfico de barras das principais categorias de ${title.toLowerCase()}`}>
          <ResponsiveContainer>
            <BarChart data={d} layout="vertical" margin={{ top: 0, right: 190, left: 0, bottom: 0 }}>
              <XAxis type="number" tickFormatter={tickBRL} hide />
              <YAxis type="category" dataKey="nome" width={330} {...axis} tick={{ fontSize: 28, fill: C.text, fontWeight: 500 }} interval={0} />
              <Tooltip {...tooltipStyle} />
              <Bar dataKey="Valor" fill={color} radius={[0, 8, 8, 0]} isAnimationActive={anim} animationDuration={900}><LabelList dataKey="Valor" position="right" {...valueLabel} /></Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    );
  };
  return (
    <Slide title="Principais categorias" sub="Até oito maiores de cada tipo">
      <div className="grid gap-6 lg:grid-cols-2">{panel('receita', 'Receitas', C.receita)}{panel('despesa', 'Despesas', C.despesa)}</div>
    </Slide>
  );
}
