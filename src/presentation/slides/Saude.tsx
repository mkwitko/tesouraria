import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import { num } from '../../components/format';
import type { PresentationSnapshot as S } from '../../domain/types';
import { Big, C, Slide } from './shared';

const ST = { saudavel: ['Saudável', C.receita, '#e4f2ea', CheckCircle2], atencao: ['Atenção', C.warn, '#fef3c7', AlertTriangle], critico: ['Crítico', C.cons, '#fee4e2', XCircle] } as const;

export default function Saude({ s }: { s: S }) {
  const { status, reserveMonths, goalMonths } = s.health;
  const [label, color, soft, Icon] = ST[status];
  const pct = reserveMonths === null ? 0 : Math.max(0, Math.min(100, (reserveMonths / goalMonths) * 100));
  const n = Math.min(12, Math.max(Math.ceil(goalMonths), Math.ceil(reserveMonths ?? 0)));
  const below = reserveMonths === null || reserveMonths < goalMonths;
  return (
    <Slide title="Saúde financeira">
      <div className="flex flex-wrap items-center gap-6">
        <span className="inline-flex items-center gap-4 rounded-full border-2 px-9 py-3 text-[clamp(1.75rem,3.4vw,4rem)] font-bold" style={{ background: soft, color, borderColor: color }}><Icon aria-hidden className="size-[1em]" strokeWidth={2.25} />{label}</span>
        <div className="w-full max-w-xl"><Big label="Superávit próprio" cents={s.summary.surplusCents} tone={s.summary.surplusCents >= 0 ? C.receita : C.cons} /></div>
      </div>
      <div>
        <p className="text-[clamp(1.4rem,2.2vw,2.75rem)] font-medium text-ink">
          Reserva: <strong className="font-bold">{reserveMonths === null ? 'sem despesa fixa registrada' : `${num(reserveMonths)} meses`}</strong> · meta {goalMonths} meses{reserveMonths !== null && (below ? ' · abaixo da meta' : ' · meta atingida')}
        </p>
        <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-label="Reserva em relação à meta" className="mt-5 flex gap-3">
          {Array.from({ length: n }, (_, i) => {
            const fill = reserveMonths === null ? 0 : Math.max(0, Math.min(1, reserveMonths - i));
            return (
              <span key={i} className="relative h-10 flex-1 overflow-hidden rounded-full border-2 border-line-strong bg-white">
                <span className="absolute inset-y-0 left-0 transition-[width] duration-1000 motion-reduce:transition-none" style={{ width: `${fill * 100}%`, background: below ? C.warn : C.receita }} />
              </span>
            );
          })}
        </div>
        <p className="mt-3 text-[clamp(1.1rem,1.5vw,1.75rem)] font-medium text-[#374151]">Cada segmento = 1 mês de despesa fixa</p>
      </div>
    </Slide>
  );
}
