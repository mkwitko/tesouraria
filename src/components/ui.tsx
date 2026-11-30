import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, CheckCircle2, Info, XCircle, type LucideIcon } from 'lucide-react';
import type { HealthStatus } from '../domain/health';
import { Money } from './Money';
import { monthLong } from './format';

export const btn = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50';
export const btnPrimary = `${btn} bg-accent text-white shadow-card hover:bg-accent-strong`;
export const btnGhost = `${btn} border border-line-strong bg-white text-ink hover:bg-canvas`;
export const field = 'w-full rounded-xl border border-line-strong bg-white px-3 py-2 text-sm text-ink placeholder:text-muted hover:border-muted focus-visible:border-accent';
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

export function Card({ title, note, actions, children, className = '' }: { title?: string; note?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-[var(--radius-card)] border border-line bg-white p-5 shadow-card sm:p-6 ${className}`}>
      {(title || actions) && (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {title && <h2 className="text-[1.0625rem] font-semibold tracking-tight">{title}</h2>}
            {note && <p className="mt-1 max-w-[75ch] text-sm text-muted">{note}</p>}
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
      <p className={`mt-1 text-2xl font-semibold tracking-tight ${tone === 'bad' || cents < 0 ? 'text-bad' : tone === 'ok' ? 'text-ok' : ''}`}><Money cents={cents} /></p>
      {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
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

/** Etiqueta (categoria, caixa, estado). A cor é só apoio: o texto carrega o sentido. */
export function Tag({ children, color, tone }: { children: ReactNode; color?: string; tone?: 'ok' | 'warn' | 'bad' }) {
  const t = tone === 'ok' ? 'bg-ok-soft text-ok' : tone === 'warn' ? 'bg-warn-soft text-warn' : tone === 'bad' ? 'bg-bad-soft text-bad' : 'bg-canvas text-ink';
  return <span className={`inline-flex max-w-full items-center gap-1.5 truncate rounded-full px-2.5 py-0.5 text-xs font-medium ${t}`}>{color && <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: color }} />}{children}</span>;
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

export function Empty({ children }: { children?: ReactNode }) {
  return <Card><p className="text-sm text-muted">{children ?? <>Nenhum mês importado ainda. <Link to="/importar" className="font-medium text-accent underline">Importar</Link></>}</p></Card>;
}

export function Table({ caption, head, children, className = '' }: { caption: string; head: ReactNode[]; children: ReactNode; className?: string }) {
  return (
    <div className={`overflow-x-auto rounded-xl border border-line ${className}`}>
      <table className="w-full min-w-max text-left text-sm [&_td]:px-3 [&_td]:py-2.5 [&_tbody_tr:hover]:bg-canvas/60">
        <caption className="sr-only">{caption}</caption>
        <thead><tr className="border-b border-line bg-canvas text-xs text-muted">{head.map((h, i) => <th key={i} scope="col" className="px-3 py-2.5 font-medium">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}

export function PreliminaryBadge() {
  return <span className="inline-flex items-center rounded-full bg-warn-soft px-2 py-0.5 text-xs font-semibold text-warn" title="Mês ainda aberto: o balancete é prévio e será substituído na reimportação">prévio</span>;
}

/** Formas de pagamento do mês; "Dinheiro" é forma de recebimento, não o caixa físico (Carteira). */
export function MethodBreakdown({ title, byMethod, walletCents }: { title: string; byMethod: Record<string, number>; walletCents?: number }) {
  const rows = Object.entries(byMethod).sort((a, b) => b[1] - a[1]);
  const cash = Object.entries(byMethod).find(([k]) => k.toLowerCase() === 'dinheiro')?.[1];
  return (
    <Card title={title} note="Forma de pagamento ≠ caixa gerencial ≠ conta: é só como o dinheiro chegou.">
      <ul className="divide-y divide-line text-sm">
        {rows.map(([m, c]) => <li key={m} className={`flex justify-between gap-3 py-2.5 ${m.toLowerCase() === 'dinheiro' ? 'font-semibold' : ''}`}><span>{m}</span><Money cents={c} /></li>)}
      </ul>
      {cash !== undefined && walletCents !== undefined && (
        <p className="mt-3 text-sm text-muted">Dinheiro recebido no mês: <Money cents={cash} />. Caixa físico (Carteira) no balancete: <Money cents={walletCents} /> — o saldo da Carteira acumula meses e inclui pagamentos em dinheiro, por isso não é comparável com o recebido no mês.</p>
      )}
    </Card>
  );
}

export function MonthSelect({ months, value, onChange, label = 'Mês', preliminary = [], inline = false }: { months: string[]; value: string; onChange: (m: string) => void; label?: string; preliminary?: string[]; inline?: boolean }) {
  return (
    <label className={`text-sm font-medium ${inline ? 'flex items-center gap-2' : ''}`}><span className={inline ? 'sr-only' : ''}>{label}</span>
      <select className={`${field} w-auto ${inline ? 'min-h-10' : 'mt-1 block'}`} value={value} onChange={e => onChange(e.target.value)}>
        {[...months].reverse().map(m => <option key={m} value={m}>{preliminary.includes(m) ? `${monthLong(m)} (prévio)` : monthLong(m)}</option>)}
      </select>
    </label>
  );
}

/** Tooltip escuro de gráfico em BRL (valores em centavos). */
export function BRLTooltip({ active, payload, label, labelFmt }: { active?: boolean; payload?: readonly { name?: string | number; value?: unknown; color?: string }[]; label?: unknown; labelFmt?: (l: string) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl bg-night px-3.5 py-2.5 text-xs text-white shadow-pop">
      <p className="mb-1.5 font-semibold">{labelFmt ? labelFmt(String(label)) : String(label)}</p>
      {payload.map((p, i) => <p key={i} className="flex items-center justify-between gap-4"><span className="flex items-center gap-2 text-white/80"><span aria-hidden className="size-2 rounded-full" style={{ background: p.color }} />{p.name}</span><Money cents={Number(p.value)} className="font-medium" /></p>)}
    </div>
  );
}

/** Cores de gráfico (recharts precisa de valores literais). */
export const CHART = { grid: '#e5e7eb', tick: '#4b5563', accent: '#0f6b45', pale: '#cfe5d9', expense: '#4b5563', cursor: '#f3f4f6', ink: '#111827', blue: '#1d4ed8', red: '#b42318' };
