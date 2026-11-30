import { useState } from 'react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { monthLong, monthShort, tickBRL } from '../../components/format';
import type { PresentationSnapshot as S } from '../../domain/types';
import { axis, brl, C, chartBox, Slide, tooltipStyle, useReducedMotion } from './shared';

const SC = [['conservador', 'Conservador', C.cons], ['base', 'Base', C.accent], ['otimista', 'Otimista', C.otim]] as const;

export default function Projecao({ s }: { s: S }) {
  const anim = !useReducedMotion();
  const [sel, setSel] = useState<(typeof SC)[number][0]>('base');
  const [, label, color] = SC.find(x => x[0] === sel)!;
  const pts = s.projection[sel];
  const end = pts[pts.length - 1];
  return (
    <Slide title="Projeção do saldo em contas" sub={end ? `Cenário ${label.toLowerCase()}: ${brl(end.saldoCents)} em ${monthLong(end.month)}` : 'Sem projeção disponível'}>
      <div className="flex flex-wrap gap-3" role="group" aria-label="Cenário">
        {SC.map(([k, l, c]) => (
          <button key={k} aria-pressed={sel === k} onClick={() => setSel(k)} className="rounded-full border-2 px-7 py-2.5 text-[clamp(1.25rem,1.8vw,2.1rem)] font-semibold transition-colors" style={sel === k ? { background: c, borderColor: c, color: '#fff' } : { borderColor: '#9ca3af', background: '#fff', color: C.text }}>{l}</button>
        ))}
      </div>
      <div className={chartBox} role="img" aria-label={`Gráfico de área do saldo projetado, cenário ${label}`}>
        <ResponsiveContainer>
          <AreaChart data={pts} margin={{ top: 8, right: 16, left: 8, bottom: 0 }}>
            <defs><linearGradient id="proj" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity={0.28} /><stop offset="100%" stopColor={color} stopOpacity={0} /></linearGradient></defs>
            <CartesianGrid stroke={C.grid} vertical={false} />
            <XAxis dataKey="month" tickFormatter={monthShort} {...axis} />
            <YAxis tickFormatter={tickBRL} width={96} {...axis} />
            <Tooltip {...tooltipStyle} labelFormatter={l => monthLong(String(l))} />
            <Area key={sel} name="Saldo" dataKey="saldoCents" stroke={color} strokeWidth={5} fill="url(#proj)" isAnimationActive={anim} animationDuration={900} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </Slide>
  );
}
