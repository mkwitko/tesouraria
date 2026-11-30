import { describe, expect, it, vi } from 'vitest';
import { handle, safeName, type Env } from './index';
import { AuthError } from './auth';

const SHA = 'a'.repeat(64);
const put = vi.fn(async () => ({}));
const env = (): Env => ({ FILES: { put, get: vi.fn(async (k: string) => (k === '2026-10/' + SHA + '/x.pdf' ? { body: new Blob(['x']).stream(), httpMetadata: { contentType: 'application/pdf' } } : null)) }, FIREBASE_PROJECT_ID: 'p', ALLOWED_EMAILS: 'ok@udv.org.br', ALLOWED_ORIGINS: 'https://app.example' });
const ok = async () => ({ email: 'ok@udv.org.br' });
const url = (f = 'x.pdf') => `https://w.example/files/2026-10/${SHA}/${f}`;
const req = (init: RequestInit & { f?: string } = {}) => new Request(url(init.f), { method: 'PUT', body: 'dados', ...init, headers: { Authorization: 'Bearer t', 'Content-Type': 'application/pdf', ...(init.headers as object) } });

describe('worker de arquivos', () => {
  it.each([
    { FIREBASE_PROJECT_ID: '' }, { FIREBASE_PROJECT_ID: 'tesouraria-udv' }, { ALLOWED_ORIGINS: '' }, { ALLOWED_EMAILS: ' ' },
  ])('config inválida %j -> 500', async o => {
    const r = await handle(req(), { ...env(), ...o }, ok);
    expect(r.status).toBe(500);
    expect(await r.text()).toMatch(/configuração inválida/);
  });
  it('GET traz nosniff e no-store', async () => {
    const r = await handle(new Request(url(), { method: 'GET', headers: { Authorization: 'Bearer t' } }), env(), ok);
    expect(r.status).toBe(200);
    expect(r.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(r.headers.get('Cache-Control')).toBe('private, no-store');
  });
  it('sem token -> 401', async () => {
    const r = await handle(new Request(url(), { method: 'PUT', body: 'x', headers: { 'Content-Type': 'application/pdf' } }), env(), ok);
    expect(r.status).toBe(401);
  });
  it('token inválido -> 401', async () => {
    expect((await handle(req(), env(), async () => { throw new AuthError(401, 'x'); })).status).toBe(401);
  });
  it('e-mail fora da lista -> 403', async () => {
    expect((await handle(req(), env(), async () => { throw new AuthError(403, 'x'); })).status).toBe(403);
  });
  it('tipo não permitido -> 415', async () => {
    expect((await handle(req({ headers: { 'Content-Type': 'text/html' } }), env(), ok)).status).toBe(415);
  });
  it('> 20 MB -> 413 (cabeçalho e corpo)', async () => {
    expect((await handle(req({ headers: { 'Content-Length': String(21 * 1024 * 1024) } }), env(), ok)).status).toBe(413);
    expect((await handle(req({ body: new Uint8Array(20 * 1024 * 1024 + 1) }), env(), ok)).status).toBe(413);
  });
  it('origem fora da lista não recebe CORS; permitida recebe', async () => {
    const bad = await handle(req({ headers: { Origin: 'https://evil.example' } }), env(), ok);
    expect(bad.headers.get('Access-Control-Allow-Origin')).toBeNull();
    const good = await handle(req({ headers: { Origin: 'https://app.example' } }), env(), ok);
    expect(good.headers.get('Access-Control-Allow-Origin')).toBe('https://app.example');
  });
  it('preflight OPTIONS: permitida 204 com cabeçalhos; negada sem', async () => {
    const o = (origin: string) => handle(new Request(url(), { method: 'OPTIONS', headers: { Origin: origin } }), env(), ok);
    const good = await o('https://app.example');
    expect(good.status).toBe(204);
    expect(good.headers.get('Access-Control-Allow-Headers')).toMatch(/Authorization/);
    expect((await o('https://evil.example')).headers.get('Access-Control-Allow-Origin')).toBeNull();
  });
  it('upload válido grava month/sha256/filename', async () => {
    put.mockClear();
    const r = await handle(req(), env(), ok);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ key: `2026-10/${SHA}/x.pdf` });
    expect(put).toHaveBeenCalledWith(`2026-10/${SHA}/x.pdf`, expect.any(ArrayBuffer), { httpMetadata: { contentType: 'application/pdf' } });
  });
  it('filename com / e .. é sanitizado', async () => {
    put.mockClear();
    await handle(req({ f: encodeURIComponent('../../a/b..c.pdf') }), env(), ok);
    const key = (put.mock.calls[0] as unknown as [string])[0];
    expect(key.startsWith(`2026-10/${SHA}/`)).toBe(true);
    expect(key.split('/')).toHaveLength(3);
    expect(key).not.toContain('..');
    expect(safeName('')).toBe('arquivo');
  });
  it('GET devolve attachment; chave com .. -> 400; ausente -> 404', async () => {
    const g = await handle(new Request(url(), { headers: { Authorization: 'Bearer t' } }), env(), ok);
    expect(g.status).toBe(200);
    expect(g.headers.get('Content-Disposition')).toMatch(/^attachment/);
    expect((await handle(new Request(`https://w.example/files/2026-10/..%2Fx`, { headers: { Authorization: 'Bearer t' } }), env(), ok)).status).toBe(400);
    expect((await handle(new Request(url('nao.pdf'), { headers: { Authorization: 'Bearer t' } }), env(), ok)).status).toBe(404);
  });
});
