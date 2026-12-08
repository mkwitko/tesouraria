import type { AiOp } from '../domain/aiOps';
import { auth } from './firebase';

const base = () => import.meta.env.VITE_FILES_URL as string | undefined;
export const aiEnabled = () => !!base();
/** O Worker não tem a chave configurada (503). */
export class AssistantUnavailable extends Error {}

/** Envia o pedido e o contexto agregado ao Worker; devolve as operações propostas (nada é gravado aqui). */
export async function askAssistant(prompt: string, context: object): Promise<{ ops: AiOp[]; message: string }> {
  const url = base();
  if (!url) throw new AssistantUnavailable('VITE_FILES_URL não configurada');
  const t = await auth.currentUser?.getIdToken();
  if (!t) throw new Error('Não autenticado');
  const r = await fetch(`${url}/ai/config`, { method: 'POST', headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt, context }) });
  if (r.status === 503) throw new AssistantUnavailable('assistente não configurado');
  if (!r.ok) throw new Error(`Falha no assistente (${r.status})`);
  const j = (await r.json()) as { ops?: unknown; message?: unknown };
  return { ops: Array.isArray(j.ops) ? (j.ops as AiOp[]) : [], message: typeof j.message === 'string' ? j.message : '' };
}
