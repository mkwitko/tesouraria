import { Link, useParams } from 'react-router-dom';
import { ArrowDownToLine, ArrowUpFromLine, Landmark, Scale } from 'lucide-react';
import { deltaTone, monthLong, monthShort, addMonths } from '../components/format';
import { Money } from '../components/Money';
import { Alert, Card, Empty, Kpis, Loading, MethodBreakdown, PageHeader, PreliminaryBadge, Table } from '../components/ui';
import { listExpenses, listMonths } from '../data/repo';
import { useAsync } from '../data/useAsync';
import { expenseGaps } from '../domain/summary';
import type { BalanceteLine, MonthSummary } from '../domain/types';

const byCode = (m?: MonthSummary) => new Map((m?.balancete.lines ?? []).map(l => [l.code, l.cents]));

/** Variação com sinal; a cor segue a natureza da conta (despesa subir = vermelho). */
function Change({ kind, d }: { kind: BalanceteLine['kind']; d: number }) {
  const tone = deltaTone(kind, d);
  if (!tone) return null;
  return <span className={`whitespace-nowrap text-xs font-semibold ${tone === 'ok' ? 'text-ok' : 'text-bad'}`}>{d > 0 ? '+' : '−'}<Money cents={Math.abs(d)} /></span>;
}

/** Valor do mês de comparação; a variação só aparece quando existe. */
function Delta({ cur, base, kind }: { cur: number; base?: number; kind: BalanceteLine['kind'] }) {
  if (base === undefined) return <span className="text-muted">—</span>;
  return (
    <span className="inline-flex flex-wrap items-baseline justify-end gap-x-2 sm:justify-start">
      <Money cents={base} className="text-muted" />
      <Change kind={kind} d={cur - base} />
    </span>
  );
}

export default function MonthDetail() {
  const { month: param } = useParams();
  const { data, error, loading } = useAsync(listMonths);
  if (!data) return <><PageHeader title="Meses" /><Loading loading={loading} error={error} /></>;
  const months = data;
  if (!months.length) return <><PageHeader title="Meses" /><Empty /></>;
  const m = months.find(x => x.month === param) ?? months[months.length - 1];
  if (param && m.month !== param) return <><PageHeader title="Meses" /><Alert tone="warn">Mês {/^\d{4}-\d{2}$/.test(param) ? monthShort(param) : param} não importado.</Alert></>;
  const prev = months.find(x => x.month === addMonths(m.month, -1));
  const yoy = months.find(x => x.month === addMonths(m.month, -12));
  const pc = byCode(prev), yc = byCode(yoy);
  const lines = (kind: BalanceteLine['kind']) => m.balancete.lines.filter(l => l.kind === kind);
  const { check } = m;

  const section = (kind: BalanceteLine['kind'], title: string) => {
    const ls = lines(kind), top = Math.min(...ls.map(l => l.level));
    return (
    <Card icon={kind === 'receita' ? ArrowDownToLine : ArrowUpFromLine} title={title} note={kind === 'despesa' ? 'Despesa que sobe aparece em vermelho; que cai, em verde.' : undefined}>
      {/* celular: linhas compactas que mantêm a árvore; contas de topo viram cabeçalhos de seção */}
      <ul className="-mx-1 divide-y divide-line sm:hidden" aria-label={`Balancete de ${title.toLowerCase()}`}>
        {ls.map(l => {
          const isTop = l.level === top;
          return (
            <li key={l.code} className={`flex items-start justify-between gap-3 px-1 py-2.5 ${isTop ? 'mt-2 rounded-lg bg-canvas px-2 first:mt-0' : ''}`}>
              <div className="min-w-0" style={isTop ? undefined : { paddingLeft: `${(l.level - top - 1) * 0.75}rem` }}>
                <p className={isTop ? 'text-sm font-semibold' : 'border-l border-line-strong pl-2.5 text-sm'}>{l.name}</p>
                <p className={`text-xs tabular-nums text-muted ${isTop ? '' : 'pl-2.5'}`}>{l.code}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className={`text-sm ${isTop ? 'font-semibold' : 'font-medium'}`}><Money cents={l.cents} /></p>
                {prev && <p className="text-xs"><Change kind={kind} d={l.cents - (pc.get(l.code) ?? 0)} />{l.cents === (pc.get(l.code) ?? 0) && <span className="text-muted">= {monthShort(prev.month)}</span>}</p>}
              </div>
            </li>
          );
        })}
      </ul>
      {prev && <p className="mt-2 text-xs text-muted sm:hidden">Variação contra {monthShort(prev.month)}. A comparação com o ano anterior está na tela larga.</p>}
      <Table className="hidden sm:block" caption={`Balancete de ${title.toLowerCase()} por código`} head={['Código', 'Conta', 'Valor', prev ? `${monthShort(prev.month)} (Δ)` : 'Mês anterior', yoy ? `${monthShort(yoy.month)} (Δ)` : 'Ano anterior']}>
        {ls.map(l => (
          <tr key={l.code} className={l.level === top ? 'bg-canvas/70 font-semibold' : ''}>
            <td className="tabular-nums text-muted">{l.code}</td>
            <td>{l.level === top ? l.name : <span className="inline-block border-l border-line-strong pl-3" style={{ marginLeft: `${(l.level - top - 1) * 1}rem` }}>{l.name}</span>}</td>
            <td className="font-medium"><Money cents={l.cents} /></td>
            <td><Delta kind={kind} cur={l.cents} base={prev ? (pc.get(l.code) ?? 0) : undefined} /></td>
            <td><Delta kind={kind} cur={l.cents} base={yoy ? (yc.get(l.code) ?? 0) : undefined} /></td>
          </tr>
        ))}
      </Table>
    </Card>
    );
  };

  return (
    <>
      <PageHeader title={monthLong(m.month)} sub={<>{m.balancete.preliminary ? 'Balancete prévio (emitido antes do fim do mês)' : 'Balancete oficial importado'} {m.balancete.preliminary && <PreliminaryBadge />}</>} />
      {(!check.receitasMatch || !check.despesasMatch) && <div className="mb-4"><Mismatch m={m} /></div>}
      <Kpis items={[
        { label: 'Resultado do mês', icon: Scale, cents: m.balancete.resultCents, hint: 'Receitas − despesas do balancete' },
        { label: 'Receitas', icon: ArrowDownToLine, cents: m.balancete.totalReceitasCents },
        { label: 'Despesas', icon: ArrowUpFromLine, cents: m.balancete.totalDespesasCents },
        { label: 'Saldo em contas', icon: Landmark, cents: m.balancete.totalAccountsCents, hint: <>Saldo anterior <Money cents={m.balancete.openingCents} /></> },
      ]} />
      <div className="mt-4 space-y-4">
        {section('receita', 'Receitas')}
        {section('despesa', 'Despesas')}
        {m.receitasByMethod && <MethodBreakdown title="Receitas por forma de pagamento" byMethod={m.receitasByMethod} walletCents={m.balancete.accounts.find(a => a.name.toLowerCase() === 'carteira')?.cents} />}
        {m.despesasByMethod && <MethodBreakdown title="Despesas por forma de pagamento" byMethod={m.despesasByMethod} />}
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm"><Link className="font-medium text-accent underline" to={`/receitas?month=${m.month}`}>Ver recibos do mês</Link><Link className="font-medium text-accent underline" to={`/despesas?month=${m.month}`}>Ver despesas do mês</Link></p>
      </div>
    </>
  );
}

