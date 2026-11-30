import { useMemo, useState, type DragEvent } from 'react';
import { Money } from '../components/Money';
import { filesEnabled, uploadFile } from '../data/files';
import { saveMonthBundle, seedDefaults } from '../data/repo';
import { buildMonthSummary } from '../domain/summary';
import { groupFilesByMonth, importBlockers, type MonthBundle, type ParsedFile } from '../import/bundle';
import { mimeOf, parseFile } from '../import/parseFile';

const SLOTS = ['balancete', 'receitas', 'despesas', 'ofx'] as const;
const SLOT_KEY = { balancete: 'balancete', receitas: 'receipts', despesas: 'expenses', ofx: 'bank' } as const;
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
  const [errors, setErrors] = useState<string[]>([]); // erros de leitura (removíveis)
  const [override, setOverride] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<Record<string, boolean | undefined>>({});
  const [reading, setReading] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [results, setResults] = useState<Record<string, Result>>({});

  const bundles = useMemo(() => [...groupFilesByMonth(files.map(f => (override[f.sha256] ? { ...f, month: override[f.sha256] } : f))).values()].sort((a, b) => a.month.localeCompare(b.month)), [files, override]);
  const blocked = (b: MonthBundle) => importBlockers(b, errors.length).length > 0;
  const isOn = (b: MonthBundle) => !blocked(b) && (selected[b.month] ?? b.problems.length === 0);
  const chosen = bundles.filter(isOn);

  async function add(list: FileList | File[]) {
    setReading(true);
    const ok: ParsedFile[] = [], bad: string[] = [];
    for (const f of Array.from(list)) {
      try { ok.push(await parseFile(f)); } catch (e) { bad.push(`${f.name}: ${(e as Error).message.slice(0, 120)}`); }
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
      } catch (e) {
        setResults(r => ({ ...r, [b.month]: { ok: false, text: `Falha: ${(e as Error).message.slice(0, 120)}` } }));
      }
      setProgress({ done: i + 1, total: chosen.length });
    }
  }
  // arquivos de um pacote: tipos únicos pelo dado carregado, anexos pela lista do pacote
  const belongs = (f: ParsedFile, b: MonthBundle) => f.kind === 'anexo' ? b.attachments.some(a => a.sha256 === f.sha256) : SLOTS.includes(f.kind) && b[SLOT_KEY[f.kind]] === f.data;

  const running = progress !== null && progress.done < progress.total;
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Importar</h1>
      {!filesEnabled() && <p role="note" className="rounded border border-amber-500 bg-amber-50 p-2 text-sm">Armazenamento de documentos não configurado (VITE_FILES_URL): os dados são importados, mas os arquivos originais e anexos não serão enviados.</p>}

      <div onDragOver={e => e.preventDefault()} onDrop={onDrop} className="rounded border-2 border-dashed border-slate-400 bg-white p-6 text-center">
        <p className="mb-2">Solte aqui o Balancete (PDF), Receitas e Despesas (XLSX), extrato (OFX) e anexos.</p>
        <label className="inline-block cursor-pointer rounded bg-slate-800 px-4 py-2 text-white focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-slate-900">
          Escolher arquivos
          <input type="file" multiple className="sr-only" onChange={e => { if (e.target.files) void add(e.target.files); e.target.value = ''; }} />
        </label>
        {reading && <p role="status" className="mt-2 text-sm">Lendo arquivos…</p>}
      </div>

      {errors.length > 0 && (
        <div role="alert" className="rounded border border-red-500 bg-red-50 p-2 text-sm">
          <p className="font-medium">Remova ou corrija os arquivos com erro para continuar</p>
          <ul className="mt-1 space-y-1">{errors.map((e, i) => <li key={i} className="flex items-center justify-between gap-2"><span>{e}</span><button className="shrink-0 rounded border border-slate-500 px-2" onClick={() => setErrors(x => x.filter((_, j) => j !== i))}>Remover</button></li>)}</ul>
        </div>
      )}
      {files.length > 0 && (
        <details className="rounded bg-white p-2 text-sm">
          <summary className="cursor-pointer">{files.length} arquivo(s) carregados</summary>
          <ul className="mt-1 space-y-1">{files.map(f => <li key={f.sha256} className="flex items-center justify-between gap-2"><span>{f.name} ({f.kind})</span><button className="shrink-0 rounded border border-slate-500 px-2" aria-label={`Remover ${f.name}`} onClick={() => setFiles(x => x.filter(y => y.sha256 !== f.sha256))}>Remover</button></li>)}</ul>
        </details>
      )}

      {bundles.length > 0 && (
        <div className="overflow-x-auto rounded bg-white">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Meses encontrados nos arquivos</caption>
            <thead className="border-b border-slate-300"><tr><th className="p-2">Importar</th><th className="p-2">Mês</th><th className="p-2">Arquivos</th><th className="p-2">Receitas (planilha / balancete)</th><th className="p-2">Despesas (planilha / balancete)</th><th className="p-2">Problemas</th></tr></thead>
            <tbody>
              {bundles.map(b => {
                const xr = b.receipts?.reduce((s, r) => s + r.items.reduce((t, i) => t + i.cents, 0), 0), xd = b.expenses?.reduce((s, e) => s + e.cents, 0);
                const r = results[b.month];
                return (
                  <tr key={b.month} className="border-b border-slate-200 align-top">
                    <td className="p-2"><input type="checkbox" aria-label={`Importar ${b.month}`} disabled={blocked(b) || running} checked={isOn(b)} onChange={e => setSelected(s => ({ ...s, [b.month]: e.target.checked }))} className="size-5" /></td>
                    <td className="p-2 font-medium">{b.month === 'sem-mes' ? 'Sem mês' : b.month}</td>
                    <td className="p-2">{SLOTS.filter(k => b[SLOT_KEY[k]]).join(', ') || '—'}{b.attachments.length > 0 && ` + ${b.attachments.length} anexo(s)`}
                      {b.month === 'sem-mes' && b.attachments.map(a => (
                        <label key={a.sha256} className="mt-1 block text-xs">Mês de um anexo
                          <select className="ml-1 rounded border border-slate-400" value="" onChange={e => e.target.value && setOverride(o => ({ ...o, [a.sha256]: e.target.value }))}>
                            <option value="">Escolher…</option>{monthOptions().map(m => <option key={m}>{m}</option>)}
                          </select>
                        </label>))}
                    </td>
                    <td className="p-2">{xr === undefined ? '—' : <><Money cents={xr} /> / {b.balancete ? <Money cents={b.balancete.totalReceitasCents} /> : '—'} {b.balancete && (xr === b.balancete.totalReceitasCents ? <span aria-label="confere">✓</span> : <span role="img" aria-label="não confere">⚠</span>)}</>}</td>
                    <td className="p-2">{xd === undefined ? '—' : <><Money cents={xd} /> / {b.balancete ? <Money cents={b.balancete.totalDespesasCents} /> : '—'} {b.balancete && (xd === b.balancete.totalDespesasCents ? <span aria-label="confere">✓</span> : <span role="img" aria-label="não confere">⚠</span>)}</>}</td>
                    <td className="p-2">{b.problems.length ? <ul className="list-disc pl-4">{b.problems.map(p => <li key={p}>{p}</li>)}</ul> : 'Nenhum'}{r && <p role="status" className={r.ok ? 'text-green-800' : 'text-red-800'}>{r.text}</p>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {bundles.length > 0 && (
        <div className="space-y-2">
          <button disabled={!chosen.length || running || errors.length > 0} onClick={() => void run()} className="rounded bg-slate-800 px-4 py-2 text-white disabled:opacity-50">Importar {chosen.length} {chosen.length === 1 ? 'mês' : 'meses'}</button>
          {progress && <progress className="block w-full" max={progress.total} value={progress.done} aria-label="Progresso da importação" />}
          {progress && <p role="status" className="text-sm">{progress.done} de {progress.total} meses processados.</p>}
        </div>
      )}
    </section>
  );
}
