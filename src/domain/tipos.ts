import bundled from './realValorTipos.json';

/** Tipo de entrada/saída do Real Valor: descrição → conta analítica. Só estes quatro campos são guardados. */
export type Tipo = [descricao: string, tipo: 'entrada' | 'saida', code: string, nome: string];
export const TIPOS_PADRAO = bundled as Tipo[];

const CODE = /^\d+(\.\d+)*$/;
const kindOk = (tipo: string, code: string) => (tipo === 'entrada' ? code.startsWith('1.') : tipo === 'saida' && code.startsWith('2.'));
export const tipoValido = (t: unknown): t is Tipo =>
  Array.isArray(t) && t.length === 4 && t.every(x => typeof x === 'string' && x.trim() !== '') && CODE.test(t[2]) && t[2].split('.').length >= 5 && kindOk(t[1], t[2]);

/** Contas distintas e descrições (apelidos) de uma lista de tipos. */
export const tiposCount = (ts: Tipo[]) => ({ contas: new Set(ts.map(t => t[2])).size, apelidos: ts.length });

/**
 * Lê o JSON da API do Real Valor ({success, data:[{descricao, tipo, plano_conta:{nome, classificacao}}]}, ou só o array)
 * e guarda só descrição, tipo, código e nome da conta (ids e demais campos são descartados).
 */
export function parseTipos(text: string): { tipos: Tipo[]; ignorados: number } | { error: string } {
  let j: unknown;
  try { j = JSON.parse(text); } catch { return { error: 'Não é um JSON válido. Use o arquivo .json exportado do Real Valor, sem cortar o conteúdo.' }; }
  const data = Array.isArray(j) ? j : (j as { data?: unknown })?.data;
  if (!Array.isArray(data)) return { error: 'Formato inesperado: esperava {"success":…,"data":[…]} com a lista de tipos.' };
  const seen = new Set<string>(), tipos: Tipo[] = [];
  let ignorados = 0;
  for (const r of data as { descricao?: unknown; tipo?: unknown; plano_conta?: { nome?: unknown; classificacao?: unknown } | null }[]) {
    const t = [r?.descricao, r?.tipo, r?.plano_conta?.classificacao, r?.plano_conta?.nome].map(x => (typeof x === 'string' ? x.trim() : x));
    if (!tipoValido(t)) { ignorados++; continue; }
    const k = `${t[1]}|${t[0]}`;
    if (!seen.has(k)) { seen.add(k); tipos.push(t); }
  }
  if (!tipos.length) return { error: 'Nenhum tipo válido na lista (cada item precisa de descricao, tipo entrada/saida e plano_conta com classificacao e nome de conta analítica).' };
  return { tipos: tipos.sort((a, b) => a[0].localeCompare(b[0], 'pt-BR') || a[1].localeCompare(b[1])), ignorados };
}

const keyOf = (t: Tipo) => `${t[1]}|${t[0].toLowerCase()}`;
/**
 * Junta a lista nova ao plano em uso: a nova vence por tipo+descrição e nada em uso se perde. Conta o que entra
 * (contas e descrições novas) e o que muda (descrições que já existiam com outra conta ou outro nome de conta).
 */
export function mergeTipos(current: Tipo[], incoming: Tipo[]): { tipos: Tipo[]; contas: number; apelidos: number; atualizados: number } {
  const m = new Map(current.map(t => [keyOf(t), t]));
  let apelidos = 0, atualizados = 0;
  for (const t of incoming) {
    const o = m.get(keyOf(t));
    if (!o) apelidos++; else if (o[2] !== t[2] || o[3] !== t[3]) atualizados++;
    m.set(keyOf(t), t);
  }
  const tipos = [...m.values()].sort((a, b) => a[0].localeCompare(b[0], 'pt-BR') || a[1].localeCompare(b[1]));
  return { tipos, contas: tiposCount(tipos).contas - tiposCount(current).contas, apelidos, atualizados };
}
