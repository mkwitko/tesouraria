import { useEffect, useMemo, useState, type DragEvent } from 'react';
import { monthShort } from '../components/format';
import { Money } from '../components/Money';
import { CheckCircle2, AlertTriangle, CalendarRange, FileX2, UploadCloud, XCircle } from 'lucide-react';
import { Alert, EmptyState, PageHeader, Table, Tag, btnGhost, btnPrimary, field } from '../components/ui';
import { filesEnabled, uploadFile } from '../data/files';
import { listAliases, listDuesMonthly, listMembers, listMonths, saveDues, saveMonthBundle, seedDefaults } from '../data/repo';
import type { DuesImport } from '../domain/dues';
import { buildMonthSummary } from '../domain/summary';
import { groupFilesByMonth, importBlockers, type MonthBundle, type ParsedFile } from '../import/bundle';
import { bundleChecklist, splitErrors, STATE_TEXT, type ReadError } from '../import/checklist';
import { mimeOf, parseFile, sniffFile } from '../import/parseFile';

const monthOptions = () => {
  const now = new Date();
  return Array.from({ length: 36 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
};

type Result = { ok: boolean; text: string };

export default function Import() {
  const [files, setFiles] = useState<ParsedFile[]>([]);
  const [errors, setErrors] = useState<ReadError[]>([]); // erros de leitura (removíveis)
  const [override, setOverride] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<Record<string, boolean | undefined>>({});
  const [reading, setReading] = useState(false), [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [results, setResults] = useState<Record<string, Result>>({});

  const [lastDues, setLastDues] = useState<{ from: string; to: string } | null | undefined>(undefined); // undefined = carregando
  const [knownMembers, setKnownMembers] = useState<Set<string> | null>(null);
  const [duesResult, setDuesResult] = useState<Result | null>(null);
  const [duesBusy, setDuesBusy] = useState(false);
  const loadLastDues = () => listDuesMonthly().then(a => setLastDues(a.length ? { from: a[0].month, to: a[a.length - 1].month } : null)).catch(() => setLastDues(null));
  useEffect(() => { void loadLastDues(); }, []);
  const duesFiles = files.filter(f => f.kind === 'mensalidades');
  useEffect(() => { if (duesFiles.length && !knownMembers) Promise.all([listMembers(), listAliases()]).then(([m, al]) => setKnownMembers(new Set([...m.map(x => x.slug), ...Object.keys(al)]))).catch(() => setKnownMembers(new Set())); }, [duesFiles.length, knownMembers]);

  const bundles = useMemo(() => [...groupFilesByMonth(files.map(f => (override[f.sha256] ? { ...f, month: override[f.sha256] } : f))).values()].sort((a, b) => a.month.localeCompare(b.month)), [files, override]);
  const [finals, setFinals] = useState<Set<string>>(new Set()); // meses já gravados com balancete final
  const loadFinals = () => listMonths().then(ms => setFinals(new Set(ms.filter(m => !m.balancete.preliminary).map(m => m.month)))).catch(() => undefined);
  useEffect(() => { void loadFinals(); }, []);
  const blocked = (b: MonthBundle) => importBlockers(b, errors.length, finals).length > 0;
  const isOn = (b: MonthBundle) => !blocked(b) && (selected[b.month] ?? b.problems.length === 0);
  const chosen = bundles.filter(isOn);

  async function add(list: FileList | File[]) {
    setReading(true);
    const ok: ParsedFile[] = [], bad: ReadError[] = [];
    for (const f of Array.from(list)) {
      try { ok.push(await parseFile(f)); } catch (e) { bad.push({ name: f.name, message: (e as Error).message.slice(0, 120), ...(await sniffFile(f)) }); }
    }
    setFiles(prev => { const seen = new Set(prev.map(p => p.sha256)); return [...prev, ...ok.filter(o => !seen.has(o.sha256) && seen.add(o.sha256))]; });
    setErrors(prev => [...prev, ...bad]);
    setReading(false);
  }
  const onDrop = (e: DragEvent) => { e.preventDefault(); setDragging(false); void add(e.dataTransfer.files); };

  async function run() {
    setResults({});
    setProgress({ done: 0, total: chosen.length });
    await seedDefaults();
    for (const [i, b] of chosen.entries()) {
      try {
        const mine = files.filter(f => belongs(f, b));
        const hashes: Record<string, string> = {};
        for (const f of mine) if (f.kind !== 'anexo') hashes[f.kind] = f.sha256;
        const summary = buildMonthSummary(b.balancete!, b.receipts ?? [], b.expenses ?? [], hashes, new Date().toISOString());
        await saveMonthBundle(b, summary);
        let text = 'Importado.';
        if (filesEnabled()) {
          let fail = 0;
          for (const f of mine) {
            try { await uploadFile(b.month, f.sha256, new File([f.buf], f.name, { type: mimeOf(f.name) })); } catch { fail++; }
          }
          if (fail) text += ` ${fail} arquivo(s) não foram enviados ao armazenamento.`;
        } else text += ' Arquivos não enviados: armazenamento de documentos não configurado.';
        setResults(r => ({ ...r, [b.month]: { ok: true, text } }));
        void loadFinals();
      } catch (e) {
        setResults(r => ({ ...r, [b.month]: { ok: false, text: `Falha: ${(e as Error).message.slice(0, 120)}` } }));
      }
      setProgress({ done: i + 1, total: chosen.length });
    }
  }
  // arquivos de um pacote: tipos únicos pelo dado carregado, anexos pela lista do pacote
  const belongs = (f: ParsedFile, b: MonthBundle) => f.kind === 'anexo' ? b.attachments.some(a => a.sha256 === f.sha256) : !!b.sources?.some(s => s.sha256 === f.sha256);

  async function runDues(d: DuesImport) {
    setDuesBusy(true); setDuesResult(null);
    try { await saveDues(d); setDuesResult({ ok: true, text: 'Mensalidades importadas.' }); await loadLastDues(); } catch (e) { setDuesResult({ ok: false, text: `Falha: ${(e as Error).message.slice(0, 120)}` }); }
    setDuesBusy(false);
  }

  const running = progress !== null && progress.done < progress.total;
  const label = (m: string) => (m === 'sem-mes' ? 'Sem mês' : monthShort(m));
  const why = errors.length ? 'remova os arquivos com erro acima' : bundles.some(blocked) ? 'os meses estão bloqueados (veja Problemas)' : 'nenhum mês marcado';
  return (
    <section className="space-y-5">
      <PageHeader title="Importar" sub="Exportações do Real Valor e do banco, um mês por vez. Confira a lista de cada mês antes de confirmar." />
      {!filesEnabled() && (
        <Alert tone="warn">
          <details><summary className="cursor-pointer font-medium">Os dados importam normalmente; os arquivos originais não serão guardados. <span className="underline">Saiba mais</span></summary>
            <p className="mt-1">O armazenamento de documentos ainda não foi configurado, então os originais e os anexos não ficam disponíveis em Documentos. Peça ao administrador do sistema para configurar o armazenamento.</p>
          </details>
        </Alert>
      )}

      <div onDragOver={e => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop} className={`rounded-[var(--radius-card)] border-2 border-dashed px-6 py-10 text-center transition-colors ${dragging ? 'border-accent bg-accent-soft' : 'border-line-strong bg-white hover:border-accent'}`}>
        <span aria-hidden className={`mx-auto mb-3 grid size-12 place-items-center rounded-2xl border transition-colors ${dragging ? 'border-accent bg-white text-accent' : 'border-line bg-accent-soft text-accent'}`}><UploadCloud className="size-6" strokeWidth={1.75} /></span>
        <p className="font-semibold">{dragging ? 'Solte para ler os arquivos' : 'Arraste os arquivos do mês para cá'}</p>
        <p className="mx-auto mb-4 mt-1 max-w-[60ch] text-sm text-muted">Balancete (PDF ou XLSX), Receitas, Despesas e Forma de pagamento (XLSX), extrato (OFX), Mensalidades (XLSX) e anexos.</p>
        <label className={`${btnPrimary} cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent`}>
          Escolher arquivos
          <input type="file" multiple className="sr-only" onChange={e => { if (e.target.files) void add(e.target.files); e.target.value = ''; }} />
        </label>
        {reading && <p role="status" className="mt-3 text-sm text-muted">Lendo arquivos…</p>}
      </div>

      {errors.length > 0 && (
        <div role="alert" className="rounded-[var(--radius-card)] border border-bad/25 bg-white p-4 text-sm shadow-card sm:p-5">
          <p className="flex items-center gap-2 font-semibold text-ink"><XCircle aria-hidden className="size-5 text-bad" />Remova ou corrija os arquivos com erro para continuar</p>
          {([['Erro de leitura · mês identificado', splitErrors(errors).withMonth], ['Não reconhecidos · sem mês identificado', splitErrors(errors).unplaced]] as const).map(([title, list]) => list.length > 0 && (
            <div key={title} className="mt-3">
              <p className="text-xs font-medium text-muted">{title}</p>
              <ul className="mt-1 divide-y divide-line">{list.map(e => (
                <li key={e.name + e.message} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0"><span className="flex items-center gap-1.5 font-medium text-bad"><FileX2 aria-hidden className="size-4 shrink-0" /><span className="break-all">{e.name}</span>{e.month && <span className="font-normal text-muted">· {monthShort(e.month)}</span>}</span><span className="mt-0.5 block text-muted">{e.message}</span></span>
                  <button className={`${btnGhost} min-h-8 shrink-0 px-2.5 py-1`} onClick={() => setErrors(x => x.filter(y => y !== e))}>Remover</button>
                </li>))}
              </ul>
            </div>
          ))}
        </div>
      )}
      {files.length > 0 && (
        <details className="rounded-xl border border-line bg-white px-4 py-3 text-sm">
          <summary className="cursor-pointer font-medium">{files.length} arquivo(s) carregados</summary>
          <ul className="mt-2 divide-y divide-line">{files.map(f => <li key={f.sha256} className="flex items-center justify-between gap-2 py-1.5"><span className="min-w-0 break-all">{f.name} <span className="text-muted">({f.kind})</span></span><button className={`${btnGhost} min-h-8 shrink-0 px-2.5 py-1`} aria-label={`Remover ${f.name}`} onClick={() => setFiles(x => x.filter(y => y.sha256 !== f.sha256))}>Remover</button></li>)}</ul>
        </details>
      )}

      {bundles.length > 0 && (
        <div className="rounded-[var(--radius-card)] border border-line bg-white p-4 shadow-card sm:p-5">
          <h2 className="mb-3 flex items-center gap-2 text-[1.0625rem] font-semibold tracking-tight"><CalendarRange aria-hidden className="size-5 text-accent" />Meses encontrados</h2>
          <Table wrap caption="Meses encontrados nos arquivos" head={['Importar', 'Mês', 'Arquivos', 'Receitas (planilha / balancete)', 'Despesas (planilha / balancete)', 'Problemas']}>
            {bundles.map(b => {
              const xr = b.receipts?.reduce((s, r) => s + r.items.reduce((t, i) => t + i.cents, 0), 0), xd = b.expenses?.reduce((s, e) => s + e.cents, 0);
              const r = results[b.month];
              const blocks = importBlockers(b, 0, finals).filter(x => /prévio/.test(x));
              const errs = errors.filter(e => e.month === b.month);
              const cmp = (x: number | undefined, bal: number | undefined) => x === undefined ? <span className="text-muted">—</span> : (
                <span className="inline-flex flex-wrap items-center justify-end gap-x-1.5 sm:justify-start"><Money cents={x} /><span className="text-muted">/</span>{bal === undefined ? '—' : <Money cents={bal} />}{bal !== undefined && (x === bal ? <CheckCircle2 role="img" aria-label="confere" className="size-4 text-ok" /> : <AlertTriangle role="img" aria-label="não confere" className="size-4 text-warn" />)}</span>
              );
              return (
                <tr key={b.month} className="align-top">
                  <td><input type="checkbox" aria-label={`Importar ${label(b.month)}`} disabled={blocked(b) || running} checked={isOn(b)} onChange={e => setSelected(s => ({ ...s, [b.month]: e.target.checked }))} className="size-5" /></td>
                  <td className="whitespace-nowrap font-semibold">{label(b.month)}</td>
                  <td className="m-stack w-[38%]">
                    {b.month !== 'sem-mes' && (
                      <ul className="w-full space-y-1.5" aria-label={`Documentos de ${label(b.month)}`}>
                        {bundleChecklist(b, errors).map(d => (
                          <li key={d.key} className="text-left">
                            <span className="flex items-center justify-between gap-3">
                              <span className="min-w-0"><span className="font-medium">{d.label}</span>{d.level === 'recomendado' && <span className="text-xs text-muted"> · recomendado{d.state === 'faltando' ? ', não bloqueia' : ''}</span>}</span>
                              <Tag dot tone={d.state === 'recebido' ? 'ok' : d.state === 'erro' || d.level === 'obrigatório' ? 'bad' : 'warn'}>{STATE_TEXT[d.state]}</Tag>
                            </span>
                            {d.detail && <span className={`block break-all text-xs ${d.state === 'erro' ? 'text-bad' : 'text-muted'}`}>{d.detail}</span>}
                          </li>
                        ))}
                      </ul>
                    )}
                    {b.attachments.length > 0 && <p className="mt-1.5 text-xs text-muted">{b.attachments.length} anexo(s)</p>}
                    {b.month === 'sem-mes' && b.attachments.map(a => (
                      <label key={a.sha256} className="mt-1 block text-xs">Mês de um anexo
                        <select className={`${field} ml-1 w-auto py-1`} value="" onChange={e => e.target.value && setOverride(o => ({ ...o, [a.sha256]: e.target.value }))}>
                          <option value="">Escolher…</option>{monthOptions().map(m => <option key={m} value={m}>{monthShort(m)}</option>)}
                        </select>
                      </label>))}
                  </td>
                  <td>{cmp(xr, b.balancete?.totalReceitasCents)}</td>
                  <td>{cmp(xd, b.balancete?.totalDespesasCents)}</td>
                  <td className="m-stack w-[20%]">
                    <div className="space-y-1.5 text-left">
                      {blocks.map(x => <p key={x} role="alert" className="flex items-start gap-1.5 font-semibold text-bad"><XCircle aria-hidden className="mt-0.5 size-4 shrink-0" />Bloqueado: {x}.</p>)}
                      {errs.length > 0 && <p className="flex items-start gap-1.5 font-semibold text-bad"><XCircle aria-hidden className="mt-0.5 size-4 shrink-0" />{errs.length} arquivo(s) com erro de leitura</p>}
                      {b.problems.length > 0 && <ul className="list-disc space-y-0.5 pl-4 text-bad">{b.problems.map(p => <li key={p}>{p}</li>)}</ul>}
                      {!blocks.length && !errs.length && !b.problems.length && <Tag dot tone="ok">Nenhum problema</Tag>}
                      {b.warnings.length > 0 && <details className="text-warn"><summary className="cursor-pointer">Avisos ({b.warnings.length})</summary><ul className="list-disc pl-4">{b.warnings.slice(0, 20).map(w => <li key={w}>{w}</li>)}{b.warnings.length > 20 && <li>… e mais {b.warnings.length - 20}</li>}</ul></details>}
                      {b.balancete?.preliminary && <p><Tag tone="warn">prévio</Tag> mês aberto: a reimportação do balancete final substitui.</p>}
                      {r && <p role="status" className={`font-medium ${r.ok ? 'text-ok' : 'text-bad'}`}>{r.text}</p>}
                    </div>
                  </td>
                </tr>
              );
            })}
          </Table>
        </div>
      )}

      {bundles.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <button disabled={!chosen.length || running || errors.length > 0} onClick={() => void run()} className={btnPrimary}>Importar {chosen.length} {chosen.length === 1 ? 'mês' : 'meses'}</button>
            {(!chosen.length || errors.length > 0) && <p className="text-sm text-muted">Nada a importar: {why}.</p>}
          </div>
          {progress && <progress className="block h-2 w-full overflow-hidden rounded-full accent-accent" max={progress.total} value={progress.done} aria-label="Progresso da importação" />}
          {progress && <p role="status" className="text-sm text-muted">{progress.done} de {progress.total} meses processados.</p>}
        </div>
      )}

      <section aria-label="Mensalidades" className="rounded-[var(--radius-card)] border border-line bg-white p-5 text-sm shadow-card sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-xl border border-line bg-white"><CalendarRange className="size-5" strokeWidth={1.75} /></span>
            <div><h2 className="mt-0.5 text-[1.0625rem] font-semibold tracking-tight">Mensalidades</h2><p className="mt-1 text-muted">Planilha XLSX do Real Valor com vários meses (abas Composição e Visão mensal).</p></div>
          </div>
          {lastDues && <Tag dot tone="ok">Último período: {monthShort(lastDues.from)} a {monthShort(lastDues.to)}</Tag>}
        </div>
        {lastDues === undefined && <p role="status" className="mt-4 text-muted">Verificando último período importado…</p>}
        {lastDues === null && !duesFiles.length && (
          <EmptyState compact icon={CalendarRange} title="Mensalidades nunca importadas">
            <p role="status">Solte acima a planilha de Mensalidades exportada do Real Valor, sem filtros além do período.</p>
          </EmptyState>
        )}
        {duesFiles.map(f => {
          const d = f.data as DuesImport;
          const unknown = knownMembers ? [...d.members.keys()].filter(s => !knownMembers.has(s)) : [];
          return (
            <div key={f.sha256} className="mt-5 rounded-xl border border-line bg-canvas/60 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="min-w-0 break-all font-semibold">{f.name}</p>
                <Tag dot tone="ok">RESUMO confere com a Composição</Tag>
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-5">
                <div><dt className="text-muted">Período</dt><dd className="mt-0.5 font-semibold">{monthShort(d.months[0])} a {monthShort(d.months[d.months.length - 1])}</dd></div>
                <div><dt className="text-muted">Sócios</dt><dd className="mt-0.5 font-semibold">{d.members.size}</dd></div>
                <div><dt className="text-muted">Previsto</dt><dd className="mt-0.5 font-semibold"><Money cents={d.totals.expectedCents} /></dd></div>
                <div><dt className="text-muted">Recebido</dt><dd className="mt-0.5 font-semibold"><Money cents={d.totals.paidCents} /></dd></div>
                <div><dt className="text-muted">Em aberto</dt><dd className={`mt-0.5 font-semibold ${d.totals.openCents > 0 ? 'text-bad' : ''}`}><Money cents={d.totals.openCents} /></dd></div>
              </dl>
              {unknown.length > 0 && <div className="mt-4"><Alert tone="warn"><details><summary className="cursor-pointer">{unknown.length} sócio(s) sem cadastro entre os já importados; serão gravados mesmo assim.</summary><ul className="mt-1 list-disc pl-4">{unknown.map(s => <li key={s}>{d.members.get(s)!.name}</li>)}</ul></details></Alert></div>}
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button disabled={duesBusy} onClick={() => void runDues(d)} className={btnPrimary}>{duesBusy ? 'Importando…' : 'Importar mensalidades'}</button>
                <p className="text-muted">Os meses deste período substituem os já gravados; os demais meses ficam como estão.</p>
              </div>
              {duesResult && <p role="status" className={`mt-3 font-medium ${duesResult.ok ? 'text-ok' : 'text-bad'}`}>{duesResult.text}</p>}
            </div>
          );
        })}
      </section>
    </section>
  );
}
