import { formatBRL } from '../domain/money';

export function Money({ cents, className }: { cents: number; className?: string }) {
  const t = formatBRL(cents);
  return <span className={`whitespace-nowrap tabular-nums ${className ?? ''}`} aria-label={t.replace('R$', 'reais')}>{t}</span>;
}
