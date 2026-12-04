import { generateKeyPairSync, sign } from 'node:crypto';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { criarVerificadorOidcAgendador } from './oidc-agendador';

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
});
const jwk = publicKey.export({ format: 'jwk' });
const KID = 'test-kid-1';

function b64url(data: Buffer | string): string {
  const buf = typeof data === 'string' ? Buffer.from(data) : data;
  return buf.toString('base64url');
}

function jwt(claims: Record<string, unknown>, opts?: { kid?: string }): string {
  const header = b64url(
    JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: opts?.kid ?? KID }),
  );
  const payload = b64url(JSON.stringify(claims));
  const assinatura = sign(
    'RSA-SHA256',
    Buffer.from(`${header}.${payload}`),
    privateKey,
  );
  return `${header}.${payload}.${b64url(assinatura)}`;
}

const AUDIENCIA = 'https://financas-mcp.exemplo.run.app';
const EMAIL = 'mcp-scheduler@actual-financas.iam.gserviceaccount.com';
const AGORA = Math.floor(Date.parse('2026-12-04T15:00:00Z') / 1000);

function claimsOk(
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    iss: 'https://accounts.google.com',
    aud: AUDIENCIA,
    exp: AGORA + 3600,
    email: EMAIL,
    email_verified: true,
    ...extra,
  };
}

describe('criarVerificadorOidcAgendador', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  function montar(fetchImpl?: typeof fetch) {
    const logs: string[] = [];
    const v = criarVerificadorOidcAgendador({
      audiencia: AUDIENCIA,
      emailEsperado: EMAIL,
      agora: () => AGORA * 1000,
      fetchImpl:
        fetchImpl ??
        (async () =>
          new Response(JSON.stringify({ keys: [{ ...jwk, kid: KID }] }), {
            status: 200,
            headers: { 'cache-control': 'public, max-age=3600' },
          })),
      registrar: linha => logs.push(linha),
    });
    return { verificar: (token: string) => v.verificar(token), logs };
  }

  it('aceita token válido RS256', async () => {
    const { verificar } = montar();
    await expect(verificar(jwt(claimsOk()))).resolves.toEqual({ ok: true });
  });

  it('recusa assinatura trocada', async () => {
    const { verificar } = montar();
    const bom = jwt(claimsOk());
    const [h, p] = bom.split('.');
    const ruim = `${h}.${p}.${b64url(Buffer.alloc(256, 7))}`;
    await expect(verificar(ruim)).resolves.toEqual({ ok: false });
  });

  it('recusa aud, iss, email, email_verified, exp e kid desconhecido', async () => {
    const { verificar } = montar();
    await expect(
      verificar(jwt(claimsOk({ aud: 'https://outra' }))),
    ).resolves.toEqual({ ok: false });
    await expect(
      verificar(jwt(claimsOk({ iss: 'https://evil.example' }))),
    ).resolves.toEqual({ ok: false });
    await expect(
      verificar(jwt(claimsOk({ email: 'outro@exemplo.com' }))),
    ).resolves.toEqual({ ok: false });
    await expect(
      verificar(jwt(claimsOk({ email_verified: false }))),
    ).resolves.toEqual({ ok: false });
    await expect(
      verificar(jwt(claimsOk({ exp: AGORA - 120 }))),
    ).resolves.toEqual({ ok: false });
    await expect(
      verificar(jwt(claimsOk(), { kid: 'kid-inexistente' })),
    ).resolves.toEqual({ ok: false });
  });

  it('reaproveita o cache das chaves (max-age)', async () => {
    let fetches = 0;
    const fetchImpl: typeof fetch = async () => {
      fetches += 1;
      return new Response(JSON.stringify({ keys: [{ ...jwk, kid: KID }] }), {
        status: 200,
        headers: { 'cache-control': 'public, max-age=3600' },
      });
    };
    const { verificar } = montar(fetchImpl);
    await verificar(jwt(claimsOk()));
    await verificar(jwt(claimsOk()));
    expect(fetches).toBe(1);
  });

  it('nunca registra o token', async () => {
    const { verificar, logs } = montar();
    const token = jwt(claimsOk());
    await verificar(token);
    await verificar('nao.e.jwt');
    expect(logs.join('\n')).not.toContain(token);
    expect(logs.join('\n')).not.toContain('eyJ');
  });
});
