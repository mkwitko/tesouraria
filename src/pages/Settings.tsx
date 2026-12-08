import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { BookOpen, Check, HeartPulse, ListTree, Wallet, X } from 'lucide-react';
import { monthShort } from '../components/format';
import { Money } from '../components/Money';
import { AccountPicker, KIND_LABEL } from '../components/AccountPicker';
import { Alert, Card, EmptyState, Loading, PageHeader, Summary, Tag, btnGhost, btnPrimary, field, pill } from '../components/ui';
import { getAreas, getHealthSettings, getRealValorTipos, saveAreas, undoAreas, listAccountMap, listMonths, saveHealthSettings, saveRealValorTipos, undoRealValorTipos } from '../data/repo';
import { autoMatch, chartOf, leafAccounts, type AccountMap } from '../domain/accounts';
import { DEFAULT_AREAS, NATURES, NATURE_LABEL, areaOf, moveCode, natureOf, type Area, type Nature } from '../domain/areas';
import { suggestNatures, type NatureSuggestion } from '../domain/suggestNature';
import { currentMonth } from '../domain/memberAnalytics';
import Assistant from './settings/Assistant';
import { mergeTipos, parseTipos, tiposCount, type Tipo } from '../domain/tipos';
import { useAsync } from '../data/useAsync';
import type { HealthSettings, MonthSummary } from '../domain/types';

type ListKey = 'passThroughReceitaPrefixes' | 'passThroughDespesaPrefixes' | 'advancePrefixes' | 'fixedPrefixes' | 'fixedExcludeCodes';
const LISTS: [ListKey, string, string][] = [
  ['passThroughReceitaPrefixes', 'Receitas de repasse (prefixos de código)', 'Excluídas da receita própria.'],
  ['passThroughDespesaPrefixes', 'Despesas de repasse (prefixos)', 'Excluídas da despesa própria.'],
  ['advancePrefixes', 'Adiantamentos (prefixos)', 'Excluídos da despesa própria, menos o Adiantamento Organ (2.1.1.05.0003), que é compra de alimentação.'],
  ['fixedPrefixes', 'Gasto do dia a dia (prefixos)', 'Base da reserva e da meta da projeção.'],
  ['fixedExcludeCodes', 'Códigos fora da reserva', 'Códigos exatos (ex.: eventos e festividades).'],
];
/** Código do plano de contas: números separados por ponto (ex.: 2.1.1.03). */
const CODE = /^\d+(\.\d+)*$/;
const split = (t: string) => t.split(/[,\s]+/).map(s => s.trim()).filter(Boolean);

function Codes({ k, label, help, values, onChange, month }: { k: ListKey; label: string; help: string; values: string[]; onChange: (v: string[]) => void; month?: MonthSummary }) {
  const [draft, setDraft] = useState('');
  const add = () => { const v = split(draft).filter(x => !values.includes(x)); if (v.length) onChange([...values, ...v]); setDraft(''); };
  const key = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); }
    else if (e.key === 'Backspace' && !draft && values.length) onChange(values.slice(0, -1));
  };
  const exact = k === 'fixedExcludeCodes';
  const hit = month?.balancete.lines.filter(l => values.some(v => (exact ? l.code === v : l.code === v || l.code.startsWith(`${v}.`)))) ?? [];
  const top = hit.filter(l => !hit.some(o => o !== l && l.code.startsWith(`${o.code}.`)));
  const bad = values.filter(v => !CODE.test(v));
  return (
    <div>
      <label htmlFor={`c-${k}`} className="block text-sm font-medium">{label}</label>
      <div className={`${field} mt-1.5 flex min-h-11 w-full flex-wrap items-center gap-1.5 focus-within:border-accent ${bad.length ? 'border-bad' : ''}`}>
        {values.map(v => (
          <span key={v} className={`inline-flex items-center gap-1 rounded-full py-0.5 pl-2.5 pr-1 text-xs font-medium tabular-nums ${CODE.test(v) ? 'bg-canvas text-ink' : 'bg-bad-soft text-bad'}`}>
            {v}
            <button type="button" className="grid size-5 place-items-center rounded-full hover:bg-white" aria-label={`Remover ${v}`} onClick={() => onChange(values.filter(x => x !== v))}><X aria-hidden className="size-3" /></button>
          </span>
        ))}
        <input id={`c-${k}`} className="min-w-24 flex-1 bg-transparent py-0.5 text-sm outline-none" value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={key} onBlur={add} placeholder={values.length ? '' : 'Ex.: 2.1.1.03'} aria-describedby={`h-${k}`} aria-invalid={bad.length > 0 || undefined} />
      </div>
      <p id={`h-${k}`} className="mt-1 text-xs text-muted">
        {help} Enter ou vírgula adiciona.
        {bad.length > 0 && <span className="block font-medium text-bad">Formato inválido: {bad.join(', ')}. Use números separados por ponto, como 2.1.1.03.</span>}
        {month && !bad.length && <span className="block text-ink">Em {monthShort(month.month)}: {top.length ? <>{top.length} linha(s) do balancete, <Money cents={top.reduce((s, l) => s + l.cents, 0)} /></> : 'nenhuma linha do balancete'}.</span>}
      </p>
    </div>
  );
}

