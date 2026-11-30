import { num } from '../../components/format';
import type { PresentationSnapshot as S } from '../../domain/types';
import { Big, C, Slide } from './shared';

const ST = { saudavel: ['Saudável', C.receita], atencao: ['Atenção', '#fbbf24'], critico: ['Crítico', C.cons] } as const;

export default function Saude({ s }: { s: S }) {
  const { status, reserveMonths, goalMonths } = s.health;
  const [label, color] = ST[status];
  const pct = reserveMonths === null ? 0 : Math.max(0, Math.min(100, (reserveMonths / goalMonths) * 100));
  return (
    <Slide title="Saúde financeira">
      <div className="flex flex-wrap items-center gap-6">
        <span className="rounded-full px-8 py-3 text-[clamp(1.5rem,3vw,3.5rem)] font-semibold" style={{ background: `${color}26`, color }}>{label}</span>
        <div className="w-full max-w-xl"><Big label="Superávit próprio" cents={s.summary.surplusCents} tone={s.summary.surplusCents >= 0 ? C.receita : C.cons} /></div>
      </div>
      <div>
        <p className="text-[clamp(1rem,1.8vw,2.2rem)] text-slate-200">
          Reserva: <strong className="text-white">{reserveMonths === null ? 'sem despesa fixa registrada' : `${num(reserveMonths)} meses`}</strong> · meta {goalMonths} meses
        </p>
        <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-label="Reserva em relação à meta" className="mt-4 h-6 w-full overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full transition-[width] duration-1000 motion-reduce:transition-none" style={{ width: `${pct}%`, background: color }} />
        </div>
      </div>
    </Slide>
  );
}
