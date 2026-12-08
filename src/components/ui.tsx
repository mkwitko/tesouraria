import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowDown, ArrowRight, ArrowUp, ArrowUpDown, CalendarPlus, CheckCircle2, ChevronRight, Info, XCircle, type LucideIcon } from 'lucide-react';
import type { HealthStatus } from '../domain/health';
import { Money } from './Money';
import { monthLong } from './format';
import type { Nature } from '../domain/areas';

export const btn = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50';
export const btnPrimary = `${btn} bg-accent text-white shadow-card hover:bg-accent-strong`;
export const btnGhost = `${btn} border border-line-strong bg-white text-ink hover:bg-canvas`;
export const field = 'rounded-xl border border-line-strong bg-white px-3 py-2 text-sm text-ink placeholder:text-muted hover:border-muted focus-visible:border-accent';
/** Botão de alternância (segmentado); usar com aria-pressed. */
export const pill = (on: boolean) => `inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors ${on ? 'border-accent bg-accent text-white' : 'border-line-strong bg-white text-ink hover:bg-canvas'}`;

export function PageHeader({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-[1.75rem] font-semibold leading-tight tracking-tight">{title}</h1>
        {sub && <p className="mt-1 max-w-[75ch] text-sm text-muted">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Ícone de linha num quadrado arredondado. */
export function IconTile({ icon: Icon, tone = 'plain' }: { icon: LucideIcon; tone?: 'plain' | 'onAccent' }) {
  return (
    <span aria-hidden className={`grid size-10 shrink-0 place-items-center rounded-xl border ${tone === 'onAccent' ? 'border-white/25 bg-white/15 text-white' : 'border-line bg-white text-ink'}`}>
      <Icon className="size-5" strokeWidth={1.75} />
    </span>
  );
}

export function Card({ title, note, actions, icon, children, className = '' }: { title?: string; note?: ReactNode; actions?: ReactNode; icon?: LucideIcon; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-[var(--radius-card)] border border-line bg-white p-5 shadow-card sm:p-6 ${className}`}>
      {(title || actions) && (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            {icon && <IconTile icon={icon} />}
            <div className="min-w-0">
              {title && <h2 className={`text-[1.0625rem] font-semibold tracking-tight ${icon ? 'mt-0.5' : ''}`}>{title}</h2>}
              {note && <p className="mt-1 max-w-[75ch] text-sm text-muted">{note}</p>}
            </div>
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {!title && !actions && note && <p className="max-w-[75ch] text-sm text-muted">{note}</p>}
      <div className={title || note || actions ? 'mt-4' : ''}>{children}</div>
    </section>
  );
}

/** Rodapé de cartão com link "Ver detalhes →". */
export function CardLink({ to, children = 'Ver detalhes', onAccent = false }: { to: string; children?: ReactNode; onAccent?: boolean }) {
  return (
    <Link to={to} className={`group flex items-center justify-between gap-2 border-t px-5 py-3.5 text-sm font-medium sm:px-6 ${onAccent ? 'border-white/20 text-white hover:bg-white/10' : 'border-line text-ink hover:bg-canvas'} rounded-b-[var(--radius-card)]`}>
      {children}<ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}

export function Stat({ label, cents, hint, tone }: { label: string; cents: number; hint?: ReactNode; tone?: 'ok' | 'bad' }) {
  return (
    <div className="min-w-0">
      <p className="text-sm text-muted">{label}</p>
      <p className={`mt-1 text-[clamp(1.25rem,5.5vw,1.5rem)] font-semibold tracking-tight ${tone === 'bad' || cents < 0 ? 'text-bad' : tone === 'ok' ? 'text-ok' : ''}`}><Money cents={cents} /></p>
      {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export type Kpi = { label: string; icon: LucideIcon; cents?: number; value?: ReactNode; hint?: ReactNode };
/** Faixa de indicadores: o primeiro é o destaque no campo verde profundo; os demais em cartões brancos. */
export function Kpis({ items }: { items: Kpi[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-flow-col lg:auto-cols-fr">
      {items.map((k, i) => {
        const lead = i === 0;
        const neg = (k.cents ?? 0) < 0;
        return (
          <div key={k.label} className={`flex min-w-0 flex-col gap-4 rounded-[var(--radius-card)] p-4 shadow-card sm:p-5 max-lg:last:even:col-span-2 ${lead ? 'col-span-2 bg-[linear-gradient(160deg,var(--color-accent)_0%,var(--color-accent-strong)_100%)] text-white lg:col-span-1' : 'border border-line bg-white'}`}>
            <div className="flex items-center gap-3"><IconTile icon={k.icon} tone={lead ? 'onAccent' : 'plain'} /><p className={`text-sm font-medium ${lead ? 'text-white/90' : 'text-muted'}`}>{k.label}</p></div>
            <div>
              <p className={`text-[clamp(1.375rem,6vw,1.875rem)] font-semibold leading-none tracking-tight ${neg ? (lead ? 'rounded bg-white px-1.5 text-bad' : 'text-bad') : ''}`}>{k.value ?? <Money cents={k.cents ?? 0} />}</p>
              {k.hint && <p className={`mt-1.5 text-xs ${lead ? 'text-white/85' : 'text-muted'}`}>{k.hint}</p>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Estado vazio: ícone, título, motivo em uma linha, ação principal. */
export function EmptyState({ icon: Icon, title, children, action, compact = false }: { icon: LucideIcon; title: string; children?: ReactNode; action?: ReactNode; compact?: boolean }) {
  return (
    <div className={`flex flex-col items-center text-center ${compact ? 'py-6' : 'py-10 sm:py-14'}`}>
      <span aria-hidden className="grid size-12 place-items-center rounded-2xl border border-line bg-accent-soft text-accent"><Icon className="size-6" strokeWidth={1.75} /></span>
      <p className="mt-4 text-base font-semibold">{title}</p>
      {children && <div className="mt-1.5 max-w-[56ch] text-sm text-muted">{children}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

const STATUS: Record<HealthStatus, [string, string, LucideIcon]> = {
  saudavel: ['Saudável', 'bg-ok-soft text-ok', CheckCircle2],
  atencao: ['Atenção', 'bg-warn-soft text-warn', AlertTriangle],
  critico: ['Crítico', 'bg-bad-soft text-bad', XCircle],
};
export function StatusBadge({ status }: { status: HealthStatus }) {
  const [t, c, Icon] = STATUS[status];
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold ${c}`}><Icon aria-hidden className="size-4" strokeWidth={2} />{t}</span>;
}

/** Resumo de <details className="group">: chevron de linha que gira ao abrir, no lugar do marcador padrão do navegador. */
export function Summary({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <summary className={`flex cursor-pointer list-none items-start gap-1.5 [&::-webkit-details-marker]:hidden ${className}`}><ChevronRight aria-hidden className="mt-0.5 size-4 shrink-0 transition-transform group-open:rotate-90" /><span className="min-w-0">{children}</span></summary>;
}

/** Etiqueta (categoria, caixa, estado). A cor é só apoio: o texto carrega o sentido. */
export function Tag({ children, color, tone, dot }: { children: ReactNode; color?: string; tone?: 'ok' | 'warn' | 'bad'; dot?: boolean }) {
  const t = tone === 'ok' ? 'bg-ok-soft text-ok' : tone === 'warn' ? 'bg-warn-soft text-warn' : tone === 'bad' ? 'bg-bad-soft text-bad' : 'bg-canvas text-ink';
  return <span className={`inline-flex max-w-full shrink-0 items-center gap-1.5 truncate rounded-full px-2.5 py-0.5 text-xs font-medium ${t}`}>{(color || dot) && <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: color ?? 'currentColor' }} />}{children}</span>;
}

const TONE = { bad: ['border-bad/25 bg-bad-soft text-bad', XCircle], warn: ['border-warn/25 bg-warn-soft text-warn', AlertTriangle], info: ['border-line bg-white text-ink', Info] } as const;
export function Alert({ tone = 'info', children }: { tone?: keyof typeof TONE; children: ReactNode }) {
  const [c, Icon] = TONE[tone];
  return <div role={tone === 'info' ? 'note' : 'alert'} className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm ${c}`}><Icon aria-hidden className="mt-0.5 size-4 shrink-0" /><div className="min-w-0">{children}</div></div>;
}

export function Loading({ error, loading }: { error?: string; loading: boolean }) {
  if (error) return <Alert tone="bad">Não foi possível carregar os dados: {error}</Alert>;
  return loading ? <p role="status" className="py-10 text-center text-sm text-muted">Carregando…</p> : null;
}

const STEPS = ['Exporte do Real Valor o balancete, as receitas e as despesas do mês.', 'Solte os arquivos em Importar e confira a lista do mês.', 'Confirme: o painel, os meses e a apresentação passam a mostrar o mês.'];
export function Empty() {
  return (
    <Card>
      <EmptyState icon={CalendarPlus} title="Nenhum mês importado" action={<Link to="/importar" className={btnPrimary}>Importar primeiro mês</Link>}>
        <p>O painel mostra os dados assim que o primeiro mês for importado.</p>
        <ol className="mx-auto mt-5 max-w-md space-y-2.5 text-left text-ink">
          {STEPS.map((t, i) => <li key={t} className="flex gap-3"><span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-night text-xs font-semibold text-white">{i + 1}</span><span>{t}</span></li>)}
        </ol>
      </EmptyState>
    </Card>
  );
}

/** Tabela; abaixo de 640px cada linha vira cartão (`.rtable` em index.css), com o texto do cabeçalho como rótulo de cada célula. */
export function Table({ caption, head, children, className = '', wrap = false }: { caption: string; head: ReactNode[]; children: ReactNode; className?: string; wrap?: boolean }) {
  const ref = useRef<HTMLTableElement>(null);
  useLayoutEffect(() => {
    const t = ref.current;
    if (!t) return;
    const labels = [...t.querySelectorAll('thead th')].map(th => th.textContent?.trim() ?? '');
    for (const tr of t.querySelectorAll('tbody tr')) [...tr.children].forEach((td, i) => td.setAttribute('data-label', labels[i] ?? ''));
  });
  return (
    <div className={`overflow-x-auto rounded-xl border border-line ${className}`}>
      <table ref={ref} className={`rtable w-full ${wrap ? '' : 'min-w-max'} text-left text-sm [&_td]:px-3 [&_td]:py-2.5 [&_tbody_tr:hover]:bg-canvas/60`}>
        <caption className="sr-only">{caption}</caption>
        <thead><tr className="border-b border-line bg-canvas text-xs text-muted">{head.map((h, i) => <th key={i} scope="col" className="px-3 py-2.5 font-medium">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}

export type Sort<K extends string> = { key: K; dir: 'asc' | 'desc' } | null;
/** Cabeçalho ordenável: o primeiro clique ordena decrescente, o seguinte inverte. */
export function SortHead<K extends string>({ k, label, sort, set }: { k: K; label: string; sort: Sort<K>; set: (s: Sort<K>) => void }) {
  const on = sort?.key === k, next = on && sort.dir === 'desc' ? 'asc' : 'desc';
  const Icon = !on ? ArrowUpDown : sort.dir === 'desc' ? ArrowDown : ArrowUp;
  return <button type="button" className={`inline-flex items-center gap-1 rounded font-medium hover:text-ink ${on ? 'text-ink' : ''}`} aria-label={`${label}, ordenar ${next === 'asc' ? 'crescente' : 'decrescente'}`} onClick={() => set({ key: k, dir: next })}>{label}<Icon aria-hidden className="size-3.5" /></button>;
}
/** Ordena por `get[sort.key]`; sem ordenação devolve a lista como está. */
export function sortBy<T, K extends string>(rows: T[], sort: Sort<K>, get: Record<K, (r: T) => string | number | null>): T[] {
  if (!sort) return rows;
  const f = get[sort.key], m = sort.dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = f(a), y = f(b);
    if (x === y) return 0;
    if (x === null) return 1;
    if (y === null) return -1;
    return m * (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'pt-BR', { numeric: true }));
  });
}

export function PreliminaryBadge() {
  return <span className="inline-flex items-center rounded-full bg-warn-soft px-2 py-0.5 text-xs font-semibold text-warn" title="Balancete emitido antes do fim do mês: será substituído quando o balancete final for importado">prévio</span>;
}

/** Formas de pagamento do mês; "Dinheiro" é forma de recebimento, não a conta Carteira. */
export function MethodBreakdown({ title, byMethod, walletCents }: { title: string; byMethod: Record<string, number>; walletCents?: number }) {
  const rows = Object.entries(byMethod).sort((a, b) => b[1] - a[1]);
  const cash = Object.entries(byMethod).find(([k]) => k.toLowerCase() === 'dinheiro')?.[1];
  return (
    <Card title={title} note="Forma de pagamento ≠ caixa gerencial ≠ conta: é só como o dinheiro chegou.">
      <ul className="divide-y divide-line text-sm">
        {rows.map(([m, c]) => <li key={m} className={`flex justify-between gap-3 py-2.5 ${m.toLowerCase() === 'dinheiro' ? 'font-semibold' : ''}`}><span>{m}</span><Money cents={c} /></li>)}
      </ul>
      {cash !== undefined && walletCents !== undefined && (
        <p className="mt-3 text-sm text-muted">Dinheiro recebido no mês: <Money cents={cash} />. Saldo da conta Carteira no balancete: <Money cents={walletCents} /> — o saldo da Carteira acumula meses e inclui pagamentos em dinheiro, por isso não é comparável com o recebido no mês.</p>
      )}
    </Card>
  );
}

/** `placeholder`: primeira opção de valor vazio (ex.: "Todos os meses"). */
export function MonthSelect({ months, value, onChange, label = 'Mês', preliminary = [], inline = false, placeholder }: { months: string[]; value: string; onChange: (m: string) => void; label?: string; preliminary?: string[]; inline?: boolean; placeholder?: string }) {
  return (
    <label className={`text-sm font-medium ${inline ? 'flex items-center gap-2' : 'block'}`}><span className={inline ? 'sr-only' : ''}>{label}</span>
      <select className={`${field} w-auto ${inline ? 'min-h-10' : 'mt-1 block'}`} value={value} onChange={e => onChange(e.target.value)}>
        {placeholder && <option value="">{placeholder}</option>}
        {[...months].reverse().map(m => <option key={m} value={m}>{preliminary.includes(m) ? `${monthLong(m)} (prévio)` : monthLong(m)}</option>)}
      </select>
    </label>
  );
}

/** Tooltip escuro de gráfico em BRL (valores em centavos). */
/** `fmt`: formata o valor de uma série que não é dinheiro (contagem, %); devolver undefined usa BRL. */
export function BRLTooltip({ active, payload, label, labelFmt, fmt }: { active?: boolean; payload?: readonly { name?: string | number; value?: unknown; color?: string }[]; label?: unknown; labelFmt?: (l: string) => string; fmt?: (v: number, name: string) => ReactNode }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl bg-night px-3.5 py-2.5 text-xs text-white shadow-pop">
      <p className="mb-1.5 font-semibold">{labelFmt ? labelFmt(String(label)) : String(label)}</p>
      {payload.map((p, i) => <p key={i} className="flex items-center justify-between gap-4"><span className="flex items-center gap-2 text-white/80"><span aria-hidden className="size-2 rounded-full" style={{ background: p.color }} />{p.name}</span>{fmt?.(Number(p.value), String(p.name)) ?? <Money cents={Number(p.value)} className="font-medium" />}</p>)}
    </div>
  );
}

/** Cores de gráfico (recharts precisa de valores literais). */
export const CHART = { grid: 'var(--color-line)', tick: 'var(--color-ink-soft)', accent: 'var(--color-accent)', pale: 'var(--color-accent-pale)', paleEnd: 'var(--color-accent-mist)', selTop: 'var(--color-accent-bright)', selEnd: 'var(--color-accent-strong)', badPale: 'var(--color-bad-pale)', expense: 'var(--color-muted)', cursor: 'var(--color-canvas)', ink: 'var(--color-ink)', blue: 'var(--color-blue)', red: 'var(--color-bad)', white: 'var(--color-white)' };

/** Cor de cada natureza nos gráficos. */
export const NATURE_COLOR: Record<Nature, string> = { fixo: CHART.ink, recorrente: CHART.accent, planejado: CHART.blue, imprevisto: CHART.red };
