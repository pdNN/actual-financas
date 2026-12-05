import { generateKeyPairSync, sign } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { montarServicoRemoto } from './servico';
import { configDeTeste, fonteFalsa } from './testes-util';

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
});
const jwk = publicKey.export({ format: 'jwk' });
const KID = 'e2e-kid';
const EMAIL = 'mcp-scheduler@actual-financas.iam.gserviceaccount.com';

function b64url(data: Buffer | string): string {
  return (typeof data === 'string' ? Buffer.from(data) : data).toString(
    'base64url',
  );
}

function jwtOidc(aud: string): string {
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: KID }));
  const payload = b64url(
    JSON.stringify({
      iss: 'https://accounts.google.com',
      aud,
      exp: Math.floor(Date.now() / 1000) + 3600,
      email: EMAIL,
      email_verified: true,
    }),
  );
  const assinatura = sign(
    'RSA-SHA256',
    Buffer.from(`${header}.${payload}`),
    privateKey,
  );
  return `${header}.${payload}.${b64url(assinatura)}`;
}

describe('sincronizacao e2e (012)', () => {
  let servidor: Server | undefined;
  afterEach(async () => {
    await new Promise<void>(ok =>
      servidor ? servidor.close(() => ok()) : ok(),
    );
    servidor = undefined;
    vi.unstubAllGlobals();
  });

  it('agendador → sincroniza; durante sync responde; 2ª chamada ⇒ 1 execução', async () => {
    const c = configDeTeste({
      SINCRONIZADOR_EMAIL: EMAIL,
      SYNC_BANCOS_INTERVALO_MIN: '1',
    });
    let syncs = 0;
    let liberarSync!: () => void;
    let sincronizando = false;

    const fetchReal = globalThis.fetch;
    vi.stubGlobal(
      'fetch',
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes('googleapis.com/oauth2/v3/certs')) {
          return new Response(
            JSON.stringify({ keys: [{ ...jwk, kid: KID }] }),
            {
              status: 200,
              headers: { 'cache-control': 'max-age=3600' },
            },
          );
        }
        return fetchReal(input, init);
      },
    );

    const montado = montarServicoRemoto({
      env: {
        URL_PUBLICA: c.publicUrl.href,
        ACTUAL_SERVER_URL: c.actual.serverUrl,
        ACTUAL_SESSION_TOKEN: c.actual.sessionToken,
        ACTUAL_BUDGET_SYNC_ID: c.actual.syncId,
        GOOGLE_CLIENT_ID: c.google.clientId,
        GOOGLE_CLIENT_SECRET: c.google.clientSecret,
        SEGREDO_MESTRE: c.segredoMestre.toString('base64'),
        BUCKET_ESTADO: c.bucketEstado,
        SINCRONIZADOR_EMAIL: EMAIL,
        SYNC_BANCOS_INTERVALO_MIN: '1',
      },
      abrirOrcamento: async () => ({
        ...fonteFalsa(),
        sync: async () => undefined,
        sincronizarBancos: async () => {
          syncs += 1;
          sincronizando = true;
          await new Promise<void>(ok => {
            liberarSync = ok;
          });
          sincronizando = false;
        },
      }),
      lerPessoas: async () => JSON.stringify({ pedro: 'pedro@exemplo.com' }),
      obterTokenGcs: async () => 'token',
      estadoEmMemoria: true,
      escrever: () => undefined,
      esperasAberturaMs: [1],
    });

    servidor = await new Promise<Server>(ok => {
      const s = montado.app.listen(0, '127.0.0.1', () => ok(s));
    });
    const url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
    const token = jwtOidc(c.publicUrl.origin);

    const primeira = fetch(`${url}/interno/sincronizar`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    for (let i = 0; i < 50 && !sincronizando; i++) {
      await new Promise(r => setTimeout(r, 5));
    }
    expect(sincronizando).toBe(true);

    const segunda = await fetch(`${url}/interno/sincronizar`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(segunda.status).toBe(200);
    expect(await segunda.json()).toEqual({ resultado: 'em_andamento' });
    expect(syncs).toBe(1);

    expect((await fetch(`${url}/saude`)).status).toBe(200);
    expect((await fetch(`${url}/pronto`)).status).toBe(200);

    liberarSync();
    const r1 = await primeira;
    expect(r1.status).toBe(200);
    expect(await r1.json()).toMatchObject({ resultado: 'ok' });
  });
});
