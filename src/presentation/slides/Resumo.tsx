import { monthLong } from '../../components/format';
import type { PresentationSnapshot as S } from '../../domain/types';
import { Big, brl, C, Slide } from './shared';

export default function Resumo({ s }: { s: S }) {
  return (
    <Slide title={`Tesouraria · ${monthLong(s.month)}`} sub="Resumo do mês">
      <div className="grid gap-4 sm:grid-cols-2 lg:gap-6">
        <Big label="Receitas" cents={s.summary.receitaCents} tone={C.receita} />
        <Big label="Despesas" cents={s.summary.despesaCents} tone={C.despesa} />
        <Big label="Superávit próprio" cents={s.summary.surplusCents} tone={s.summary.surplusCents >= 0 ? C.receita : C.cons} />
        <Big label="Saldo em contas" cents={s.summary.accountsCents} tone={C.saldo} />
      </div>
      {s.dues && (
        <div className="rounded-3xl border-2 border-line bg-canvas p-6 lg:p-9">
          <p className="text-[clamp(1.1rem,1.6vw,2rem)] font-semibold text-[#374151]">Mensalidades em {monthLong(s.dues.month)}</p>
          <p className="mt-2 text-[clamp(1.75rem,3vw,3.75rem)] font-bold tracking-tight tabular-nums"><span style={{ color: C.receita }}>{s.dues.rate.toLocaleString('pt-BR')}% recebido</span> <span className="text-ink">· {brl(s.dues.openCents)} em aberto</span></p>
        </div>
      )}
      {s.contributorsCount !== null && <p className="text-[clamp(1.25rem,1.9vw,2.25rem)] font-medium text-ink">{s.contributorsCount} contribuintes no mês</p>}
    </Slide>
  );
}
