import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, HandCoins, Repeat, Shuffle, Undo2, Wallet, WandSparkles } from 'lucide-react';
import { num } from '../components/format';
import { Money } from '../components/Money';
import { Alert, Card, Loading, PageHeader, btnGhost, btnPrimary, field } from '../components/ui';
import { getAreas, getBudget, getHealthSettings, listAliases, listDues, listMonths, saveBudget, undoBudget } from '../data/repo';
import { useAsync } from '../data/useAsync';
import { budgeted, type Area } from '../domain/areas';
import { DEFAULT_IMPREVISTOS_PCT, actualByArea, avgMonthly, budgetTotals, scaleMonths, suggestBudget, ytd, type Budget, type BudgetData } from '../domain/budget';
import { currentMonth, duesBasis, memberIndex, overview } from '../domain/memberAnalytics';
import { formatBRL, parseBRL } from '../domain/money';

const NOW = currentMonth();
const THIS_YEAR = Number(NOW.slice(0, 4));

export default function BudgetPage() {
  const [year, setYear] = useState(THIS_YEAR);
  const { data, error, loading } = useAsync(() => Promise.all([listMonths(), getHealthSettings(), getAreas(), listDues(), listAliases()]));
  const saved = useAsync(() => getBudget(year), [year]);
  // edição e versão salva valem só para o ano em que foram feitas; trocar de ano volta ao salvo (ou à sugestão)
  const [edit, setEdit] = useState<{ year: number; data: BudgetData } | null>(null);
  const [savedNow, setSavedNow] = useState<{ year: number; b: Budget | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const base = useMemo(() => {
    if (!data) return null;
    const [months, settings, areas, dues, aliases] = data;
    const basis = duesBasis(overview(memberIndex(months, dues, aliases), 24));
    const suggestion = suggestBudget(months, settings, areas, year, NOW, basis ? { mensalidadesCents: Math.round((basis.expectedCents * basis.rateBp) / 10000) } : {});
    const window = months.filter(m => !m.balancete.preliminary && m.month < NOW).slice(-12);
    const unmapped = window.reduce((t, m) => t + actualByArea(m, areas).unmapped, 0);
    return { months, areas, suggestion, unmapped };
  }, [data, year]);

  const stored: Budget | null = savedNow?.year === year ? savedNow.b : saved.loading ? null : saved.data ?? null;
  // área nova (sem valor salvo) entra com a sugestão, para a tela e os totais mostrarem o mesmo número
  const storedData = stored && base ? { ...dataOf(stored), months: { ...base.suggestion, ...stored.months } } : null;
  const initial: BudgetData | null = !base || saved.loading ? null : storedData ?? { months: base.suggestion, imprevistosPct: DEFAULT_IMPREVISTOS_PCT };
  const draft = edit?.year === year ? edit.data : initial;
  const setDraft = (f: (d: BudgetData) => BudgetData) => draft && setEdit({ year, data: f(draft) });
  const dirty = !!draft && JSON.stringify(draft) !== JSON.stringify(storedData ?? initial); // sugestão intocada não é mudança
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  if (!data || !base) return <><PageHeader title="Orçamento" /><Loading loading={loading} error={error} /></>;
  if (saved.error) return <><PageHeader title="Orçamento" /><Loading loading={false} error={saved.error} /></>; // erro de leitura não vira "ainda não aprovado"
  if (!draft) return <><PageHeader title="Orçamento" /><Loading loading error={saved.error} /></>;

  const { areas, suggestion } = base;
  const totals = budgetTotals(draft, areas);
  const real = ytd(base.months, draft, areas, year);
  const setArea = (id: string, avg: number) => setDraft(d => ({ ...d, months: { ...d.months, [id]: scaleMonths(d.months[id] ?? suggestion[id] ?? Array(12).fill(0), avg) } }));
  const run = async (f: () => Promise<Budget | null>, ok: string) => {
    setBusy(true); setMsg('');
    try { const b = await f(); if (b) { setSavedNow({ year, b }); setEdit(null); } setMsg(ok); }
    catch (e) { setMsg(`Não foi possível salvar: ${(e as Error).message}`); }
    finally { setBusy(false); }
  };
  const pick = (f: (a: Area) => boolean) => areas.filter(a => budgeted(a) && f(a));
  const row = (a: Area) => <AreaRow key={a.id} area={a} areas={areas} value={avgMonthly(draft.months[a.id] ?? suggestion[a.id] ?? [])} avg={avgMonthly(suggestion[a.id] ?? [])} ytd={real[a.id]} onChange={v => setArea(a.id, v)} />;

  return (
    <>
      <PageHeader title="Orçamento" sub="Quanto cada área pode gastar por mês e quanto sobra para obras. Ajuste com a diretoria; nada aqui movimenta dinheiro." actions={<>
        <label className="flex items-center gap-2 text-sm"><span className="text-muted">Ano</span>
          <select className={`${field} min-h-10 w-auto`} value={year} onChange={e => { if (!dirty || confirm('Descartar as mudanças não salvas?')) setYear(Number(e.target.value)); }}>
            {[THIS_YEAR, THIS_YEAR + 1].map(y => <option key={y} value={y}>{y}</option>)}
          </select>
        </label>
        <button type="button" className={btnGhost} onClick={() => setDraft(d => ({ ...d, months: suggestion }))}><WandSparkles aria-hidden className="size-4" />Usar sugestão</button>
        {stored?.previous && <button type="button" className={btnGhost} disabled={busy} onClick={() => run(() => undoBudget(year), 'Versão anterior restaurada.')}><Undo2 aria-hidden className="size-4" />Desfazer</button>}
        <button type="button" className={btnPrimary} disabled={(!dirty && !!stored) || busy} onClick={() => run(() => saveBudget({ year, ...draft }), `Orçamento ${year} salvo.`)}>Salvar orçamento {year}</button>
      </>} />
      <div className="space-y-5">
        {msg && <p role="status" className="text-sm font-medium">{msg}</p>}
        {!stored && <Alert tone="warn">Ainda não aprovado: valores sugeridos pela média dos últimos 12 meses fechados.</Alert>}
        {base.unmapped > 0 && <Alert tone="warn">{base.unmapped} {base.unmapped === 1 ? 'conta antiga sem correspondência entra' : 'contas antigas sem correspondência entram'} em Outras. <Link className="font-medium underline" to="/configuracoes">Revisar em Configurações</Link>.</Alert>}

        <Card icon={Wallet} title="Sobra para investimento" note="Média por mês do orçamento do ano. Fundos entram e saem do mesmo jeito.">
          <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-6">
            <Term label="Entradas" cents={totals.entradas} />
            <Term label="− Fundos (saída)" cents={totals.fundosSaida} />
            <Term label="− Dia a dia recorrente" cents={totals.recorrente} />
            <Term label="− Não recorrente" cents={totals.naoRecorrente} />
            <div className="min-w-0">
              <dt className="text-sm text-muted"><label htmlFor="imprev">− Imprevistos (%)</label></dt>
              <dd className="mt-1 flex items-center gap-2"><input id="imprev" type="number" min={0} max={50} className={`${field} w-20`} value={draft.imprevistosPct} onChange={e => setDraft(d => ({ ...d, imprevistosPct: Math.min(50, Math.max(0, Math.round(Number(e.target.value) || 0))) }))} /><Money cents={totals.imprevistos} className="text-sm" /></dd>
            </div>
            <div className={`min-w-0 rounded-xl px-3 py-2 ${totals.sobra < 0 ? 'bg-bad-soft' : 'bg-ok-soft'}`}>
              <dt className="text-sm font-medium">{totals.sobra < 0 ? 'Falta por mês' : 'Sobra por mês'}</dt>
              <dd className={`mt-1 text-2xl font-semibold tracking-tight ${totals.sobra < 0 ? 'text-bad' : 'text-ok'}`}><Money cents={totals.sobra} /></dd>
            </div>
          </dl>
        </Card>

        <Card icon={HandCoins} title="Entradas" note="Previsto por mês. Mensalidades sugeridas pela planilha (previsto × adimplência), quando houver.">
          <Rows>{pick(a => a.side === 'entrada' && a.group !== 'fundos').map(row)}</Rows>
        </Card>
        <Card icon={Shuffle} title="Fundos e repasses" note="Dinheiro que passa pelo núcleo: entra das contribuições e sai para a Regional e outros núcleos.">
          <Rows>{pick(a => a.group === 'fundos').map(row)}</Rows>
          <p className="mt-3 text-sm text-muted">Diferença por mês: <Money cents={totals.fundosEntrada - totals.fundosSaida} /></p>
        </Card>
        <Card icon={Repeat} title="Dia a dia recorrente" note="Contas que se repetem todo mês.">
          <Rows>{pick(a => a.group === 'dia-a-dia' && !!a.recorrente).map(row)}</Rows>
        </Card>
        <Card icon={CalendarClock} title="Dia a dia não recorrente" note="Eventos, departamentos, doações, manutenção e outras despesas que variam.">
          <Rows>{pick(a => a.group === 'dia-a-dia' && !a.recorrente).map(row)}</Rows>
        </Card>
      </div>
    </>
  );
}

const dataOf = (b: Budget): BudgetData => ({ months: b.months, imprevistosPct: b.imprevistosPct, ...(b.metaObra && { metaObra: b.metaObra }) });

function Term({ label, cents }: { label: string; cents: number }) {
  return <div className="min-w-0"><dt className="text-sm text-muted">{label}</dt><dd className="mt-1 text-lg font-semibold tracking-tight"><Money cents={cents} /></dd></div>;
}

function Rows({ children }: { children: ReactNode }) {
  return <ul className="divide-y divide-line">{children}</ul>;
}

function AreaRow({ area, areas, value, avg, ytd: y, onChange }: { area: Area; areas: Area[]; value: number; avg: number; ytd?: { orcado: number; realizado: number }; onChange: (v: number) => void }) {
  const [text, setText] = useState<string | null>(null); // null: mostra o valor atual formatado
  const linked = area.linkedTo && areas.find(a => a.id === area.linkedTo);
  const pct = y && y.orcado > 0 ? Math.round((y.realizado / y.orcado) * 100) : null;
  const vs = avg > 0 ? Math.round(((value - avg) / avg) * 100) : null;
  const commit = () => { if (text !== null) { try { onChange(parseBRL(text)); } catch { /* valor inválido: volta ao atual */ } } setText(null); };
  const over = pct !== null && pct > 100 && area.side === 'saida';
  const id = `orc-${area.id}`;
  return (
    <li className="grid gap-x-4 gap-y-2 py-3 sm:grid-cols-[minmax(0,1.4fr)_9rem_minmax(0,1.6fr)] sm:items-center">
      <div className="min-w-0">
        <label htmlFor={id} className="font-medium">{area.name}{area.side === 'entrada' && area.group === 'fundos' ? ' (entrada)' : area.group === 'fundos' ? ' (saída)' : ''}</label>
        <p className="text-xs text-muted">média 12m <Money cents={avg} />{vs !== null && vs !== 0 && <> · orçado {vs > 0 ? '+' : '−'}{num(Math.abs(vs), 0)}% vs. média</>}{linked && <> · ajuda {linked.name}</>}</p>
      </div>
      <input id={id} inputMode="decimal" className={`${field} text-right tabular-nums`} value={text ?? formatBRL(value)} onChange={e => setText(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') commit(); }} aria-describedby={`${id}-ytd`} />
      <div id={`${id}-ytd`} className="min-w-0 text-sm">
        {y && y.orcado > 0 ? <>
          <p className="flex justify-between gap-2"><span className="text-muted">No ano</span><span><Money cents={y.realizado} /> de <Money cents={y.orcado} /> <span className={over ? 'font-medium text-bad' : 'text-muted'}>({num(pct!, 0)}%{over ? ', acima' : ''})</span></span></p>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-canvas" aria-hidden><div className={`h-full rounded-full ${over ? 'bg-bad' : 'bg-accent'}`} style={{ width: `${Math.min(100, pct!)}%` }} /></div>
        </> : <p className="text-muted">Sem meses fechados no ano</p>}
      </div>
    </li>
  );
}