/** Conferência: quanto a planilha soma, quanto o balancete diz e, nas despesas, em quais contas está a diferença. */
function Mismatch({ m }: { m: MonthSummary }) {
  const { check: c, balancete: b } = m;
  const { data: expenses } = useAsync(() => c.despesasMatch ? Promise.resolve([]) : listExpenses(m.month), [m.month]);
  const gaps = expenses && !c.despesasMatch ? expenseGaps(b, expenses) : [];
  const row = (label: string, xlsx: number, bal: number) => (
    <li>A planilha de {label} soma <Money cents={xlsx} />; o balancete diz <Money cents={bal} />. {bal > xlsx ? 'Faltam' : 'Sobram'} <strong><Money cents={Math.abs(bal - xlsx)} /></strong> na planilha.</li>
  );
  return (
    <Alert tone="warn">
      <p className="font-semibold">Conferência: a planilha não bate com o balancete</p>
      <ul className="mt-1 space-y-0.5">
        {!c.receitasMatch && row('receitas', c.xlsxReceitasCents, b.totalReceitasCents)}
        {!c.despesasMatch && row('despesas', c.xlsxDespesasCents, b.totalDespesasCents)}
      </ul>
      {gaps.length > 0 && <details className="mt-2">
        <summary className="cursor-pointer font-medium">Ver as contas que não batem</summary>
        <Table className="mt-2" caption="Contas de despesa em que a planilha difere do balancete" head={['Conta', <span key="b" className="block text-right">Balancete</span>, <span key="p" className="block text-right">Planilha</span>, <span key="d" className="block text-right">Diferença</span>]}>
          {gaps.map(g => <tr key={g.name}><td>{g.name}</td><td className="text-right"><Money cents={g.balanceteCents} /></td><td className="text-right"><Money cents={g.planilhaCents} /></td><td className="text-right font-medium"><Money cents={g.balanceteCents - g.planilhaCents} /></td></tr>)}
        </Table>
      </details>}
      <p className="mt-2">Os números da tela vêm do balancete, que é o oficial. Normalmente a diferença é uma despesa lançada no Real Valor depois que a planilha foi exportada: exporte a planilha de despesas de novo e importe.</p>
    </Alert>
  );
}
