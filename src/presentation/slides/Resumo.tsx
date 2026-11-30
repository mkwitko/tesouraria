import { monthLong } from '../../components/format';
import type { PresentationSnapshot as S } from '../../domain/types';
import { Big, C, Slide } from './shared';

export default function Resumo({ s }: { s: S }) {
  return (
    <Slide title={`Tesouraria · ${monthLong(s.month)}`} sub="Resumo do mês">
      <div className="grid gap-4 sm:grid-cols-2 lg:gap-6">
        <Big label="Receitas" cents={s.summary.receitaCents} tone={C.receita} />
        <Big label="Despesas" cents={s.summary.despesaCents} tone={C.despesa} />
        <Big label="Superávit próprio" cents={s.summary.surplusCents} tone={s.summary.surplusCents >= 0 ? C.receita : C.cons} />
        <Big label="Saldo em contas" cents={s.summary.accountsCents} tone={C.accent} />
      </div>
      {s.contributorsCount !== null && <p className="text-[clamp(1rem,1.6vw,1.9rem)] text-slate-300">{s.contributorsCount} contribuintes no mês</p>}
    </Slide>
  );
}