function Form({ initial, month }: { initial: HealthSettings; month?: MonthSummary }) {
  const [reserve, setReserve] = useState(String(initial.reserveMonths));
  const [lists, setLists] = useState<Record<ListKey, string[]>>(() => Object.fromEntries(LISTS.map(([k]) => [k, [...initial[k]]])) as Record<ListKey, string[]>);
  const [saved, setSaved] = useState(initial), [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const next = { ...saved, reserveMonths: Number(reserve), ...lists };
  const dirty = JSON.stringify(next) !== JSON.stringify(saved);
  const invalid = Object.values(lists).flat().some(v => !CODE.test(v));
  async function save(e: FormEvent) {
    e.preventDefault();
    const n = Number(reserve);
    if (!Number.isFinite(n) || n <= 0) { setMsg({ ok: false, t: 'A meta de reserva deve ser maior que zero.' }); return; }
    if (invalid) { setMsg({ ok: false, t: 'Corrija os códigos marcados em vermelho antes de salvar.' }); return; }
    if (!window.confirm('Salvar as regras de saúde financeira? Elas mudam receita e despesa própria, gasto do dia a dia, reserva e meta em todas as telas.')) return;
    try {
      const v: HealthSettings = { ...saved, reserveMonths: n, ...lists };
      await saveHealthSettings(v);
      setSaved(v); setMsg({ ok: true, t: 'Configurações salvas.' });
    } catch (x) { setMsg({ ok: false, t: (x as Error).message }); }
  }
  return (
    <form onSubmit={e => void save(e)}>
      <Card icon={HeartPulse} title="Saúde financeira" note="Define receita e despesa própria, gasto do dia a dia e a meta de reserva. As mudanças valem na próxima abertura das telas.">
        <label className="block text-sm font-medium" htmlFor="reserve">Meta de reserva</label>
        <span className="relative mt-1.5 inline-block"><input id="reserve" type="number" min="0.5" step="0.5" className={`${field} w-32 pr-16 text-right tabular-nums`} value={reserve} onChange={e => setReserve(e.target.value)} /><span aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted">meses</span></span>
        <p className="mt-1 text-xs text-muted">Meses de gasto médio do dia a dia guardados em conta.</p>
        <div className="mt-6 grid gap-5 sm:grid-cols-2">
          {LISTS.map(([k, label, help]) => <Codes key={k} k={k} label={label} help={help} values={lists[k]} month={month} onChange={v => { setLists({ ...lists, [k]: v }); setMsg(null); }} />)}
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-line pt-5">
          <button className={btnPrimary} disabled={!dirty || invalid}>Salvar alterações</button>
          {!msg && !dirty && <span role="status" className="inline-flex items-center gap-1 text-sm font-medium text-ok"><Check aria-hidden className="size-4" />Tudo salvo</span>}
          {!msg && dirty && <span className="text-sm text-muted">Alterações não salvas.</span>}
          {msg && <div className="min-w-0 flex-1"><Alert tone={msg.ok ? 'info' : 'bad'}>{msg.t}</Alert></div>}
        </div>
      </Card>
    </form>
  );
}

/** "jan/24, fev/24 e mais 3" a partir dos meses em que o nome apareceu. */
const monthsText = (ms: string[]) => (ms.length <= 4 ? ms.map(monthShort).join(', ') : `${ms.slice(0, 3).map(monthShort).join(', ')} e mais ${ms.length - 3}`);

/** Nomes de conta do Real Valor antigo (sem código) e a conta atual de cada um; pendentes primeiro. */
function LegacyAccounts({ initial, months, tipos }: { initial: AccountMap; months: MonthSummary[]; tipos: Tipo[] }) {
  const [map, setMap] = useState(initial);
  const [onlyPending, setOnlyPending] = useState(false);
  const [changed, setChanged] = useState<Record<string, true>>({}); // trocados nesta visita, para listar os meses gravados afetados
  const chart = chartOf(months.flatMap(m => m.balancete.lines), tipos);
  const saved = new Set(months.map(m => m.month));
  // nome ainda sem escolha: vale o automático (nome idêntico ou descrição do tipo do Real Valor), como na importação
  const eff = Object.entries(map).map(([k, e]) => { if (e.code) return [k, e] as const; const m = autoMatch(e.kind, e.name, chart); return [k, m.code ? { ...e, ...m, auto: true } : e] as const; });
  const all = eff.sort(([, a], [, b]) => Number(!!a.code) - Number(!!b.code) || a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name, 'pt-BR'));
  const pending = all.filter(([, e]) => !e.code).length;
  const rows = onlyPending ? all.filter(([, e]) => !e.code) : all;
  return (
    <section id="contas-legado" className="mt-6 scroll-mt-6">
      <Card icon={ListTree} title="Contas do Real Valor antigo" note={<>
        Escolha a conta atual de cada nome dos PDFs antigos; nomes pendentes bloqueiam a importação do mês.
        <details className="group mt-1.5"><Summary className="font-medium text-ink">Como funciona</Summary>
          <div className="mt-1 space-y-1 pl-5.5">
            <p>Os relatórios em PDF do Real Valor antigo trazem só o nome da conta. O código da conta atual vale para as regras de saúde, e o nome da conta atual para as regras de caixa.</p>
            <p>Nome idêntico a uma conta do plano atual, ou à descrição de um tipo do Real Valor, já vem escolhido; os outros ficam pendentes. Meses já gravados não mudam sozinhos: depois de trocar uma conta, a lista mostra quais importar de novo.</p>
          </div>
        </details>
      </>}>
        {all.length === 0 ? (
          <EmptyState compact icon={ListTree} title="Nenhum nome do Real Valor antigo ainda">Os nomes aparecem aqui quando um PDF antigo (Balancete, Entradas ou Saídas) é carregado em Importar.</EmptyState>
        ) : (
          <>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p role="status" className="text-sm">{pending ? <span className="font-medium text-warn">{pending} {pending === 1 ? 'nome pendente' : 'nomes pendentes'}</span> : <span className="inline-flex items-center gap-1 font-medium text-ok"><Check aria-hidden className="size-4" />Todos os nomes têm conta atual</span>}<span className="text-muted"> · {all.length} no total · cada escolha é salva na hora</span></p>
              {pending > 0 && <button type="button" aria-pressed={onlyPending} className={pill(onlyPending)} onClick={() => setOnlyPending(v => !v)}>Só pendentes ({pending})</button>}
            </div>
            <ul className="divide-y divide-line rounded-xl border border-line">
              {rows.map(([key, e]) => {
                const seen = Object.keys(e.seen ?? {}).sort(), total = Object.values(e.seen ?? {}).reduce((t, c) => t + c, 0);
                const affected = changed[key] ? seen.filter(m => saved.has(m)) : [];
                return (
                  <li key={key} className="grid gap-2 px-3.5 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] sm:items-start sm:gap-4">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2"><span className="break-words font-medium">{e.name}</span><Tag>{KIND_LABEL[e.kind]}</Tag>{!e.code && <Tag tone="warn" dot>Pendente</Tag>}</p>
                      {seen.length > 0 && <p className="mt-0.5 text-xs text-muted">Aparece em {monthsText(seen)} · <Money cents={total} /></p>}
                      {e.code && e.auto && <p className="mt-0.5 text-xs text-muted">{e.via ? <>Escolhida automaticamente pelo tipo do Real Valor: {e.via}.</> : 'Escolhida automaticamente: nome idêntico ao plano atual.'}</p>}
                      {affected.length > 0 && <p className="mt-1 text-xs text-warn">Importe de novo para usar a nova conta: {affected.map((m, k) => <span key={m}>{k > 0 && ', '}<Link className="font-medium underline underline-offset-2" to={`/importar?month=${m}`}>{monthShort(m)}</Link></span>)}.</p>}
                    </div>
                    <AccountPicker id={key} entry={e} chart={chart} onSaved={(code, prev) => { setMap(m => ({ ...m, [key]: { ...e, code, auto: false, via: undefined } })); if (prev && prev !== code) setChanged(c => ({ ...c, [key]: true })); }} />
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Card>
    </section>
  );
}

const FILE_LIMIT = 2_000_000;
const EXEMPLOS = 4;

/**
 * Atualiza os tipos de entrada/saída do Real Valor (descrição → conta) a partir do JSON exportado; guarda só 4 campos.
 * Salvar acrescenta e atualiza (nada em uso se perde); substituir tudo pede confirmação; o plano anterior fica para Desfazer.
 */
function PlanoRealValor({ tipos, onSaved }: { tipos: Tipo[]; onSaved: (t: Tipo[]) => void }) {
  const [text, setText] = useState(''), [pasteOpen, setPasteOpen] = useState(false), [confirm, setConfirm] = useState(false);
  const [fileName, setFileName] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null), [busy, setBusy] = useState(false), [undo, setUndo] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const r = text.trim() ? parseTipos(text) : null;
  const ok = r && !('error' in r) ? r : null;
  const c = tiposCount(tipos);
  const merged = ok ? mergeTipos(tipos, ok.tipos) : null;
  const reset = () => { setText(''); setFileName(''); setConfirm(false); setPasteOpen(false); };
  async function save(replace: boolean) {
    if (!ok || !merged) return;
    const next = replace ? ok.tipos : merged.tipos;
    setBusy(true);
    try {
      await saveRealValorTipos(next, tipos); onSaved(next); reset(); setUndo(true);
      setMsg({ ok: true, t: replace ? `Plano substituído: ${tiposCount(next).contas} contas e ${next.length} descrições.` : `Plano salvo: ${tiposCount(next).contas} contas e ${next.length} descrições.` });
    } catch (x) { setMsg({ ok: false, t: `Não foi salvo (${(x as Error).message.slice(0, 80)}).` }); }
    setBusy(false);
  }
  async function desfazer() {
    setBusy(true);
    try { onSaved(await undoRealValorTipos()); setUndo(false); setMsg({ ok: true, t: 'Plano anterior restaurado.' }); }
    catch (x) { setMsg({ ok: false, t: `Não foi possível desfazer (${(x as Error).message.slice(0, 80)}).` }); }
    setBusy(false);
  }
  async function upload(f?: File) {
    if (file.current) file.current.value = '';
    if (!f) return;
    if (f.size > FILE_LIMIT) { setText(''); setMsg({ ok: false, t: 'Arquivo grande demais para ser a lista de tipos.' }); return; }
    const t = await f.text();
    setUndo(false); setConfirm(false); setText(t); setFileName(f.name); setMsg(null);
    setPasteOpen(false);
  }
  return (
    <section id="plano-real-valor" className="mt-6 scroll-mt-6">
      <Card icon={BookOpen} title="Plano de contas do Real Valor" note="Contas atuais e descrições que ajudam a escolher a conta dos nomes do Real Valor antigo. Só descrição, tipo, código e nome da conta são guardados.">
        <p role="status" className="text-sm"><span className="font-medium">{c.contas} contas</span> e <span className="font-medium">{c.apelidos} descrições</span> em uso.</p>
        <p className="mt-3 text-sm text-ink-soft">No Real Valor, a lista de tipos de entrada e saída (com o plano de contas de cada tipo). Envie o arquivo .json exportado.</p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button type="button" className={ok ? btnGhost : btnPrimary} onClick={() => file.current?.click()}>Enviar arquivo .json</button>
          <input ref={file} type="file" accept=".json,application/json" className="sr-only" tabIndex={-1} aria-label="Arquivo JSON da lista de tipos" onChange={e => void upload(e.target.files?.[0])} />
        </div>
        {!ok && (
          <details className="mt-3" open={pasteOpen} onToggle={e => setPasteOpen(e.currentTarget.open)}>
            <Summary className="font-medium text-ink">Colar o conteúdo</Summary>
            <label htmlFor="tipos-json" className="mt-2 block text-sm font-medium">Lista de tipos do Real Valor</label>
            <textarea id="tipos-json" rows={4} spellCheck={false} className={`${field} mt-1.5 w-full font-mono text-xs`} value={text} onChange={e => { setText(e.target.value); setFileName(''); setMsg(null); setUndo(false); setConfirm(false); const p = e.target.value.trim() ? parseTipos(e.target.value) : null; if (p && !('error' in p)) setPasteOpen(false); }} placeholder='{"success":true,"data":[{"descricao":"…","tipo":"entrada","plano_conta":{"nome":"…","classificacao":"1.1.1.01.0001"}}]}' />
          </details>
        )}
        {r && 'error' in r && <div className="mt-3"><Alert tone="bad">{fileName ? `Não foi possível ler ${fileName}: ` : ''}{r.error}</Alert></div>}
        {ok && merged && (
          <div className="mt-4 rounded-xl border border-line p-3.5">
            <p role="status" className="text-sm">Lido: <span className="font-medium">{tiposCount(ok.tipos).contas} contas</span> e <span className="font-medium">{ok.tipos.length} descrições</span>{ok.ignorados > 0 && <span className="text-warn"> · {ok.ignorados} item(ns) sem conta analítica ignorado(s)</span>}.</p>
            <ul className="mt-2 space-y-0.5 text-xs text-muted">
              {ok.tipos.slice(0, EXEMPLOS).map(t => <li key={`${t[1]}${t[0]}`}>{t[0]} · {t[1] === 'entrada' ? 'Entrada' : 'Saída'} → <span className="tabular-nums">{t[2]}</span> {t[3]}</li>)}
              {ok.tipos.length > EXEMPLOS && <li>e mais {ok.tipos.length - EXEMPLOS}</li>}
            </ul>
            <p className="mt-3 text-sm font-medium">Acrescenta {merged.contas} {merged.contas === 1 ? 'conta' : 'contas'} e {merged.apelidos} {merged.apelidos === 1 ? 'descrição' : 'descrições'}; atualiza {merged.atualizados} {merged.atualizados === 1 ? 'nome' : 'nomes'}.</p>
            <p className="mt-0.5 text-xs text-muted">O que já está em uso fica; as linhas desta lista vencem em caso de conflito.</p>
            {confirm ? (
              <div className="mt-3 rounded-xl bg-warn-soft px-3.5 py-3 text-sm" role="alert">
                <p className="font-medium text-warn">Substituir todo o plano: {c.contas} → {tiposCount(ok.tipos).contas} contas e {c.apelidos} → {ok.tipos.length} descrições.</p>
                <p className="mt-0.5 text-ink-soft">O que não estiver nesta lista sai do plano. Dá para desfazer logo depois.</p>
                <div className="mt-2.5 flex flex-wrap gap-2.5">
                  <button type="button" className={btnPrimary} disabled={busy} onClick={() => void save(true)}>Confirmar substituição</button>
                  <button type="button" className={btnGhost} onClick={() => setConfirm(false)}>Cancelar</button>
                </div>
              </div>
            ) : (
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <button type="button" className={btnPrimary} disabled={busy} onClick={() => void save(false)}>Salvar plano</button>
                <button type="button" className={btnGhost} onClick={() => setConfirm(true)}>Substituir todo o plano</button>
                <button type="button" className="text-sm font-medium text-ink underline underline-offset-2" onClick={() => { reset(); setMsg(null); }}>Descartar</button>
              </div>
            )}
          </div>
        )}
        {msg && (
          <div className="mt-4 flex flex-wrap items-center gap-3"><div className="min-w-0 flex-1"><Alert tone={msg.ok ? 'info' : 'bad'}>{msg.t}</Alert></div>
            {undo && msg.ok && <button type="button" className={btnGhost} disabled={busy} onClick={() => void desfazer()}>Desfazer</button>}</div>
        )}
      </Card>
    </section>
  );
}

/** Áreas do orçamento: nome, marca recorrente (dia a dia) e área de cada conta do plano. */
function BudgetAreas({ initial, months, tipos }: { initial: Area[]; months: MonthSummary[]; tipos: Tipo[] }) {
  const [areas, setAreas] = useState(initial);
  const [msg, setMsg] = useState('');
  const [changes, setChanges] = useState<NatureSuggestion[] | null>(null);
  const chart = chartOf(months.flatMap(m => m.balancete.lines), tipos);
  const accounts = (['receita', 'despesa'] as const).flatMap(kind => leafAccounts(chart, kind).map(a => ({ ...a, kind })));
  const dia = areas.filter(a => a.group === 'dia-a-dia');
  const extras = areas.filter(a => a.group === 'extra');
  const entradas = areas.filter(a => a.side === 'entrada' && a.group === 'receita');
  const natureSel = (a: Area) => (
    <label className="flex shrink-0 items-center gap-1.5 text-sm"><span className="text-ink-soft">Natureza<span className="sr-only"> de {a.name}</span></span>
      <select className={`${field} w-auto`} value={natureOf(a) ?? ''} onChange={e => set(a.id, { nature: e.target.value as Nature })}>
        {NATURES.map(n => <option key={n} value={n}>{NATURE_LABEL[n]}</option>)}
      </select>
    </label>
  );
  const set = (id: string, patch: Partial<Area>) => setAreas(as => as.map(a => (a.id === id ? { ...a, ...patch } : a)));
  async function save() {
    setMsg('');
    try { await saveAreas(areas); setMsg('Áreas salvas. O Orçamento usa a regra nova na próxima abertura.'); } catch (e) { setMsg(`Não foi possível salvar: ${(e as Error).message}`); }
  }
  async function suggest() {
    setMsg('');
    const found = suggestNatures(months, areas, currentMonth());
    if (!found.length) { setChanges([]); return; }
    const next = areas.map(a => { const f = found.find(x => x.id === a.id); return f ? { ...a, nature: f.to } : a; });
    try { await saveAreas(next); setAreas(next); setChanges(found); } catch (e) { setMsg(`Não foi possível salvar: ${(e as Error).message}`); }
  }
  async function undo() {
    try { const prev = await undoAreas(); if (prev) { setAreas(prev); setChanges(null); setMsg('Naturezas anteriores restauradas.'); } else setMsg('Não há versão anterior.'); } catch (e) { setMsg(`Não foi possível desfazer: ${(e as Error).message}`); }
  }
  return (
    <div id="areas" className="mt-5">
      <Card icon={Wallet} title="Áreas do orçamento" note="Cada conta do Real Valor pertence a uma área. A natureza diz se o gasto é fixo, recorrente, planejado ou imprevisto. Fundos aparecem nos dois lados; investimento e adiantamentos não são orçados." actions={<>
        <button type="button" className={btnGhost} title="Escolhe fixo, recorrente, planejado ou imprevisto pelo histórico e salva; dá para desfazer" onClick={() => void suggest()}>Sugerir naturezas</button>
        <button type="button" className={btnGhost} onClick={() => { if (confirm('Voltar às áreas padrão?')) setAreas(DEFAULT_AREAS); }}>Restaurar padrão</button>
        <button type="button" className={btnPrimary} onClick={save}>Salvar áreas</button>
      </>}>
        {msg && <p role="status" className="mb-3 text-sm font-medium">{msg}</p>}
        {changes && (
          <div role="status" className="mb-4 rounded-xl border border-line p-3.5">
            {changes.length === 0 ? <p className="text-sm">Nenhuma natureza muda com o histórico.</p> : (
              <>
                <p className="text-sm font-medium">O que mudou (já salvo)</p>
                <ul className="mt-1.5 space-y-0.5 text-sm">
                  {changes.map(c => <li key={c.id}>{c.name}: {c.from ? NATURE_LABEL[c.from] : '—'} → <span className="font-medium">{NATURE_LABEL[c.to]}</span> <span className="text-muted">({c.reason})</span></li>)}
                </ul>
                <button type="button" className={`${btnGhost} mt-3`} onClick={() => void undo()}>Desfazer</button>
              </>
            )}
          </div>
        )}
        <h3 className="text-sm font-semibold">Dia a dia</h3>
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {dia.map(a => (
            <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <label className="sr-only" htmlFor={`area-${a.id}`}>Nome da área {a.name}</label>
              <input id={`area-${a.id}`} className={`${field} min-w-0 flex-1`} value={a.name} onChange={e => set(a.id, { name: e.target.value })} />
              <label className="flex shrink-0 items-center gap-1.5 text-sm"><input type="checkbox" checked={!!a.recorrente} onChange={e => set(a.id, { recorrente: e.target.checked })} />Recorrente</label>
              {natureSel(a)}
            </li>
          ))}
        </ul>
        <h3 className="mt-5 text-sm font-semibold">Fora do dia a dia (eventos, departamentos e doações)</h3>
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {extras.map(a => (
            <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <label className="sr-only" htmlFor={`area-${a.id}`}>Nome da área {a.name}</label>
              <input id={`area-${a.id}`} className={`${field} min-w-0 flex-1`} value={a.name} onChange={e => set(a.id, { name: e.target.value })} />
              {natureSel(a)}
            </li>
          ))}
        </ul>
        <h3 className="mt-5 text-sm font-semibold">Entradas</h3>
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {entradas.map(a => (
            <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <label className="sr-only" htmlFor={`area-${a.id}`}>Nome da área {a.name}</label>
              <input id={`area-${a.id}`} className={`${field} min-w-0 flex-1`} value={a.name} onChange={e => set(a.id, { name: e.target.value })} />
              {natureSel(a)}
            </li>
          ))}
        </ul>
        <h3 className="mt-5 text-sm font-semibold">Conta → área</h3>
        <ul className="mt-2 divide-y divide-line">
          {accounts.map(acc => {
            const side = acc.kind === 'receita' ? 'entrada' : 'saida';
            return (
              <li key={`${acc.kind}-${acc.code}`} className="grid gap-1 py-2 sm:grid-cols-[minmax(0,1fr)_16rem] sm:items-center">
                <label htmlFor={`acc-${acc.kind}-${acc.code}`} className="text-sm"><span className="tabular-nums text-muted">{acc.code}</span> {acc.name}</label>
                <select id={`acc-${acc.kind}-${acc.code}`} className={field} value={areaOf(acc.code, acc.kind, areas).id} onChange={e => setAreas(as => moveCode(as, acc.code, acc.kind, e.target.value))}>
                  {areas.filter(a => a.side === side).map(a => <option key={a.id} value={a.id}>{a.name}{a.group === 'fundos' ? ` (${side})` : ''}</option>)}
                </select>
              </li>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}

export default function Settings() {
  const { data, error, loading } = useAsync(() => Promise.all([getHealthSettings(), listMonths().catch(() => [] as MonthSummary[]), listAccountMap(), getRealValorTipos(), getAreas()]));
  const [fresh, setFresh] = useState<Tipo[] | null>(null);
  const [areasNow, setAreasNow] = useState<{ v: number; list: Area[] } | null>(null); // áreas mudadas pelo assistente: remonta o editor
  const { hash } = useLocation();
  useEffect(() => { if (data && hash) document.getElementById(hash.slice(1))?.scrollIntoView(); }, [data, hash]);
  return (
    <>
      <PageHeader title="Configurações" sub="Regras que classificam o balancete do Real Valor para o painel. Os valores do Real Valor não mudam." />
      {data ? <><Form initial={data[0]} month={data[1].at(-1)} /><LegacyAccounts initial={data[2]} months={data[1]} tipos={fresh ?? data[3]} /><PlanoRealValor tipos={fresh ?? data[3]} onSaved={setFresh} /><Assistant months={data[1]} onAreas={list => setAreasNow(a => ({ v: (a?.v ?? 0) + 1, list }))} /><BudgetAreas key={areasNow?.v ?? 0} initial={areasNow?.list ?? data[4]} months={data[1]} tipos={fresh ?? data[3]} /></> : <Loading loading={loading} error={error} />}
    </>
  );
}
