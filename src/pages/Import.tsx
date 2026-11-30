import { useEffect, useMemo, useState, type DragEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { addMonths, dateBR, monthLong, monthShort } from '../components/format';
import { Money } from '../components/Money';
import { ArrowLeft, ArrowRight, CheckCircle2, AlertTriangle, CalendarRange, Check, ChevronLeft, ChevronRight, CircleDashed, Clock3, FileSpreadsheet, FileText, FileX2, Landmark, UploadCloud, XCircle, type LucideIcon } from 'lucide-react';
import { Alert, EmptyState, IconTile, PageHeader, Table, Tag, btnGhost, btnPrimary, field } from '../components/ui';
import { filesEnabled, uploadFile } from '../data/files';
import { listAliases, listDocuments, listDuesMonthly, listMembers, listMonths, saveDues, saveMonthBundle, seedDefaults } from '../data/repo';
import type { DuesImport } from '../domain/dues';
import type { Month, MonthSummary } from '../domain/types';
import { buildMonthSummary } from '../domain/summary';
import { detectMonth, groupFilesByMonth, importBlockers, type MonthBundle, type ParsedFile } from '../import/bundle';
import { bundleChecklist, splitErrors, STATE_TEXT, type DocKey, type ReadError } from '../import/checklist';
import { cardMismatch, fileCards, isMonth, monthRange, monthStatus, MONTH_STATUS_TEXT, nextToFill, type FileCard, type MonthStatus, type Rejection, type StoredDoc } from '../import/coverage';
import { mimeOf, parseFile, sniffFile } from '../import/parseFile';

const STATUS_LOOK: Record<MonthStatus, [LucideIcon, string, string]> = { // ícone, cartão do mês, texto do estado
  completo: [CheckCircle2, 'border-accent-pale bg-accent-soft hover:border-accent', 'text-ok'],
  obrigatorios: [Check, 'border-line bg-white hover:border-accent', 'text-ink'],
  previo: [Clock3, 'border-warn/25 bg-warn-soft hover:border-warn', 'text-warn'],
  vazio: [CircleDashed, 'border-dashed border-line-strong bg-white hover:border-accent', 'text-muted'],
};
const monthName = (m: Month) => { const n = monthLong(m).split(' de ')[0]; return n[0].toUpperCase() + n.slice(1); };

function StatusText({ status, className = '' }: { status: MonthStatus; className?: string }) {
  const [Icon, , tone] = STATUS_LOOK[status];
  return <span className={`inline-flex items-center gap-1.5 font-medium ${tone} ${className}`}><Icon aria-hidden className="size-4 shrink-0" strokeWidth={2} />{MONTH_STATUS_TEXT[status]}</span>;
}

const CARD_ICON: Record<DocKey, LucideIcon> = { balancete: FileText, receitas: FileSpreadsheet, despesas: FileSpreadsheet, ofx: Landmark, pagamentos: FileSpreadsheet };
const CARD_LOOK: Record<FileCard['state'], [LucideIcon, string, string, string]> = { // ícone, texto, borda do cartão, fundo do quadro de estado
  importado: [CheckCircle2, 'text-ok', 'border-line', 'bg-canvas'],
  previo: [Clock3, 'text-warn', 'border-line', 'bg-warn-soft'],
  faltando: [CircleDashed, 'text-muted', 'border-line', 'bg-canvas'],
  selecionado: [UploadCloud, 'text-accent', 'border-accent', 'bg-accent-soft'],
  erro: [XCircle, 'text-bad', 'border-bad/40', 'bg-bad-soft'],
};

function FileCardView({ c, refused, busy, over, onFiles, onOver, onRemove, onDismiss }: { c: FileCard; refused: boolean; busy: boolean; over: boolean; onFiles: (f: FileList) => void; onOver: (on: boolean) => void; onRemove?: () => void; onDismiss?: () => void }) {
  const [Icon, tone, border, panel] = CARD_LOOK[c.state];
  const date = c.date ? ` em ${dateBR(c.date)}` : '';
  const text = { importado: 'Importado', previo: 'Prévio', faltando: 'Faltando', selecionado: 'Arquivo selecionado', erro: refused ? 'Arquivo recusado' : 'Erro de leitura' }[c.state];
  const detail = {
    importado: c.name ? `${c.name} · importado${date}` : `Importado${date}; o nome do arquivo não foi registrado.`,
    previo: `${c.name ? `${c.name} · importado${date}` : `Importado${date}`}. Mês aberto: o balancete final substitui.`,
    faltando: c.level === 'obrigatório' ? 'Necessário para gravar o mês.' : 'Não bloqueia a importação do mês.',
    selecionado: `${c.name} — aguardando confirmação.`,
    erro: `${c.name}: ${c.message}`,
  }[c.state];
  const choose = c.state === 'importado' || c.state === 'previo' ? 'Substituir arquivo' : c.state === 'selecionado' ? 'Trocar arquivo' : 'Escolher arquivo';
  return (
    <article aria-label={`${c.title}: ${text}`} onDragOver={e => { e.preventDefault(); onOver(true); }} onDragLeave={() => onOver(false)} onDrop={e => { e.preventDefault(); onOver(false); if (e.dataTransfer.files.length) onFiles(e.dataTransfer.files); }}
      className={`flex flex-col rounded-[var(--radius-card)] border bg-white p-5 shadow-card transition-colors ${over ? 'border-accent bg-accent-soft' : border}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <IconTile icon={CARD_ICON[c.key]} />
          <div className="min-w-0"><h4 className="mt-0.5 text-[1.0625rem] font-semibold tracking-tight">{c.title}</h4><p className="text-sm text-muted">{c.format}</p></div>
        </div>
        <Tag>{c.level === 'obrigatório' ? 'Obrigatório' : 'Recomendado'}</Tag>
      </div>
      <div className={`mt-4 flex-1 rounded-xl px-3.5 py-3 text-sm ${panel}`} role={c.state === 'erro' ? 'alert' : undefined}>
        <p className={`flex items-center gap-2 font-semibold ${tone}`}><Icon aria-hidden className="size-4 shrink-0" strokeWidth={2} />{text}</p>
        <p className={`mt-1 break-words ${c.state === 'erro' ? 'text-bad' : 'text-ink-soft'}`}>{over ? 'Solte para usar este arquivo.' : detail}</p>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <label className={`${btnGhost} cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent ${busy ? 'pointer-events-none opacity-50' : ''}`}>
          {choose}<span className="sr-only">: {c.title}</span>
          <input type="file" accept={c.accept} disabled={busy} className="sr-only" onChange={e => { if (e.target.files?.length) onFiles(e.target.files); e.target.value = ''; }} />
        </label>
        {onRemove && <button className={`${btnGhost} border-transparent`} onClick={onRemove} aria-label={`Remover ${c.name}`}>Remover</button>}
        {onDismiss && <button className={`${btnGhost} border-transparent`} onClick={onDismiss}>Dispensar</button>}
        {!onRemove && !onDismiss && <span className="text-xs text-muted max-sm:hidden">ou arraste para cá</span>}
      </div>
    </article>
  );
}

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
  const [stored, setStored] = useState<Map<Month, MonthSummary> | null>(null); // meses gravados
  const [docs, setDocs] = useState<Record<string, StoredDoc>>({});
  const loadStored = () => Promise.all([
    listMonths().then(ms => setStored(new Map(ms.map(m => [m.month, m])))),
    listDocuments().then(ds => setDocs(Object.fromEntries(ds.map(d => [d.sha256, d])))),
  ]).catch(() => setStored(s => s ?? new Map()));
  useEffect(() => { void loadStored(); }, []);
  const finals = useMemo(() => new Set([...(stored?.values() ?? [])].filter(m => !m.balancete.preliminary).map(m => m.month)), [stored]); // meses já gravados com balancete final

  const range = useMemo(() => monthRange(), []);
  const [sp, setSp] = useSearchParams();
  const sel = ((m: string | null) => (isMonth(m) && range.includes(m) ? m : null))(sp.get('month'));
  useEffect(() => { window.scrollTo(0, 0); }, [sel]);
  const [rejected, setRejected] = useState<Record<Month, Partial<Record<DocKey, Rejection>>>>({});
  const [over, setOver] = useState<DocKey | null>(null);
  const running = progress !== null && progress.done < progress.total;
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

  /** Arquivo escolhido num cartão: só entra se for do tipo e do mês do cartão; senão o cartão mostra o motivo. */
  async function addToCard(list: FileList, month: Month, card: FileCard) {
    const f = list[0];
    const refuse = (r: Rejection | undefined) => setRejected(x => ({ ...x, [month]: { ...x[month], [card.key]: r } }));
    setReading(true);
    try {
      let p: ParsedFile;
      try { p = await parseFile(f); } catch (e) {
        const s = await sniffFile(f), message = (e as Error).message.slice(0, 120);
        const why = cardMismatch(card, month, s, monthShort);
        if (why) refuse({ name: f.name, message: why });
        else { refuse(undefined); setErrors(prev => [...prev, { name: f.name, message, kind: card.key, month }]); }
        return;
      }
      const why = cardMismatch(card, month, { kind: p.kind, month: p.kind === 'anexo' ? null : detectMonth(p) }, monthShort);
      if (why) { refuse({ name: f.name, message: why }); return; }
      refuse(undefined);
      const mine = { ...p, month: detectMonth(p) ?? month };
      // um arquivo por tipo no mês: o novo substitui o que estava na fila
      setFiles(prev => [...prev.filter(x => x.sha256 !== mine.sha256 && !(x.kind === card.key && detectMonth(x) === month)), mine]);
    } finally { setReading(false); }
  }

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
        void loadStored();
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

  const label = (m: string) => (m === 'sem-mes' ? 'Sem mês' : monthShort(m));
  const why = errors.length ? 'remova os arquivos com erro acima' : bundles.some(blocked) ? 'os meses estão bloqueados (veja Problemas)' : 'nenhum mês marcado';
  const have = stored ?? new Map<Month, MonthSummary>();
  const counts = { completo: 0, obrigatorios: 0, previo: 0, vazio: 0 };
  for (const m of range) counts[monthStatus(have.get(m))]++;
  const next = nextToFill(range, have);
  const queuedIn = (m: Month) => files.filter(f => f.kind !== 'mensalidades' && (override[f.sha256] ?? detectMonth(f)) === m).length;
  const years = [...new Set(range.map(m => m.slice(0, 4)))];
  const iconBtn = 'grid size-10 shrink-0 place-items-center rounded-xl border border-line-strong bg-white text-ink transition-colors hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-40';
  const bulkInput = <input type="file" multiple className="sr-only" onChange={e => { if (e.target.files) void add(e.target.files); e.target.value = ''; }} />;

  return (
    <section className="space-y-5">
      <PageHeader title="Importar" sub="Exportações do Real Valor e do banco, mês a mês desde janeiro de 2024. Confira os arquivos de cada mês antes de confirmar."
        actions={!sel && stored && next ? <Link to={`?month=${next}`} className={btnPrimary}>Próximo mês a preencher: {monthShort(next)}<ArrowRight aria-hidden className="size-4" /></Link> : undefined} />
      {!filesEnabled() && (
        <Alert tone="warn">
          <details><summary className="cursor-pointer font-medium">Os dados importam normalmente; os arquivos originais não serão guardados. <span className="underline">Saiba mais</span></summary>
            <p className="mt-1">O armazenamento de documentos ainda não foi configurado, então os originais e os anexos não ficam disponíveis em Documentos. Peça ao administrador do sistema para configurar o armazenamento.</p>
          </details>
        </Alert>
      )}

      {!sel && (
        <section aria-labelledby="meses-h" className="rounded-[var(--radius-card)] border border-line bg-white p-5 shadow-card sm:p-6">
          <div className="flex items-start gap-3">
            <IconTile icon={CalendarRange} />
            <div className="min-w-0"><h2 id="meses-h" className="mt-0.5 text-[1.0625rem] font-semibold tracking-tight">Meses desde janeiro de 2024</h2><p className="mt-1 text-sm text-muted">Escolha um mês para ver os arquivos esperados e o que já foi importado.</p></div>
          </div>
          {stored === null ? <p role="status" className="py-8 text-center text-sm text-muted">Carregando meses…</p> : (
            <>
              <div className="mt-5">
                <p className="text-[1.5rem] font-semibold tracking-tight">{counts.completo} de {range.length} <span className="text-sm font-normal tracking-normal text-muted">meses completos</span></p>
                <div aria-hidden className="mt-2.5 flex h-2 gap-0.5 overflow-hidden rounded-full bg-canvas">
                  {([['completo', 'bg-accent'], ['obrigatorios', 'bg-accent-pale'], ['previo', 'bg-warn/50']] as const).map(([k, c]) => counts[k] > 0 && <span key={k} className={`${c} h-full first:rounded-l-full`} style={{ width: `${(counts[k] / range.length) * 100}%` }} />)}
                </div>
                <ul aria-label="Resumo dos meses" className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
                  {(['completo', 'obrigatorios', 'previo', 'vazio'] as const).map(k => <li key={k} className="flex items-center gap-1.5"><StatusText status={k} /><span className="tabular-nums text-muted">{counts[k]}</span></li>)}
                </ul>
              </div>
              {years.map(y => {
                const ms = range.filter(m => m.startsWith(y));
                return (
                  <div key={y} className="mt-6">
                    <h3 className="flex items-baseline gap-2 text-sm font-semibold">{y}<span className="font-normal text-muted">{ms.filter(m => monthStatus(have.get(m)) === 'completo').length} de {ms.length} completos</span></h3>
                    <ol className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-6">
                      {ms.map(m => {
                        const st = monthStatus(have.get(m)), q = queuedIn(m);
                        return (
                          <li key={m}>
                            <Link to={`?month=${m}`} aria-label={`${monthLong(m)}: ${MONTH_STATUS_TEXT[st]}${q ? `, ${q} arquivo(s) na fila` : ''}`} className={`flex h-full min-h-16 flex-col justify-center gap-1 rounded-xl border px-3 py-2.5 transition-colors ${STATUS_LOOK[st][1]} ${q ? 'ring-2 ring-accent ring-offset-1' : ''}`}>
                              <span className="flex items-center justify-between gap-1 text-sm font-semibold text-ink">{monthName(m)}{((Icon: LucideIcon) => <Icon aria-hidden className={`size-4 shrink-0 ${STATUS_LOOK[st][2]}`} strokeWidth={2} />)(STATUS_LOOK[st][0])}</span>
                              <span className={`text-xs font-medium leading-tight ${STATUS_LOOK[st][2]}`}>{MONTH_STATUS_TEXT[st]}</span>
                              {q > 0 && <span className="text-xs font-medium text-accent">{q} na fila</span>}
                            </Link>
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                );
              })}
            </>
          )}
        </section>
      )}

      {sel && (() => {
        const cur = have.get(sel), st = monthStatus(cur);
        const cards = fileCards(sel, cur, docs, files, errors, rejected[sel]);
        const card = (c: FileCard) => {
          const q = files.find(f => f.kind === c.key && detectMonth(f) === sel);
          const refused = !!rejected[sel]?.[c.key];
          return (
            <FileCardView key={c.key} c={c} refused={refused} busy={reading || running} over={over === c.key} onOver={on => setOver(on ? c.key : null)} onFiles={l => void addToCard(l, sel, c)}
              onRemove={c.state === 'selecionado' && q ? () => setFiles(x => x.filter(y => y.sha256 !== q.sha256)) : undefined}
              onDismiss={c.state === 'erro' ? () => { setRejected(x => ({ ...x, [sel]: { ...x[sel], [c.key]: undefined } })); if (!refused) setErrors(x => x.filter(e => !(e.month === sel && (e.kind ?? null) === c.key && e.name === c.name))); } : undefined} />
          );
        };
        return (
          <section aria-labelledby="mes-h" className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <button className={iconBtn} aria-label="Mês anterior" disabled={sel === range[0]} onClick={() => setSp({ month: addMonths(sel, -1) })}><ChevronLeft aria-hidden className="size-5" /></button>
                <h2 id="mes-h" className="min-w-[9ch] text-center text-[1.5rem] font-semibold tracking-tight">{monthName(sel)} de {sel.slice(0, 4)}</h2>
                <button className={iconBtn} aria-label="Próximo mês" disabled={sel === range[range.length - 1]} onClick={() => setSp({ month: addMonths(sel, 1) })}><ChevronRight aria-hidden className="size-5" /></button>
                <span className={`ml-1 inline-flex rounded-full border px-3 py-1 text-sm ${STATUS_LOOK[st][1].replace(/hover:\S+/g, '')}`}><StatusText status={st} /></span>
              </div>
              <Link to="/importar" className={btnGhost}><ArrowLeft aria-hidden className="size-4" />Todos os meses</Link>
            </div>
            {cur && <p className="text-sm text-muted">Reimportar grava o mês de novo: escolha juntos Balancete, Receitas e Despesas; Extrato e Forma de pagamento entram se estiverem selecionados.</p>}
            <div>
              <h3 className="text-sm font-semibold">Obrigatórios <span className="font-normal text-muted">· sem eles o mês não é gravado</span></h3>
              <div className="mt-2.5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">{cards.filter(c => c.level === 'obrigatório').map(card)}</div>
            </div>
            <div>
              <h3 className="text-sm font-semibold">Recomendados <span className="font-normal text-muted">· completam o mês, não bloqueiam</span></h3>
              <div className="mt-2.5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">{cards.filter(c => c.level === 'recomendado').map(card)}</div>
            </div>
            {reading && <p role="status" className="text-sm text-muted">Lendo arquivo…</p>}
          </section>
        );
      })()}

      {sel ? (
        <div onDragOver={e => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop} className={`flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border-2 border-dashed px-5 py-4 transition-colors ${dragging ? 'border-accent bg-accent-soft' : 'border-line-strong bg-white'}`}>
          <p className="flex min-w-0 items-center gap-2.5 text-sm"><UploadCloud aria-hidden className="size-5 shrink-0 text-accent" strokeWidth={1.75} /><span>{dragging ? 'Solte para ler os arquivos' : 'Vários arquivos ou meses de uma vez? Arraste para cá: cada arquivo vai para o mês dele.'}</span></p>
          <label className={`${btnGhost} cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent`}>Escolher vários arquivos{bulkInput}</label>
        </div>
      ) : (
        <div onDragOver={e => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop} className={`rounded-[var(--radius-card)] border-2 border-dashed px-6 py-10 text-center transition-colors ${dragging ? 'border-accent bg-accent-soft' : 'border-line-strong bg-white hover:border-accent'}`}>
          <span aria-hidden className={`mx-auto mb-3 grid size-12 place-items-center rounded-2xl border transition-colors ${dragging ? 'border-accent bg-white text-accent' : 'border-line bg-accent-soft text-accent'}`}><UploadCloud className="size-6" strokeWidth={1.75} /></span>
          <p className="font-semibold">{dragging ? 'Solte para ler os arquivos' : 'Arraste arquivos de um ou vários meses para cá'}</p>
          <p className="mx-auto mb-4 mt-1 max-w-[60ch] text-sm text-muted">Balancete (PDF ou XLSX), Receitas, Despesas e Forma de pagamento (XLSX), extrato (OFX), Mensalidades (XLSX) e anexos. Cada arquivo vai para o mês dele.</p>
          <label className={`${btnPrimary} cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent`}>
            Escolher arquivos
            {bulkInput}
          </label>
          {reading && <p role="status" className="mt-3 text-sm text-muted">Lendo arquivos…</p>}
        </div>
      )}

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
                          <option value="">Escolher…</option>{[...range].reverse().map(m => <option key={m} value={m}>{monthShort(m)}</option>)}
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
