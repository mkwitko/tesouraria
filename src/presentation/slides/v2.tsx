import { AlertTriangle, ArrowLeft, CheckCircle2, ChevronRight, XCircle } from 'lucide-react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { deltaTone, monthLong, monthShort, num as fmtNum } from '../../components/format';
import { AGRUPADAS } from '../../domain/snapshot';
import type { Cents, PresentationSnapshotV2, PresentationSnapshotV3 } from '../../domain/types';

type S = PresentationSnapshotV2 | PresentationSnapshotV3;
import { brl, C, Slide, tooltipStyle, useReducedMotion, xAxis, yAxis } from './shared';

type Kind = 'receita' | 'despesa';
export type Open = (kind: Kind, code: string) => void;

/** Tipografia das tabelas projetadas: ≥ 28px em 1920 de largura. */
const row = 'text-[clamp(1.1rem,1.5vw,1.9rem)]';
const th = 'pb-3 text-left text-[clamp(1rem,1.3vw,1.6rem)] font-semibold text-ink-soft';
const num = 'whitespace-nowrap text-right tabular-nums';
/** Total da tabela: receitas = receita própria do resumo (há linhas suprimidas); despesas = soma do nível 4. */
export const tableTotal = (s: S, kind: Kind) => (kind === 'receita' ? s.summary.ownReceitaCents : s.despesas.filter(l => l.level === 4).reduce((t, l) => t + (l.cents ?? 0), 0));
/** Mês da coluna, com "(prévio)" quando o balancete ainda não fechou. */
export const colLabel = (c: { month: string; preliminary?: true }) => `${monthShort(c.month)}${c.preliminary ? ' (prévio)' : ''}`;
const SUPRIMIDO = 'suprimido';
/** Valor; nulo com o mês importado = "suprimido" (menos de 5 contribuintes); nulo sem o mês = "—" (sem dado). */
function Val({ c, exists = true }: { c: Cents | null; exists?: boolean }) {
  if (c !== null) return <>{minus(c)}</>;
  return exists ? <span className="text-[0.8em] font-medium text-ink-soft">{SUPRIMIDO}</span> : <span className="text-ink-soft">—</span>;
}
const minus = (c: Cents) => brl(c).replace('-', '−');

/** Variação com uma regra só: "+R$ 18,00 (+2%)"; sem o % quando o anterior é zero. */
export function deltaLabel(cur: Cents, prev: Cents): string | null {
  const d = cur - prev;
  if (d === 0) return null;
  const sign = d > 0 ? '+' : '−';
  return `${sign}${brl(Math.abs(d))}${prev !== 0 ? `\u00a0(${sign}${fmtNum(Math.abs((d / Math.abs(prev)) * 100))}%)` : ''}`;
}
function Delta({ kind, cur, prev }: { kind: Kind; cur: Cents | null; prev: Cents | null }) {
  const d = prev === null || cur === null ? null : deltaLabel(cur, prev);
  if (!d) return <span className="text-ink-soft">—</span>;
  const tone = deltaTone(kind, (cur ?? 0) - (prev ?? 0));
  return <span className="font-semibold" style={{ color: tone === 'bad' ? C.cons : C.receita }}>{d}</span>;
}
const STATUS = { saudavel: ['Saudável', C.receita, CheckCircle2], atencao: ['Atenção', C.warn, AlertTriangle], critico: ['Crítico', C.cons, XCircle] } as const;

