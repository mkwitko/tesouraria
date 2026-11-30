import { createRemoteJWKSet, jwtVerify } from 'jose';

export class AuthError extends Error {
  constructor(public status: 401 | 403, message: string) { super(message); }
}

const JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));

export async function verifyFirebaseToken(token: string, projectId: string, allow: string[]): Promise<{ email: string }> {
  let p;
  try {
    ({ payload: p } = await jwtVerify(token, JWKS, { issuer: `https://securetoken.google.com/${projectId}`, audience: projectId, algorithms: ['RS256'] }));
  } catch {
    throw new AuthError(401, 'token inválido');
  }
  const email = typeof p.email === 'string' ? p.email.toLowerCase() : '';
  if (p.email_verified !== true || !allow.map(a => a.trim().toLowerCase()).includes(email)) throw new AuthError(403, 'acesso negado');
  return { email };
}
