import type { Cents, Month, Receipt } from './types';

/** Segue aliases (from → to) até o slug canônico; ciclo devolve o slug original. */
export function canonicalSlug(slug: string, aliases: Record<string, string>): string {
  const seen = new Set([slug]);
  let cur = slug;
  while (aliases[cur]) {
    cur = aliases[cur];
    if (seen.has(cur)) return slug;
    seen.add(cur);
  }
  return cur;
}

/** Contribuintes distintos (total > 0) após resolver aliases; só a contagem sai daqui. */
export function contributorsCount(memberTotals: Record<string, Cents>, aliases: Record<string, string>): number {
  const set = new Set<string>();
  for (const [slug, v] of Object.entries(memberTotals)) if (v > 0) set.add(canonicalSlug(slug, aliases));
  return set.size;
}

/** Estatísticas de um sócio na janela `months`. Aliases já resolvidos pelo chamador (itens com o slug canônico). */
export function memberStats(receipts: Receipt[], slug: string, months: Month[]) {
  const byMonth: Record<Month, Cents> = Object.fromEntries(months.map(m => [m, 0]));
  const byCategory: Record<string, Cents> = {};
  let totalCents = 0;
  let lastDate: string | null = null;
  for (const r of receipts) {
    if (!(r.month in byMonth)) continue;
    for (const i of r.items) {
      if (i.memberSlug !== slug) continue;
      byMonth[r.month] += i.cents;
      byCategory[i.category] = (byCategory[i.category] ?? 0) + i.cents;
      totalCents += i.cents;
      if (!lastDate || r.date > lastDate) lastDate = r.date;
    }
  }
  return { totalCents, byMonth, byCategory, monthsWithout: months.filter(m => byMonth[m] <= 0), lastDate };
}
