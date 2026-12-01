/**
 * O Real Valor imprime "BALANCETE PRÉVIO" em todo balancete, até no mês fechado; o título não diz nada.
 * Prévio = emitido (linha "Emitido em: DD/MM/AAAA às HH:MM") até o último dia do mês do balancete, isto é, com o mês ainda aberto.
 * Sem a linha "Emitido em": não é prévio.
 */
export function isPreliminary(month: string, lines: readonly string[]): boolean {
  const m = [...lines].reverse().map(l => /Emitido em:?\s*(\d{2})\/(\d{2})\/(\d{4})/i.exec(l)).find(Boolean);
  return !!m && `${m[3]}-${m[2]}` <= month; // AAAA-MM compara como texto
}
