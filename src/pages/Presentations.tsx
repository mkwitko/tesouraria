import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, Archive, ArchiveRestore, ChevronRight, Eye, EyeOff, MessageSquareText, MonitorPlay, Presentation as PresentationIcon } from 'lucide-react';
import { addMonths, dateBR, monthLong } from '../components/format';
import { Money } from '../components/Money';
import { Alert, Card, Empty, EmptyState, Loading, MonthSelect, PageHeader, Tag, btnGhost, btnPrimary, field } from '../components/ui';
import { createSnapshot, getAreas, getBudget, getHealthSettings, listDues, getPublicSuppliers, listAliases, listDuesMonthly, listExpenses, listForecastItems, listMembers, listMonths, listSnapshotMeta, listSnapshots, loadMonthEntries, savePublicSuppliers, setSnapshotArchived } from '../data/repo';
import { useAsync } from '../data/useAsync';
import { Deck } from './Presentation';
import { memberSlug } from '../domain/members';
import { contributorsCount } from '../domain/memberStats';
import { capacitySentence } from '../domain/capacity';
import { planFuture } from '../domain/future';
import { DEFAULT_SCENARIOS, project } from '../domain/projection';
import { attentionPoints, buildSnapshot, buildSnapshotV3, defaultShown, looksLikeCompany, reviewExpenses, type SnapshotInput } from '../domain/snapshot';
import type { MonthSummary, PresentationSnapshot } from '../domain/types';

/** Lê o que o gerador precisa e monta a entrada (só no navegador do tesoureiro; o snapshot leva só o que buildSnapshot copia). */
async function loadInput(month: string, months: MonthSummary[]): Promise<SnapshotInput> {
  // recibos só dos meses mostrados (mês, 12 meses, ano anterior), pelo mês do pacote: contam contribuintes por conta, nunca copiados
  const shownMonths = [...Array.from({ length: 12 }, (_, i) => addMonths(month, -i)), addMonths(month, -12)].filter(m => months.some(x => x.month === m));
  const year = Number(month.slice(0, 4));
  const [settings, items, aliases, dues, expenses, members, publicSuppliers, receiptsByMonth, areas, duesDocs, b0, b1, b2] = await Promise.all([
    getHealthSettings(), listForecastItems(), listAliases(), listDuesMonthly(), listExpenses(month), listMembers(), getPublicSuppliers(),
    Promise.all(shownMonths.map(m => loadMonthEntries(m).then(e => [m, e.receipts] as const))).then(Object.fromEntries),
    getAreas(), listDues(), getBudget(year - 1), getBudget(year), getBudget(year + 1),
  ]);
  const upTo = months.filter(m => m.month <= month);
  const prev = months.find(m => m.month === addMonths(month, -1));
  const projection = Object.fromEntries(DEFAULT_SCENARIOS.map(p => [p.name, project(upTo, items, p, 12)])) as SnapshotInput['projection'];
  // futuro a partir do mês da apresentação (meses fechados até ele), pela mesma conta da tela Futuro
  const plan = planFuture({ months: upTo, settings, areas, dues: duesDocs, aliases, budgets: { [year - 1]: b0, [year]: b1, [year + 1]: b2 }, now: addMonths(month, 1), horizon: 24 });
  const future = plan && { points: plan.cap.map(c => ({ month: c.month, saldoCents: c.balanceCents, reservaCents: c.reserveCents })), sentence: capacitySentence({ livreHoje: plan.today.livreCents, cap: plan.cap, meta: plan.budget.metaObra, sobraMensal: plan.sobra }) };
  return {
    areas, budgetMonths: b1?.months ?? null, future, metaSobraCents: b1?.metaSobraCents,
    month, months, settings, projection, expenses, dues: dues.find(d => d.month === month), receiptsByMonth, aliases, publicSuppliers,
    contributors: contributorsCount(upTo[upTo.length - 1].memberTotals, aliases), prevContributors: prev ? contributorsCount(prev.memberTotals, aliases) : null,
    memberSlugs: [...members.map(m => m.slug), ...members.map(m => memberSlug(m.name)), ...Object.keys(aliases)],
  };
}

