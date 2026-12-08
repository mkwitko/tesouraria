import { NATURES, areaOf, budgeted, moveCode, natureOf, type Area, type Nature } from './areas';
import { DEFAULT_IMPREVISTOS_PCT, avgMonthly, type BudgetData } from './budget';
import { leafLines } from './health';
import { currentMonth } from './memberAnalytics';
import type { Cents, Month, MonthSummary } from './types';

/** Operações que o assistente propõe; o app valida e aplica (a IA nunca grava). O schema JSON espelhado está em worker/src/ai.ts. */
export type AiOp =
  | { op: 'set_nature'; areaId: string; nature: Nature }
  | { op: 'move_account'; code: string; kind: 'receita' | 'despesa'; areaId: string }
  | { op: 'create_area'; id: string; name: string; side: 'entrada' | 'saida'; nature: Nature }
  | { op: 'rename_area'; areaId: string; name: string }
  | { op: 'set_budget'; year: number; areaId: string; fromMonth: number; toMonth: number; cents: Cents }
  | { op: 'set_imprevistos_pct'; year: number; pct: number }
  | { op: 'set_meta_sobra'; year: number; cents: Cents }
  | { op: 'set_meta_obra'; year: number; nome: string; cents: Cents };

/** `codes`: contas conhecidas (as do contexto enviado); quando dado, move_account só aceita essas. */
export interface AiState { areas: Area[]; budgets: Record<number, BudgetData>; codes?: string[] }
type Applied = { ok: true; state: AiState; touchedYears: number[]; areasChanged: boolean } | { ok: false; error: string };

/** Limite por pedido: o registro de auditoria guarda até 50 operações. */
export const MAX_OPS = 50;
const isCents = (x: unknown): x is Cents => Number.isInteger(x) && (x as number) >= 0;
const bad = (error: string): never => { throw new Error(error); };

/**
 * Valida e aplica em sequência (cada operação enxerga as anteriores); qualquer erro devolve {ok:false} e nada muda.
 * `suggest(ano)` dá o ponto de partida de um ano sem orçamento salvo (a sugestão do app); sem ele, zeros.
 */
export function applyOps(state: AiState, ops: AiOp[], suggest: (year: number) => Record<string, Cents[]> = () => ({}), now: Month = currentMonth()): Applied {
  const thisYear = Number(now.slice(0, 4));
  let areas = state.areas.map(a => ({ ...a, prefixes: [...a.prefixes] }));
  const budgets: Record<number, BudgetData> = Object.fromEntries(Object.entries(state.budgets).map(([y, b]) => [y, { ...b, months: Object.fromEntries(Object.entries(b.months).map(([k, v]) => [k, [...v]])) }]));
  const touched = new Set<number>();
  let areasChanged = false;
  const area = (id: unknown) => areas.find(a => a.id === id) ?? bad(`área inexistente: ${String(id)}`);
  const year = (y: unknown) => {
    if (!Number.isInteger(y) || (y as number) < thisYear - 1 || (y as number) > thisYear + 1) bad(`ano fora do permitido: ${String(y)}`);
    const n = y as number;
    touched.add(n);
    return (budgets[n] ??= { months: Object.fromEntries(Object.entries(suggest(n)).map(([k, v]) => [k, [...v]])), imprevistosPct: DEFAULT_IMPREVISTOS_PCT });
  };
  try {
    if (ops.length > MAX_OPS) bad(`operações demais (${ops.length}); o limite é ${MAX_OPS}`);
    for (const o of ops) {
      switch (o.op) {
        case 'set_nature': {
          const a = area(o.areaId);
          if (!NATURES.includes(o.nature)) bad(`natureza inválida: ${String(o.nature)}`);
          if (natureOf(a) === null) bad(`a área ${a.name} não tem natureza`);
          areas = areas.map(x => (x.id === a.id ? { ...x, nature: o.nature } : x)); areasChanged = true; break;
        }
        case 'move_account': {
          const a = area(o.areaId);
          if (o.kind !== 'receita' && o.kind !== 'despesa') bad('tipo de conta inválido');
          if (!/^\d+(\.\d+)*$/.test(o.code)) bad(`código inválido: ${String(o.code)}`);
          if (state.codes && !state.codes.includes(o.code)) bad(`conta desconhecida: ${o.code}`);
          if (a.side !== (o.kind === 'receita' ? 'entrada' : 'saida')) bad(`a área ${a.name} é do outro lado`);
          areas = moveCode(areas, o.code, o.kind, a.id); areasChanged = true; break;
        }
        case 'create_area': {
          if (typeof o.id !== 'string' || !/^[a-z0-9-]{2,40}$/.test(o.id)) bad(`id inválido: ${String(o.id)}`);
          if (areas.some(a => a.id === o.id)) bad(`já existe a área ${o.id}`);
          const name = typeof o.name === 'string' ? o.name.trim() : '';
          if (!name || name.length > 60) bad('nome inválido');
          if (o.side !== 'entrada' && o.side !== 'saida') bad('lado inválido');
          if (!NATURES.includes(o.nature)) bad(`natureza inválida: ${String(o.nature)}`);
          areas = [...areas, o.side === 'entrada'
            ? { id: o.id, name, side: 'entrada', group: 'receita', prefixes: [], nature: o.nature }
            : { id: o.id, name, side: 'saida', group: 'dia-a-dia', recorrente: o.nature === 'fixo' || o.nature === 'recorrente', prefixes: [], nature: o.nature }];
          areasChanged = true; break;
        }
        case 'rename_area': {
          const a = area(o.areaId), name = typeof o.name === 'string' ? o.name.trim() : '';
          if (!name || name.length > 60) bad('nome inválido');
          areas = areas.map(x => (x.id === a.id ? { ...x, name } : x)); areasChanged = true; break;
        }
        case 'set_budget': {
          const a = area(o.areaId);
          if (!budgeted(a)) bad(`a área ${a.name} não é orçada`);
          if (!Number.isInteger(o.fromMonth) || !Number.isInteger(o.toMonth) || o.fromMonth < 1 || o.fromMonth > o.toMonth || o.toMonth > 12) bad('meses inválidos');
          if (!isCents(o.cents)) bad('valor inválido');
          const b = year(o.year), arr = b.months[a.id] ?? [...(suggest(o.year)[a.id] ?? Array<Cents>(12).fill(0))];
          for (let i = o.fromMonth - 1; i < o.toMonth; i++) arr[i] = o.cents;
          b.months[a.id] = arr; break;
        }
        case 'set_imprevistos_pct': {
          if (typeof o.pct !== 'number' || !Number.isFinite(o.pct) || o.pct < 0 || o.pct > 50) bad('percentual inválido');
          year(o.year).imprevistosPct = o.pct; break;
        }
        case 'set_meta_sobra': {
          if (!isCents(o.cents)) bad('valor inválido');
          year(o.year).metaSobraCents = o.cents; break;
        }
        case 'set_meta_obra': {
          const nome = typeof o.nome === 'string' ? o.nome.trim() : '';
          if (!nome || nome.length > 80) bad('nome da obra inválido');
          if (!isCents(o.cents)) bad('valor inválido');
          year(o.year).metaObra = { nome, cents: o.cents }; break;
        }
        default: bad(`operação desconhecida: ${String((o as { op: unknown }).op)}`);
      }
    }
  } catch (e) { return { ok: false, error: (e as Error).message }; }
  return { ok: true, state: { areas, budgets, ...(state.codes && { codes: state.codes }) }, touchedYears: [...touched].sort(), areasChanged };
}