/** Resumo como no demonstrativo antigo: mês anterior × mês, do saldo anterior ao total em contas. */
export function ResumoV2({ s }: { s: S }) {
  const cols = [s.resumo.prev, s.resumo.cur].filter(x => !!x);
  const names = [...new Set(cols.flatMap(c => c.accounts.map(a => a.name)))];
  const rows: [string, (c: (typeof cols)[number]) => Cents, boolean?][] = [
    ['Saldo anterior', c => c.openingCents], ['Entradas', c => c.receitaCents], ['Saídas', c => c.despesaCents], ['Resultado do mês', c => c.resultCents, true],
    ...names.map((n): [string, (c: (typeof cols)[number]) => Cents] => [`Saldo ${n}`, c => c.accounts.find(a => a.name === n)?.cents ?? 0]),
    ['Total em contas', c => c.totalAccountsCents, true],
  ];
  return (
    <Slide title={`Tesouraria · ${monthLong(s.month)}`} sub={s.preliminary ? 'Resumo do mês · balancete prévio' : 'Resumo do mês'}>
      <table className={`w-full ${row}`}>
        <thead><tr><th className={th} scope="col"><span className="sr-only">Item</span></th>{cols.map(c => <th key={c.month} scope="col" className={`${th} text-right`}>{colLabel(c)}</th>)}</tr></thead>
        <tbody>
          {rows.map(([label, get, strong]) => (
            <tr key={label} className={`border-t-2 border-line ${strong ? 'font-bold' : 'font-medium'}`}>
              <th scope="row" className="py-[1.1vh] pr-6 text-left font-[inherit]">{label}</th>
              {cols.map((c, i) => <td key={c.month} className={`${num} py-[1.1vh] pl-6 ${i === cols.length - 1 ? 'text-ink' : 'text-ink-soft'}`}>{minus(get(c))}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      <Verdict s={s} />
      <p className="flex flex-wrap gap-x-10 gap-y-2 text-[clamp(1.25rem,1.9vw,2.25rem)] font-semibold text-ink">
        {s.contributorsCount !== null && <span>{s.contributorsCount} contribuintes no mês</span>}
        {s.dues && <span>Mensalidades: <span style={{ color: C.receita }}>{s.dues.rate.toLocaleString('pt-BR')}% recebido</span> · {brl(s.dues.openCents)} em aberto</span>}
      </p>
    </Slide>
  );
}

/** Veredito de saúde logo no primeiro slide: status, superávit próprio e reserva em meses. */
function Verdict({ s }: { s: S }) {
  const [label, color, Icon] = STATUS[s.health.status], r = s.health.reserveMonths;
  return (
    <p className="flex flex-wrap items-center gap-x-8 gap-y-3 text-[clamp(1.25rem,1.9vw,2.25rem)] font-semibold text-ink">
      <span className="inline-flex items-center gap-3 rounded-full border-2 px-5 py-1 font-bold" style={{ color, borderColor: color }}><Icon aria-hidden className="size-[1em]" strokeWidth={2.25} />{label}</span>
      <span>Superávit próprio <span className="tabular-nums" style={{ color: s.summary.surplusCents >= 0 ? C.receita : C.cons }}>{minus(s.summary.surplusCents)}</span></span>
      <span>Reserva de {r === null ? '—' : `${fmtNum(r)}\u00a0meses`} <span className="text-ink-soft">(meta {fmtNum(s.health.goalMonths)})</span></span>
    </p>
  );
}

/** Tabela completa de entradas ou saídas próprias (sem repasses); cada conta abre o detalhe. */
export function Tabela({ s, kind, open }: { s: S; kind: Kind; open: Open }) {
  const ls = kind === 'receita' ? s.receitas : s.despesas;
  const prevCol = s.resumo.prev, prevMonth = prevCol?.month;
  const suppressed = kind === 'receita' && (ls.some(l => l.code === AGRUPADAS) || ls.some(l => l.cents === null || (l.prevCents === null && !!prevMonth)));
  const prevTotal = kind === 'receita' ? (s.compare.prev?.ownReceitaCents ?? null) : ls.filter(l => l.level === 4).reduce((t, l) => t + (l.prevCents ?? 0), 0);
  return (
    <Slide title={kind === 'receita' ? 'Entradas' : 'Saídas'} sub={`Sem repasses · ${monthLong(s.month)} · toque numa conta para detalhar`}>
      {ls.length === 0 ? <p className="text-[clamp(1.5rem,2.2vw,2.5rem)] font-medium text-ink-soft">Sem lançamentos neste mês.</p> : (
        <table className={`w-full leading-tight ${row}`}>
          <thead><tr><th scope="col" className={th}>Conta</th>{prevCol && <th scope="col" className={`${th} text-right`}>{colLabel(prevCol)}</th>}<th scope="col" className={`${th} text-right`}>{monthShort(s.month)}</th><th scope="col" className={`${th} text-right`}>Variação</th></tr></thead>
          <tbody>
            {ls.map(l => {
              const agg = l.code === AGRUPADAS, top = l.level <= 4 && !agg, still = agg || l.cents === null; // sem detalhe
              const label = <span className="min-w-0"><span className="block">{l.name}</span>{l.note && <span className="block text-[0.8em] font-medium text-ink-soft">{l.note}</span>}</span>;
              return (
                <tr key={l.code} className={`border-t-2 ${top ? 'border-line-strong bg-canvas font-bold' : 'border-line font-medium'}`}>
                  <th scope="row" className="py-[0.6vh] pr-4 text-left font-[inherit]">
                    {still ? <span className={`block ${top ? '' : 'pl-[2.2vw]'}`}>{label}</span> : (
                      <button type="button" data-open={l.code} onClick={() => open(kind, l.code)} className={`group flex w-full items-center gap-3 rounded-lg text-left hover:text-accent ${top ? '' : 'pl-[2.2vw]'}`} aria-label={`Detalhar ${l.name}`}>
                        {label}
                        <ChevronRight aria-hidden className="ml-auto size-[1em] shrink-0 text-ink-soft group-hover:text-accent" />
                      </button>
                    )}
                  </th>
                  {prevMonth && <td className={`${num} py-[0.6vh] pl-4 text-ink-soft`}><Val c={l.prevCents} /></td>}
                  <td className={`${num} py-[0.6vh] pl-4`}><Val c={l.cents} /></td>
                  <td className={`${num} py-[0.6vh] pl-4`}><Delta kind={kind} cur={l.cents} prev={l.prevCents} /></td>
                </tr>
              );
            })}
            <tr className="border-t-4 border-ink font-bold"><th scope="row" className="py-[1vh] text-left">Total {kind === 'receita' ? 'de entradas' : 'de saídas'}</th>{prevMonth && <td className={`${num} py-[1vh] pl-4 text-ink-soft`}><Val c={prevTotal} /></td>}<td className={`${num} py-[1vh] pl-4`}>{brl(tableTotal(s, kind))}</td><td className={`${num} py-[1vh] pl-4`}><Delta kind={kind} cur={tableTotal(s, kind)} prev={prevTotal} /></td></tr>
          </tbody>
        </table>
      )}
      {suppressed && <p className="text-[clamp(1rem,1.3vw,1.6rem)] font-medium text-ink-soft">Contribuições de menos de 5 sócios não aparecem por conta: estão somadas em “agrupadas”. “suprimido” = menos de 5 contribuintes no mês.</p>}
    </Slide>
  );
}

export function Repasses({ s }: { s: S }) {
  const net = (r: S['repasses'][number]) => (r.receitaCents === null || r.despesaCents === null ? null : r.receitaCents - r.despesaCents);
  const sum = (k: 'receitaCents' | 'despesaCents') => (s.repasses.some(r => r[k] === null) ? null : s.repasses.reduce((t, r) => t + r[k]!, 0));
  const tr = sum('receitaCents'), td = sum('despesaCents');
  return (
    <Slide title="Repasses" sub="Entram e saem: não contam como receita nem despesa própria">
      <p className="flex flex-wrap gap-x-10 gap-y-2 text-[clamp(1.25rem,1.9vw,2.25rem)] font-semibold">
        <span style={{ color: C.receita }}>Entradas sem repasses {brl(tableTotal(s, 'receita'))}</span>
        <span className="text-ink">Saídas sem repasses {brl(tableTotal(s, 'despesa'))}</span>
      </p>
      {s.repasses.length === 0 ? <p className="text-[clamp(1.5rem,2.2vw,2.5rem)] font-medium text-ink-soft">Sem repasses neste mês.</p> : (
        <table className={`w-full ${row}`}>
          <thead><tr><th scope="col" className={th}>Repasse</th><th scope="col" className={`${th} text-right`}>Entrou</th><th scope="col" className={`${th} text-right`}>Saiu</th><th scope="col" className={`${th} text-right`}>Saldo</th></tr></thead>
          <tbody>
            {s.repasses.map(r => (
              <tr key={r.name} className="border-t-2 border-line font-medium">
                <th scope="row" className="py-[1vh] pr-4 text-left font-[inherit]">{r.name}</th>
                <td className={`${num} py-[1vh] pl-4`}><Val c={r.receitaCents} /></td><td className={`${num} py-[1vh] pl-4`}><Val c={r.despesaCents} /></td>
                <td className={`${num} py-[1vh] pl-4 font-bold`} style={{ color: !net(r) ? C.text : C.warn }}><Val c={net(r)} />{!!net(r) && <AlertTriangle aria-label="saldo diferente de zero" className="ml-2 inline size-[0.9em] align-[-0.1em]" />}</td>
              </tr>
            ))}
            <tr className="border-t-4 border-ink font-bold">
              <th scope="row" className="py-[1vh] text-left">Total</th>
              <td className={`${num} py-[1vh] pl-4`}><Val c={tr} /></td><td className={`${num} py-[1vh] pl-4`}><Val c={td} /></td>
              <td className={`${num} py-[1vh] pl-4`}><Val c={tr === null || td === null ? null : tr - td} /></td>
            </tr>
          </tbody>
        </table>
      )}
    </Slide>
  );
}

export function Comparacoes({ s }: { s: S }) {
  const cols = [s.compare.yoy, s.compare.prev, s.compare.cur].filter(x => !!x);
  const rows: [string, keyof S['compare']['cur'], Kind][] = [['Receita própria', 'ownReceitaCents', 'receita'], ['Despesa própria', 'ownDespesaCents', 'despesa'], ['Superávit próprio', 'surplusCents', 'receita'], ['Saldo em contas', 'accountsCents', 'receita']];
  return (
    <Slide title="Comparações" sub={s.compare.yoy ? 'Mês, mês anterior e o mesmo mês do ano anterior' : 'Mês e mês anterior (sem o mesmo mês do ano anterior)'}>
      <table className={`w-full ${row}`}>
        <thead><tr><th scope="col" className={th}><span className="sr-only">Indicador</span></th>{cols.map(c => <th key={c.month} scope="col" className={`${th} text-right`}>{colLabel(c)}</th>)}{s.compare.prev && <th scope="col" className={`${th} text-right`}>vs {monthShort(s.compare.prev.month)}</th>}</tr></thead>
        <tbody>
          {rows.map(([label, k, kind]) => (
            <tr key={k} className="border-t-2 border-line font-medium">
              <th scope="row" className="py-[1.4vh] pr-4 text-left font-bold">{label}</th>
              {cols.map(c => <td key={c.month} className={`${num} py-[1.4vh] pl-4 ${c === s.compare.cur ? 'font-bold text-ink' : 'text-ink-soft'}`}><Val c={c[k] as Cents | null} /></td>)}
              {s.compare.prev && <td className={`${num} py-[1.4vh] pl-4`}><Delta kind={kind} cur={s.compare.cur[k] as Cents | null} prev={s.compare.prev[k] as Cents | null} /></td>}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-[clamp(1.1rem,1.6vw,2rem)] font-medium text-ink-soft">Próprias = sem repasses e adiantamentos. A tendência de 12 meses vem no próximo slide.</p>
    </Slide>
  );
}

export function Atencao({ s }: { s: S }) {
  return (
    <Slide title="Pontos de atenção">
      {s.attention.length === 0 ? (
        <p className="inline-flex items-center gap-4 text-[clamp(1.5rem,2.6vw,3.25rem)] font-semibold" style={{ color: C.receita }}><CheckCircle2 aria-hidden className="size-[1em]" />Nenhum ponto de atenção neste mês.</p>
      ) : (
        <ul className="flex max-w-[80rem] flex-col gap-[2.2vh]">
          {s.attention.map((a, i) => (
            <li key={i} className="flex items-start gap-5 text-[clamp(1.4rem,2.3vw,2.9rem)] font-medium leading-snug text-ink">
              <AlertTriangle aria-hidden className="mt-[0.15em] size-[1em] shrink-0" style={{ color: C.warn }} strokeWidth={2.25} />{a.replace(/R\$ /g, 'R$\u00a0')}
            </li>
          ))}
        </ul>
      )}
    </Slide>
  );
}

/** Detalhe de uma conta: comparações, 12 meses, subcontas e (só saídas) as despesas com fornecedor, data e valor. */
export function Drill({ s, kind, code, open, back }: { s: S; kind: Kind; code: string; open: Open; back: () => void }) {
  const anim = !useReducedMotion();
  const ls = kind === 'receita' ? s.receitas : s.despesas;
  const l = ls.find(x => x.code === code);
  if (!l) return <Slide title="Conta não encontrada"><button type="button" onClick={back} className="w-fit text-2xl underline">Voltar</button></Slide>;
  const kids = ls.filter(x => x.code.startsWith(code + '.') && x.level === l.level + 1);
  // empresas primeiro (por data), depois a linha somada de pessoas físicas / não identificados (sem data)
  const items = kind === 'despesa' ? s.expenses.filter(e => e.code === code || e.code.startsWith(code + '.')).sort((a, b) => (a.date ? 0 : 1) - (b.date ? 0 : 1) || a.date.localeCompare(b.date) || b.cents - a.cents) : [];
  const rest = kind === 'despesa' && l.cents !== null ? l.cents - items.reduce((t, e) => t + e.cents, 0) : 0; // lançamentos sem despesa identificada
  const d = s.trendMonths.map((m, i) => ({ month: m, Valor: l.trend[i] }));
  const color = kind === 'receita' ? C.receita : C.saldo;
  const figs: [string, Cents | null][] = [[monthShort(s.month), l.cents], ...(s.resumo.prev ? [[colLabel(s.resumo.prev), l.prevCents] as [string, Cents | null]] : []), ...(s.compare.yoy ? [[colLabel(s.compare.yoy), l.yoyCents] as [string, Cents | null]] : [])];
  return (
    <Slide title={l.name} sub={<>{kind === 'receita' ? 'Entradas' : 'Saídas'} · {monthLong(s.month)}{l.note && <> · {l.note}</>}</>}>
      <div className="flex flex-wrap items-end justify-between gap-6">
        <dl className="flex flex-wrap items-end gap-x-12 gap-y-3">
          {figs.map(([label, v], i) => (
            <div key={label}><dt className="text-[clamp(1rem,1.3vw,1.6rem)] font-semibold text-ink-soft">{label}</dt><dd className={`whitespace-nowrap font-bold leading-none tabular-nums ${i === 0 ? 'text-[clamp(2rem,3.6vw,4.5rem)] text-ink' : 'text-[clamp(1.4rem,2.2vw,2.75rem)] text-ink-soft'}`}>{v === null ? SUPRIMIDO : minus(v)}</dd></div>
          ))}
        </dl>
        <button type="button" onClick={back} className="inline-flex items-center gap-3 rounded-full border-2 border-line-strong px-6 py-2 text-[clamp(1.1rem,1.5vw,1.9rem)] font-semibold text-ink hover:border-accent hover:text-accent" data-drill-back>
          <ArrowLeft aria-hidden className="size-[1em]" />Voltar
        </button>
      </div>
      <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <div className="min-w-0">
            <p className="mb-2 text-[clamp(1.1rem,1.6vw,2rem)] font-bold text-ink">Últimos {d.length} meses</p>
            {d.every(p => p.Valor === null) ? <p className={`${row} font-medium text-ink-soft`}>Série suprimida: menos de 5 contribuintes nesta conta.</p> : (
            <div className="h-[34vh] min-h-48" role="img" aria-label={`Gráfico de linha: ${l.name} nos últimos ${d.length} meses`}>
              <ResponsiveContainer>
                <LineChart data={d} margin={{ top: 16, right: 64, left: 8, bottom: 0 }}>
                  <CartesianGrid stroke={C.grid} vertical={false} />
                  <XAxis dataKey="month" tickFormatter={monthShort} {...xAxis} interval={0} ticks={d.filter((_, i) => (d.length - 1 - i) % 3 === 0).map(p => p.month)} />
                  <YAxis {...yAxis(Math.max(0, ...d.map(p => p.Valor ?? 0)), 3)} />
                  <Tooltip {...tooltipStyle} labelFormatter={x => monthLong(String(x))} />
                  <Line dataKey="Valor" stroke={color} strokeWidth={5} dot={{ r: 6, fill: color }} isAnimationActive={anim} animationDuration={900} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            )}
        </div>
        <div className={`min-w-0 ${row}`}>
          {kids.length > 0 && (
            <table className="mb-6 w-full">
              <caption className="pb-2 text-left text-[clamp(1.1rem,1.6vw,2rem)] font-bold">Subcontas</caption>
              <tbody>{kids.map(k => (
                <tr key={k.code} className="border-t-2 border-line font-medium">
                  <th scope="row" className="py-[0.8vh] text-left font-[inherit]">{k.code === AGRUPADAS || k.cents === null ? k.name : <button type="button" data-open={k.code} onClick={() => open(kind, k.code)} className="group flex w-full items-center gap-3 rounded-lg text-left hover:text-accent" aria-label={`Detalhar ${k.name}`}>{k.name}<ChevronRight aria-hidden className="ml-auto size-[1em] text-ink-soft group-hover:text-accent" /></button>}</th>
                  <td className={`${num} py-[0.8vh] pl-4`}><Val c={k.cents} /></td>
                </tr>
              ))}</tbody>
            </table>
          )}
          {kind === 'despesa' ? (
            items.length === 0 && rest === 0 ? <p className="font-medium text-ink-soft">Nenhuma despesa detalhada para esta conta.</p> : (
              <table className="w-full">
                <caption className="pb-2 text-left text-[clamp(1.1rem,1.6vw,2rem)] font-bold">Despesas do mês</caption>
                <thead><tr><th scope="col" className={th}>Data</th><th scope="col" className={th}>Fornecedor</th><th scope="col" className={`${th} text-right`}>Valor</th></tr></thead>
                <tbody>{items.map((e, i) => (
                  <tr key={i} className="border-t-2 border-line font-medium">
                    <td className="whitespace-nowrap py-[0.7vh] pr-4 tabular-nums">{e.date ? `${e.date.slice(8, 10)}/${e.date.slice(5, 7)}` : '—'}</td>
                    <td className={`py-[0.7vh] pr-4 ${e.date ? '' : 'text-ink-soft'}`}>{e.supplier || '—'}{!e.date && <span className="block text-[0.8em]">total do mês</span>}</td>
                    <td className={`${num} py-[0.7vh]`}>{brl(e.cents)}</td>
                  </tr>
                ))}
                {rest !== 0 && (
                  <tr className="border-t-2 border-line font-medium text-ink-soft"><td className="py-[0.7vh] pr-4">—</td><td className="py-[0.7vh] pr-4">Outros lançamentos sem conta identificada</td><td className={`${num} py-[0.7vh]`}>{minus(rest)}</td></tr>
                )}</tbody>
              </table>
            )
          ) : <p className="font-medium text-ink-soft">Receitas aparecem só somadas por conta, sem nomes de sócios.</p>}
        </div>
      </div>
    </Slide>
  );
}