function Review({ month, months }: { month: string; months: MonthSummary[] }) {
  const go = useNavigate();
  const { data: input, error, loading } = useAsync(() => loadInput(month, months), [month]);
  const [lineNotes, setLineNotes] = useState<Record<string, string>>({});
  const [shownSel, setShown] = useState<Set<string> | null>(null);
  const [attention, setAttention] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [deck, setDeck] = useState<PresentationSnapshot | null>(null);
  if (!input) return <Loading loading={loading} error={error} />;
  const shown = shownSel ?? new Set(defaultShown(input));
  const att = attention ?? attentionPoints(input).join('\n');
  // prévia com todos os nomes ocultos: só para listar as linhas das tabelas
  const preview = buildSnapshot(input, { notes: '', lineNotes: {}, shown: [], attention: [] });
  const exps = reviewExpenses(input).sort((a, b) => a.code.localeCompare(b.code) || a.e.date.localeCompare(b.e.date));
  const names = new Map([...preview.receitas, ...preview.despesas].map(l => [l.code, l.name]));

  const draft = () => buildSnapshotV3(input!, { notes, lineNotes, shown: [...shown], attention: att.split('\n') });
  /** Prévia: os slides a partir do rascunho em memória, por cima da página (o que foi digitado continua aqui); nada é gravado. */
  function previewSlides() {
    setErr('');
    try { setDeck(draft()); } catch (e) { setErr((e as Error).message.slice(0, 200)); }
  }
  async function generate() {
    setBusy(true); setErr('');
    try {
      const snap = draft();
      // lista de liberados: tira o que foi ocultado agora, soma pessoas/marcas sem cara de empresa que foram mostradas
      const k = (n: string) => n.trim().toLowerCase();
      const now = exps.filter(x => !x.advance), hiddenNow = new Set(now.filter(x => !shown.has(x.e.number)).map(x => k(x.e.supplier)));
      const pub = [...new Set([...(input!.publicSuppliers ?? []).filter(n => !hiddenNow.has(k(n))), ...now.filter(x => shown.has(x.e.number) && !looksLikeCompany(x.e.supplier)).map(x => x.e.supplier.trim())])];
      await savePublicSuppliers(pub);
      go(`/apresentacao/${await createSnapshot(snap)}`);
    } catch (e) {
      setErr((e as Error).message.slice(0, 200)); setBusy(false);
    }
  }
  const toggle = (n: string) => { const h = new Set(shown); if (h.has(n)) h.delete(n); else h.add(n); setShown(h); };
  const lineRows = (kind: 'receita' | 'despesa') => (kind === 'receita' ? preview.receitas : preview.despesas).map(l => (
    <li key={l.code} className={`grid gap-1.5 py-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:items-center sm:gap-4 ${l.level <= 4 ? 'font-semibold' : 'sm:pl-4'}`}>
      <span className="flex justify-between gap-3 text-sm"><span>{l.name}</span>{l.cents === null ? <span className="shrink-0 text-muted">suprimido</span> : <Money cents={l.cents} className="shrink-0" />}</span>
      <input className={`${field} w-full`} maxLength={120} placeholder="Observação (opcional)" aria-label={`Observação para ${l.name}`} value={lineNotes[l.code] ?? ''} onChange={e => setLineNotes({ ...lineNotes, [l.code]: e.target.value })} />
    </li>
  ));

  return (
    <div className="space-y-5">
      <Alert tone="info"><strong className="font-semibold">Não escreva nomes de pessoas.</strong> A apresentação é mostrada à diretoria e só leva agregados; nomes de sócios em qualquer texto bloqueiam a geração.</Alert>
      <section aria-labelledby="rev-notas" className="space-y-2">
        <h3 id="rev-notas" className="flex items-center gap-2 text-base font-semibold"><MessageSquareText aria-hidden className="size-4 text-accent" />Observações por linha</h3>
        <p className="text-sm text-muted">Aparecem sob a conta nas tabelas, como no demonstrativo (ex.: “Taxas diversas (cartão de crédito)”). Ficam congeladas na apresentação.</p>
        <div className="grid gap-x-8 lg:grid-cols-2">
          <div><h4 className="pt-2 text-sm font-semibold text-accent">Entradas</h4><ul className="divide-y divide-line">{lineRows('receita')}</ul></div>
          <div><h4 className="pt-2 text-sm font-semibold text-ink-soft">Saídas</h4><ul className="divide-y divide-line">{lineRows('despesa')}</ul></div>
        </div>
      </section>
      <section aria-labelledby="rev-forn" className="space-y-2">
        <h3 id="rev-forn" className="flex items-center gap-2 text-base font-semibold"><EyeOff aria-hidden className="size-4 text-accent" />Fornecedores no detalhe das saídas</h3>
        <p className="text-sm text-muted">Só empresas aparecem pelo nome (LTDA, ME, S/A, “Supermercado”, “Posto”… ou já liberadas antes). O resto entra somado por conta como “Pessoa física / não identificado”, sem data nem valor individual. Marque “Mostrar nome” só para empresas; a escolha fica lembrada.</p>
        {exps.length === 0 ? <p className="text-sm text-muted">Nenhuma despesa com conta no balancete deste mês.</p> : (
          <div className="max-h-96 overflow-y-auto rounded-xl border border-line">
            <table className="rtable w-full text-sm">
              <thead className="sticky top-0 bg-canvas text-left text-muted"><tr><th className="px-3 py-2 font-medium">Data</th><th className="px-3 py-2 font-medium">Conta</th><th className="px-3 py-2 font-medium">Fornecedor</th><th className="px-3 py-2 text-right font-medium">Valor</th><th className="px-3 py-2 font-medium">Mostrar nome</th></tr></thead>
              <tbody className="divide-y divide-line">
                {exps.map(({ e, code, advance }) => (
                  <tr key={e.number}>
                    <td data-label="Data" className="whitespace-nowrap px-3 py-2">{dateBR(e.date)}</td>
                    <td data-label="Conta" className="px-3 py-2">{names.get(code) ?? code}</td>
                    <td data-label="Fornecedor" className={`px-3 py-2 ${shown.has(e.number) && !advance ? '' : 'text-muted'}`}>{e.supplier || '—'}</td>
                    <td data-label="Valor" className="px-3 py-2 text-right"><Money cents={e.cents} /></td>
                    <td data-label="Mostrar nome" className="px-3 py-2">
                      <input type="checkbox" className="size-5" checked={!advance && shown.has(e.number)} disabled={advance} onChange={() => toggle(e.number)} aria-label={`Mostrar nome do fornecedor ${e.supplier} (${dateBR(e.date)})${advance ? ': adiantamento, sempre oculto' : ''}`} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section aria-labelledby="rev-atencao" className="space-y-2">
        <h3 id="rev-atencao" className="flex items-center gap-2 text-base font-semibold"><AlertTriangle aria-hidden className="size-4 text-warn" />Pontos de atenção</h3>
        <p id="rev-atencao-nota" className="text-sm text-muted">Gerados por regras (reserva, despesa acima do dobro da média, queda de contribuintes, mês prévio, repasse com saldo). Um por linha; edite à vontade.</p>
        <textarea aria-labelledby="rev-atencao" aria-describedby="rev-atencao-nota" className={`${field} block min-h-32 w-full`} value={att} onChange={e => setAttention(e.target.value)} />
      </section>
      <label className="block text-sm font-medium">Próximos passos (texto do último slide)
        <textarea className={`${field} mt-1.5 block min-h-24 w-full`} value={notes} onChange={e => setNotes(e.target.value)} />
      </label>
      {err && <Alert tone="bad">{err}</Alert>}
      {deck && <Deck s={deck} preview onExit={() => setDeck(null)} />}
      <div className="flex flex-wrap gap-3">
        <button className={btnGhost} onClick={previewSlides}><Eye aria-hidden className="size-4" />Ver prévia</button>
        <button className={btnPrimary} disabled={busy} onClick={generate}>{busy ? 'Gerando…' : 'Gerar apresentação'}</button>
      </div>
    </div>
  );
}

function SnapRow({ s, latest, archived, toggle }: { s: PresentationSnapshot; latest?: boolean; archived?: boolean; toggle?: () => void }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3">
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-semibold">{monthLong(s.month)}</span>
        {latest && <Tag tone="ok">mais recente: use esta</Tag>}
        {archived && <Tag>arquivada</Tag>}
        <span className="block w-full text-muted sm:inline sm:w-auto">gerada em {new Date(s.createdAt).toLocaleString('pt-BR')}</span>
      </span>
      <span className="flex flex-wrap gap-2">
        {toggle && <button className={btnGhost} onClick={toggle}>{archived ? <><ArchiveRestore aria-hidden className="size-4" />Restaurar</> : <><Archive aria-hidden className="size-4" />Arquivar</>}</button>}
        {s.version && <Link className={btnGhost} to={`/apresentacao/${s.id}/pdf`}>PDF</Link>}
        <Link className={btnGhost} to={`/apresentacao/${s.id}`}><MonitorPlay aria-hidden className="size-4" />Apresentar</Link>
      </span>
    </li>
  );
}

/** Uma por mês em destaque (a mais recente não arquivada); as anteriores ficam recolhidas, com arquivar e restaurar. */
function Generated({ snaps }: { snaps: PresentationSnapshot[] }) {
  const { data: meta0, error } = useAsync(listSnapshotMeta);
  const [meta, setMeta] = useState<Record<string, boolean> | null>(null);
  const [err, setErr] = useState('');
  const archived = meta ?? meta0 ?? {};
  const byMonth = [...new Set(snaps.map(s => s.month))].sort().reverse().map(m => {
    const all = snaps.filter(s => s.month === m), latest = all.find(s => !archived[s.id!]) ?? all[0];
    return { m, latest, older: all.filter(s => s !== latest) };
  });
  async function toggle(id: string) {
    setErr('');
    try { await setSnapshotArchived(id, !archived[id]); setMeta({ ...archived, [id]: !archived[id] }); } catch (e) { setErr((e as Error).message.slice(0, 160)); }
  }
  return (
    <>
      {(err || error) && <Alert tone="bad">{err || error}</Alert>}
      <ul className="divide-y divide-line text-sm">
        {byMonth.map(({ m, latest, older }) => (
          <li key={m}>
            <ul><SnapRow s={latest} latest={!archived[latest.id!]} archived={archived[latest.id!]} toggle={archived[latest.id!] ? () => toggle(latest.id!) : undefined} /></ul>
            {older.length > 0 && (
              <details className="group pb-3">
                <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 text-muted [&::-webkit-details-marker]:hidden"><ChevronRight aria-hidden className="size-4 transition-transform group-open:rotate-90 motion-reduce:transition-none" />Versões anteriores de {monthLong(m)} ({older.length})</summary>
                <ul className="divide-y divide-line pl-4">{older.map(s => <SnapRow key={s.id} s={s} archived={archived[s.id!]} toggle={() => toggle(s.id!)} />)}</ul>
              </details>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

export default function Presentations() {
  const { data, error, loading } = useAsync(() => Promise.all([listMonths(), listSnapshots()]));
  const [pick, setPick] = useState('');
  if (!data) return <><PageHeader title="Apresentações" /><Loading loading={loading} error={error} /></>;
  const [months, snaps] = data;
  if (!months.length) return <><PageHeader title="Apresentações" /><Empty /></>;
  const month = pick || months[months.length - 1].month;

  return (
    <>
      <PageHeader title="Apresentações" sub="Cada apresentação é congelada na hora da geração: só agregados, sem nomes de sócios." />
      <div className="space-y-4">
        <Card icon={PresentationIcon} title="Revisar e gerar" note="Dez slides: resumo, entradas, saídas (com detalhe por conta), repasses, comparações, evolução, saúde, projeção, pontos de atenção e próximos passos.">
          <div className="space-y-5">
            <MonthSelect months={months.map(m => m.month)} value={month} onChange={setPick} preliminary={months.filter(m => m.balancete.preliminary).map(m => m.month)} />
            <Review key={month} month={month} months={months} />
          </div>
        </Card>
        <Card icon={MonitorPlay} title="Geradas" note="Cada apresentação fica congelada como foi gerada. Arquivar só esconde a versão; nada é apagado.">
          {snaps.length === 0 ? (
            <EmptyState compact icon={MonitorPlay} title="Nenhuma apresentação gerada">
              Gere a primeira acima; ela aparece aqui para apresentar de novo quando quiser.
            </EmptyState>
          ) : (
            <Generated snaps={snaps} />
          )}
        </Card>
      </div>
    </>
  );
}
