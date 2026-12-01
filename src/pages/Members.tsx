import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { GitMerge, Search, Users } from 'lucide-react';
import { AgingTab, DuesForecastTab, MovementTab, OverviewTab, RiskTab } from './MembersAnalytics';
import { addMonths, monthShort } from '../components/format';
import { Money } from '../components/Money';
import { Alert, Card, Empty, Loading, PageHeader, SortHead, Table, Tag, btnGhost, btnPrimary, field, pill, sortBy, type Sort } from '../components/ui';
import { getDuesTargetBp, getHealthSettings, listAliases, listDues, listForecastItems, listMembers, listMonths, mergeMember } from '../data/repo';
import { useAsync } from '../data/useAsync';
import { openOf } from '../domain/dues';
import { memberIndex, overview } from '../domain/memberAnalytics';
import { canonicalSlug } from '../domain/memberStats';

const TABS = [['visao', 'Visão geral'], ['inadimplencia', 'Inadimplência'], ['movimento', 'Movimento'], ['projecao', 'Projeção de mensalidades'], ['risco', 'Risco']] as const;
type TabKey = (typeof TABS)[number][0];

export default function Members() {
  const { data, error, loading, reload } = useAsync(() => Promise.all([listMonths(), listMembers(), listAliases(), listDues(), getHealthSettings(), listForecastItems(), getDuesTargetBp()]));
  const [params, setParams] = useSearchParams();
  const tab: TabKey = TABS.some(([k]) => k === params.get('aba')) ? (params.get('aba') as TabKey) : 'visao';
  const [sort, setSort] = useState<Sort<'name' | 'total' | 'last' | 'without' | 'open'>>(null);
  const [q, setQ] = useState(''), [sel, setSel] = useState<string[]>([]), [msg, setMsg] = useState('');

  const rows = useMemo(() => {
    if (!data || !data[0].length) return [];
    const [months, members, aliases, dues] = data;
    const open = new Map<string, number>(); // canônico → em aberto
    for (const [slug, d] of Object.entries(dues)) { const k = canonicalSlug(slug, aliases); open.set(k, (open.get(k) ?? 0) + openOf(d)); }
    const last = months[months.length - 1].month, from = addMonths(last, -11);
    const win = months.filter(m => m.month >= from);
    const tot = new Map<string, Map<string, number>>(); // canônico → mês → centavos
    for (const m of months) for (const [slug, c] of Object.entries(m.memberTotals)) {
      const k = canonicalSlug(slug, aliases);
      const mm = tot.get(k) ?? new Map<string, number>();
      mm.set(m.month, (mm.get(m.month) ?? 0) + c);
      tot.set(k, mm);
    }
    const names = new Map(members.map(x => [x.slug, x.name]));
    return [...new Set([...members.filter(x => !aliases[x.slug]).map(x => x.slug), ...tot.keys(), ...open.keys()])].map(slug => {
      const mm = tot.get(slug) ?? new Map<string, number>();
      const contributed = [...mm].filter(([, c]) => c > 0).map(([m]) => m).sort();
      return {
        slug, name: names.get(slug) ?? dues[slug]?.name ?? slug, openCents: open.get(slug) ?? null,
        total12: win.reduce((s, m) => s + (mm.get(m.month) ?? 0), 0),
        last: contributed.at(-1) ?? null,
        without: win.filter(m => (mm.get(m.month) ?? 0) <= 0).length, winSize: win.length,
      };
    }).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true, sensitivity: 'base' }));
  }, [data]);

  const an = useMemo(() => {
    if (!data || !data[0].length) return null;
    const ix = memberIndex(data[0], data[3], data[2], data[1]);
    return { ix, ov: overview(ix, 24), noDues: ix.dues.size ? [...ix.receipts.keys()].filter(k => !ix.dues.has(k)).length : 0 };
  }, [data]);

  if (!data) return <><PageHeader title="Sócios" /><Loading loading={loading} error={error} /></>;
  if (!data[0].length) return <><PageHeader title="Sócios" /><Empty /></>;
  const aliases = data[2];
  const shown = sortBy(rows.filter(r => r.name.toLowerCase().includes(q.toLowerCase())), sort, { name: r => r.name, total: r => r.total12, last: r => r.last, without: r => r.without, open: r => r.openCents });
  const pair = sel.length === 2 ? sel.map(s => rows.find(r => r.slug === s)!) : null;
  const openTotal = rows.reduce((s, r) => s + (r.openCents ?? 0), 0), withOpen = rows.filter(r => (r.openCents ?? 0) > 0).length;
  const winSize = rows[0]?.winSize ?? 0;
  const head = (k: NonNullable<typeof sort>['key'], label: string) => <SortHead k={k} label={label} sort={sort} set={setSort} />;

  async function merge(keep: string, drop: string) {
    if (canonicalSlug(keep, aliases) === drop) { setMsg('Mesclagem inválida: criaria um ciclo.'); return; }
    if (!window.confirm('Mesclar os dois cadastros? As contribuições passam a ser somadas no cadastro mantido.')) return;
    try { await mergeMember(drop, keep); setSel([]); setMsg('Cadastros mesclados.'); reload(); } catch (e) { setMsg((e as Error).message); }
  }

  return (
    <>
      <PageHeader title="Sócios" sub="Acesso restrito ao administrador. Recibos vêm dos meses importados; previsto, pago e em aberto vêm da planilha de Mensalidades. Nada desta página entra na apresentação." />
      <nav aria-label="Seções de sócios" className="-mx-4 mb-5 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <ul className="flex w-max gap-2 sm:w-auto sm:flex-wrap">
          {TABS.map(([k, label]) => <li key={k}><Link to={k === 'visao' ? '/socios' : `/socios?aba=${k}`} aria-current={tab === k ? 'page' : undefined} onClick={e => { e.preventDefault(); setParams(k === 'visao' ? {} : { aba: k }); }} className={pill(tab === k)}>{label}</Link></li>)}
        </ul>
      </nav>
      {an && tab === 'inadimplencia' && <AgingTab ix={an.ix} lastMonth={data[0][data[0].length - 1].month} noDues={an.noDues} />}
      {an && tab === 'movimento' && <MovementTab ix={an.ix} />}
      {an && tab === 'projecao' && <DuesForecastTab ov={an.ov} months={data[0]} settings={data[4]} items={data[5]} targetBp={data[6]} onSaved={reload} />}
      {an && tab === 'risco' && <RiskTab ix={an.ix} noDues={an.noDues} />}
      {tab === 'visao' && <div className="space-y-5">
        {an && <OverviewTab ov={an.ov} totalOpen={openTotal} withOpen={withOpen} />}
        <Card icon={Users} title="Cadastro" note="Toque no cabeçalho para ordenar. Marque dois cadastros para mesclar duplicados." actions={
          <label className="relative w-full sm:w-64"><span className="sr-only">Buscar sócio</span><Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><input className={`${field} w-full pl-9`} value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar por nome" /></label>
        }>
          {msg && <div className="mb-3"><Alert tone="info">{msg}</Alert></div>}
          {sel.length > 0 && (
            <div role="region" aria-label="Mesclar cadastros" className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-accent/25 bg-accent-soft p-3 text-sm">
              <GitMerge aria-hidden className="size-4 text-accent" />
              {pair ? <>
                <span className="font-medium">Manter qual cadastro?</span>
                <button className={btnPrimary} onClick={() => void merge(pair[0].slug, pair[1].slug)}>Manter {pair[0].name}</button>
                <button className={btnPrimary} onClick={() => void merge(pair[1].slug, pair[0].slug)}>Manter {pair[1].name}</button>
              </> : <span className="font-medium">1 selecionado · marque outro cadastro para mesclar</span>}
              <button className={`${btnGhost} ml-auto`} onClick={() => setSel([])}>Cancelar</button>
            </div>
          )}
          <Table caption="Lista de sócios" head={['', head('name', 'Nome'), head('total', `Recibos ${winSize} meses`), head('last', 'Último recibo'), head('without', 'Meses sem recibo'), <span key="o" className="block text-right">{head('open', 'Em aberto')}</span>]}>
            {shown.map(r => (
              <tr key={r.slug}>
                <td><input type="checkbox" className="size-5" aria-label={`Selecionar ${r.name} para mesclar`} checked={sel.includes(r.slug)} disabled={!sel.includes(r.slug) && sel.length >= 2} onChange={e => setSel(s => (e.target.checked ? [...s, r.slug] : s.filter(x => x !== r.slug)))} /></td>
                <td><Link className="font-medium text-accent underline" to={`/socios/${r.slug}`}>{r.name}</Link></td>
                <td><Money cents={r.total12} /></td>
                <td>{r.last ? monthShort(r.last) : '—'}</td>
                <td>{r.without} de {r.winSize}</td>
                <td className="text-right">{r.openCents === null ? <span className="text-muted">—</span> : r.openCents > 0 ? <Tag tone="bad" dot><Money cents={r.openCents} /><span className="sr-only"> em aberto</span></Tag> : <Tag tone="ok" dot>em dia</Tag>}</td>
              </tr>
            ))}
          </Table>
        </Card>
      </div>}
    </>
  );
}
