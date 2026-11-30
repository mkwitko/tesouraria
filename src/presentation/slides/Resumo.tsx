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
        <Big label="Saldo em contas" cents={s.summary.accountsCents} tone={C.accent} />
      </div>
      {s.dues && (
        <div className="rounded-2xl border border-white/10 bg-white/5 p-5 lg:p-8">
          <p className="text-[clamp(0.8rem,1.2vw,1.4rem)] uppercase tracking-widest text-slate-400">Mensalidades em {monthLong(s.dues.month)}</p>
          <p className="mt-2 text-[clamp(1.4rem,2.6vw,3.2rem)] font-semibold tabular-nums"><span style={{ color: C.receita }}>{s.dues.rate.toLocaleString('pt-BR')}% recebido</span> <span className="text-slate-300">· {brl(s.dues.openCents)} em aberto</span></p>
        </div>
      )}
      {s.contributorsCount !== null && <p className="text-[clamp(1rem,1.6vw,1.9rem)] text-slate-300">{s.contributorsCount} contribuintes no mês</p>}
    </Slide>
  );
}
