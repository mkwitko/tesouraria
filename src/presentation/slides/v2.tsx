import { AlertTriangle, ArrowLeft, CheckCircle2, ChevronRight } from 'lucide-react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { dateBR, deltaText, deltaTone, monthLong, monthShort } from '../../components/format';
import type { Cents, PresentationSnapshotV2 as S, SnapLine } from '../../domain/types';
import { brl, C, Slide, tooltipStyle, useReducedMotion, xAxis, yAxis } from './shared';

type Kind = 'receita' | 'despesa';
export type Open = (kind: Kind, code: string) => void;

/** Tipografia das tabelas projetadas: ≥ 28px em 1920 de largura. */
const row = 'text-[clamp(1.1rem,1.5vw,1.9rem)]';
const th = 'pb-3 text-left text-[clamp(1rem,1.3vw,1.6rem)] font-semibold text-ink-soft';
const num = 'whitespace-nowrap text-right tabular-nums';
const total = (ls: SnapLine[]) => ls.filter(l => l.level === Math.min(...ls.map(x => x.level))).reduce((t, l) => t + l.cents, 0);
const minus = (c: Cents) => brl(c).replace('-', '−');

function Delta({ kind, cur, prev }: { kind: Kind; cur: Cents; prev: Cents | null }) {
  const d = prev === null ? null : deltaText(cur, prev);
  if (!d) return <span className="text-ink-soft">—</span>;
  const tone = deltaTone(kind, cur - (prev ?? 0));
  return <span className="font-semibold" style={{ color: tone === 'bad' ? C.cons : C.receita }}>{d.text}</span>;
}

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
        <thead><tr><th className={th} scope="col"><span className="sr-only">Item</span></th>{cols.map(c => <th key={c.month} scope="col" className={`${th} text-right`}>{monthShort(c.month)}</th>)}</tr></thead>
        <tbody>
          {rows.map(([label, get, strong]) => (
            <tr key={label} className={`border-t-2 border-line ${strong ? 'font-bold' : 'font-medium'}`}>
              <th scope="row" className="py-[1.1vh] pr-6 text-left font-[inherit]">{label}</th>
              {cols.map((c, i) => <td key={c.month} className={`${num} py-[1.1vh] pl-6 ${i === cols.length - 1 ? 'text-ink' : 'text-ink-soft'}`}>{minus(get(c))}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="flex flex-wrap gap-x-10 gap-y-2 text-[clamp(1.25rem,1.9vw,2.25rem)] font-semibold text-ink">
        {s.contributorsCount !== null && <span>{s.contributorsCount} contribuintes no mês</span>}
        {s.dues && <span>Mensalidades: <span style={{ color: C.receita }}>{s.dues.rate.toLocaleString('pt-BR')}% recebido</span> · {brl(s.dues.openCents)} em aberto</span>}
      </p>
    </Slide>
  );
}

/** Tabela completa de entradas ou saídas próprias (sem repasses); cada conta abre o detalhe. */
export function Tabela({ s, kind, open }: { s: S; kind: Kind; open: Open }) {
  const ls = kind === 'receita' ? s.receitas : s.despesas;
  const prevMonth = s.resumo.prev?.month;
  return (
    <Slide title={kind === 'receita' ? 'Entradas' : 'Saídas'} sub={`Sem repasses · ${monthLong(s.month)} · toque numa conta para detalhar`}>
      {ls.length === 0 ? <p className="text-[clamp(1.5rem,2.2vw,2.5rem)] font-medium text-ink-soft">Sem lançamentos neste mês.</p> : (
        <table className={`w-full leading-tight ${row}`}>
          <thead><tr><th scope="col" className={th}>Conta</th>{prevMonth && <th scope="col" className={`${th} text-right`}>{monthShort(prevMonth)}</th>}<th scope="col" className={`${th} text-right`}>{monthShort(s.month)}</th><th scope="col" className={`${th} text-right`}>Variação</th></tr></thead>
          <tbody>
            {ls.map(l => {
              const top = l.level <= 4;
              return (
                <tr key={l.code} className={`border-t-2 ${top ? 'border-line-strong bg-canvas font-bold' : 'border-line font-medium'}`}>
                  <th scope="row" className="py-[0.6vh] pr-4 text-left font-[inherit]">
                    <button type="button" data-open={l.code} onClick={() => open(kind, l.code)} className={`group flex w-full items-center gap-3 rounded-lg text-left hover:text-accent ${top ? '' : 'pl-[2.2vw]'}`} aria-label={`Detalhar ${l.name}`}>
                      <span className="min-w-0"><span className="block">{l.name}</span>{l.note && <span className="block text-[0.8em] font-medium text-ink-soft">{l.note}</span>}</span>
                      <ChevronRight aria-hidden className="ml-auto size-[1em] shrink-0 text-ink-soft group-hover:text-accent" />
                    </button>
                  </th>
                  {prevMonth && <td className={`${num} py-[0.6vh] pl-4 text-ink-soft`}>{l.prevCents === null ? '—' : brl(l.prevCents)}</td>}
                  <td className={`${num} py-[0.6vh] pl-4`}>{brl(l.cents)}</td>
                  <td className={`${num} py-[0.6vh] pl-4`}><Delta kind={kind} cur={l.cents} prev={l.prevCents} /></td>
                </tr>
              );
            })}
            <tr className="border-t-4 border-ink font-bold"><th scope="row" className="py-[1vh] text-left">Total {kind === 'receita' ? 'de entradas' : 'de saídas'}</th>{prevMonth && <td />}<td className={`${num} py-[1vh] pl-4`}>{brl(total(ls))}</td><td /></tr>
          </tbody>
        </table>
      )}
    </Slide>
  );
}

export function Repasses({ s }: { s: S }) {
  const net = (r: S['repasses'][number]) => r.receitaCents - r.despesaCents;
  return (
    <Slide title="Repasses" sub="Entram e saem: não contam como receita nem despesa própria">
      <p className="flex flex-wrap gap-x-10 gap-y-2 text-[clamp(1.25rem,1.9vw,2.25rem)] font-semibold">
        <span style={{ color: C.receita }}>Entradas sem repasses {brl(total(s.receitas))}</span>
        <span className="text-ink">Saídas sem repasses {brl(total(s.despesas))}</span>
      </p>
      {s.repasses.length === 0 ? <p className="text-[clamp(1.5rem,2.2vw,2.5rem)] font-medium text-ink-soft">Sem repasses neste mês.</p> : (
        <table className={`w-full ${row}`}>
          <thead><tr><th scope="col" className={th}>Repasse</th><th scope="col" className={`${th} text-right`}>Entrou</th><th scope="col" className={`${th} text-right`}>Saiu</th><th scope="col" className={`${th} text-right`}>Saldo</th></tr></thead>
          <tbody>
            {s.repasses.map(r => (
              <tr key={r.name} className="border-t-2 border-line font-medium">
                <th scope="row" className="py-[1vh] pr-4 text-left font-[inherit]">{r.name}</th>
                <td className={`${num} py-[1vh] pl-4`}>{brl(r.receitaCents)}</td><td className={`${num} py-[1vh] pl-4`}>{brl(r.despesaCents)}</td>
                <td className={`${num} py-[1vh] pl-4 font-bold`} style={{ color: net(r) === 0 ? C.text : C.warn }}>{minus(net(r))}{net(r) !== 0 && <AlertTriangle aria-label="saldo diferente de zero" className="ml-2 inline size-[0.9em] align-[-0.1em]" />}</td>
              </tr>
            ))}
            <tr className="border-t-4 border-ink font-bold">
              <th scope="row" className="py-[1vh] text-left">Total</th>
              {(['receitaCents', 'despesaCents'] as const).map(k => <td key={k} className={`${num} py-[1vh] pl-4`}>{brl(s.repasses.reduce((t, r) => t + r[k], 0))}</td>)}
              <td className={`${num} py-[1vh] pl-4`}>{minus(s.repasses.reduce((t, r) => t + net(r), 0))}</td>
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
        <thead><tr><th scope="col" className={th}><span className="sr-only">Indicador</span></th>{cols.map(c => <th key={c.month} scope="col" className={`${th} text-right`}>{monthShort(c.month)}</th>)}{s.compare.prev && <th scope="col" className={`${th} text-right`}>vs {monthShort(s.compare.prev.month)}</th>}</tr></thead>
        <tbody>
          {rows.map(([label, k, kind]) => (
            <tr key={k} className="border-t-2 border-line font-medium">
              <th scope="row" className="py-[1.4vh] pr-4 text-left font-bold">{label}</th>
              {cols.map(c => <td key={c.month} className={`${num} py-[1.4vh] pl-4 ${c === s.compare.cur ? 'font-bold text-ink' : 'text-ink-soft'}`}>{minus(c[k] as number)}</td>)}
              {s.compare.prev && <td className={`${num} py-[1.4vh] pl-4`}><Delta kind={kind} cur={s.compare.cur[k] as number} prev={s.compare.prev[k] as number} /></td>}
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
              <AlertTriangle aria-hidden className="mt-[0.15em] size-[1em] shrink-0" style={{ color: C.warn }} strokeWidth={2.25} />{a}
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
  const items = kind === 'despesa' ? s.expenses.filter(e => e.code === code || e.code.startsWith(code + '.')).sort((a, b) => a.date.localeCompare(b.date) || b.cents - a.cents) : [];
  const d = s.trendMonths.map((m, i) => ({ month: m, Valor: l.trend[i] ?? 0 }));
  const color = kind === 'receita' ? C.receita : C.saldo;
  const figs: [string, Cents | null][] = [[monthShort(s.month), l.cents], ...(l.prevCents !== null && s.resumo.prev ? [[monthShort(s.resumo.prev.month), l.prevCents] as [string, Cents]] : []), ...(s.compare.yoy ? [[monthShort(s.compare.yoy.month), l.yoyCents] as [string, Cents | null]] : [])];
  return (
    <Slide title={l.name} sub={<>{kind === 'receita' ? 'Entradas' : 'Saídas'} · {monthLong(s.month)}{l.note && <> · {l.note}</>}</>}>
      <div className="flex flex-wrap items-end justify-between gap-6">
        <dl className="flex flex-wrap items-end gap-x-12 gap-y-3">
          {figs.map(([label, v], i) => (
            <div key={label}><dt className="text-[clamp(1rem,1.3vw,1.6rem)] font-semibold text-ink-soft">{label}</dt><dd className={`whitespace-nowrap font-bold leading-none tabular-nums ${i === 0 ? 'text-[clamp(2rem,3.6vw,4.5rem)] text-ink' : 'text-[clamp(1.4rem,2.2vw,2.75rem)] text-ink-soft'}`}>{v === null ? '—' : brl(v)}</dd></div>
          ))}
        </dl>
        <button type="button" onClick={back} className="inline-flex items-center gap-3 rounded-full border-2 border-line-strong px-6 py-2 text-[clamp(1.1rem,1.5vw,1.9rem)] font-semibold text-ink hover:border-accent hover:text-accent" data-drill-back>
          <ArrowLeft aria-hidden className="size-[1em]" />Voltar
        </button>
      </div>
      <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <div className="min-w-0">
            <p className="mb-2 text-[clamp(1.1rem,1.6vw,2rem)] font-bold text-ink">Últimos {d.length} meses</p>
            <div className="h-[34vh] min-h-48" role="img" aria-label={`Gráfico de linha: ${l.name} nos últimos ${d.length} meses`}>
              <ResponsiveContainer>
                <LineChart data={d} margin={{ top: 16, right: 64, left: 8, bottom: 0 }}>
                  <CartesianGrid stroke={C.grid} vertical={false} />
                  <XAxis dataKey="month" tickFormatter={monthShort} {...xAxis} interval={0} ticks={d.filter((_, i) => (d.length - 1 - i) % 3 === 0).map(p => p.month)} />
                  <YAxis {...yAxis(Math.max(0, ...d.map(p => p.Valor)), 3)} />
                  <Tooltip {...tooltipStyle} labelFormatter={x => monthLong(String(x))} />
                  <Line dataKey="Valor" stroke={color} strokeWidth={5} dot={{ r: 6, fill: color }} isAnimationActive={anim} animationDuration={900} />
                </LineChart>
              </ResponsiveContainer>
            </div>
        </div>
        <div className={`min-w-0 ${row}`}>
          {kids.length > 0 && (
            <table className="mb-6 w-full">
              <caption className="pb-2 text-left text-[clamp(1.1rem,1.6vw,2rem)] font-bold">Subcontas</caption>
              <tbody>{kids.map(k => (
                <tr key={k.code} className="border-t-2 border-line font-medium">
                  <th scope="row" className="py-[0.8vh] text-left font-[inherit]"><button type="button" data-open={k.code} onClick={() => open(kind, k.code)} className="group flex w-full items-center gap-3 rounded-lg text-left hover:text-accent" aria-label={`Detalhar ${k.name}`}>{k.name}<ChevronRight aria-hidden className="ml-auto size-[1em] text-ink-soft group-hover:text-accent" /></button></th>
                  <td className={`${num} py-[0.8vh] pl-4`}>{brl(k.cents)}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
          {kind === 'despesa' ? (
            items.length === 0 ? <p className="font-medium text-ink-soft">Nenhuma despesa detalhada para esta conta.</p> : (
              <table className="w-full">
                <caption className="pb-2 text-left text-[clamp(1.1rem,1.6vw,2rem)] font-bold">Despesas do mês ({items.length})</caption>
                <thead><tr><th scope="col" className={th}>Data</th><th scope="col" className={th}>Fornecedor</th><th scope="col" className={`${th} text-right`}>Valor</th></tr></thead>
                <tbody>{items.map((e, i) => (
                  <tr key={i} className="border-t-2 border-line font-medium">
                    <td className="whitespace-nowrap py-[0.7vh] pr-4 tabular-nums">{dateBR(e.date).slice(0, 5)}</td>
                    <td className={`py-[0.7vh] pr-4 ${e.supplier === 'Pessoa física' ? 'text-ink-soft' : ''}`}>{e.supplier || '—'}</td>
                    <td className={`${num} py-[0.7vh]`}>{brl(e.cents)}</td>
                  </tr>
                ))}</tbody>
              </table>
            )
          ) : <p className="font-medium text-ink-soft">Receitas aparecem só somadas por conta, sem nomes de sócios.</p>}
        </div>
      </div>
    </Slide>
  );
}
