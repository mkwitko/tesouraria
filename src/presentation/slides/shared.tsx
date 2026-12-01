import { useEffect, useState, type ReactNode } from 'react';
import { niceTicks, tickBRL } from '../../components/format';
import { formatBRL } from '../../domain/money';

/** Paleta clara de alto contraste para projetor em sala iluminada. */
export const C = { receita: 'var(--color-accent)', despesa: 'var(--color-muted)', accent: 'var(--color-accent)', saldo: 'var(--color-ink)', warn: 'var(--color-warn)', muted: 'var(--color-ink-soft)', grid: 'var(--color-line-strong)', text: 'var(--color-ink)', cons: 'var(--color-bad)', otim: 'var(--color-blue)', white: 'var(--color-white)' };
/** R$ preso ao número (espaço inquebrável): não quebra linha entre o símbolo e o valor. */
export const brl = (c: number) => formatBRL(c).replace('R$ ', 'R$\u00a0');
/** Legibilidade em sala iluminada: eixos e rótulos ≥ 28px. */
export const legend = { itemSorter: null, wrapperStyle: { fontSize: 28, fontWeight: 600, color: C.text, paddingTop: 16 } };
export const axis = { tick: { fontSize: 28, fill: C.muted, fontWeight: 500 }, stroke: C.grid };
/** Eixo X dos slides: altura para o texto de 28px não ser cortado. */
export const xAxis = { ...axis, height: 52, tickMargin: 12 };
/** Eixo Y com marcas redondas a partir de zero. */
export const yAxis = (max: number, n = 4) => { const t = niceTicks(max, n); return { ...axis, width: 170, tickFormatter: tickBRL, domain: [0, t[t.length - 1]] as [number, number], ticks: t, interval: 0 as const }; };
/** Valor escrito sobre a barra (ninguém lê valor pela grade). */
const whole = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
/** Um só formato nos rótulos de valor: reais inteiros abaixo de R$ 1 mil ("R$ 90"), compacto acima ("R$ 1,8 mil"). */
export const labelBRL = (c: number) => (Math.abs(c) < 100_000 ? whole.format(c / 100) : tickBRL(c)).replace(/\s/g, ' ');
export const valueLabel = { fontSize: 28, fontWeight: 700, fill: C.text, offset: 12, formatter: (v: unknown) => labelBRL(Number(v)) };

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
    <div className="slide-in mx-auto flex min-h-full w-full max-w-[110rem] flex-col justify-start gap-6 px-6 pb-6 pt-[5vh] sm:px-14 lg:gap-10">
      <header>
        <h1 className="text-[clamp(2.25rem,4.2vw,5rem)] font-bold leading-[1.05] tracking-tight text-ink">{title}</h1>
        {sub && <p className="mt-3 text-[clamp(1.25rem,1.9vw,2.25rem)] font-medium text-ink-soft">{sub}</p>}
      </header>
      {children}
    </div>
  );
}

/** `field`: cartão no verde profundo (sobrevive ao projetor lavado melhor que bordas cinza). */
export function Big({ label, cents, tone, field }: { label: string; cents: number; tone?: string; field?: boolean }) {
  return (
    <div className={`rounded-3xl p-6 lg:p-9 ${field ? 'bg-[linear-gradient(160deg,var(--color-accent),var(--color-accent-strong))] text-white' : 'border-2 border-line bg-canvas'}`}>
      <p className={`text-[clamp(1.1rem,1.6vw,2rem)] font-semibold ${field ? 'text-white' : 'text-ink-soft'}`}>{label}</p>
      <p className="mt-2 whitespace-nowrap text-[clamp(2rem,4vw,5rem)] font-bold leading-none tracking-tight tabular-nums" style={{ color: field ? C.white : tone ?? C.text }} aria-label={brl(cents).replace('R$', 'reais')}>{brl(cents).replace('-', '−')}</p>
    </div>
  );
}

export const chartBox = 'h-[52vh] min-h-64 w-full';
export const tooltipStyle = { contentStyle: { background: 'var(--color-night)', border: 0, borderRadius: 14, fontSize: 24, color: C.white, padding: '10px 14px' }, itemStyle: { color: C.white }, labelStyle: { color: C.white, fontWeight: 600 }, formatter: (v: unknown) => brl(Number(v)), cursor: { fill: 'rgb(17 24 39 / 0.06)' } };
