import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, ArrowUpDown, Search } from 'lucide-react';
import { addMonths, monthShort } from '../components/format';
import { Money } from '../components/Money';
import { Alert, Card, Empty, Loading, PageHeader, Table, btnGhost, btnPrimary, field } from '../components/ui';
import { listAliases, listDues, listMembers, listMonths, mergeMember } from '../data/repo';
import { useAsync } from '../data/useAsync';
import { openOf } from '../domain/dues';
import { canonicalSlug } from '../domain/memberStats';

export default function Members() {
  const { data, error, loading, reload } = useAsync(() => Promise.all([listMonths(), listMembers(), listAliases(), listDues()]));
  const [sortOpen, setSortOpen] = useState<'asc' | 'desc' | null>(null);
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

  if (!data) return <><PageHeader title="Sócios" /><Loading loading={loading} error={error} /></>;
  if (!data[0].length) return <><PageHeader title="Sócios" /><Empty /></>;
  const aliases = data[2];
  const shown = rows.filter(r => r.name.toLowerCase().includes(q.toLowerCase())).sort((a, b) => (sortOpen ? (sortOpen === 'asc' ? 1 : -1) * ((a.openCents ?? -1) - (b.openCents ?? -1)) : 0));
  const pair = sel.length === 2 ? sel.map(s => rows.find(r => r.slug === s)!) : null;

  async function merge(keep: string, drop: string) {
    if (canonicalSlug(keep, aliases) === drop) { setMsg('Mesclagem inválida: criaria um ciclo.'); return; }
    if (!window.confirm('Mesclar os dois cadastros? As contribuições passam a ser somadas no cadastro mantido.')) return;
    try { await mergeMember(drop, keep); setSel([]); setMsg('Cadastros mesclados.'); reload(); } catch (e) { setMsg((e as Error).message); }
  }

  return (
    <>
      <PageHeader title="Sócios" sub="Acesso restrito. Total dos últimos 12 meses importados." />
      <Card>
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <label className="text-sm font-medium">Buscar<span className="relative mt-1 block"><Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><input className={`${field} w-64 pl-9`} value={q} onChange={e => setQ(e.target.value)} placeholder="Nome" /></span></label>
          <p className="ml-auto text-sm text-muted">{shown.length} sócios · marque 2 para mesclar duplicados</p>
        </div>
        {msg && <div className="mb-3"><Alert tone="info">{msg}</Alert></div>}
        {pair && (
          <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl bg-accent-soft p-3 text-sm">
            <span>Manter:</span>
            <button className={btnPrimary} onClick={() => void merge(pair[0].slug, pair[1].slug)}>{pair[0].name}</button>
            <button className={btnPrimary} onClick={() => void merge(pair[1].slug, pair[0].slug)}>{pair[1].name}</button>
            <button className={btnGhost} onClick={() => setSel([])}>Cancelar</button>
          </div>
        )}
        <Table caption="Lista de sócios" head={['', 'Nome', 'Total 12 meses', 'Última contribuição', 'Meses sem contribuição', <button key="o" className="inline-flex items-center gap-1 rounded font-medium hover:text-ink" aria-label={`Em aberto, ordenar ${sortOpen === 'desc' ? 'crescente' : 'decrescente'}`} onClick={() => setSortOpen(s => (s === 'desc' ? 'asc' : 'desc'))}>Em aberto {sortOpen === 'desc' ? <ArrowDown aria-hidden className="size-3.5" /> : sortOpen === 'asc' ? <ArrowUp aria-hidden className="size-3.5" /> : <ArrowUpDown aria-hidden className="size-3.5" />}</button>]}>
          {shown.map(r => (
            <tr key={r.slug}>
              <td className="px-2 py-1.5"><input type="checkbox" className="size-5" aria-label={`Selecionar ${r.name} para mesclar`} checked={sel.includes(r.slug)} disabled={!sel.includes(r.slug) && sel.length >= 2} onChange={e => setSel(s => (e.target.checked ? [...s, r.slug] : s.filter(x => x !== r.slug)))} /></td>
              <td className="px-2 py-1.5"><Link className="font-medium text-accent underline" to={`/socios/${r.slug}`}>{r.name}</Link></td>
              <td className="px-2 py-1.5"><Money cents={r.total12} /></td>
              <td className="px-2 py-1.5">{r.last ? monthShort(r.last) : '—'}</td>
              <td className="px-2 py-1.5">{r.without} de {r.winSize}</td>
              <td className="px-2 py-1.5">{r.openCents === null ? '—' : <Money cents={r.openCents} />}</td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
