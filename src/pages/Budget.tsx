import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles, Undo2, WandSparkles } from 'lucide-react';
import { num } from '../components/format';
import { Money } from '../components/Money';
import { Alert, Card, Loading, PageHeader, btnGhost, btnPrimary, field } from '../components/ui';
import { getAreas, getBudget, getHealthSettings, listAliases, listDues, listMonths, saveBudget, undoBudget } from '../data/repo';
import { useAsync } from '../data/useAsync';
import { budgeted, type Area } from '../domain/areas';
import { DEFAULT_IMPREVISTOS_PCT, DEFAULT_META_SOBRA, actualByArea, avgMonthly, budgetTotals, duesSuggestion, scaleMonths, splitSavedBudget, suggestBudget, ytd, type Budget, type BudgetData } from '../domain/budget';
import { currentMonth } from '../domain/memberAnalytics';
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
  const [invalid, setInvalid] = useState<Set<string>>(new Set()); // campos com valor ilegível: bloqueiam salvar
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const base = useMemo(() => {
    if (!data) return null;
    const [months, settings, areas, dues, aliases] = data;
    const suggestion = suggestBudget(months, settings, areas, year, NOW, duesSuggestion(months, dues, aliases));
    const window = months.filter(m => !m.balancete.preliminary && m.month < NOW).slice(-12);
    const unmapped = window.reduce((t, m) => t + actualByArea(m, areas).unmapped, 0);
    return { months, areas, suggestion, unmapped };
  }, [data, year]);

  const stored: Budget | null = savedNow?.year === year ? savedNow.b : saved.loading ? null : saved.data ?? null;
  // área nova (sem valor salvo) entra com a sugestão, para a tela e os totais mostrarem o mesmo número
  // orçado antigo de uma área que se dividiu (cartão, manutenção predial, doações, promoções) é repartido pelo histórico
  const storedData = stored && base ? (() => { const sp = splitSavedBudget(dataOf(stored), base.areas, base.months, NOW); return { ...sp, months: { ...base.suggestion, ...sp.months } }; })() : null;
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
    setBusy(true); setMsg(null);
    try { const b = await f(); if (b) { setSavedNow({ year, b }); setEdit(null); setMsg({ ok: true, text: ok }); } else setMsg({ ok: false, text: 'Não há versão anterior para restaurar.' }); }
    catch (e) { console.error('orçamento', e); setMsg({ ok: false, text: `Não foi possível salvar. Confira a conexão e tente de novo. (${(e as Error).message})` }); }
    finally { setBusy(false); }
  };
  const edited = (f: () => void) => { setMsg(null); f(); };
  const pick = (f: (a: Area) => boolean) => areas.filter(a => budgeted(a) && f(a));
  const hasYtd = Object.values(real).some(r => r.orcado > 0 || r.realizado > 0);
  const row = (a: Area) => <AreaRow key={`${year}-${a.id}`} area={a} areas={areas} value={avgMonthly(draft.months[a.id] ?? suggestion[a.id] ?? [])} avg={avgMonthly(suggestion[a.id] ?? [])} ytd={hasYtd ? real[a.id] : undefined} onChange={v => edited(() => setArea(a.id, v))} onInvalid={on => setInvalid(cur => { const n = new Set(cur); if (on) n.add(a.id); else n.delete(a.id); return n; })} label={FUND_LABEL[a.id]} />;
  // áreas sem valor e sem histórico ficam recolhidas, para o formulário mostrar só o que importa
  const list = (as: Area[]) => {
    const empty = (a: Area) => avgMonthly(draft.months[a.id] ?? suggestion[a.id] ?? []) === 0 && avgMonthly(suggestion[a.id] ?? []) === 0 && !(hasYtd && real[a.id]?.realizado);
    const hidden = as.filter(empty);
    return <>{as.filter(a => !empty(a)).map(row)}{hidden.length > 0 && <li className="py-3"><details><summary className="cursor-pointer text-sm font-medium text-muted">Mostrar {hidden.length === 1 ? '1 área sem valor' : `${hidden.length} áreas sem valor`}</summary><ul className="mt-1 divide-y divide-line">{hidden.map(row)}</ul></details></li>}</>;
  };
  const neg = totals.sobra < 0;
  const canSave = (dirty || !stored) && !busy && invalid.size === 0;
  const save = () => run(() => saveBudget({ year, ...draft }), `Orçamento ${year} salvo.`);
  const status = msg ? msg.text : invalid.size ? `Corrija ${invalid.size === 1 ? '1 valor' : `${invalid.size} valores`} para salvar` : dirty ? 'Há mudanças não salvas' : stored ? `Salvo em ${new Date(stored.updatedAt).toLocaleDateString('pt-BR')}` : 'Ainda não salvo';
  const focusInvalid = () => document.getElementById(`orc-${[...invalid][0]}`)?.focus();
  const sub = (f: (a: Area) => boolean) => pick(f).reduce((t, a) => t + avgMonthly(draft.months[a.id] ?? []), 0);
  const steps: [string, number][] = [['Contas fixas do dia a dia', totals.recorrente], ['Despesas que variam', totals.naoRecorrente], ['Eventos, departamentos e doações', totals.extras]];

  return (
    <>
      <PageHeader title="Orçamento" sub="Quanto cada área pode gastar por mês e quanto sobra para obras. Nada aqui movimenta dinheiro." actions={<>
        <label className="flex items-center gap-2 text-sm"><span className="text-muted">Ano</span>
          <select className={`${field} min-h-10 w-auto`} value={year} onChange={e => { if (!dirty || confirm('Descartar as mudanças não salvas?')) { setMsg(null); setInvalid(new Set()); setYear(Number(e.target.value)); } }}>
            {[THIS_YEAR, THIS_YEAR + 1].map(y => <option key={y} value={y}>{y}</option>)}
          </select>
        </label>
        <Link className={btnGhost} to="/configuracoes#assistente"><Sparkles aria-hidden className="size-4" />Pedir ao assistente</Link>
        {JSON.stringify(draft.months) !== JSON.stringify(suggestion) && <button type="button" className={btnGhost} onClick={() => { if (!dirty || confirm('Trocar todos os valores pela sugestão do histórico?')) edited(() => setDraft(d => ({ ...d, months: suggestion }))); }}><WandSparkles aria-hidden className="size-4" />Usar sugestão</button>}
        {stored?.previous && <button type="button" className={btnGhost} disabled={busy} onClick={() => { if (!dirty || confirm('Descartar as mudanças e voltar à versão salva anterior?')) run(() => undoBudget(year), 'Versão anterior restaurada.'); }}><Undo2 aria-hidden className="size-4" />Desfazer</button>}
      </>} />
      {(msg || !stored || base.unmapped > 0) && <div className="mb-5 space-y-3">
        {msg && <Alert tone={msg.ok ? 'info' : 'bad'}>{msg.text}</Alert>}
        {!stored && <Alert tone="warn">Ainda não aprovado: os valores abaixo são a média dos últimos 12 meses fechados. Ajuste e salve.</Alert>}
        {base.unmapped > 0 && <Alert tone="warn">{base.unmapped} {base.unmapped === 1 ? 'lançamento antigo sem conta atual entra' : 'lançamentos antigos sem conta atual entram'} em Outras. <Link className="font-medium underline" to="/configuracoes#contas-legado">Escolher a conta em Configurações</Link> e reimportar o mês.</Alert>}
      </div>}
      <div className="grid items-start gap-5 pb-24 lg:grid-cols-[minmax(0,1fr)_22rem] lg:pb-0">
        <aside aria-label="Resumo do orçamento" className="lg:sticky lg:top-24 lg:order-2">
          <section className={`overflow-hidden rounded-[var(--radius-card)] shadow-card ${neg ? 'border border-bad/25 bg-bad-soft text-ink' : 'bg-[radial-gradient(120%_90%_at_100%_0%,var(--color-accent-glow)_0%,transparent_55%),linear-gradient(160deg,var(--color-accent)_0%,var(--color-accent-strong)_100%)] text-white'}`}>
            <div className="p-5 sm:p-6">
              <h2 className="text-[1.0625rem] font-semibold">{neg ? 'Falta para fechar o mês' : 'Sobra para obras'}</h2>
              <p className={`text-sm ${neg ? 'text-bad' : 'text-white/85'}`}>{neg ? 'O orçamento gasta mais do que entra.' : 'Média por mês, depois do dia a dia e da reserva.'}</p>
              <p className={`mt-3 text-[2.25rem] font-semibold leading-none tracking-tight ${neg ? 'text-bad' : ''}`}><Money cents={totals.sobra} /></p>
              <dl className={`mt-5 space-y-2 border-t pt-4 text-sm ${neg ? 'border-bad/25' : 'border-white/20'}`}>
                <div className="flex justify-between gap-3"><dt>Entradas do núcleo</dt><dd className="font-semibold"><Money cents={totals.entradas - totals.fundosEntrada} /></dd></div>
                {steps.map(([label, cents]) => <div key={label} className="flex justify-between gap-3"><dt><span aria-hidden>− </span>{label}</dt><dd><Money cents={cents} /></dd></div>)}
                <div className="flex items-center justify-between gap-3"><dt className="flex flex-wrap items-center gap-x-2 gap-y-1"><span><span aria-hidden>− </span>Reserva para imprevistos</span><span className="flex items-center gap-1 text-xs"><input id="imprev" type="number" min={0} max={50} aria-label="Percentual para imprevistos" className="w-14 rounded-lg border border-line-strong bg-white px-1.5 py-1 text-right text-sm text-ink tabular-nums" value={draft.imprevistosPct} onChange={e => edited(() => setDraft(d => ({ ...d, imprevistosPct: Math.min(50, Math.max(0, Math.round(Number(e.target.value) || 0))) })))} />% do dia a dia</span></dt><dd><Money cents={totals.imprevistos} /></dd></div>
              </dl>
              <MetaSobra cents={draft.metaSobraCents ?? DEFAULT_META_SOBRA} neg={neg} onChange={v => edited(() => setDraft(d => ({ ...d, metaSobraCents: v })))} onInvalid={on => setInvalid(cur => { const n = new Set(cur); if (on) n.add('meta'); else n.delete('meta'); return n; })} />
<div className="hidden lg:block">
              <button type="button" className={`mt-5 w-full ${neg ? btnPrimary : 'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-white px-4 py-2 text-sm font-semibold text-accent shadow-card transition-colors hover:bg-accent-soft disabled:cursor-not-allowed disabled:opacity-60'}`} disabled={!canSave} onClick={save}>{busy ? 'Salvando…' : `Salvar orçamento ${year}`}</button>
              <p role="status" className={`mt-2 text-center text-sm ${neg ? 'text-ink' : 'text-white'}`}>{invalid.size ? <button type="button" className="underline" onClick={focusInvalid}>{status}</button> : status}</p>
              </div>
            </div>
          </section>
        </aside>
        <div className="min-w-0 space-y-5 lg:order-1">
          <Card title="Áreas" note="Valor médio por mês de cada área.">
            <Group title="Entradas" total={totals.entradas - totals.fundosEntrada} note="O que o núcleo recebe.">{list(pick(a => a.side === 'entrada' && a.group !== 'fundos'))}</Group>
            <Group title="Fundos e repasses" total={totals.fundosSaida} note="Entra e sai igual; não conta na sobra.">
              {pick(a => a.group === 'fundos').map(row)}
              {totals.fundosEntrada !== totals.fundosSaida && <li className="py-3 text-sm text-muted">{totals.fundosEntrada > totals.fundosSaida ? 'Recebido e ainda não repassado' : 'Repassado a mais do que recebido'}: <Money cents={Math.abs(totals.fundosEntrada - totals.fundosSaida)} /> por mês</li>}
            </Group>
            <Group title="Contas fixas do dia a dia" total={totals.recorrente} note="Todo mês: alimentação, energia, limpeza, taxas.">{list(pick(a => a.group === 'dia-a-dia' && !!a.recorrente))}</Group>
            <Group title="Despesas que variam" total={sub(a => a.group === 'dia-a-dia' && !a.recorrente)} note="Do dia a dia, mas nem todo mês.">{list(pick(a => a.group === 'dia-a-dia' && !a.recorrente))}</Group>
            <Group title="Eventos, departamentos e doações" total={totals.extras} note="Fora do dia a dia: eventos arrecadam, departamentos investem, doação é beneficência.">{list(pick(a => a.group === 'extra'))}</Group>
          </Card>
        </div>
      </div>
      <div className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-between gap-3 border-t border-line bg-white/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur lg:hidden">
        <p className="min-w-0 text-sm"><span className="block text-muted">{neg ? 'Falta por mês' : 'Sobra para obras'}</span><span className={`text-lg font-semibold ${neg ? 'text-bad' : 'text-ok'}`}><Money cents={totals.sobra} /></span>{invalid.size > 0 ? <button type="button" className="block text-xs text-bad underline" onClick={focusInvalid}>{status}</button> : <span role="status" className="block text-xs text-muted">{status}</span>}</p>
        <button type="button" className={btnPrimary} disabled={!canSave} onClick={save}>{busy ? 'Salvando…' : 'Salvar'}</button>
      </div>
    </>
  );
}

