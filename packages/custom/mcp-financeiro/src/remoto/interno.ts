// Rota interna POST /interno/sincronizar (spec 012).
// Autenticação: OIDC do agendador. Sem WWW-Authenticate. Sem dado financeiro.

import type { Express, Request, Response } from 'express';

import type { ResultadoSync } from './sincronizador.ts';

export type InternoDeps = {
  sincronizadorEmail: string | undefined;
  verificarOidc: (token: string) => Promise<{ ok: true } | { ok: false }>;
  executar: () => Promise<ResultadoSync>;
};

function bearerDe(req: Request): string | undefined {
  const authorization = req.header('authorization');
  if (authorization?.toLowerCase().startsWith('bearer ')) {
    const t = authorization.slice(7).trim();
    if (t !== '') return t;
  }
  // Spike S-3: Cloud Run pode consumir Authorization; Scheduler pode mandar
  // o token em X-Serverless-Authorization.
  const alt = req.header('x-serverless-authorization');
  if (alt?.toLowerCase().startsWith('bearer ')) {
    const t = alt.slice(7).trim();
    if (t !== '') return t;
  }
  return undefined;
}

function responder(res: Response, r: ResultadoSync): void {
  res.set('Cache-Control', 'no-store');
  if (r.resultado === 'erro') {
    res.status(502).json({
      resultado: 'erro',
      duracao_ms: r.duracao_ms,
    });
    return;
  }
  if (r.resultado === 'ok') {
    res.status(200).json({
      resultado: 'ok',
      duracao_ms: r.duracao_ms,
    });
    return;
  }
  res.status(200).json({ resultado: r.resultado });
}

export function montarRotaInterno(app: Express, deps: InternoDeps): void {
  app.all('/interno/sincronizar', async (req, res) => {
    if (req.method !== 'POST') {
      res.status(405).end();
      return;
    }
    if (!deps.sincronizadorEmail) {
      res.status(404).type('application/json').send('{"error":"not_found"}');
      return;
    }
    const token = bearerDe(req);
    if (!token) {
      res.status(401).json({ error: 'unauthorized' });
      return;
    }
    const auth = await deps.verificarOidc(token);
    if (!auth.ok) {
      res.status(401).json({ error: 'unauthorized' });
      return;
    }
    const resultado = await deps.executar();
    responder(res, resultado);
  });
}
