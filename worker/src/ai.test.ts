import { describe, expect, it, vi } from 'vitest';
import Anthropic from '@anthropic-ai/sdk';
import { AiIncomplete, aiConfig, TOOLS } from './ai';
import { handle, type Env } from './index';

const fake = (content: unknown[], stop_reason = 'end_turn') => {
  const create = vi.fn<(p: Record<string, unknown>) => Promise<unknown>>(async () => ({ content, stop_reason }));
  return { client: { beta: { messages: { create } } }, create };
};
const body = { prompt: 'cartão custa 630 em nov e dez', context: { areas: [] } };

describe('aiConfig', () => {
  it('junta tool_use em ops e texto em message', async () => {
    const { client, create } = fake([
      { type: 'text', text: 'Pronto.' },
      { type: 'tool_use', id: '1', name: 'set_nature', input: { areaId: 'cartao', nature: 'fixo' } },
      { type: 'tool_use', id: '2', name: 'set_imprevistos_pct', input: { year: 2026, pct: 8 } },
    ]);
    const r = await aiConfig(body, 'k', client);
    expect(r.ops).toEqual([{ op: 'set_nature', areaId: 'cartao', nature: 'fixo' }, { op: 'set_imprevistos_pct', year: 2026, pct: 8 }]);
    expect(r.message).toBe('Pronto.');
    const p = create.mock.calls[0][0] as { model: string; tool_choice: { type: string }; tools: { strict: boolean; input_schema: { additionalProperties: boolean } }[]; thinking?: unknown; temperature?: unknown };
    expect(p.model).toBe('claude-opus-5-5');
    expect(p.tool_choice.type).toBe('auto');
    expect(p.tools.length).toBe(TOOLS.length);
    expect(p.tools.every(t => t.strict === true && t.input_schema.additionalProperties === false)).toBe(true);
    expect(p).not.toHaveProperty('thinking');
    expect(p).not.toHaveProperty('temperature');
  });
  it('input não sobrescreve op', async () => {
    const r = await aiConfig(body, 'k', fake([{ type: 'tool_use', id: '1', name: 'set_nature', input: { op: 'evil', areaId: 'a', nature: 'fixo' } }]).client);
    expect(r.ops[0].op).toBe('set_nature');
  });
  it.each(['max_tokens', 'pause_turn'])('%s -> erro, sem ops', async sr => {
    await expect(aiConfig(body, 'k', fake([{ type: 'tool_use', id: '1', name: 'set_nature', input: {} }], sr).client)).rejects.toBeInstanceOf(AiIncomplete);
  });
  it('recusa devolve ops vazio', async () => {
    const r = await aiConfig(body, 'k', fake([{ type: 'tool_use', id: '1', name: 'set_nature', input: {} }], 'refusal').client);
    expect(r).toEqual({ ops: [], message: 'Não consegui atender esse pedido.' });
  });
});

describe('POST /ai/config', () => {
  const env = (o: Partial<Env> = {}): Env => ({ FILES: { put: vi.fn(), get: vi.fn() }, FIREBASE_PROJECT_ID: 'p', ALLOWED_EMAILS: 'ok@udv.org.br', ALLOWED_ORIGINS: 'https://app.example', ANTHROPIC_API_KEY: 'k', ...o });
  const ok = async () => ({ email: 'ok@udv.org.br' });
  const post = (b: unknown, auth = true) => new Request('https://w.example/ai/config', { method: 'POST', body: JSON.stringify(b), headers: { 'Content-Type': 'application/json', ...(auth && { Authorization: 'Bearer t' }) } });
  it('sem token -> 401', async () => { expect((await handle(post(body, false), env(), ok)).status).toBe(401); });
  it('sem chave -> 503', async () => {
    const r = await handle(post(body), env({ ANTHROPIC_API_KEY: undefined }), ok);
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ error: 'assistente não configurado' });
  });
  it.each([[{ prompt: '', context: {} }], [{ prompt: 'x'.repeat(2001), context: {} }], [{ prompt: 'a' }], [{ prompt: 1, context: {} }]])('prompt inválido %j -> 400', async b => {
    expect((await handle(post(b), env(), ok)).status).toBe(400);
  });
  it('resposta do assistente -> 200; erro do SDK -> 502', async () => {
    const good = await handle(post(body), env(), ok, async () => ({ ops: [], message: 'ok' }));
    expect(good.status).toBe(200);
    expect(await good.json()).toEqual({ ops: [], message: 'ok' });
    const boom = await handle(post(body), env(), ok, async () => { throw new Anthropic.APIError(500, {}, 'x', new Headers()); });
    expect(boom.status).toBe(502);
    expect(await boom.json()).toEqual({ error: 'falha no assistente' });
  });
  it('qualquer erro -> 502 com CORS', async () => {
    const r = await handle(new Request('https://w.example/ai/config', { method: 'POST', body: JSON.stringify(body), headers: { Origin: 'https://app.example', Authorization: 'Bearer t' } }), env(), ok, async () => { throw new TypeError('x'); });
    expect(r.status).toBe(502);
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe('https://app.example');
  });
  it('preflight permite POST', async () => {
    const r = await handle(new Request('https://w.example/ai/config', { method: 'OPTIONS', headers: { Origin: 'https://app.example' } }), env(), ok);
    expect(r.headers.get('Access-Control-Allow-Methods')).toMatch(/POST/);
  });
});
