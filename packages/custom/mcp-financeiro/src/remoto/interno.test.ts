import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import express from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { montarRotaInterno } from './interno';
import type { InternoDeps } from './interno';

describe('POST /interno/sincronizar', () => {
  let servidor: Server | undefined;
  afterEach(async () => {
    await new Promise<void>(ok =>
      servidor ? servidor.close(() => ok()) : ok(),
    );
    servidor = undefined;
  });

  async function subir(deps: InternoDeps) {
    const app = express();
    app.use((_req, res, next) => {
      res.set('Cache-Control', 'no-store');
      next();
    });
    montarRotaInterno(app, deps);
    servidor = await new Promise<Server>(ok => {
      const s = app.listen(0, '127.0.0.1', () => ok(s));
    });
    return `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
  }

  it('404 quando SINCRONIZADOR_EMAIL não está configurado', async () => {
    const url = await subir({
      sincronizadorEmail: undefined,
      verificarOidc: async () => ({ ok: true }),
      executar: async () => ({ resultado: 'ok', duracao_ms: 1 }),
    });
    const r = await fetch(`${url}/interno/sincronizar`, { method: 'POST' });
    expect(r.status).toBe(404);
  });

  it('401 sem token ou com token inválido; não executa', async () => {
    const executar = vi.fn(async () => ({
      resultado: 'ok' as const,
      duracao_ms: 1,
    }));
    const url = await subir({
      sincronizadorEmail: 'sa@exemplo.com',
      verificarOidc: async () => ({ ok: false }),
      executar,
    });
    expect(
      (await fetch(`${url}/interno/sincronizar`, { method: 'POST' })).status,
    ).toBe(401);
    expect(
      (
        await fetch(`${url}/interno/sincronizar`, {
          method: 'POST',
          headers: { Authorization: 'Bearer ruim' },
        })
      ).status,
    ).toBe(401);
    expect(executar).not.toHaveBeenCalled();
  });

  it('405 em método diferente de POST', async () => {
    const url = await subir({
      sincronizadorEmail: 'sa@exemplo.com',
      verificarOidc: async () => ({ ok: true }),
      executar: async () => ({ resultado: 'ok', duracao_ms: 1 }),
    });
    expect(
      (await fetch(`${url}/interno/sincronizar`, { method: 'GET' })).status,
    ).toBe(405);
  });

  it('200 com corpo só {resultado, duracao_ms} e Cache-Control no-store', async () => {
    const url = await subir({
      sincronizadorEmail: 'sa@exemplo.com',
      verificarOidc: async () => ({ ok: true }),
      executar: async () => ({ resultado: 'ok', duracao_ms: 41230 }),
    });
    const r = await fetch(`${url}/interno/sincronizar`, {
      method: 'POST',
      headers: { Authorization: 'Bearer bom' },
    });
    expect(r.status).toBe(200);
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(await r.json()).toEqual({ resultado: 'ok', duracao_ms: 41230 });
  });

  it('502 em erro; sem mensagem financeira no corpo', async () => {
    const url = await subir({
      sincronizadorEmail: 'sa@exemplo.com',
      verificarOidc: async () => ({ ok: true }),
      executar: async () => ({ resultado: 'erro', duracao_ms: 1234 }),
    });
    const r = await fetch(`${url}/interno/sincronizar`, {
      method: 'POST',
      headers: { Authorization: 'Bearer bom' },
    });
    expect(r.status).toBe(502);
    const corpo = await r.json();
    expect(corpo).toEqual({ resultado: 'erro', duracao_ms: 1234 });
    expect(JSON.stringify(corpo)).not.toMatch(/pluggy|nubank|conta|valor/i);
  });

  it('aceita X-Serverless-Authorization se Authorization ausente (spike S-3)', async () => {
    const verificarOidc = vi.fn(async () => ({ ok: true as const }));
    const url = await subir({
      sincronizadorEmail: 'sa@exemplo.com',
      verificarOidc,
      executar: async () => ({ resultado: 'dispensada' as const }),
    });
    const r = await fetch(`${url}/interno/sincronizar`, {
      method: 'POST',
      headers: { 'X-Serverless-Authorization': 'Bearer token-alt' },
    });
    expect(r.status).toBe(200);
    expect(verificarOidc).toHaveBeenCalledWith('token-alt');
    expect(await r.json()).toEqual({ resultado: 'dispensada' });
  });
});