const dataOf = (b: Budget): BudgetData => ({ months: b.months, imprevistosPct: b.imprevistosPct, ...(b.metaObra && { metaObra: b.metaObra }), ...(b.metaSobraCents !== undefined && { metaSobraCents: b.metaSobraCents }) });

const FUND_LABEL: Record<string, string> = { 'fundos-entrada': 'Recebido para repasse', 'fundos-saida': 'Repassado' };

function Group({ title, total, note, children }: { title: string; total: number; note: string; children: ReactNode }) {
  return (
    <section className="mt-6 first:mt-0">
      <h3 className="flex items-baseline justify-between gap-x-3 text-base font-semibold">{title}<span className="shrink-0 text-sm font-medium text-muted"><Money cents={total} />/mês</span></h3>
      <p className="text-sm text-muted">{note}</p>
      <ul className="mt-1 divide-y divide-line">{children}</ul>
    </section>
  );
}

function AreaRow({ area, areas, value, avg, ytd: y, onChange, onInvalid, label }: { area: Area; areas: Area[]; value: number; avg: number; ytd?: { orcado: number; realizado: number }; onChange: (v: number) => void; onInvalid: (on: boolean) => void; label?: string }) {
  const [text, setText] = useState<string | null>(null); // null: mostra o valor atual formatado
  const [bad, setBad] = useState(false);
  const linked = area.linkedTo && areas.find(a => a.id === area.linkedTo);
  const pct = y && y.orcado > 0 ? Math.round((y.realizado / y.orcado) * 100) : null;
  const vs = avg > 0 ? Math.round(((value - avg) / avg) * 100) : null;
  const commit = () => {
    if (text === null) return;
    try { const v = parseBRL(text.replace(/^R\$\s*/, '')); if (v !== value) onChange(v); setText(null); setBad(false); onInvalid(false); } catch { setBad(true); onInvalid(true); }
  };
  const over = pct !== null && pct > 100 && area.side === 'saida';
  const id = `orc-${area.id}`;
  const show = !!y && (y.orcado > 0 || y.realizado > 0); // linha sem orçado nem realizado não repete "nada"
  const hint = [avg > 0 && value !== avg && <>média <Money cents={avg} /></>, vs !== null && Math.abs(vs) >= 10 && <span className="text-warn">{vs > 0 ? `${num(vs, 0)}% acima` : `${num(-vs, 0)}% abaixo`} da média</span>, linked && <>ajuda {linked.name}</>].filter(Boolean);
  return (
    <li className={`grid grid-cols-[minmax(0,1fr)_9rem] items-center gap-x-4 gap-y-2 py-3 ${y ? 'sm:grid-cols-[minmax(0,1.3fr)_10rem_minmax(0,1.4fr)]' : 'sm:grid-cols-[minmax(0,1fr)_10rem]'}`}>
      <div className="min-w-0">
        <label htmlFor={id} className={`flex flex-wrap items-center gap-2 ${value === 0 && avg === 0 && !show ? 'text-muted' : 'font-medium'}`}>{label ?? area.name}</label>
        {hint.length > 0 && <p className="text-sm text-muted">{hint.map((h, k) => <span key={k}>{k > 0 && ' · '}{h}</span>)}</p>}
      </div>
      <div>
        <div className="relative">
          <span aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted">R$</span>
          <input id={id} inputMode="decimal" aria-invalid={bad || undefined} aria-describedby={bad ? `${id}-err` : undefined} className={`${field} w-full pl-9 text-right tabular-nums ${bad ? 'border-bad' : ''}`} value={text ?? formatBRL(value).replace(/^R\$\s*/, '')} onChange={e => setText(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') commit(); }} />
        </div>
        {bad && <p id={`${id}-err`} role="alert" className="mt-1 text-xs text-bad">Digite um valor, ex.: 1.250,00</p>}
      </div>
      {y && !show && <div aria-hidden className="hidden sm:block" />}
      {show && <div className="col-span-2 min-w-0 text-sm sm:col-span-1">
        {y.orcado > 0 ? <>
          <p className="flex flex-wrap justify-between gap-x-2"><span className="text-muted">Realizado no ano</span><span><Money cents={y.realizado} /> de <Money cents={y.orcado} /> <span className={over ? 'font-medium text-bad' : 'text-muted'}>({num(pct!, 0)}%{over ? ', acima' : ''})</span></span></p>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-canvas" aria-hidden><div className={`h-full rounded-full ${over ? 'bg-bad' : 'bg-accent'}`} style={{ width: `${Math.min(100, pct!)}%` }} /></div>
        </> : <p className="text-muted">Realizado no ano <Money cents={y.realizado} />, sem valor orçado</p>}
      </div>}
    </li>
  );
}

/** Meta de sobra limpa por mês (fixo e recorrente); o Futuro compara a sobra projetada com ela. */
function MetaSobra({ cents, neg, onChange, onInvalid }: { cents: number; neg: boolean; onChange: (v: number) => void; onInvalid: (on: boolean) => void }) {
  const [text, setText] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  const commit = () => {
    if (text === null) return;
    try { const v = parseBRL(text.replace(/^R\$\s*/, '')); if (v !== cents) onChange(v); setText(null); setBad(false); onInvalid(false); } catch { setBad(true); onInvalid(true); }
  };
  return (
    <div className={`mt-4 border-t pt-4 text-sm ${neg ? 'border-bad/25' : 'border-white/20'}`}>
      <label htmlFor="orc-meta" className="font-medium">Meta de sobra limpa por mês</label>
      <p className={neg ? 'text-muted' : 'text-white/85'}>Quanto sobra só de fixo e recorrente, sem planejado e imprevisto.</p>
      <div className="relative mt-2">
        <span aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted">R$</span>
        <input id="orc-meta" inputMode="decimal" aria-invalid={bad || undefined} aria-describedby={bad ? 'orc-meta-err' : undefined} className={`${field} w-full pl-9 text-right tabular-nums text-ink ${bad ? 'border-bad' : ''}`} value={text ?? formatBRL(cents).replace(/^R\$\s*/, '')} onChange={e => setText(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') commit(); }} />
      </div>
      {bad && <p id="orc-meta-err" role="alert" className="mt-1 text-xs text-bad">Digite um valor, ex.: 5.000,00</p>}
    </div>
  );
}
