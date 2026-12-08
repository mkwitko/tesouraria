import { AuthError, verifyFirebaseToken } from './auth';
import { AiIncomplete, aiConfig, isApiError } from './ai';

// tipo mínimo do R2 (evita dependência de @cloudflare/workers-types)
export interface R2Like {
  put(key: string, value: ArrayBuffer, opts?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  get(key: string): Promise<{ body: ReadableStream; httpMetadata?: { contentType?: string } } | null>;
}
export interface Env { FILES: R2Like; FIREBASE_PROJECT_ID: string; ALLOWED_EMAILS: string; ALLOWED_ORIGINS: string; ANTHROPIC_API_KEY?: string }
export type Verify = typeof verifyFirebaseToken;

const MAX = 20 * 1024 * 1024;
const TYPES = new Set(['application/pdf', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/x-ofx', 'application/octet-stream', 'text/plain']);
const list = (s: string) => s.split(',').map(x => x.trim()).filter(Boolean);

// remove separadores de caminho, ".." e caracteres de controle do nome
// eslint-disable-next-line no-control-regex
export const safeName = (n: string) => n.replace(/[/\\\u0000-\u001f]/g, '_').replace(/\.\./g, '_').trim().slice(0, 200) || 'arquivo';

export async function handle(req: Request, env: Env, verify: Verify = verifyFirebaseToken, ai: typeof aiConfig = aiConfig): Promise<Response> {
  const origin = req.headers.get('Origin');
  const cors: Record<string, string> = origin && list(env.ALLOWED_ORIGINS).includes(origin)
    ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, PUT, POST, OPTIONS', 'Access-Control-Max-Age': '600', Vary: 'Origin' }
    : {};
  const res = (body: BodyInit | null, status: number, h: Record<string, string> = {}) => new Response(body, { status, headers: { ...cors, ...h } });
  const err = (status: number, msg: string) => res(JSON.stringify({ error: msg }), status, { 'Content-Type': 'application/json' });

  const PLACEHOLDER = 'tesouraria-udv';
  if (!env.FIREBASE_PROJECT_ID || env.FIREBASE_PROJECT_ID === PLACEHOLDER || !list(env.ALLOWED_ORIGINS ?? '').length || !list(env.ALLOWED_EMAILS ?? '').length) return err(500, 'configuração inválida');

  if (req.method === 'OPTIONS') return res(null, 204);

  const path = new URL(req.url).pathname;
  const isAi = path === '/ai/config' && req.method === 'POST';
  const m = /^\/files\/(.+)$/.exec(path);
  if (!isAi && (!m || (req.method !== 'PUT' && req.method !== 'GET'))) return err(404, 'não encontrado');

  const token = /^Bearer (.+)$/.exec(req.headers.get('Authorization') ?? '')?.[1];
  if (!token) return err(401, 'token ausente');
  try {
    await verify(token, env.FIREBASE_PROJECT_ID, list(env.ALLOWED_EMAILS));
  } catch (e) {
    return e instanceof AuthError && e.status === 403 ? err(403, 'acesso negado') : err(401, 'token inválido');
  }

  if (isAi) {
    if (!env.ANTHROPIC_API_KEY) return err(503, 'assistente não configurado');
    let b = null as { prompt?: unknown; context?: unknown } | null;
    try { const t = await req.text(); b = t.length <= 300_000 ? JSON.parse(t) as typeof b : null; } catch { b = null; }
    if (!b || typeof b.prompt !== 'string' || !b.prompt.trim() || b.prompt.length > 2000 || !b.context || typeof b.context !== 'object') return err(400, 'pedido inválido');
    try {
      return res(JSON.stringify(await ai({ prompt: b.prompt, context: b.context }, env.ANTHROPIC_API_KEY)), 200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    } catch (e) {
      if (isApiError(e) || e instanceof AiIncomplete) return err(502, 'falha no assistente');
      throw e;
    }
  }
  if (!m) return err(404, 'não encontrado');
  let parts: string[];
  try { parts = m[1].split('/').map(decodeURIComponent); } catch { return err(400, 'caminho inválido'); }

  if (req.method === 'GET') {
    if (parts.some(p => !p || p.includes('..') || p.includes('/') || p.includes('\\'))) return err(400, 'chave inválida');
    const key = parts.join('/');
    const obj = await env.FILES.get(key);
    if (!obj) return err(404, 'não encontrado');
    const name = safeName(parts[parts.length - 1]).replace(/"/g, '');
    return res(obj.body, 200, { 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store', 'Content-Type': obj.httpMetadata?.contentType ?? 'application/octet-stream', 'Content-Disposition': `attachment; filename="${name}"` });
  }

  const [month, sha, ...rest] = parts;
  if (parts.length < 3 || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !/^[0-9a-f]{64}$/.test(sha)) return err(400, 'caminho inválido');
  const type = (req.headers.get('Content-Type') ?? '').split(';')[0].trim().toLowerCase();
  if (!TYPES.has(type)) return err(415, 'tipo não permitido');
  if (Number(req.headers.get('Content-Length') ?? 0) > MAX) return err(413, 'arquivo grande demais');
  const body = await req.arrayBuffer();
  if (body.byteLength > MAX) return err(413, 'arquivo grande demais');
  const key = `${month}/${sha}/${safeName(rest.join('_'))}`;
  await env.FILES.put(key, body, { httpMetadata: { contentType: type } });
  return res(JSON.stringify({ key }), 200, { 'Content-Type': 'application/json' });
}

export default { fetch: (req: Request, env: Env) => handle(req, env) };