const windowOf = (months: MonthSummary[], now: Month) => months.filter(m => !m.balancete.preliminary && m.month < now).sort((a, b) => a.month.localeCompare(b.month)).slice(-12);
/** Códigos de conta que aparecem no contexto enviado ao assistente. */
export const knownCodes = (months: MonthSummary[], now: Month): string[] => [...new Set(windowOf(months, now).flatMap(m => leafLines(m.balancete.lines)).filter(l => l.code).map(l => l.code))];

/** Contexto enviado ao Worker: só agregados por área e conta do plano; nunca recibos, sócios ou nomes de pessoas. */
export function aiContext(areas: Area[], months: MonthSummary[], budgets: Record<number, BudgetData>, now: Month): object {
  const win = windowOf(months, now);
  const acc = new Map<string, { code: string; nome: string; kind: 'receita' | 'despesa'; total: Cents }>();
  for (const m of win) for (const l of leafLines(m.balancete.lines)) {
    if (!l.code) continue;
    const k = `${l.kind}:${l.code}`, cur = acc.get(k) ?? { code: l.code, nome: l.name, kind: l.kind, total: 0 };
    cur.total += l.cents; acc.set(k, cur);
  }
  const contas: Record<string, { codigo: string; nome: string; mediaMensalCents: Cents }[]> = {};
  for (const c of acc.values()) (contas[areaOf(c.code, c.kind, areas).id] ??= []).push({ codigo: c.code, nome: c.nome, mediaMensalCents: Math.round(c.total / (win.length || 1)) });
  return {
    anoAtual: Number(now.slice(0, 4)),
    areas: areas.map(a => ({ id: a.id, nome: a.name, lado: a.side, natureza: natureOf(a), contas: contas[a.id] ?? [] })),
    orcamentos: Object.entries(budgets).map(([y, b]) => ({
      ano: Number(y), imprevistosPct: b.imprevistosPct, metaSobraCents: b.metaSobraCents ?? null, metaObra: b.metaObra ?? null,
      mediaMensalPorArea: Object.fromEntries(Object.entries(b.months).map(([id, v]) => [id, avgMonthly(v)])),
    })),
  };
}
