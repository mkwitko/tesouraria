import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { HealthStatus } from '../domain/health';
import { Money } from './Money';

export const btn = 'inline-flex items-center justify-center rounded-lg px-3.5 py-2 text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed';
export const btnPrimary = `${btn} bg-accent text-white hover:bg-accent-strong`;
export const btnGhost = `${btn} border border-line bg-white text-ink hover:bg-canvas`;
export const field = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm';

export function PageHeader({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {sub && <p className="mt-0.5 text-sm text-muted">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, note, children, className = '' }: { title?: string; note?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-line bg-white p-4 shadow-card sm:p-5 ${className}`}>
      {title && <h2 className="text-base font-semibold">{title}</h2>}
      {note && <p className="mt-0.5 text-sm text-muted">{note}</p>}
      <div className={title || note ? 'mt-3' : ''}>{children}</div>
    </section>
  );
}

export function Stat({ label, cents, hint, tone }: { label: string; cents: number; hint?: ReactNode; tone?: 'ok' | 'bad' }) {
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-wide text-muted">{label}</p>
      <p className={`mt-1 text-2xl font-semibold ${tone === 'bad' || cents < 0 ? 'text-bad' : tone === 'ok' ? 'text-ok' : ''}`}><Money cents={cents} /></p>
      {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
    </div>
  );
}

const STATUS = {
  saudavel: ['Saudável', 'bg-ok-soft text-ok'],
  atencao: ['Atenção', 'bg-warn-soft text-warn'],
  critico: ['Crítico', 'bg-bad-soft text-bad'],
} as const;
export function StatusBadge({ status }: { status: HealthStatus }) {
  const [t, c] = STATUS[status];
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold ${c}`}><span aria-hidden className="size-2 rounded-full bg-current" />{t}</span>;
}

const TONE = { bad: 'border-bad/30 bg-bad-soft text-bad', warn: 'border-warn/30 bg-warn-soft text-warn', info: 'border-line bg-white text-muted' } as const;
export function Alert({ tone = 'info', children }: { tone?: keyof typeof TONE; children: ReactNode }) {
  return <div role={tone === 'info' ? 'note' : 'alert'} className={`rounded-lg border px-3 py-2 text-sm ${TONE[tone]}`}>{children}</div>;
}

export function Loading({ error, loading }: { error?: string; loading: boolean }) {
  if (error) return <Alert tone="bad">Não foi possível carregar os dados: {error}</Alert>;
  return loading ? <p role="status" className="py-8 text-center text-sm text-muted">Carregando…</p> : null;
}

export function Empty({ children }: { children?: ReactNode }) {
  return <Card><p className="text-sm text-muted">{children ?? <>Nenhum mês importado ainda. <Link to="/importar" className="font-medium text-accent underline">Importar</Link></>}</p></Card>;
}

export function Table({ caption, head, children, className = '' }: { caption: string; head: ReactNode[]; children: ReactNode; className?: string }) {
  return (
    <div className={`overflow-x-auto ${className}`}>
      <table className="w-full min-w-max text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead><tr className="border-b border-line text-xs uppercase tracking-wide text-muted">{head.map((h, i) => <th key={i} scope="col" className="px-2 py-2 font-medium">{h}</th>)}</tr></thead>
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
        {rows.map(([m, c]) => <li key={m} className={`flex justify-between gap-3 py-2 ${m.toLowerCase() === 'dinheiro' ? 'font-semibold' : ''}`}><span>{m}</span><Money cents={c} /></li>)}
      </ul>
      {cash !== undefined && walletCents !== undefined && (
        <p className="mt-3 text-sm text-muted">Dinheiro recebido no mês: <Money cents={cash} />. Caixa físico (Carteira) no balancete: <Money cents={walletCents} /> — o saldo da Carteira acumula meses e inclui pagamentos em dinheiro, por isso não é comparável com o recebido no mês.</p>
      )}
    </Card>
  );
}

export function MonthSelect({ months, value, onChange, label = 'Mês', preliminary = [] }: { months: string[]; value: string; onChange: (m: string) => void; label?: string; preliminary?: string[] }) {
  return (
    <label className="text-sm font-medium">{label}
      <select className={`${field} mt-1 w-auto`} value={value} onChange={e => onChange(e.target.value)}>
        {[...months].reverse().map(m => <option key={m} value={m}>{preliminary.includes(m) ? `${m} (prévio)` : m}</option>)}
      </select>
    </label>
  );
}

/** Tooltip de gráfico em BRL (valores em centavos). */
export function BRLTooltip({ active, payload, label, labelFmt }: { active?: boolean; payload?: readonly { name?: string | number; value?: unknown; color?: string }[]; label?: unknown; labelFmt?: (l: string) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-line bg-white px-3 py-2 text-xs shadow-card">
      <p className="mb-1 font-semibold">{labelFmt ? labelFmt(String(label)) : String(label)}</p>
      {payload.map((p, i) => <p key={i} className="flex items-center gap-2"><span aria-hidden className="size-2 rounded-full" style={{ background: p.color }} />{p.name}: <Money cents={Number(p.value)} /></p>)}
    </div>
  );
}
