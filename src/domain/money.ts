import type { Cents } from './types';

export function assertCents(c: number): Cents {
  if (!Number.isSafeInteger(c)) throw new Error(`Valor em centavos inválido: ${c}`);
  return c;
}

/** Converte número (ex.: célula XLSX) em centavos; único ponto de arredondamento. */
export function fromNumber(n: number): Cents {
  if (!Number.isFinite(n)) throw new Error(`Número inválido: ${n}`);
  return assertCents(Math.round(n * 100));
}

/** Aceita `R$ 1.437,31`, `-R$ 52,42`, `+R$ 23,50`, `1.437,31`. Sem float: opera nos dígitos. */
export function parseBRL(text: string): Cents {
  const m = /^\s*([+-])?\s*(?:R\$)?\s*([+-])?\s*(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{1,2}))?\s*$/.exec(text);
  if (!m) throw new Error(`Valor monetário inválido: "${text}"`);
  const neg = m[1] === '-' || m[2] === '-';
  const cents = Number(m[3].replace(/\./g, '')) * 100 + Number((m[4] ?? '').padEnd(2, '0'));
  return assertCents(neg ? -cents : cents);
}

const fmt = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export function formatBRL(c: Cents): string {
  return fmt.format(assertCents(c) / 100).replace(/\u00a0/g, ' ');
}
