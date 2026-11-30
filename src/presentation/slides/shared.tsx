import { useEffect, useState, type ReactNode } from 'react';
import { formatBRL } from '../../domain/money';

export const C = { receita: '#34d399', despesa: '#fb923c', accent: '#2dd4bf', muted: '#94a3b8', grid: '#1e293b', text: '#e2e8f0', cons: '#f87171', otim: '#60a5fa' };
export const brl = (c: number) => formatBRL(c);
export const axis = { tick: { fontSize: 16, fill: C.muted }, stroke: C.grid };

export function useReducedMotion() {
  const [r, set] = useState(() => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const q = matchMedia('(prefers-reduced-motion: reduce)');
    const f = () => set(q.matches);
    q.addEventListener('change', f);
    return () => q.removeEventListener('change', f);
  }, []);
  return r;
}

export function Slide({ title, sub, children }: { title: string; sub?: ReactNode; children: ReactNode }) {
  return (
    <div className="slide-in mx-auto flex min-h-full w-full max-w-[110rem] flex-col justify-center gap-6 px-6 py-4 sm:px-12 lg:gap-10">
      <header>
        <h1 className="text-[clamp(1.75rem,3.6vw,4.25rem)] font-semibold leading-tight tracking-tight text-white">{title}</h1>
        {sub && <p className="mt-2 text-[clamp(1rem,1.5vw,1.75rem)] text-slate-400">{sub}</p>}
      </header>
      {children}
    </div>
  );
}

export function Big({ label, cents, tone }: { label: string; cents: number; tone?: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 p-5 lg:p-8">
      <p className="text-[clamp(0.8rem,1.2vw,1.4rem)] uppercase tracking-widest text-slate-400">{label}</p>
      <p className="mt-2 whitespace-nowrap text-[clamp(1.6rem,3.2vw,4rem)] font-semibold tabular-nums" style={{ color: tone ?? '#fff' }} aria-label={brl(cents).replace('R$', 'reais')}>{brl(cents)}</p>
    </div>
  );
}

export const chartBox = 'h-[48vh] min-h-64 w-full';
export const tooltipStyle = { contentStyle: { background: '#0f172a', border: '1px solid #334155', borderRadius: 12, fontSize: 16, color: C.text }, formatter: (v: unknown) => brl(Number(v)), cursor: { fill: 'rgb(255 255 255 / 0.05)' } };
