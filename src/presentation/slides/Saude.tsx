import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import { num } from '../../components/format';
import type { SnapshotBase as S } from '../../domain/types';
import { Big, C, Slide } from './shared';

const ST = { saudavel: ['Saudável', C.receita, 'var(--color-ok-soft)', CheckCircle2], atencao: ['Atenção', C.warn, 'var(--color-warn-soft)', AlertTriangle], critico: ['Crítico', C.cons, 'var(--color-bad-soft)', XCircle] } as const;

export default function Saude({ s }: { s: S }) {
  const { status, reserveMonths, goalMonths } = s.health;
  const [label, color, soft, Icon] = ST[status];
  const pct = reserveMonths === null ? 0 : Math.max(0, Math.min(100, (reserveMonths / goalMonths) * 100));
  const n = Math.min(12, Math.max(Math.ceil(goalMonths), Math.ceil(reserveMonths ?? 0)));
  const below = reserveMonths === null || reserveMonths < goalMonths;
  return (
    <Slide title="Saúde financeira">
      <div className="grid items-stretch gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-6">
          <span className="inline-flex w-fit items-center gap-4 rounded-full border-2 px-9 py-3 text-[clamp(1.75rem,3.4vw,4rem)] font-bold" style={{ background: soft, color, borderColor: color }}><Icon aria-hidden className="size-[1em]" strokeWidth={2.25} />{label}</span>
          <Big label="Superávit próprio" cents={s.summary.surplusCents} tone={s.summary.surplusCents >= 0 ? C.receita : C.cons} />
        </div>
        {/* o campo verde só quando a meta foi atingida; abaixo dela, âmbar (a cor de "bom" não pode dizer "abaixo da meta") */}
        <div className={`flex flex-col justify-between rounded-3xl p-6 text-white lg:p-9 ${below ? 'bg-[linear-gradient(160deg,var(--color-warn),#78350f)]' : 'bg-[linear-gradient(160deg,var(--color-accent),var(--color-accent-strong))]'}`}>
          <p className="text-[clamp(1.1rem,1.6vw,2rem)] font-semibold">Reserva em contas</p>
          <p className="mt-2 text-[clamp(3rem,7vw,8rem)] font-bold leading-none tracking-tight tabular-nums">{reserveMonths === null ? '—' : num(reserveMonths)}<span className="ml-3 text-[clamp(1.5rem,2.6vw,3rem)] font-semibold">{reserveMonths === null ? 'sem despesa fixa' : 'meses'}</span></p>
          <p className="mt-3 text-[clamp(1.25rem,1.9vw,2.25rem)] font-semibold">meta {num(goalMonths)} meses{reserveMonths !== null && (below ? ' · abaixo da meta' : ' · meta atingida')}</p>
        </div>
      </div>
      <div>
        <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-label="Reserva em relação à meta" className="flex gap-3">
          {Array.from({ length: n }, (_, i) => {
            const fill = reserveMonths === null ? 0 : Math.max(0, Math.min(1, reserveMonths - i));
            return (
              <span key={i} className={`relative h-10 flex-1 overflow-hidden rounded-full border-2 bg-white ${i < goalMonths ? 'border-ink-soft' : 'border-line-strong'}`}>
                <span className="absolute inset-y-0 left-0 transition-[width] duration-1000 motion-reduce:transition-none" style={{ width: `${fill * 100}%`, background: below ? C.warn : C.receita }} />
              </span>
            );
          })}
        </div>
        <p className="mt-3 text-[clamp(1.25rem,1.9vw,2.25rem)] font-medium text-ink-soft">Cada segmento = 1 mês de despesa fixa · contorno escuro = meta</p>
      </div>
    </Slide>
  );
}
