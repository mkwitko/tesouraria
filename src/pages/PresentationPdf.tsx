import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Printer } from 'lucide-react';
import { dateBR, monthLong, monthShort, num } from '../components/format';
import { btnGhost, btnPrimary } from '../components/ui';
import { getSnapshot } from '../data/repo';
import { useAsync } from '../data/useAsync';
import { formatBRL } from '../domain/money';
import type { Cents, PresentationSnapshotV2 as S } from '../domain/types';
import { colLabel, tableTotal } from '../presentation/slides/v2';

const brl = (c: Cents) => formatBRL(c).replace('-', '−').replace('R$ ', 'R$\u00a0');
const STATUS = { saudavel: 'Saudável', atencao: 'Atenção', critico: 'Crítico' } as const;
const td = 'border-b border-line py-1.5 align-top';
const n = `${td} whitespace-nowrap pl-3 text-right tabular-nums`;

const PAGES = 4;
/** Folha A4 (print CSS em index.css: .pdf-page quebra a página); seções curtas dividem a folha. Rodapé na tela; na impressão, o @page. */
function Page({ s, n: k, children }: { s: S; n: number; children: ReactNode }) {
  return (
    <div className="pdf-page mx-auto my-6 flex min-h-[297mm] w-[210mm] max-w-full flex-col bg-white px-[16mm] py-[14mm] text-[10.5pt] leading-snug text-ink shadow-card print:min-h-0">
      <div className="flex-1 space-y-8">{children}</div>
      <p className="mt-8 border-t border-line pt-2 text-[8.5pt] text-ink-soft print:hidden">{footer(s)} · página {k} de {PAGES}</p>
    </div>
  );
}
const footer = (s: S) => `Tesouraria · ${monthLong(s.month)}${s.preliminary ? ' (prévio)' : ''} · gerada em ${new Date(s.createdAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}`;
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="break-inside-avoid-page">
      <h2 className="mb-3 border-b-2 border-ink pb-1.5 text-[14pt] font-bold">{title}</h2>
      {children}
    </section>
  );
}

/** Nulo com o mês importado = suprimido (menos de 5 contribuintes); sem o mês = —. */
const val = (c: Cents | null, exists = true) => (c === null ? (exists ? 'suprimido' : '—') : brl(c));

function Lines({ s, kind }: { s: S; kind: 'receita' | 'despesa' }) {
  const ls = kind === 'receita' ? s.receitas : s.despesas, prev = s.resumo.prev, cur = s.month;
  const total = tableTotal(s, kind);
  return (
    <table className="w-full">
      <thead><tr className="text-left text-[9pt] text-ink-soft"><th className="pb-1 font-semibold">Conta</th><th className="pb-1 font-semibold">Observação</th>{prev && <th className="pb-1 text-right font-semibold">{colLabel(prev)}</th>}<th className="pb-1 text-right font-semibold">{monthShort(cur)}</th></tr></thead>
      <tbody>
        {ls.map(l => (
          <tr key={l.code} className={l.level <= 4 ? 'font-semibold' : ''}>
            <td className={`${td} ${l.level > 4 ? 'pl-4' : ''}`}>{l.name}</td><td className={`${td} text-ink-soft`}>{l.note ?? ''}</td>
            {prev && <td className={`${n} text-ink-soft`}>{val(l.prevCents)}</td>}<td className={n}>{val(l.cents)}</td>
          </tr>
        ))}
        <tr className="font-bold"><td className="pt-2" colSpan={2}>Total</td>{prev && <td className="whitespace-nowrap pt-2 text-right tabular-nums">{val(kind === 'receita' ? (s.compare.prev?.ownReceitaCents ?? null) : ls.filter(l => l.level === 4).reduce((t, l) => t + (l.prevCents ?? 0), 0))}</td>}<td className="whitespace-nowrap pt-2 text-right tabular-nums">{brl(total)}</td></tr>
      </tbody>
      {kind === 'receita' && ls.some(l => l.code.endsWith('.*') || l.cents === null || l.prevCents === null) && <caption className="caption-bottom pt-3 text-left text-[9pt] text-ink-soft">Contribuições de menos de 5 sócios estão somadas em “agrupadas”; “suprimido” = menos de 5 contribuintes no mês.</caption>}
    </table>
  );
}

