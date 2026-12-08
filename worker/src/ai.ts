import Anthropic from '@anthropic-ai/sdk';

/** Mesmo formato de AiOp em src/domain/aiOps.ts (o app valida tudo de novo antes de aplicar). */
export interface AiOp { op: string; [k: string]: unknown }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface AnthropicLike { beta: { messages: { create(params: any): Promise<any> } } }

const NATURES = ['fixo', 'recorrente', 'planejado', 'imprevisto'];
const str = { type: 'string' }, int = { type: 'integer' }, nature = { type: 'string', enum: NATURES };
const tool = (name: string, description: string, properties: Record<string, unknown>) => ({
  name, description, strict: true,
  input_schema: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false },
});

export const TOOLS = [
  tool('set_nature', 'Muda a natureza (fixo, recorrente, planejado ou imprevisto) de uma área existente.', { areaId: str, nature }),
  tool('move_account', 'Move uma conta do plano (código) para outra área do mesmo lado.', { code: str, kind: { type: 'string', enum: ['receita', 'despesa'] }, areaId: str }),
  tool('create_area', 'Cria uma área nova (id em minúsculas, números e hífens).', { id: str, name: str, side: { type: 'string', enum: ['entrada', 'saida'] }, nature }),
  tool('rename_area', 'Renomeia uma área existente.', { areaId: str, name: str }),
  tool('set_budget', 'Define o valor mensal orçado (centavos inteiros) de uma área, do mês fromMonth ao toMonth (1 a 12) de um ano.', { year: int, areaId: str, fromMonth: int, toMonth: int, cents: int }),
  tool('set_imprevistos_pct', 'Define o percentual de imprevistos (0 a 50) do orçamento de um ano.', { year: int, pct: { type: 'number' } }),
  tool('set_meta_sobra', 'Define a meta de sobra normal mensal (centavos) de um ano.', { year: int, cents: int }),
  tool('set_meta_obra', 'Define o nome e o valor (centavos) da meta de obra de um ano.', { year: int, nome: str, cents: int }),
];

const SYSTEM = 'Você configura o painel da tesouraria de uma associação. Só mude áreas, naturezas, contas e orçamento, nada além disso. '
  + 'Responda em pt-BR em uma frase. Use as ferramentas para cada mudança pedida. '
  + 'Nunca invente área ou conta fora do contexto, exceto ao criar uma área quando pedido. Valores em centavos inteiros: R$ 630,00 = 63000.';

/** Resposta cortada ou pausada: nenhuma operação é devolvida. */
export class AiIncomplete extends Error {}

export async function aiConfig(body: { prompt: string; context: object }, apiKey: string, client?: AnthropicLike): Promise<{ ops: AiOp[]; message: string }> {
  const c = client ?? (new Anthropic({ apiKey }) as unknown as AnthropicLike);
  // fallbacks/betas podem não estar nos tipos do SDK: o objeto é tipado frouxo de propósito
  const params = {
    model: 'claude-opus-5-5', max_tokens: 16000, output_config: { effort: 'medium' }, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
    system: SYSTEM, tools: TOOLS, tool_choice: { type: 'auto' },
    messages: [{ role: 'user', content: `Contexto (JSON): ${JSON.stringify(body.context)}\n\nPedido: ${body.prompt}` }],
  };
  const r = await c.beta.messages.create(params);
  if (r.stop_reason === 'refusal') return { ops: [], message: 'Não consegui atender esse pedido.' };
  if (r.stop_reason === 'max_tokens' || r.stop_reason === 'pause_turn') throw new AiIncomplete();
  const ops: AiOp[] = [];
  let message = '';
  for (const b of r.content as { type: string; name?: string; input?: unknown; text?: string }[]) {
    if (b.type === 'tool_use' && b.input && typeof b.input === 'object') ops.push({ ...(b.input as object), op: b.name as string });
    else if (b.type === 'text') message += b.text ?? '';
  }
  return { ops, message: message.trim() };
}

export const isApiError = (e: unknown) => e instanceof Anthropic.APIError;
