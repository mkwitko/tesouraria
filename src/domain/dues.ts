import type { Cents, DuesDoc, DuesItem, DuesMonthly, Month } from './types';

export interface DuesImport { months: Month[]; members: Map<string, { name: string; items: DuesItem[] }>; totals: { expectedCents: Cents; paidCents: Cents; openCents: Cents } }

/** O arquivo é a fonte completa dos meses cobertos: troca os itens de todos os sócios nesses meses (ausentes do arquivo perdem os itens; doc sem itens some). Meses fora do período ficam intactos. */
export function mergeDues(existing: Record<string, DuesDoc>, inc: DuesImport, now: string): Record<string, DuesDoc> {
  const covered = new Set(inc.months);
  const out: Record<string, DuesDoc> = {};
  for (const [slug, d] of Object.entries(existing)) {
    if (inc.members.has(slug)) { out[slug] = d; continue; }
    const items = d.items.filter(i => !covered.has(i.month));
    if (items.length) out[slug] = items.length === d.items.length ? d : { ...d, items, updatedAt: now };
  }
  for (const [slug, m] of inc.members) {
    const keep = (existing[slug]?.items ?? []).filter(i => !covered.has(i.month));
    out[slug] = { name: m.name, items: [...keep, ...m.items].sort((a, b) => a.month.localeCompare(b.month)), updatedAt: now };
  }
  return out;
}

/** Agregados por mês (sem nomes). */
export function duesMonthly(docs: Record<string, DuesDoc>, months: Month[]): DuesMonthly[] {
  return months.map(month => {
    let expectedCents = 0, paidCents = 0, openCents = 0, membersWithOpen = 0;
    const charged = new Set<string>();
    for (const [slug, d] of Object.entries(docs)) {
      let open = 0;
      for (const i of d.items) if (i.month === month) { expectedCents += i.cents; paidCents += i.paidCents; open += i.openCents; if (i.cents > 0) charged.add(slug); }
      openCents += open;
      if (open > 0) membersWithOpen++;
    }
    return { month, expectedCents, paidCents, openCents, membersWithOpen, chargedCount: charged.size };
  });
}

/** Taxa de recebimento em % com 1 casa (não é dinheiro). */
export const duesRate = (d: Pick<DuesMonthly, 'expectedCents' | 'paidCents'>): number => (d.expectedCents > 0 ? Math.round((d.paidCents * 1000) / d.expectedCents) / 10 : 0);

/** Em aberto total de um sócio (centavos). */
export const openOf = (d?: DuesDoc): Cents => (d?.items ?? []).reduce((s, i) => s + i.openCents, 0);
