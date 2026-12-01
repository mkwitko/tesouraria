import { useEffect, useMemo, useState, type DragEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { addMonths, dateBR, monthLong, monthShort } from '../components/format';
import { Money } from '../components/Money';
import { ArrowLeft, ArrowRight, ExternalLink, CheckCircle2, AlertTriangle, CalendarRange, Check, ChevronLeft, ChevronRight, CircleDashed, Clock3, FileSpreadsheet, FileText, FileX2, Landmark, UploadCloud, XCircle, type LucideIcon } from 'lucide-react';
import { Alert, EmptyState, IconTile, PageHeader, Summary, Table, Tag, btnGhost, btnPrimary, field } from '../components/ui';
import { filesEnabled, uploadFile } from '../data/files';
import { getRealValorTipos, listAccountMap, noteAccountNames, listAliases, listDocuments, listDuesMonthly, listMembers, listMonths, loadMonthEntries, saveDues, saveMonthBundle, seedDefaults } from '../data/repo';
import { AccountPicker, KIND_LABEL } from '../components/AccountPicker';
import { autoMatch, chartOf, legacyEntries, resolveLegacyBundle, type AccountMap, type AccountMapEntry, type LegacyName } from '../domain/accounts';
import type { Tipo } from '../domain/tipos';
import type { DuesImport } from '../domain/dues';
import type { Expense, Month, MonthOverride, MonthSummary, Receipt } from '../domain/types';
import { formatBRL } from '../domain/money';
import { completeBundle, detectMonth, groupFilesByMonth, importBlockers, LEGACY_UNMAPPED, lostPayments, sameSlot, sourceKey, type MonthBundle, type ParsedFile } from '../import/bundle';
import { bundleChecklist, DOCS, guessKind, splitErrors, STATE_TEXT, type ReadError } from '../import/checklist';
import { cardMismatch, confirmations, docKey, fileCards, queuedFor, readableLoadError, readableWarning, isMonth, missingLine, monthRange, monthStatus, MONTH_STATUS_TEXT, nextToFill, readableError, type CardKey, type FileCard, type MonthStatus, type Rejection, type StoredDoc } from '../import/coverage';
import { mimeOf, parseFile, sniffFile } from '../import/parseFile';

/** 1 arquivo, 2 arquivos */
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// Linha do tempo: o que falta fazer pesa mais (vazio e prévio preenchidos); o que está completo fica quieto.
const STATUS_LOOK: Record<MonthStatus, [LucideIcon, string, string]> = { // ícone, célula do mês, texto do estado
  completo: [CheckCircle2, 'hover:bg-canvas', 'text-ok'],
  obrigatorios: [Check, 'hover:bg-canvas', 'text-ink'],
  previo: [Clock3, 'bg-warn-soft hover:bg-warn-soft/70', 'text-warn'],
  parcial: [AlertTriangle, 'bg-warn-soft hover:bg-warn-soft/70', 'text-warn'],
  vazio: [CircleDashed, 'bg-canvas hover:bg-line', 'text-ink'],
};
const PILL_LOOK: Record<MonthStatus, string> = { completo: 'bg-ok-soft', obrigatorios: 'bg-white border border-line', parcial: 'bg-warn-soft', previo: 'bg-warn-soft', vazio: 'bg-white border border-line-strong' };
/**
 * Nomes do Real Valor antigo sem conta atual: bloqueiam o mês. A conta é escolhida aqui mesmo (o mesmo seletor de
 * Configurações, salvo na hora); a lista completa fica em Configurações, em outra aba para não perder os arquivos.
 */
function LegacyPending({ names, map, chart, error, onRetry, onSaved }: { names: LegacyName[]; map: AccountMap | null; chart: Map<string, string>; error: string; onRetry: () => void; onSaved: (key: string, e: AccountMapEntry) => void }) {
  if (error) return <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-bad"><span className="inline-flex items-start gap-1.5"><XCircle aria-hidden className="mt-0.5 size-4 shrink-0" />Não foi possível ler as contas do Real Valor antigo ({readableLoadError(error)}); o mês espera essa conferência.</span><button className={`${btnGhost} min-h-8 px-2.5 py-1`} onClick={onRetry}>Tentar de novo</button></p>;
  if (!map || !names.length) return <p role="status" className="text-muted">Conferindo as contas do Real Valor antigo…</p>;
  return (
    <div className="rounded-xl bg-warn-soft px-3.5 py-3 text-ink">
      <p className="flex items-center gap-1.5 font-semibold text-warn"><AlertTriangle aria-hidden className="size-4 shrink-0" />{names.length === 1 ? 'Escolha a conta atual de 1 nome do Real Valor antigo' : `Escolha a conta atual de ${names.length} nomes do Real Valor antigo`}</p>
      <p className="mt-1 text-ink-soft">Os PDFs antigos trazem só o nome da conta. Sem a conta atual, a saúde financeira e as caixas do mês sairiam erradas. A escolha é salva na hora e vale para os outros meses.</p>
      <ul className="mt-2.5 space-y-2.5">{names.map(n => {
        const e = map[n.key] ?? { name: n.name, kind: n.kind, code: '' };
        return (
          <li key={n.key} className="grid gap-1.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] sm:items-start sm:gap-4">
            <p className="flex flex-wrap items-center gap-2 sm:pt-2"><span className="break-words font-medium">{n.name}</span><Tag>{KIND_LABEL[n.kind]}</Tag></p>
            <AccountPicker id={n.key} entry={e} chart={chart} onSaved={code => onSaved(n.key, { ...e, code, auto: false })} />
          </li>
        );
      })}</ul>
      <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-ink-soft"><a href="/configuracoes#contas-legado" target="_blank" rel="noopener" className="inline-flex items-center gap-1 font-medium text-ink underline underline-offset-2">Todas as contas do Real Valor antigo em Configurações<ExternalLink aria-hidden className="size-3.5" /></a><span>abre em outra aba; ao voltar, o mês confere de novo.</span></p>
    </div>
  );
}

const monthName = (m: Month) => { const n = monthLong(m).split(' de ')[0]; return n[0].toUpperCase() + n.slice(1); };

function StatusText({ status, className = '' }: { status: MonthStatus; className?: string }) {
  const [Icon, , tone] = STATUS_LOOK[status];
  return <span className={`inline-flex items-center gap-1.5 font-medium ${tone} ${className}`}><Icon aria-hidden className="size-4 shrink-0" strokeWidth={2} />{MONTH_STATUS_TEXT[status]}</span>;
}

/** Erro de leitura em linguagem simples, com a mensagem técnica recolhida. */
function ReadableError({ name, message }: { name?: string; message: string }) {
  const r = readableError(message);
  return (
    <>
      <span className="block text-ink">{r.text} {r.fix}</span>
      <details className="group mt-1 text-xs text-muted"><Summary>Detalhe técnico</Summary><p className="mt-1 break-words pl-5">{name ? `${name}: ` : ''}{message}</p></details>
    </>
  );
}

const CARD_ICON: Record<CardKey, LucideIcon> = { balancete: FileText, receitas: FileSpreadsheet, despesas: FileSpreadsheet, ofx: Landmark, pagamentos: FileSpreadsheet, pagamentos2: FileSpreadsheet };
const CARD_LOOK: Record<FileCard['state'], [LucideIcon, string, string, string]> = { // ícone, texto, borda do cartão, fundo do quadro de estado
  importado: [CheckCircle2, 'text-ok', 'border-line', 'bg-canvas'],
  previo: [Clock3, 'text-warn', 'border-line', 'bg-warn-soft'],
  faltando: [CircleDashed, 'text-muted', 'border-line', 'bg-canvas'],
  selecionado: [UploadCloud, 'text-accent', 'border-accent', 'bg-accent-soft'],
  erro: [XCircle, 'text-bad', 'border-bad/40', 'bg-bad-soft'],
  parcial: [AlertTriangle, 'text-warn', 'border-line', 'bg-warn-soft'],
};

/** `saved`: o mês já está gravado (um arquivo pode entrar sozinho). `overriddenAt`: data da última substituição confirmada deste arquivo. */
function FileCardView({ c, refused, saved, confirmLabel, overriddenAt, busy, over, onFiles, onOver, onRemove }: { c: FileCard; refused: boolean; saved: boolean; confirmLabel: string; overriddenAt?: string; busy: boolean; over: boolean; onFiles: (f: FileList) => void; onOver: (on: boolean) => void; onRemove?: () => void }) {
  const [Icon, tone, border, panel] = CARD_LOOK[c.state];
  const date = c.date ? ` em ${dateBR(c.date)}` : '';
  const text = { importado: 'Importado', previo: 'Prévio', parcial: 'Parcial — reimporte este relatório', faltando: 'Faltando', selecionado: 'Arquivo selecionado', erro: refused ? 'Arquivo recusado' : 'Erro de leitura' }[c.state];
  const rec = c.level === 'recomendado';
  const detail: ReactNode = {
    importado: <>{c.name ? `${c.name} · importado${date}` : `Importado${date}; o nome do arquivo não foi registrado.`}{c.message && <span className="mt-1 block text-muted">{c.message}</span>}</>,
    previo: `${c.name ? `${c.name} · importado${date}` : `Importado${date}`}. Emitido antes do fim do mês: o balancete final substitui.`,
    faltando: saved ? 'Pode ser importado sozinho: o resto do mês continua como está gravado.' : !rec ? 'Necessário para gravar o mês.' : 'Não bloqueia a importação do mês.',
    selecionado: `${c.name} — aguardando: confirme em “${confirmLabel}”, logo abaixo dos cartões.`,
    parcial: `${c.name ?? 'Relatório importado'}${date ? ` · importado${date}` : ''}. Valores de ${c.key === 'pagamentos2' ? 'despesas' : 'receitas'} mudaram depois e alguns lançamentos ficaram sem forma de pagamento.`,
    erro: refused ? <span className="text-ink">{c.name}: {c.message}</span> : <>{rec && <span className="mb-1 block font-medium text-bad">Enquanto este erro estiver aqui, nada é importado. Remova o arquivo para seguir sem o {c.key === 'ofx' ? 'extrato' : 'relatório de forma de pagamento'}.</span>}<ReadableError name={c.name} message={c.message ?? ''} /></>,
  }[c.state];
  const choose = c.state === 'importado' || c.state === 'previo' || c.state === 'parcial' ? 'Substituir arquivo' : c.state === 'selecionado' ? 'Trocar arquivo' : 'Escolher arquivo';
  return (
    <article aria-label={`${c.title}: ${text}`} onDragOver={e => { e.preventDefault(); onOver(true); }} onDragLeave={() => onOver(false)} onDrop={e => { e.preventDefault(); onOver(false); if (e.dataTransfer.files.length) onFiles(e.dataTransfer.files); }}
      className={`flex flex-col rounded-[var(--radius-card)] border bg-white p-5 shadow-card transition-colors duration-300 ${over ? 'border-accent bg-accent-soft' : border}`}>
      <div className="flex min-w-0 items-start gap-3">
        <IconTile icon={CARD_ICON[c.key]} />
        <div className="min-w-0">
          <h4 className="mt-0.5 text-[1.0625rem] font-semibold tracking-tight">{c.title}</h4>
          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-muted">{c.format}<Tag>{rec ? 'Recomendado' : 'Obrigatório'}</Tag></p>
          {c.hint && <p className="mt-1 text-xs text-muted">{c.hint}</p>}
        </div>
      </div>
      <div className={`mt-4 rounded-xl px-3.5 py-3 text-sm ${panel}`} role={c.state === 'erro' ? 'alert' : undefined}>
        <p className={`flex items-center gap-2 font-semibold ${tone}`}><Icon aria-hidden className="size-4 shrink-0" strokeWidth={2} />{text}</p>
        <div className="mt-1 break-words text-ink-soft">{over ? 'Solte para usar este arquivo.' : detail}</div>
        {overriddenAt && c.state !== 'selecionado' && c.state !== 'erro' && <p className="mt-2 text-xs font-medium text-warn">Substituído manualmente em {dateBR(overriddenAt.slice(0, 10))}.</p>}
      </div>
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
        <label className={`${btnGhost} cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent ${busy ? 'pointer-events-none opacity-50' : ''}`}>
          {choose}<span className="sr-only">: {c.title}</span>
          <input type="file" accept={c.accept} disabled={busy} className="sr-only" onChange={e => { if (e.target.files?.length) onFiles(e.target.files); e.target.value = ''; }} />
        </label>
        {onRemove ? <button className={`${btnGhost} border-transparent`} onClick={onRemove} aria-label={`Remover ${c.name}`}>Remover</button> : <span className="text-xs text-muted max-sm:hidden">ou arraste para cá</span>}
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
  const [duesErr, setDuesErr] = useState('');
  const loadLastDues = () => { setDuesErr(''); return listDuesMonthly().then(a => setLastDues(a.length ? { from: a[0].month, to: a[a.length - 1].month } : null)).catch(e => setDuesErr((e as { code?: string }).code ?? (e as Error).message)); };
  useEffect(() => { void loadLastDues(); }, []);
  const duesFiles = files.filter(f => f.kind === 'mensalidades');
  useEffect(() => { if (duesFiles.length && !knownMembers) Promise.all([listMembers(), listAliases()]).then(([m, al]) => setKnownMembers(new Set([...m.map(x => x.slug), ...Object.keys(al)]))).catch(() => setKnownMembers(new Set())); }, [duesFiles.length, knownMembers]);

  const rawBundles = useMemo(() => [...groupFilesByMonth(files.map(f => (override[f.sha256] ? { ...f, month: override[f.sha256] } : f))).values()].sort((a, b) => a.month.localeCompare(b.month)), [files, override]);
  const [stored, setStored] = useState<Map<Month, MonthSummary> | null>(null); // meses gravados
  // Real Valor antigo: o balancete traz só nomes de conta; o código vem de accountMap (relido ao voltar para a aba)
  const [acctMap, setAcctMap] = useState<AccountMap | null>(null);
  const [mapErr, setMapErr] = useState(''); // sem o mapeamento o mês antigo fica bloqueado (nunca cai no padrão em silêncio)
  const loadMap = () => listAccountMap().then(m => { setAcctMap(m); setMapErr(''); }, e => { setAcctMap(null); setMapErr((e as { code?: string }).code ?? (e as Error).message); });
  useEffect(() => { void loadMap(); window.addEventListener('focus', loadMap); return () => window.removeEventListener('focus', loadMap); }, []);
  const [tipos, setTipos] = useState<Tipo[] | undefined>();
  useEffect(() => { void getRealValorTipos().then(setTipos); }, []);
  const chart = useMemo(() => chartOf([...(stored?.values() ?? [])].flatMap(m => m.balancete.lines), tipos), [stored, tipos]);
  const resolved = useMemo(() => rawBundles.map(b => (acctMap ? { b, ...resolveLegacyBundle(b, acctMap, chart) } : { b, bundle: b, unmapped: [] as LegacyName[] })), [rawBundles, acctMap, chart]);
  const bundles = useMemo(() => resolved.map(r => r.bundle), [resolved]);
  const pendingOf = (m: Month) => resolved.find(r => r.b.month === m)?.unmapped ?? [];
  const legacyPanel = (m: Month) => <LegacyPending names={pendingOf(m)} map={acctMap} chart={chart} error={mapErr} onRetry={() => void loadMap()} onSaved={(key, e) => setAcctMap(x => x && { ...x, [key]: e })} />;
  // nomes antigos vistos pela primeira vez entram no mapeamento: com o código do nome idêntico ou pendentes
  useEffect(() => {
    if (!acctMap || !tipos) return; // espera os tipos: sem eles o nome entraria como pendente
    // nomes novos e o mês/valor em que aparecem (contexto em Configurações); só grava o que mudou, então não repete
    const fresh = rawBundles.filter(b => b.month !== 'sem-mes').flatMap(b => legacyEntries(b).map(n => ({ ...n, month: b.month, ...autoMatch(n.kind, n.name, chart) })))
      .filter(n => acctMap[n.key]?.seen?.[n.month] !== n.cents);
    if (fresh.length) void noteAccountNames(fresh).then(loadMap, () => {});
  }, [rawBundles, acctMap, chart, tipos]);
  const [docs, setDocs] = useState<Record<string, StoredDoc>>({});
  const [loadErr, setLoadErr] = useState('');
  // enquanto o gravado não carrega (ou se falhar) nada é importado: sem ele não há como pedir confirmação de substituição
  const loadStored = () => { setLoadErr(''); return Promise.all([listMonths(), listDocuments()]).then(([ms, ds]) => { setStored(new Map(ms.map(m => [m.month, m]))); setDocs(Object.fromEntries(ds.map(d => [d.sha256, d]))); }).catch(e => setLoadErr((e as { code?: string }).code ?? (e as Error).message)); };
  useEffect(() => { void loadStored(); }, []);
  // lançamentos gravados do mês aberto, para mostrar avisos e perdas de um arquivo sozinho antes de confirmar
  const [base, setBase] = useState<{ month: Month; receipts: Receipt[]; expenses: Expense[] } | null>(null);
  const finals = useMemo(() => new Set([...(stored?.values() ?? [])].filter(m => !m.balancete.preliminary).map(m => m.month)), [stored]); // meses já gravados com balancete final

  const range = useMemo(() => monthRange(), []);
  const [sp, setSp] = useSearchParams();
  const sel = ((m: string | null) => (isMonth(m) && range.includes(m) ? m : null))(sp.get('month'));
  useEffect(() => { window.scrollTo(0, 0); }, [sel]);
  const selImportedAt = sel ? stored?.get(sel)?.importedAt : undefined;
  const [baseErr, setBaseErr] = useState<{ month: Month; message: string } | null>(null);
  const [baseTry, setBaseTry] = useState(0);
  useEffect(() => {
    if (!sel || !selImportedAt) return;
    let live = true;
    setBaseErr(null);
    loadMonthEntries(sel).then(e => { if (live) setBase({ month: sel, ...e }); }, e => { if (live) setBaseErr({ month: sel, message: (e as { code?: string }).code ?? (e as Error).message }); });
    return () => { live = false; };
  }, [sel, selImportedAt, baseTry]);
  const [rejected, setRejected] = useState<Record<Month, Partial<Record<CardKey, Rejection>>>>({});
  const [over, setOver] = useState<CardKey | null>(null);
  const running = progress !== null && progress.done < progress.total;
  const saved = useMemo(() => new Set(stored?.keys() ?? []), [stored]);
  // substituições num mês gravado só são confirmadas na visão do mês; no lote elas bloqueiam
  const needsConfirm = (b: MonthBundle) => confirmations(b, stored?.get(b.month), docs, formatBRL).length > 0;
  const blocked = (b: MonthBundle) => importBlockers(b, errors.length, finals, saved).length > 0 || needsConfirm(b);
  const probs = (b: MonthBundle) => (saved.has(b.month) ? b.problems.filter(p => !p.startsWith('falta')) : b.problems); // mês gravado: o que falta vem do gravado
  const isOn = (b: MonthBundle) => !blocked(b) && (selected[b.month] ?? probs(b).length === 0);
  const tableBundles = sel ? bundles.filter(b => b.month !== sel) : bundles; // na visão do mês, o mês aberto confirma pela barra dos cartões
  const chosen = tableBundles.filter(isOn);
  // erros com cartão no mês aberto aparecem só no cartão; o painel fica com o resto
  const panelErrors = sel ? errors.filter(e => !(e.month === sel && DOCS.some(d => d.key === (e.kind ?? guessKind(e.name))))) : errors;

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
        else { refuse(undefined); setErrors(prev => [...prev, { name: f.name, message, kind: s.kind ?? docKey(card.key), month }]); }
        return;
      }
      const why = cardMismatch(card, month, { kind: p.kind, month: p.kind === 'anexo' ? null : detectMonth(p), scope: (p.data as { scope?: string } | undefined)?.scope }, monthShort);
      if (why) { refuse({ name: f.name, message: why }); return; }
      refuse(undefined);
      const mine = { ...p, month: detectMonth(p) ?? month };
      // um arquivo por tipo no mês: o novo substitui o que estava na fila
      setFiles(prev => [...prev.filter(x => x.sha256 !== mine.sha256 && !(sameSlot(x, mine) && detectMonth(x) === month)), mine]);
    } finally { setReading(false); }
  }

  /** Grava os meses da lista; `clear` tira da fila os arquivos dos meses gravados (visão do mês). */
  async function run(list: MonthBundle[], clear = false, overrides: MonthOverride[] = []) {
    setResults({});
    setProgress({ done: 0, total: list.length });
    await seedDefaults();
    for (const [i, b] of list.entries()) {
      try {
        const mine = files.filter(f => belongs(f, b));
        const hashes: Record<string, string> = {};
        for (const f of mine) if (f.kind !== 'anexo') hashes[sourceKey(f)] = f.sha256;
        const { warnings } = await saveMonthBundle(b, { sourceHashes: hashes, importedAt: new Date().toISOString() }, overrides);
        let text = warnings.length ? `Importado com ${plural(warnings.length, 'aviso', 'avisos')} na forma de pagamento: ${warnings.slice(0, 2).map(w => readableWarning(w, formatBRL)).join(' ')}${warnings.length > 2 ? ' …' : ''}` : 'Importado.';
        if (filesEnabled()) {
          let fail = 0;
          for (const f of mine) {
            try { await uploadFile(b.month, f.sha256, new File([f.buf], f.name, { type: mimeOf(f.name) })); } catch { fail++; }
          }
          if (fail) text += ` ${plural(fail, 'arquivo não foi enviado', 'arquivos não foram enviados')} ao armazenamento.`;
        } else text += ' Arquivos não enviados: armazenamento de documentos não configurado.';
        setResults(r => ({ ...r, [b.month]: { ok: true, text } }));
        if (clear) setFiles(prev => prev.filter(f => !mine.includes(f)));
        void loadStored();
      } catch (e) {
        setResults(r => ({ ...r, [b.month]: { ok: false, text: `Falha: ${(e as Error).message.slice(0, 120)}` } }));
      }
      setProgress({ done: i + 1, total: list.length });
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
  const why = errors.length ? 'remova os arquivos com erro acima' : tableBundles.some(blocked) ? 'os meses estão bloqueados (veja Problemas)' : 'nenhum mês marcado';
  const have = stored ?? new Map<Month, MonthSummary>();
  const counts = { completo: 0, obrigatorios: 0, parcial: 0, previo: 0, vazio: 0 };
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
          <details className="group"><Summary className="font-medium">Os dados importam normalmente; os arquivos originais não serão guardados. <span className="underline">Saiba mais</span></Summary>
            <p className="mt-1 pl-5">O armazenamento de documentos ainda não foi configurado, então os originais e os anexos não ficam disponíveis em Documentos. Peça ao administrador do sistema para configurar o armazenamento.</p>
          </details>
        </Alert>
      )}

      {loadErr && <Alert tone="bad"><span className="flex flex-wrap items-center gap-x-3 gap-y-1">Não foi possível ler os meses já gravados ({readableLoadError(loadErr)}). A importação fica desligada até a leitura dar certo.<button className={`${btnGhost} min-h-8 px-2.5 py-1`} onClick={() => void loadStored()}>Tentar de novo</button></span></Alert>}
      {!sel && (
        <section aria-labelledby="meses-h" className="rounded-[var(--radius-card)] border border-line bg-white p-5 shadow-card sm:p-6">
          <div className="flex items-start gap-3">
            <IconTile icon={CalendarRange} />
            <div className="min-w-0"><h2 id="meses-h" className="mt-0.5 text-[1.0625rem] font-semibold tracking-tight">Meses desde janeiro de 2024</h2><p className="mt-1 text-sm text-muted">Escolha um mês para ver os arquivos esperados e o que já foi importado.</p></div>
          </div>
          {stored === null ? <p role="status" className="py-8 text-center text-sm text-muted">{loadErr ? 'Meses gravados indisponíveis.' : 'Carregando meses…'}</p> : (
            <>
              <div className="mt-5">
                <p className="text-[1.5rem] font-semibold tracking-tight">{counts.completo} de {range.length} <span className="text-sm font-normal tracking-normal text-muted">meses completos</span></p>
                <div aria-hidden className="mt-2.5 flex h-2 gap-0.5 overflow-hidden rounded-full bg-canvas">
                  {([['completo', 'bg-accent'], ['obrigatorios', 'bg-accent-pale'], ['parcial', 'bg-warn/60'], ['previo', 'bg-warn']] as const).map(([k, c]) => counts[k] > 0 && <span key={k} className={`${c} h-full first:rounded-l-full`} style={{ width: `${(counts[k] / range.length) * 100}%` }} />)}
                </div>
                <ul aria-label="Resumo dos meses" className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
                  {(['completo', 'obrigatorios', 'parcial', 'previo', 'vazio'] as const).filter(k => k !== 'parcial' || counts.parcial > 0).map(k => <li key={k} className="flex items-center gap-1.5"><StatusText status={k} /><span className="tabular-nums text-muted">{counts[k]}</span></li>)}
                </ul>
              </div>
              {years.map(y => {
                const ms = range.filter(m => m.startsWith(y));
                return (
                  <div key={y} className="mt-6">
                    <h3 className="flex items-baseline gap-2 text-sm font-semibold">{y}<span className="font-normal text-muted">{ms.filter(m => monthStatus(have.get(m)) === 'completo').length} de {ms.length} completos</span></h3>
                    <ol className="mt-2 grid grid-cols-3 gap-1.5 sm:grid-cols-4 sm:gap-2 xl:grid-cols-6">
                      {ms.map(m => {
                        const st = monthStatus(have.get(m)), q = queuedIn(m), miss = st === 'obrigatorios' ? missingLine(have.get(m)) : st === 'parcial' ? 'forma de pag. parcial' : null;
                        const Icon = STATUS_LOOK[st][0];
                        return (
                          <li key={m}>
                            <Link to={`?month=${m}`} aria-label={`${monthLong(m)}: ${MONTH_STATUS_TEXT[st]}${miss ? `, ${miss}` : ''}${q ? `, ${plural(q, 'arquivo', 'arquivos')} na fila` : ''}`} className={`flex h-full min-h-14 flex-col justify-center gap-0.5 rounded-xl px-2.5 py-2 transition-colors sm:px-3 ${STATUS_LOOK[st][1]} ${q ? 'ring-2 ring-inset ring-accent' : ''}`}>
                              <span className={`flex items-center justify-between gap-1 text-sm ${st === 'completo' ? 'font-medium text-muted' : 'font-semibold text-ink'}`}><span className="sm:hidden">{monthName(m).slice(0, 3)}</span><span className="max-sm:hidden">{monthName(m)}</span><Icon aria-hidden className={`size-4 shrink-0 ${STATUS_LOOK[st][2]}`} strokeWidth={2} /></span>
                              <span className={`text-xs font-medium leading-tight ${STATUS_LOOK[st][2]}`}>{st === 'obrigatorios' ? <><span className="sm:hidden">Obrig. ok</span><span className="max-sm:hidden">{MONTH_STATUS_TEXT[st]}</span></> : MONTH_STATUS_TEXT[st]}</span>
                              {miss && <span className="text-xs leading-tight text-muted">{miss}</span>}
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
        const b = bundles.find(x => x.month === sel);
        const nReq = cards.filter(c => c.level === 'obrigatório' && c.state === 'selecionado').length, nSel = cards.filter(c => c.state === 'selecionado').length;
        const block = b ? importBlockers(b, errors.length, finals, saved, true) : []; // prévio sobre final vira confirmação abaixo
        const conf = b && !block.length ? confirmations(b, cur, docs, formatBRL) : [];
        const partial = !!cur && !!b && (!b.balancete || !b.receipts || !b.expenses);
        // pacote parcial: completa com os lançamentos gravados para mostrar avisos e perdas antes de confirmar
        const baseReady = !partial || base?.month === sel;
        const full = partial && b && cur && base?.month === sel ? completeBundle(b, { balancete: cur.balancete, receipts: base.receipts, expenses: base.expenses }) : b;
        const lost = (cur?.sourceHashes?.pagamentos || cur?.sourceHashes?.pagamentos2) && b && base?.month === sel ? lostPayments(b, base) : 0;
        const warns = full?.warnings ?? [];
        const bal = b?.balancete ?? cur?.balancete;
        const res = results[sel];
        const sumR = b?.receipts?.reduce((s, r) => s + r.items.reduce((t, i) => t + i.cents, 0), 0), sumD = b?.expenses?.reduce((s, e) => s + e.cents, 0);
        const label = conf.length ? 'Substituir mesmo assim' : `Importar ${monthLong(sel)}`;
        const card = (c: FileCard) => {
          const q = queuedFor(files, sel, c.key);
          const refused = !!rejected[sel]?.[c.key];
          const remove = c.state === 'selecionado' && q ? () => setFiles(x => x.filter(y => y.sha256 !== q.sha256))
            : c.state === 'erro' ? () => { setRejected(x => ({ ...x, [sel]: { ...x[sel], [c.key]: undefined } })); if (!refused) setErrors(x => x.filter(e => !(e.month === sel && (e.kind ?? guessKind(e.name)) === docKey(c.key)))); } : undefined;
          return <FileCardView key={c.key} c={c} refused={refused} saved={!!cur} confirmLabel={label} overriddenAt={cur?.overrides?.filter(o => o.kind === docKey(c.key)).at(-1)?.at} busy={reading || running} over={over === c.key} onOver={on => setOver(on ? c.key : null)} onFiles={l => void addToCard(l, sel, c)} onRemove={remove} />;
        };
        const check = (label: string, x: number | undefined, bal: number | undefined) => x !== undefined && bal !== undefined && (
          <span className="inline-flex items-center gap-1">{label} <Money cents={x} />{x === bal ? <><CheckCircle2 aria-hidden className="size-4 text-ok" />confere com o balancete</> : <><AlertTriangle aria-hidden className="size-4 text-warn" />não confere com o balancete (<Money cents={bal} />)</>}</span>
        );
        return (
          <section aria-labelledby="mes-h" className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <button className={iconBtn} aria-label="Mês anterior" disabled={sel === range[0]} onClick={() => setSp({ month: addMonths(sel, -1) })}><ChevronLeft aria-hidden className="size-5" /></button>
                <h2 id="mes-h" className="min-w-[9ch] text-center text-[1.5rem] font-semibold tracking-tight">{monthName(sel)} de {sel.slice(0, 4)}</h2>
                <button className={iconBtn} aria-label="Próximo mês" disabled={sel === range[range.length - 1]} onClick={() => setSp({ month: addMonths(sel, 1) })}><ChevronRight aria-hidden className="size-5" /></button>
                <span className={`ml-1 inline-flex rounded-full px-3 py-1 text-sm ${PILL_LOOK[st]}`}><StatusText status={st} /></span>
              </div>
              <Link to="/importar" className={btnGhost}><ArrowLeft aria-hidden className="size-4" />Todos os meses</Link>
            </div>
            <div>
              <h3 className="text-sm font-semibold">Obrigatórios <span className="font-normal text-muted">· {cur ? 'já gravados; cada um pode ser substituído sozinho' : 'sem eles o mês não é gravado'}</span></h3>
              <div className="mt-2.5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">{cards.filter(c => c.level === 'obrigatório').map(card)}</div>
            </div>
            <div>
              <h3 className="text-sm font-semibold">Recomendados <span className="font-normal text-muted">· completam o mês; se faltarem, não bloqueiam</span></h3>
              <div className="mt-2.5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">{cards.filter(c => c.level === 'recomendado').map(card)}</div>
            </div>
            {reading && <p role="status" className="text-sm text-muted">Lendo arquivo…</p>}
            <div className={`flex flex-col gap-3 rounded-[var(--radius-card)] border bg-white px-5 py-4 shadow-card sm:flex-row sm:items-center sm:justify-between ${b ? 'border-accent' : 'border-line'}`}>
              <div className="min-w-0 space-y-1.5 text-sm sm:flex-1">
                <p className="font-semibold">{cur ? <>{plural(nSel, 'arquivo selecionado', 'arquivos selecionados')} <span className="font-normal text-muted">· o resto do mês continua como está gravado</span></> : <><span className="tabular-nums">{nReq} de 3</span> obrigatórios selecionados</>}</p>
                {stored === null ? <p className="text-muted">Verificando o que já está gravado neste mês…</p>
                  : !b && cards.some(c => c.state === 'erro') ? <p className="flex items-start gap-1.5 text-bad"><XCircle aria-hidden className="mt-0.5 size-4 shrink-0" />Há um arquivo com erro neste mês: remova-o ou escolha outro no cartão.</p>
                  : !b ? <p className="text-muted">{cur ? 'Escolha um ou mais arquivos para atualizar este mês; cada um pode entrar sozinho.' : 'Escolha Balancete, Receitas e Despesas para gravar o mês.'}</p>
                  : block.length ? <>{block.some(x => x !== LEGACY_UNMAPPED) && <p className="flex items-start gap-1.5 text-bad"><XCircle aria-hidden className="mt-0.5 size-4 shrink-0" />Ainda não dá para importar: {block.filter(x => x !== LEGACY_UNMAPPED).join('; ')}.</p>}{block.includes(LEGACY_UNMAPPED) && legacyPanel(sel)}</>
                  : <>
                    <p className="flex flex-wrap gap-x-4 gap-y-1 text-ink-soft">{check('Receitas', sumR, bal?.totalReceitasCents)}{check('Despesas', sumD, bal?.totalDespesasCents)}{b.balancete?.preliminary && <span>Balancete prévio: o final substitui depois.</span>}{partial && !b.receipts && !b.expenses && !b.balancete && <span>Receitas, despesas e balancete continuam os gravados.</span>}</p>
                    {conf.length > 0 && (
                      <div className="rounded-xl bg-warn-soft px-3.5 py-3 text-ink">
                        <p className="flex items-center gap-1.5 font-semibold text-warn"><AlertTriangle aria-hidden className="size-4 shrink-0" />Confirme o que será substituído</p>
                        <ul className="mt-1.5 list-disc space-y-1 pl-5">{conf.map(x => <li key={x.reason + x.text}>{x.text}</li>)}</ul>
                        <p className="mt-1.5 text-ink-soft">A substituição fica registrada no mês e no cartão do arquivo.</p>
                      </div>
                    )}
                    {partial && <p className="text-ink-soft">Regras de caixa: aplicadas só ao que vem neste arquivo; os lançamentos gravados mantêm a caixa que têm.</p>}
                    {!baseReady && (baseErr?.month === sel
                      ? <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-bad"><span className="inline-flex items-start gap-1.5"><XCircle aria-hidden className="mt-0.5 size-4 shrink-0" />Não foi possível ler os lançamentos gravados deste mês ({readableLoadError(baseErr.message)}); a importação espera essa conferência.</span><button className={`${btnGhost} min-h-8 px-2.5 py-1`} onClick={() => setBaseTry(n => n + 1)}>Tentar de novo</button></p>
                      : <p className="text-muted">Conferindo os lançamentos gravados…</p>)}
                    {lost > 0 && <p className="flex items-start gap-1.5 text-warn"><AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />{plural(lost, 'lançamento perde', 'lançamentos perdem')} a forma de pagamento gravada porque o valor mudou. Depois, importe de novo o relatório de Forma de pagamento.</p>}
                    {warns.length > 0 && (
                      <details open={warns.length <= 5} className="group text-warn"><Summary className="font-medium">{plural(warns.length, 'aviso', 'avisos')} na forma de pagamento: confira antes de importar</Summary>
                        <ul className="mt-1 list-disc space-y-0.5 pl-9 text-ink-soft">{warns.slice(0, 20).map(w => <li key={w}>{readableWarning(w, formatBRL)}</li>)}{warns.length > 20 && <li>… e mais {warns.length - 20}</li>}</ul>
                      </details>
                    )}
                  </>}
                {res && <p role="status" className={`font-medium ${res.ok ? 'text-ok' : 'text-bad'}`}>{res.text}</p>}
              </div>
              <button className={`${btnPrimary} w-full sm:w-auto`} disabled={!b || stored === null || !baseReady || block.length > 0 || running} onClick={() => b && void run([b], true, conf.map(x => ({ kind: x.kind, reason: x.reason, at: new Date().toISOString() })))}>{running ? 'Importando…' : label}</button>
            </div>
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
          <p className="mx-auto mb-4 mt-1 max-w-[60ch] text-sm text-muted">Balancete (PDF ou XLSX), Receitas, Despesas e Forma de pagamento (XLSX, ou os PDFs do Real Valor antigo), extrato (OFX), Mensalidades (XLSX) e anexos. Cada arquivo vai para o mês dele.</p>
          <label className={`${loadErr ? btnGhost : btnPrimary} cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent`}>
            Escolher arquivos
            {bulkInput}
          </label>
          {loadErr && <p className="mx-auto mt-3 max-w-[60ch] text-sm text-muted">Você pode carregar e conferir os arquivos; a importação volta quando a leitura funcionar.</p>}
          {reading && <p role="status" className="mt-3 text-sm text-muted">Lendo arquivos…</p>}
        </div>
      )}

      {panelErrors.length > 0 && (
        <div role="alert" className="rounded-[var(--radius-card)] border border-bad/25 bg-white p-4 text-sm shadow-card sm:p-5">
          <p className="flex items-center gap-2 font-semibold text-ink"><XCircle aria-hidden className="size-5 text-bad" />{sel ? 'Arquivos com erro fora deste mês: enquanto estiverem aqui, nada é importado' : 'Remova ou corrija os arquivos com erro para continuar'}</p>
          {([['Erro de leitura · mês identificado', splitErrors(panelErrors).withMonth], ['Não reconhecidos · sem mês identificado', splitErrors(panelErrors).unplaced]] as const).map(([title, list]) => list.length > 0 && (
            <div key={title} className="mt-3">
              <p className="text-xs font-medium text-muted">{title}</p>
              <ul className="mt-1 divide-y divide-line">{list.map(e => (
                <li key={e.name + e.message} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0"><span className="flex items-center gap-1.5 font-medium text-bad"><FileX2 aria-hidden className="size-4 shrink-0" /><span className="break-all">{e.name}</span>{e.month && <span className="font-normal text-muted">· {monthShort(e.month)}</span>}</span><span className="mt-0.5 block"><ReadableError message={e.message} /></span></span>
                  <button className={`${btnGhost} min-h-8 shrink-0 px-2.5 py-1`} onClick={() => setErrors(x => x.filter(y => y !== e))}>Remover</button>
                </li>))}
              </ul>
            </div>
          ))}
        </div>
      )}
      {files.length > 0 && (
        <details className="group rounded-xl border border-line bg-white px-4 py-3 text-sm">
          <Summary className="font-medium">{plural(files.length, 'arquivo carregado', 'arquivos carregados')}</Summary>
          <ul className="mt-2 divide-y divide-line">{files.map(f => <li key={f.sha256} className="flex items-center justify-between gap-2 py-1.5"><span className="min-w-0 break-all">{f.name} <span className="text-muted">({f.kind})</span></span><button className={`${btnGhost} min-h-8 shrink-0 px-2.5 py-1`} aria-label={`Remover ${f.name}`} onClick={() => setFiles(x => x.filter(y => y.sha256 !== f.sha256))}>Remover</button></li>)}</ul>
        </details>
      )}

      {tableBundles.length > 0 && (
        <div className="rounded-[var(--radius-card)] border border-line bg-white p-4 shadow-card sm:p-5">
          <h2 className="mb-3 flex items-center gap-2 text-[1.0625rem] font-semibold tracking-tight"><CalendarRange aria-hidden className="size-5 text-accent" />{sel ? 'Outros meses na fila' : 'Meses encontrados'}</h2>
          <Table wrap caption="Meses encontrados nos arquivos" head={['Importar', 'Mês', 'Arquivos', 'Receitas (planilha / balancete)', 'Despesas (planilha / balancete)', 'Problemas']}>
            {tableBundles.map(b => {
              const xr = b.receipts?.reduce((s, r) => s + r.items.reduce((t, i) => t + i.cents, 0), 0), xd = b.expenses?.reduce((s, e) => s + e.cents, 0);
              const r = results[b.month];
              const blocks = [...importBlockers(b, 0, finals, saved).filter(x => /prévio/.test(x) || x === LEGACY_UNMAPPED), ...(needsConfirm(b) ? ['o mês já está gravado; abra-o para confirmar a substituição'] : [])];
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
                              <Tag dot tone={d.state === 'recebido' ? 'ok' : d.state === 'erro' || d.level === 'obrigatório' ? 'bad' : undefined}>{STATE_TEXT[d.state]}</Tag>
                            </span>
                            {d.detail && <span className={`block break-all text-xs ${d.state === 'erro' ? 'text-bad' : 'text-muted'}`}>{d.detail}</span>}
                          </li>
                        ))}
                      </ul>
                    )}
                    {b.attachments.length > 0 && <p className="mt-1.5 text-xs text-muted">{plural(b.attachments.length, 'anexo', 'anexos')}</p>}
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
                      {blocks.map(x => <p key={x} role="alert" className="flex items-start gap-1.5 font-semibold text-bad"><XCircle aria-hidden className="mt-0.5 size-4 shrink-0" /><span>Bloqueado: {x === LEGACY_UNMAPPED ? <>{mapErr ? 'não foi possível ler as contas do Real Valor antigo' : !acctMap ? 'conferindo as contas do Real Valor antigo' : `${plural(pendingOf(b.month).length, 'nome', 'nomes')} do Real Valor antigo sem conta atual`}. <Link className="font-medium underline underline-offset-2" to={`/importar?month=${b.month}`}>Escolher no mês</Link></> : `${x}.`}</span></p>)}
                      {errs.length > 0 && <p className="flex items-start gap-1.5 font-semibold text-bad"><XCircle aria-hidden className="mt-0.5 size-4 shrink-0" />{plural(errs.length, 'arquivo', 'arquivos')} com erro de leitura</p>}
                      {probs(b).length > 0 && <ul className="list-disc space-y-0.5 pl-4 text-bad">{probs(b).map(p => <li key={p}>{p}</li>)}</ul>}
                      {!blocks.length && !errs.length && !probs(b).length && <Tag dot tone="ok">Nenhum problema</Tag>}
                      {b.warnings.length > 0 && <details className="group text-warn"><Summary>Avisos ({b.warnings.length})</Summary><ul className="list-disc pl-9">{b.warnings.slice(0, 20).map(w => <li key={w}>{w}</li>)}{b.warnings.length > 20 && <li>… e mais {b.warnings.length - 20}</li>}</ul></details>}
                      {b.balancete?.preliminary && <p><Tag tone="warn">prévio</Tag> emitido antes do fim do mês: a reimportação do balancete final substitui.</p>}
                      {r && <p role="status" className={`font-medium ${r.ok ? 'text-ok' : 'text-bad'}`}>{r.text}</p>}
                    </div>
                  </td>
                </tr>
              );
            })}
          </Table>
        </div>
      )}

      {tableBundles.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <button disabled={!chosen.length || running || errors.length > 0 || stored === null} onClick={() => void run(chosen)} className={btnPrimary}>Importar {chosen.length} {chosen.length === 1 ? 'mês' : 'meses'}</button>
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
        {duesErr ? <div className="mt-4"><Alert tone="bad"><span className="flex flex-wrap items-center gap-x-3 gap-y-1">Não foi possível ler as mensalidades gravadas ({readableLoadError(duesErr)}).<button className={`${btnGhost} min-h-8 px-2.5 py-1`} onClick={() => void loadLastDues()}>Tentar de novo</button></span></Alert></div>
          : lastDues === undefined && <p role="status" className="mt-4 text-muted">Verificando último período importado…</p>}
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
              {unknown.length > 0 && <div className="mt-4"><Alert tone="warn"><details className="group"><Summary>{unknown.length === 1 ? '1 sócio sem cadastro entre os já importados; será gravado mesmo assim.' : `${unknown.length} sócios sem cadastro entre os já importados; serão gravados mesmo assim.`}</Summary><ul className="mt-1 list-disc pl-9">{unknown.map(s => <li key={s}>{d.members.get(s)!.name}</li>)}</ul></details></Alert></div>}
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
