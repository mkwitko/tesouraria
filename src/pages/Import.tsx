import { useEffect, useMemo, useState, type DragEvent } from 'react';
import { monthShort } from '../components/format';
import { Money } from '../components/Money';
import { CheckCircle2, AlertTriangle, UploadCloud, XCircle } from 'lucide-react';
import { Alert, PageHeader, btnGhost, btnPrimary, field } from '../components/ui';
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
  const [reading, setReading] = useState(false);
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
  const onDrop = (e: DragEvent) => { e.preventDefault(); void add(e.dataTransfer.files); };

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
  return (
    <section className="space-y-5">
      <PageHeader title="Importar" sub="Exportações do Real Valor e do banco, um mês por vez. Confira a lista de cada mês antes de confirmar." />
      {!filesEnabled() && <Alert tone="warn">O armazenamento de documentos ainda não foi configurado: os dados são importados normalmente, mas os arquivos originais e anexos não serão guardados. Peça ao administrador do sistema para configurar o armazenamento.</Alert>}

      <div onDragOver={e => e.preventDefault()} onDrop={onDrop} className="rounded-[var(--radius-card)] border-2 border-dashed border-line-strong bg-white px-6 py-10 text-center transition-colors hover:border-accent">
        <UploadCloud aria-hidden className="mx-auto mb-3 size-9 text-accent" strokeWidth={1.5} />
        <p className="mx-auto mb-4 max-w-[60ch] text-sm text-muted">Solte aqui o Balancete (PDF ou XLSX), Receitas, Despesas e Forma de pagamento (XLSX), extrato (OFX), Mensalidades (XLSX) e anexos.</p>
        <label className={`${btnPrimary} cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent`}>
          Escolher arquivos
          <input type="file" multiple className="sr-only" onChange={e => { if (e.target.files) void add(e.target.files); e.target.value = ''; }} />
        </label>
        {reading && <p role="status" className="mt-3 text-sm text-muted">Lendo arquivos…</p>}
      </div>

      {errors.length > 0 && (
        <div role="alert" className="rounded-xl border border-bad/25 bg-bad-soft px-4 py-3 text-sm text-bad">
          <p className="font-medium">Remova ou corrija os arquivos com erro para continuar</p>
          {([['Arquivos com erro de leitura (mês identificado)', splitErrors(errors).withMonth], ['Arquivos não reconhecidos (sem mês identificado)', splitErrors(errors).unplaced]] as const).map(([title, list]) => list.length > 0 && (
            <div key={title} className="mt-1">
              <p className="font-medium">{title}</p>
              <ul className="space-y-1">{list.map(e => <li key={e.name + e.message} className="flex items-center justify-between gap-2"><span>{e.name}{e.month ? ` (${e.month})` : ''}: {e.message}</span><button className={`${btnGhost} min-h-8 shrink-0 px-2.5 py-1`} onClick={() => setErrors(x => x.filter(y => y !== e))}>Remover</button></li>)}</ul>
            </div>
          ))}
        </div>
      )}
      {files.length > 0 && (
        <details className="rounded-xl border border-line bg-white px-4 py-3 text-sm">
          <summary className="cursor-pointer font-medium">{files.length} arquivo(s) carregados</summary>
          <ul className="mt-2 divide-y divide-line">{files.map(f => <li key={f.sha256} className="flex items-center justify-between gap-2 py-1.5"><span>{f.name} ({f.kind})</span><button className={`${btnGhost} min-h-8 shrink-0 px-2.5 py-1`} aria-label={`Remover ${f.name}`} onClick={() => setFiles(x => x.filter(y => y.sha256 !== f.sha256))}>Remover</button></li>)}</ul>
        </details>
      )}

      {bundles.length > 0 && (
        <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line bg-white shadow-card">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Meses encontrados nos arquivos</caption>
            <thead className="border-b border-line bg-canvas text-xs text-muted"><tr><th className="px-3 py-2.5 font-medium">Importar</th><th className="px-3 py-2.5 font-medium">Mês</th><th className="px-3 py-2.5 font-medium">Arquivos</th><th className="px-3 py-2.5 font-medium">Receitas (planilha / balancete)</th><th className="px-3 py-2.5 font-medium">Despesas (planilha / balancete)</th><th className="px-3 py-2.5 font-medium">Problemas</th></tr></thead>
            <tbody className="divide-y divide-line [&_td]:px-3 [&_td]:py-3">
              {bundles.map(b => {
                const xr = b.receipts?.reduce((s, r) => s + r.items.reduce((t, i) => t + i.cents, 0), 0), xd = b.expenses?.reduce((s, e) => s + e.cents, 0);
                const r = results[b.month];
                return (
                  <tr key={b.month} className="align-top">
                    <td className="p-2"><input type="checkbox" aria-label={`Importar ${b.month}`} disabled={blocked(b) || running} checked={isOn(b)} onChange={e => setSelected(s => ({ ...s, [b.month]: e.target.checked }))} className="size-5" /></td>
                    <td className="p-2 font-medium">{b.month === 'sem-mes' ? 'Sem mês' : b.month}</td>
                    <td className="p-2">
                      {b.month !== 'sem-mes' && (
                        <ul className="space-y-0.5" aria-label={`Documentos de ${b.month}`}>
                          {bundleChecklist(b, errors).map(d => (
                            <li key={d.key}><span className="font-medium">{d.label}</span> <span className="text-xs">({d.level})</span>: <span className={`inline-flex items-center gap-1 font-semibold ${d.state === 'recebido' ? 'text-ok' : d.state === 'erro' ? 'text-bad' : d.level === 'obrigatório' ? 'text-bad' : 'text-warn'}`}>{d.state === 'recebido' ? <CheckCircle2 aria-hidden className="size-4" /> : d.state === 'erro' ? <AlertTriangle aria-hidden className="size-4" /> : <XCircle aria-hidden className="size-4" />}{STATE_TEXT[d.state]}</span>{d.detail && <span className="block break-all text-xs">{d.detail}</span>}{d.state === 'faltando' && d.level === 'recomendado' && <span className="block text-xs">aviso: recomendado, não bloqueia</span>}</li>
                          ))}
                        </ul>
                      )}
                      {b.attachments.length > 0 && <p className="mt-1">{b.attachments.length} anexo(s)</p>}
                      {b.month === 'sem-mes' && b.attachments.map(a => (
                        <label key={a.sha256} className="mt-1 block text-xs">Mês de um anexo
                          <select className={`${field} ml-1 w-auto py-1`} value="" onChange={e => e.target.value && setOverride(o => ({ ...o, [a.sha256]: e.target.value }))}>
                            <option value="">Escolher…</option>{monthOptions().map(m => <option key={m}>{m}</option>)}
                          </select>
                        </label>))}
                    </td>
                    <td className="p-2">{xr === undefined ? '—' : <><Money cents={xr} /> / {b.balancete ? <Money cents={b.balancete.totalReceitasCents} /> : '—'} {b.balancete && (xr === b.balancete.totalReceitasCents ? <CheckCircle2 role="img" aria-label="confere" className="inline size-4 text-ok" /> : <AlertTriangle role="img" aria-label="não confere" className="inline size-4 text-warn" />)}</>}</td>
                    <td className="p-2">{xd === undefined ? '—' : <><Money cents={xd} /> / {b.balancete ? <Money cents={b.balancete.totalDespesasCents} /> : '—'} {b.balancete && (xd === b.balancete.totalDespesasCents ? <CheckCircle2 role="img" aria-label="confere" className="inline size-4 text-ok" /> : <AlertTriangle role="img" aria-label="não confere" className="inline size-4 text-warn" />)}</>}</td>
                    <td className="p-2">{b.problems.length ? <ul className="list-disc pl-4">{b.problems.map(p => <li key={p}>{p}</li>)}</ul> : 'Nenhum'}{importBlockers(b, 0, finals).filter(x => /prévio/.test(x)).map(x => <p key={x} role="alert" className="mt-1 font-semibold text-bad">Bloqueado: {x}.</p>)}{b.warnings.length > 0 && <details className="mt-1 text-warn"><summary>Avisos ({b.warnings.length})</summary><ul className="list-disc pl-4">{b.warnings.slice(0, 20).map(w => <li key={w}>{w}</li>)}{b.warnings.length > 20 && <li>… e mais {b.warnings.length - 20}</li>}</ul></details>}{b.balancete?.preliminary && <p className="mt-1"><span className="rounded-full bg-warn-soft px-2 py-0.5 text-xs font-semibold text-warn">prévio</span> mês aberto: a reimportação do balancete final substitui.</p>}{r && <p role="status" className={`mt-1 font-medium ${r.ok ? 'text-ok' : 'text-bad'}`}>{r.text}</p>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <section aria-label="Mensalidades" className="space-y-3 rounded-[var(--radius-card)] border border-line bg-white p-5 text-sm shadow-card sm:p-6">
        <h2 className="text-[1.0625rem] font-semibold tracking-tight">Mensalidades (XLSX, vários meses)</h2>
        <p role="status">{lastDues === undefined ? 'Verificando último período importado…' : lastDues ? `Último período importado: ${monthShort(lastDues.from)} a ${monthShort(lastDues.to)}.` : 'Nunca importado.'}</p>
        {duesFiles.map(f => {
          const d = f.data as DuesImport;
          const unknown = knownMembers ? [...d.members.keys()].filter(s => !knownMembers.has(s)) : [];
          return (
            <div key={f.sha256} className="space-y-2 border-t border-line pt-3">
              <p className="font-medium">{f.name}</p>
              <p>Período: {monthShort(d.months[0])} a {monthShort(d.months[d.months.length - 1])} · {d.members.size} sócios · Previsto <Money cents={d.totals.expectedCents} /> · Recebido <Money cents={d.totals.paidCents} /> · Em aberto <Money cents={d.totals.openCents} /> <span className="inline-flex items-center gap-1 font-medium text-ok" aria-label="RESUMO confere com a Composição"><CheckCircle2 aria-hidden className="size-4" />RESUMO confere</span></p>
              {unknown.length > 0 && <details className="text-warn"><summary>Aviso: {unknown.length} sócio(s) sem cadastro entre os já importados (serão gravados mesmo assim)</summary><ul className="list-disc pl-4">{unknown.map(s => <li key={s}>{d.members.get(s)!.name}</li>)}</ul></details>}
              <button disabled={duesBusy} onClick={() => void runDues(d)} className={btnPrimary}>Importar mensalidades</button>
              {duesResult && <p role="status" className={`font-medium ${duesResult.ok ? 'text-ok' : 'text-bad'}`}>{duesResult.text}</p>}
            </div>
          );
        })}
      </section>

      {bundles.length > 0 && (
        <div className="space-y-3">
          <button disabled={!chosen.length || running || errors.length > 0} onClick={() => void run()} className={btnPrimary}>Importar {chosen.length} {chosen.length === 1 ? 'mês' : 'meses'}</button>
          {progress && <progress className="block h-2 w-full overflow-hidden rounded-full accent-accent" max={progress.total} value={progress.done} aria-label="Progresso da importação" />}
          {progress && <p role="status" className="text-sm text-muted">{progress.done} de {progress.total} meses processados.</p>}
        </div>
      )}
    </section>
  );
}
