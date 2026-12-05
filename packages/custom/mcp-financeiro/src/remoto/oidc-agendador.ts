// Verificação do ID token OIDC do Cloud Scheduler (spec 012, R-4).
// RS256 via node:crypto + JWK do Google; sem dependência nova.
// O token NUNCA é logado.

import { createPublicKey, createVerify, timingSafeEqual } from 'node:crypto';

const JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const ISS_ESPERADO = 'https://accounts.google.com';
/** Tolerância de relógio (contrato: 60 s). */
const SKEW_S = 60;

export type VerificadorOidcAgendador = {
  verificar(token: string): Promise<{ ok: true } | { ok: false }>;
};

export type OidcAgendadorOpcoes = {
  audiencia: string;
  emailEsperado: string;
  agora?: () => number;
  fetchImpl?: typeof fetch;
  /** Destino opcional de diagnóstico — NUNCA recebe o token. */
  registrar?: (linha: string) => void;
};

type Jwk = {
  kid?: string;
  kty?: string;
  n?: string;
  e?: string;
  alg?: string;
  use?: string;
};

type CacheJwks = {
  porKid: Map<string, Jwk>;
  expiraEm: number;
};

function emailsIguais(a: string, b: string): boolean {
  const x = Buffer.from(a.toLowerCase());
  const y = Buffer.from(b.toLowerCase());
  return x.length === y.length && timingSafeEqual(x, y);
}

function maxAgeDe(cacheControl: string | null): number {
  if (!cacheControl) return 3600;
  const m = /(?:^|,)\s*max-age=(\d+)/i.exec(cacheControl);
  if (!m) return 3600;
  return Number(m[1]);
}

function partesJwt(
  token: string,
): { header: string; payload: string; assinatura: string } | null {
  const partes = token.split('.');
  if (partes.length !== 3) return null;
  const [header, payload, assinatura] = partes;
  if (!header || !payload || !assinatura) return null;
  return { header, payload, assinatura };
}

function jsonB64(parte: string): unknown {
  try {
    return JSON.parse(Buffer.from(parte, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

export function criarVerificadorOidcAgendador(
  opcoes: OidcAgendadorOpcoes,
): VerificadorOidcAgendador {
  const agora = opcoes.agora ?? (() => Date.now());
  const fetchImpl = opcoes.fetchImpl ?? fetch;
  let cache: CacheJwks | null = null;

  async function carregarJwks(forcar = false): Promise<Map<string, Jwk>> {
    if (!forcar && cache && agora() < cache.expiraEm) {
      return cache.porKid;
    }
    const resp = await fetchImpl(JWKS_URL);
    if (!resp.ok) {
      opcoes.registrar?.('oidc-agendador: falha ao buscar JWKS');
      throw new Error('jwks');
    }
    const corpo = (await resp.json()) as { keys?: Jwk[] };
    const porKid = new Map<string, Jwk>();
    for (const chave of corpo.keys ?? []) {
      if (typeof chave.kid === 'string') porKid.set(chave.kid, chave);
    }
    const maxAge = maxAgeDe(resp.headers.get('cache-control'));
    cache = { porKid, expiraEm: agora() + maxAge * 1000 };
    return porKid;
  }

  async function chavePorKid(kid: string): Promise<Jwk | undefined> {
    let porKid = await carregarJwks();
    let chave = porKid.get(kid);
    if (!chave) {
      // kid novo: força refresh uma vez
      porKid = await carregarJwks(true);
      chave = porKid.get(kid);
    }
    return chave;
  }

  return {
    async verificar(token) {
      try {
        const partes = partesJwt(token);
        if (!partes) return { ok: false };

        const header = jsonB64(partes.header) as {
          alg?: string;
          kid?: string;
        } | null;
        if (
          !header ||
          header.alg !== 'RS256' ||
          typeof header.kid !== 'string' ||
          header.kid === ''
        ) {
          return { ok: false };
        }

        const claims = jsonB64(partes.payload) as Record<
          string,
          unknown
        > | null;
        if (!claims) return { ok: false };

        if (claims.iss !== ISS_ESPERADO) return { ok: false };
        if (claims.aud !== opcoes.audiencia) return { ok: false };
        if (claims.email_verified !== true) return { ok: false };
        if (
          typeof claims.email !== 'string' ||
          !emailsIguais(claims.email, opcoes.emailEsperado)
        ) {
          return { ok: false };
        }
        if (typeof claims.exp !== 'number') return { ok: false };
        const agoraS = Math.floor(agora() / 1000);
        if (claims.exp + SKEW_S < agoraS) return { ok: false };

        const jwk = await chavePorKid(header.kid);
        if (!jwk || jwk.kty !== 'RSA' || !jwk.n || !jwk.e) return { ok: false };

        const chave = createPublicKey({ key: jwk, format: 'jwk' });
        const verificador = createVerify('RSA-SHA256');
        verificador.update(`${partes.header}.${partes.payload}`);
        verificador.end();
        const ok = verificador.verify(
          chave,
          Buffer.from(partes.assinatura, 'base64url'),
        );
        return ok ? { ok: true } : { ok: false };
      } catch {
        opcoes.registrar?.('oidc-agendador: verificação falhou');
        return { ok: false };
      }
    },
  };
}
