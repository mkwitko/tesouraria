import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Download, GitMerge, HandHeart, Search, Target, Users } from 'lucide-react';
import { addMonths, monthLong, monthShort } from '../components/format';
import { Money } from '../components/Money';
import { Alert, CHART, Card, Empty, Kpis, Loading, PageHeader, SortHead, Table, Tag, btnGhost, btnPrimary, field, pill, sortBy, type Sort } from '../components/ui';
import { getRealValorTipos, listAliases, listDues, listMembers, listMonths, listReceipts, logExport, mergeMember } from '../data/repo';
import { useAsync } from '../data/useAsync';
import { aging, agingCsv, donationsByMember, isDonation, memberIndex, memberRows, overview, type MemberRow } from '../domain/memberAnalytics';
import { canonicalSlug } from '../domain/memberStats';

type Filter = 'todos' | 'atraso' | 'doadores';
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Sócios (admin): uma lista com mensalidade, regularidade, doações e último pagamento. Nada daqui vai para a apresentação. */
export default function Members() {
  const { data, error, loading, reload } = useAsync(async () => {
    const [months, members, aliases, dues, tipos] = await Promise.all([listMonths(), listMembers(), listAliases(), listDues(), getRealValorTipos()]);
    const last = months.at(-1)?.month, from = last ? addMonths(last, -11) : '';
    const receipts = (await Promise.all(months.filter(m => m.month >= from).map(m => listReceipts({ month: m.month })))).flat();
    return { months, members, aliases, dues, tipos, receipts, from };
  });
  const [filter, setFilter] = useState<Filter>('todos');
  const [sort, setSort] = useState<Sort<'name' | 'late' | 'reg' | 'donated' | 'last'>>(null);
  const [q, setQ] = useState(''), [sel, setSel] = useState<string[]>([]), [msg, setMsg] = useState<{ tone: 'info' | 'bad'; text: string } | null>(null), [merging, setMerging] = useState(false), [busy, setBusy] = useState(false);

  const an = useMemo(() => {
    if (!data || !data.months.length) return null;
    const ix = memberIndex(data.months, data.dues, data.aliases, data.members);
    const rows = memberRows(ix, donationsByMember(data.receipts, isDonation(data.tipos), data.aliases, data.from));
    const ov = overview(ix, 12), lastRate = [...ov].reverse().find(p => p.rateBp !== null), lastPayers = [...ov].reverse().find(p => p.payers !== null);
    return { ix, rows, ov, lastRate, lastPayers, debtors: aging(ix).rows };
  }, [data]);

  if (!data) return <><PageHeader title="Sócios" /><Loading loading={loading} error={error} /></>;
  if (!an) return <><PageHeader title="Sócios" /><Empty /></>;
  const { rows, ov, lastRate, lastPayers, debtors, ix } = an;
  const late = rows.filter(r => (r.late ?? 0) > 0), donors = rows.filter(r => r.donatedCents > 0);
  const donatedTotal = donors.reduce((s, r) => s + r.donatedCents, 0);
  const base = filter === 'atraso' ? late : filter === 'doadores' ? donors : rows;
  const shown = sortBy(base.filter(r => r.name.toLowerCase().includes(q.toLowerCase())), sort, { name: r => r.name, late: r => r.late, reg: r => r.regPct, donated: r => r.donatedCents, last: r => r.last });
  const pair = sel.length === 2 ? sel.map(s => rows.find(r => r.slug === s)!) : null;
  const head = (k: NonNullable<typeof sort>['key'], label: string) => <SortHead k={k} label={label} sort={sort} set={setSort} />;
  const chart = ov.filter(p => p.rateBp !== null).map(p => ({ month: p.month, pct: Math.round(p.rateBp! / 100) }));
  const span = ix.ref ? `${monthShort(addMonths(ix.ref, -11))} a ${monthShort(ix.ref)}` : '';

  const check = (r: MemberRow) => <input type="checkbox" className="size-5 shrink-0" aria-label={`Selecionar ${r.name} para mesclar`} checked={sel.includes(r.slug)} disabled={!sel.includes(r.slug) && sel.length >= 2} onChange={e => setSel(s => (e.target.checked ? [...s, r.slug] : s.filter(x => x !== r.slug)))} />;
  const status = (r: MemberRow) => r.late === null ? <span className="text-muted">Sem planilha</span> : r.late > 0 ? <Tag tone="bad" dot>{plural(r.late, 'mês em atraso', 'meses em atraso')}</Tag> : <Tag tone="ok" dot>Em dia</Tag>;

  async function merge(keep: string, drop: string) {
    if (canonicalSlug(keep, data!.aliases) === drop) { setMsg({ tone: 'bad', text: 'Mesclagem inválida: criaria um ciclo.' }); return; }
    if (!window.confirm('Mesclar os dois cadastros? As contribuições passam a ser somadas no cadastro mantido.')) return;
    try { await mergeMember(drop, keep); setSel([]); setMerging(false); setMsg({ tone: 'info', text: 'Cadastros mesclados.' }); reload(); } catch (e) { setMsg({ tone: 'bad', text: (e as Error).message }); }
  }
  async function exportCsv() {
    setBusy(true); setMsg(null);
    try {
      await logExport('inadimplencia-csv', debtors.length); // registro antes do download: sem registro, não há arquivo
      const url = URL.createObjectURL(new Blob([agingCsv(debtors)], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url; a.download = `em-atraso-${ix.ref ?? ''}.csv`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 0);
      setMsg({ tone: 'info', text: `Lista com ${plural(debtors.length, 'sócio', 'sócios')} baixada. O download ficou registrado com o seu e-mail e a hora.` });
    } catch (e) { setMsg({ tone: 'bad', text: `Não foi possível baixar: ${(e as Error).message}. Nada foi baixado.` }); } finally { setBusy(false); }
  }

  return (
    <>
      <PageHeader title="Sócios" sub="Quem paga em dia, quem está em atraso e quem doa. Só o administrador vê esta página; nada dela vai para a apresentação." />
      <div className="space-y-5">
        <Kpis items={[
          { label: lastPayers ? `Pagaram em ${monthLong(lastPayers.month)}` : 'Pagaram no mês', icon: Users, value: lastPayers?.payers ?? '—', hint: 'Sócios com ao menos um recibo no mês' },
          { label: 'Mensalidades pagas', icon: Target, value: lastRate ? `${Math.round(lastRate.rateBp! / 100)}%` : '—', hint: lastRate ? `Do previsto em ${monthLong(lastRate.month)}` : 'Sem planilha de Mensalidades' },
          { label: 'Doado em 12 meses', icon: HandHeart, cents: donatedTotal, hint: plural(donors.length, 'sócio doou', 'sócios doaram') },
        ]} />

        {chart.length > 1 && <Card icon={Target} title="Mensalidades pagas por mês" note="Quanto do previsto na planilha foi pago. O mês em andamento fica de fora.">
          <div role="img" aria-label={`Mensalidades pagas por mês, de ${monthShort(chart[0].month)} a ${monthShort(chart.at(-1)!.month)}: ${chart.map(c => `${monthShort(c.month)} ${c.pct}%`).join(', ')}`} className="h-44 w-full">
            <ResponsiveContainer>
              <BarChart data={chart} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="20%">
                <CartesianGrid vertical={false} stroke={CHART.grid} />
                <XAxis dataKey="month" tickFormatter={monthShort} tick={{ fontSize: 12, fill: CHART.tick }} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={12} />
                <YAxis domain={[0, 100]} ticks={[0, 50, 100]} tickFormatter={v => `${v}%`} tick={{ fontSize: 12, fill: CHART.tick }} axisLine={false} tickLine={false} width={44} />
                <Tooltip cursor={{ fill: CHART.cursor }} content={({ active, payload }) => {
                  const p = active ? payload?.[0]?.payload as { month: string; pct: number } | undefined : undefined;
                  return p ? <div className="rounded-xl bg-night px-3.5 py-2.5 text-xs text-white shadow-pop"><p className="font-semibold">{monthLong(p.month)}</p><p>{p.pct}% pago</p></div> : null;
                }} />
                <Bar dataKey="pct" radius={[4, 4, 0, 0]} isAnimationActive={false}>{chart.map((c, i) => <Cell key={c.month} fill={i === chart.length - 1 ? CHART.accent : CHART.pale} />)}</Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>}

        <Card icon={Users} title="Lista de sócios" note={merging ? 'Marque os dois cadastros duplicados e escolha qual manter.' : `Meses pagos e doações de ${span}. Toque no cabeçalho para ordenar.`} actions={<>
          <button className={merging ? btnPrimary : btnGhost} aria-pressed={merging} onClick={() => { setMerging(m => !m); setSel([]); }}><GitMerge aria-hidden className="size-4" />{merging ? 'Concluir mesclagem' : 'Mesclar cadastros'}</button>
          {debtors.length > 0 && <button className={btnGhost} disabled={busy} onClick={() => void exportCsv()}><Download aria-hidden className="size-4" />Baixar lista em atraso</button>}
        </>}>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Mostrar">
              {([['todos', 'Todos', rows.length], ['atraso', 'Em atraso', late.length], ['doadores', 'Doadores', donors.length]] as const).map(([k, l, n]) => <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)} className={pill(filter === k)}>{l} <span className="tabular-nums opacity-75">{n}</span></button>)}
            </div>
            <label className="relative w-full sm:ml-auto sm:w-64"><span className="sr-only">Buscar sócio</span><Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><input className={`${field} w-full pl-9`} value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar por nome" /></label>
          </div>
          {msg && <div className="mb-3"><Alert tone={msg.tone}>{msg.text}</Alert></div>}
          {sel.length > 0 && (
            <div role="region" aria-label="Mesclar cadastros" className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-accent/25 bg-accent-soft p-3 text-sm">
              <GitMerge aria-hidden className="size-4 text-accent" />
              {pair ? <>
                <span className="font-medium">Manter qual cadastro?</span>
                <button className={btnPrimary} onClick={() => void merge(pair[0].slug, pair[1].slug)}>Manter {pair[0].name}</button>
                <button className={btnPrimary} onClick={() => void merge(pair[1].slug, pair[0].slug)}>Manter {pair[1].name}</button>
              </> : <span className="font-medium">1 selecionado · marque outro cadastro para mesclar</span>}
              <button className={`${btnGhost} ml-auto`} onClick={() => setSel([])}>Limpar</button>
            </div>
          )}
          {shown.length === 0 ? <p className="text-sm text-muted">Nenhum sócio nesta lista.</p> : <>
            <ul className="divide-y divide-line rounded-xl border border-line sm:hidden" aria-label="Lista de sócios">
              {shown.map(r => (
                <li key={r.slug} className="flex items-center gap-3 px-3.5 py-3">
                  {merging && check(r)}
                  <div className="min-w-0 flex-1">
                    <Link className="block truncate font-medium text-accent underline" to={`/socios/${r.slug}`}>{r.name}</Link>
                    <p className="mt-0.5 text-xs text-muted">Meses pagos {r.regPct === null ? '—' : `${r.regPct}%`}{r.donatedCents > 0 && <> · doou <Money cents={r.donatedCents} /></>}</p>
                  </div>
                  {status(r)}
                </li>
              ))}
            </ul>
            <div className="max-sm:hidden">
              <Table caption="Lista de sócios" head={[...(merging ? [''] : []), head('name', 'Nome'), head('late', 'Mensalidade'), head('reg', 'Meses pagos'), head('donated', 'Doou em 12 meses'), head('last', 'Último pagamento')]}>
                {shown.map(r => (
                  <tr key={r.slug}>
                    {merging && <td>{check(r)}</td>}
                    <td><Link className="font-medium text-accent underline" to={`/socios/${r.slug}`}>{r.name}</Link></td>
                    <td>{status(r)}</td>
                    <td>{r.regPct === null ? '—' : `${r.regPct}%`}</td>
                    <td>{r.donatedCents > 0 ? <Money cents={r.donatedCents} /> : <span className="text-muted">—</span>}</td>
                    <td>{r.last ? monthShort(r.last) : '—'}</td>
                  </tr>
                ))}
              </Table>
            </div>
          </>}
        </Card>
      </div>
    </>
  );
}
