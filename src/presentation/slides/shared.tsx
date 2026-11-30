import { useEffect, useState, type ReactNode } from 'react';
import { formatBRL } from '../../domain/money';

/** Paleta clara de alto contraste para projetor em sala iluminada. */
export const C = { receita: '#0f6b45', despesa: '#4b5563', accent: '#0f6b45', saldo: '#111827', warn: '#92400e', muted: '#374151', grid: '#d1d5db', text: '#111827', cons: '#b42318', otim: '#1d4ed8' };
export const brl = (c: number) => formatBRL(c);
export const legend = { itemSorter: null, wrapperStyle: { fontSize: 22, fontWeight: 600, color: C.text, paddingTop: 12 } };
export const axis = { tick: { fontSize: 20, fill: C.muted, fontWeight: 500 }, stroke: C.grid };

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
    <div className="slide-in mx-auto flex min-h-full w-full max-w-[110rem] flex-col justify-center gap-6 px-6 py-6 sm:px-14 lg:gap-10">
      <header>
        <h1 className="text-[clamp(2.25rem,4.2vw,5rem)] font-bold leading-[1.05] tracking-tight text-ink">{title}</h1>
        {sub && <p className="mt-3 text-[clamp(1.25rem,1.9vw,2.25rem)] font-medium text-[#374151]">{sub}</p>}
      </header>
      {children}
    </div>
  );
}

/** `field`: cartão no verde profundo (sobrevive ao projetor lavado melhor que bordas cinza). */
export function Big({ label, cents, tone, field }: { label: string; cents: number; tone?: string; field?: boolean }) {
  return (
    <div className={`rounded-3xl p-6 lg:p-9 ${field ? 'bg-[linear-gradient(160deg,#0f6b45,#0a5034)] text-white' : 'border-2 border-line bg-canvas'}`}>
      <p className={`text-[clamp(1.1rem,1.6vw,2rem)] font-semibold ${field ? 'text-white' : 'text-[#374151]'}`}>{label}</p>
      <p className="mt-2 whitespace-nowrap text-[clamp(2rem,4vw,5rem)] font-bold leading-none tracking-tight tabular-nums" style={{ color: field ? '#fff' : tone ?? C.text }} aria-label={brl(cents).replace('R$', 'reais')}>{brl(cents)}</p>
    </div>
  );
}

export const chartBox = 'h-[52vh] min-h-64 w-full';
export const tooltipStyle = { contentStyle: { background: '#111827', border: 0, borderRadius: 14, fontSize: 20, color: '#fff', padding: '10px 14px' }, itemStyle: { color: '#fff' }, labelStyle: { color: '#fff', fontWeight: 600 }, formatter: (v: unknown) => brl(Number(v)), cursor: { fill: 'rgb(17 24 39 / 0.06)' } };