export default function PresentationPdf() {
  const { id = '' } = useParams();
  const { data: s, error, loading } = useAsync(() => getSnapshot(id), [id]);
  if (!s || s.version !== 2) {
    return <div className="grid min-h-screen place-items-center p-6 text-center text-lg">
      {loading ? <p role="status">Carregando…</p> : <p role="alert">{error ? `Erro: ${error}` : s ? 'PDF disponível só para apresentações geradas a partir de dezembro de 2026.' : 'Apresentação não encontrada.'} <Link to="/apresentacoes" className="underline">Voltar</Link></p>}
    </div>;
  }
  const rcols = [s.resumo.prev, s.resumo.cur].filter(x => !!x);
  const accounts = [...new Set(rcols.flatMap(c => c.accounts.map(a => a.name)))];
  const ccols = [s.compare.yoy, s.compare.prev, s.compare.cur].filter(x => !!x);
  const byLine = s.despesas.map(l => ({ l, items: s.expenses.filter(e => e.code === l.code).sort((a, b) => (a.date ? 0 : 1) - (b.date ? 0 : 1) || a.date.localeCompare(b.date)) })).filter(x => x.items.length);
  const base = s.projection.base[s.projection.base.length - 1];
  return (
    <div className="min-h-screen bg-canvas pb-6 print:bg-white print:p-0">
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-line bg-white px-4 py-3 print:hidden">
        <Link className={btnGhost} to={`/apresentacao/${id}`}><ArrowLeft aria-hidden className="size-4" />Voltar à apresentação</Link>
        <p className="text-sm text-muted">A4 com rodapé de data e página. Na janela de impressão, escolha “Salvar como PDF”.</p>
        <button className={btnPrimary} onClick={() => window.print()}><Printer aria-hidden className="size-4" />Imprimir ou salvar PDF</button>
      </div>
      <main aria-label="Demonstrativo para a ata">
        <style>{`@page { @bottom-center { content: "${footer(s).replace(/"/g, '')} · página " counter(page) " de " counter(pages); font: 8.5pt Inter, sans-serif; color: #374151; } }`}</style>
        <Page s={s} n={1}>
          <Section title="Demonstrativo financeiro">
            <table className="w-full">
              <thead><tr className="text-[9pt] text-ink-soft"><th className="pb-1 text-left font-semibold"><span className="sr-only">Item</span></th>{rcols.map(c => <th key={c.month} className="pb-1 text-right font-semibold">{colLabel(c)}</th>)}</tr></thead>
              <tbody>
                {([['Saldo anterior', 'openingCents'], ['Entradas', 'receitaCents'], ['Saídas', 'despesaCents'], ['Resultado do mês', 'resultCents']] as const).map(([label, k]) => (
                  <tr key={k} className={k === 'resultCents' ? 'font-semibold' : ''}><td className={td}>{label}</td>{rcols.map(c => <td key={c.month} className={n}>{brl(c[k])}</td>)}</tr>
                ))}
                {accounts.map(a => <tr key={a}><td className={td}>Saldo {a}</td>{rcols.map(c => <td key={c.month} className={n}>{brl(c.accounts.find(x => x.name === a)?.cents ?? 0)}</td>)}</tr>)}
                <tr className="font-bold"><td className={td}>Total em contas</td>{rcols.map(c => <td key={c.month} className={n}>{brl(c.totalAccountsCents)}</td>)}</tr>
              </tbody>
            </table>
            <dl className="mt-5 grid grid-cols-2 gap-x-8 gap-y-3">
              <div><dt className="text-[9pt] text-ink-soft">Saúde financeira</dt><dd className="font-semibold">{STATUS[s.health.status]} · reserva de {s.health.reserveMonths === null ? '—' : `${num(s.health.reserveMonths)} meses`} (meta {num(s.health.goalMonths)})</dd></div>
              <div><dt className="text-[9pt] text-ink-soft">Superávit próprio</dt><dd className="font-semibold tabular-nums">{brl(s.summary.surplusCents)}</dd></div>
              {s.contributorsCount !== null && <div><dt className="text-[9pt] text-ink-soft">Contribuintes no mês</dt><dd className="font-semibold">{s.contributorsCount}</dd></div>}
              {s.dues && <div><dt className="text-[9pt] text-ink-soft">Mensalidades ({monthShort(s.dues.month)})</dt><dd className="font-semibold">{s.dues.rate.toLocaleString('pt-BR')}% recebido · {brl(s.dues.openCents)} em aberto</dd></div>}
            </dl>
          </Section>
          <Section title="Entradas (sem repasses)"><Lines s={s} kind="receita" /></Section>
        </Page>
        <Page s={s} n={2}>
          <Section title="Saídas (sem repasses)"><Lines s={s} kind="despesa" /></Section>
          <Section title="Repasses (entram e saem)">
            {s.repasses.length === 0 ? <p className="text-ink-soft">Sem repasses no mês.</p> : (
              <table className="w-full">
                <thead><tr className="text-[9pt] text-ink-soft"><th className="pb-1 text-left font-semibold">Repasse</th><th className="pb-1 text-right font-semibold">Entrou</th><th className="pb-1 text-right font-semibold">Saiu</th><th className="pb-1 text-right font-semibold">Saldo</th></tr></thead>
                <tbody>{s.repasses.map(r => <tr key={r.name}><td className={td}>{r.name}</td><td className={n}>{val(r.receitaCents)}</td><td className={n}>{val(r.despesaCents)}</td><td className={`${n} font-semibold`}>{val(r.receitaCents === null || r.despesaCents === null ? null : r.receitaCents - r.despesaCents)}</td></tr>)}</tbody>
              </table>
            )}
          </Section>
          <Section title="Comparações (próprias: sem repasses e adiantamentos)">
            <table className="w-full">
              <thead><tr className="text-[9pt] text-ink-soft"><th className="pb-1 text-left font-semibold"><span className="sr-only">Indicador</span></th>{ccols.map(c => <th key={c.month} className="pb-1 text-right font-semibold">{colLabel(c)}</th>)}</tr></thead>
              <tbody>
                {([['Receita própria', 'ownReceitaCents'], ['Despesa própria', 'ownDespesaCents'], ['Superávit próprio', 'surplusCents'], ['Saldo em contas', 'accountsCents']] as const).map(([label, k]) => (
                  <tr key={k}><td className={td}>{label}</td>{ccols.map(c => <td key={c.month} className={n}>{val(c[k])}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </Section>
        </Page>
        <Page s={s} n={3}>
          <Section title="Saídas detalhadas">
            {byLine.length === 0 ? <p className="text-ink-soft">Sem despesas detalhadas.</p> : byLine.map(({ l, items }) => (
              <table key={l.code} className="mb-4 w-full break-inside-avoid">
                <caption className="pb-1 text-left font-semibold">{l.name}</caption>
                <tbody>{items.map((e, i) => <tr key={i}><td className={`${td} w-28 whitespace-nowrap pr-3 tabular-nums`}>{e.date ? dateBR(e.date) : '—'}</td><td className={`${td} ${e.date ? '' : 'text-ink-soft'}`}>{e.supplier || '—'}{!e.date && ' (total do mês)'}</td><td className={n}>{brl(e.cents)}</td></tr>)}</tbody>
              </table>
            ))}
          </Section>
        </Page>
        <Page s={s} n={4}>
          <Section title="Evolução e projeção">
            <table className="w-full">
              <thead><tr className="text-[9pt] text-ink-soft"><th className="pb-1 text-left font-semibold">Mês</th><th className="pb-1 text-right font-semibold">Receita própria</th><th className="pb-1 text-right font-semibold">Despesa própria</th><th className="pb-1 text-right font-semibold">Saldo em contas</th></tr></thead>
              <tbody>{s.series.map(p => <tr key={p.month}><td className={td}>{monthShort(p.month)}</td><td className={n}>{val(p.ownReceitaCents)}</td><td className={n}>{brl(p.ownDespesaCents)}</td><td className={n}>{brl(p.accountsCents)}</td></tr>)}</tbody>
            </table>
            {base && <p className="mt-4">Projeção (cenário base): saldo em contas de <strong className="tabular-nums">{brl(base.saldoCents)}</strong> em {monthLong(base.month)}{s.health.goalCents !== undefined && <> · meta de reserva {brl(s.health.goalCents)}</>}.</p>}
          </Section>
          <Section title="Pontos de atenção e próximos passos">
            {s.attention.length === 0 ? <p>Nenhum ponto de atenção neste mês.</p> : <ul className="list-disc space-y-1.5 pl-5">{s.attention.map((a, i) => <li key={i}>{a.replace(/R\$ /g, 'R$\u00a0')}</li>)}</ul>}
            <h3 className="mb-1 mt-5 font-semibold">Próximos passos</h3>
            <p className="whitespace-pre-line">{s.notes.trim() || 'Sem observações para este mês.'}</p>
            <p className="mt-6 text-[9pt] text-ink-soft">A partir das exportações do Real Valor (fonte contábil oficial). Só agregados; nenhum dado individual de sócio.</p>
          </Section>
        </Page>
      </main>
    </div>
  );
}
