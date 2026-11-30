import { Link, useNavigate, useParams } from 'react-router-dom';
import { monthLong, addMonths } from '../components/format';
import { Money } from '../components/Money';
import { Alert, Card, Empty, Loading, MethodBreakdown, MonthSelect, PageHeader, PreliminaryBadge, Stat, Table } from '../components/ui';
import { listCashboxes, listMonths } from '../data/repo';
import { useAsync } from '../data/useAsync';
import type { BalanceteLine, MonthSummary } from '../domain/types';

const byCode = (m?: MonthSummary) => new Map((m?.balancete.lines ?? []).map(l => [l.code, l.cents]));

function Delta({ cur, base }: { cur: number; base?: number }) {
  if (base === undefined) return <span className="text-muted">—</span>;
  return <><Money cents={base} /><span className={`ml-1 text-xs ${cur - base === 0 ? 'text-muted' : ''}`}>({cur - base > 0 ? '+' : ''}{cur - base === 0 ? '0' : <Money cents={cur - base} />})</span></>;
}

export default function MonthDetail() {
  const { month: param } = useParams();
  const nav = useNavigate();
  const { data, error, loading } = useAsync(() => Promise.all([listMonths(), listCashboxes()]));
  if (!data) return <><PageHeader title="Meses" /><Loading loading={loading} error={error} /></>;
  const [months, boxes] = data;
  if (!months.length) return <><PageHeader title="Meses" /><Empty /></>;
  const m = months.find(x => x.month === param) ?? months[months.length - 1];
  if (param && m.month !== param) return <><PageHeader title="Meses" /><Alert tone="warn">Mês {param} não importado.</Alert></>;
  const prev = months.find(x => x.month === addMonths(m.month, -1));
  const yoy = months.find(x => x.month === addMonths(m.month, -12));
  const pc = byCode(prev), yc = byCode(yoy);
  const lines = (kind: BalanceteLine['kind']) => m.balancete.lines.filter(l => l.kind === kind);
  const boxName = (id: string) => boxes.find(b => b.id === id)?.name ?? (id === 'sem-caixa' ? 'Sem caixa' : id);
  const { check } = m;

  const section = (kind: BalanceteLine['kind'], title: string) => (
    <Card title={title}>
      <Table caption={`Balancete de ${title.toLowerCase()} por código`} head={['Código', 'Conta', 'Valor', prev ? `${prev.month} (Δ)` : 'Mês anterior', yoy ? `${yoy.month} (Δ)` : 'Ano anterior']}>
        {lines(kind).map(l => (
          <tr key={l.code} className={l.level <= 3 ? 'bg-canvas font-medium' : ''}>
            <td className="px-2 py-1.5 tabular-nums text-muted">{l.code}</td>
            <td className="px-2 py-1.5" style={{ paddingLeft: `${0.5 + Math.max(0, l.level - 1) * 0.75}rem` }}>{l.name}</td>
            <td className="px-2 py-1.5"><Money cents={l.cents} /></td>
            <td className="px-2 py-1.5"><Delta cur={l.cents} base={prev ? (pc.get(l.code) ?? 0) : undefined} /></td>
            <td className="px-2 py-1.5"><Delta cur={l.cents} base={yoy ? (yc.get(l.code) ?? 0) : undefined} /></td>
          </tr>
        ))}
      </Table>
    </Card>
  );

  return (
    <>
      <PageHeader title={monthLong(m.month)} sub={<>{m.balancete.preliminary ? 'Balancete prévio (mês em aberto)' : 'Balancete oficial importado'} {m.balancete.preliminary && <PreliminaryBadge />}</>} actions={<MonthSelect months={months.map(x => x.month)} preliminary={months.filter(x => x.balancete.preliminary).map(x => x.month)} value={m.month} onChange={v => nav(`/meses/${v}`)} />} />
      {(!check.receitasMatch || !check.despesasMatch) && <div className="mb-4"><Alert tone="warn">Conferência: a planilha de {!check.receitasMatch && 'receitas'}{!check.receitasMatch && !check.despesasMatch && ' e '}{!check.despesasMatch && 'despesas'} não bate com o balancete.</Alert></div>}
      <div className="grid grid-cols-2 gap-4 rounded-xl border border-line bg-white p-4 shadow-card sm:grid-cols-4">
        <Stat label="Saldo anterior" cents={m.balancete.openingCents} />
        <Stat label="Receitas" cents={m.balancete.totalReceitasCents} />
        <Stat label="Despesas" cents={m.balancete.totalDespesasCents} />
        <Stat label="Resultado" cents={m.balancete.resultCents} />
      </div>
      <div className="mt-4 space-y-4">
        {section('receita', 'Receitas')}
        {section('despesa', 'Despesas')}
        <Card title="Por caixa" note="Destinação gerencial dos itens do mês. Não é saldo de conta.">
          <Table caption="Receitas e despesas por caixa" head={['Caixa', 'Receitas', 'Despesas']}>
            {[...new Set([...Object.keys(m.receitasByCashbox), ...Object.keys(m.despesasByCashbox)])].map(id => (
              <tr key={id}><td className="px-2 py-1.5">{boxName(id)}</td><td className="px-2 py-1.5"><Money cents={m.receitasByCashbox[id] ?? 0} /></td><td className="px-2 py-1.5"><Money cents={m.despesasByCashbox[id] ?? 0} /></td></tr>
            ))}
          </Table>
        </Card>
        {m.receitasByMethod && <MethodBreakdown title="Receitas por forma de pagamento" byMethod={m.receitasByMethod} walletCents={m.balancete.accounts.find(a => a.name.toLowerCase() === 'carteira')?.cents} />}
        {m.despesasByMethod && <MethodBreakdown title="Despesas por forma de pagamento" byMethod={m.despesasByMethod} />}
        <p className="text-sm"><Link className="text-accent underline" to={`/receitas?month=${m.month}`}>Ver recibos do mês</Link> · <Link className="text-accent underline" to={`/despesas?month=${m.month}`}>Ver despesas do mês</Link></p>
      </div>
    </>
  );
}
