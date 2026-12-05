import { describe, expect, it, vi } from 'vitest';

import type { SincronizacaoBancos } from './acessos';
import { estadoVazio } from './acessos';
import { criarAuditoria } from './auditoria';
import { criarEstadoEmMemoria, criarGerenciadorEstado } from './estado-store';
import { criarSincronizador } from './sincronizador';

describe('criarSincronizador', () => {
  function montar(
    extra: {
      ativa?: boolean;
      intervaloMin?: number;
      sincronizarBancos?: () => Promise<void>;
      esperarAbertura?: () => Promise<void>;
      estadoInicial?: ReturnType<typeof estadoVazio> & {
        sincronizacaoBancos?: SincronizacaoBancos;
      };
      falhaGravacao?: boolean;
    } = {},
  ) {
    const linhas: string[] = [];
    const store = criarEstadoEmMemoria(extra.estadoInicial ?? estadoVazio());
    let agora = Date.parse('2026-12-04T15:00:00Z');
    const gerenciador = criarGerenciadorEstado(store, {
      ttlMs: 0,
      agora: () => agora,
    });
    if (extra.falhaGravacao) {
      const gravar = store.gravar.bind(store);
      store.gravar = async () => {
        throw new Error('gcs fora');
      };
      void gravar;
    }
    const syncBancos = vi.fn(
      extra.sincronizarBancos ?? (async () => undefined),
    );
    const sync = criarSincronizador({
      ativa: extra.ativa ?? true,
      intervaloMin: extra.intervaloMin ?? 120,
      gerenciador,
      auditoria: criarAuditoria({
        escrever: l => linhas.push(l),
        agora: () => new Date(agora),
      }),
      esperarAbertura: extra.esperarAbertura ?? (async () => undefined),
      sincronizarBancos: syncBancos,
      agora: () => agora,
    });
    return {
      sync,
      syncBancos,
      linhas,
      gerenciador,
      avancar: (ms: number) => {
        agora += ms;
      },
    };
  }

  it('desligada ⇒ resultado desligada sem chamar bancos', async () => {
    const { sync, syncBancos } = montar({ ativa: false });
    await expect(sync.executar()).resolves.toEqual({
      resultado: 'desligada',
    });
    expect(syncBancos).not.toHaveBeenCalled();
  });

  it('trava: segunda chamada simultânea ⇒ em_andamento', async () => {
    let liberar!: () => void;
    let sinalizar!: () => void;
    const entrou = new Promise<void>(ok => {
      sinalizar = ok;
    });
    const { sync, syncBancos } = montar({
      sincronizarBancos: () =>
        new Promise<void>(ok => {
          liberar = ok;
          sinalizar();
        }),
    });
    const a = sync.executar();
    await entrou;
    const b = await sync.executar();
    expect(b).toEqual({ resultado: 'em_andamento' });
    liberar();
    await expect(a).resolves.toMatchObject({ resultado: 'ok' });
    expect(syncBancos).toHaveBeenCalledOnce();
  });

  it('intervalo mínimo ⇒ dispensada', async () => {
    const estado = estadoVazio();
    estado.sincronizacaoBancos = {
      ultimaTentativaEm: '2026-12-04T14:50:00.000Z',
      resultado: 'ok',
      ultimoSucessoEm: '2026-12-04T14:50:00.000Z',
      origem: 'agendada',
      duracaoMs: 1000,
    };
    const { sync, syncBancos } = montar({
      estadoInicial: estado,
      intervaloMin: 120,
    });
    // agora = 15:00; última = 14:50 → 10 min < 120
    await expect(sync.executar()).resolves.toEqual({
      resultado: 'dispensada',
    });
    expect(syncBancos).not.toHaveBeenCalled();
  });

  it('sucesso grava estado e audita sync_bancos', async () => {
    const { sync, gerenciador, linhas } = montar({ intervaloMin: 1 });
    const r = await sync.executar();
    expect(r).toMatchObject({ resultado: 'ok' });
    if (r.resultado !== 'ok') return;
    expect(r.duracao_ms).toBeGreaterThanOrEqual(0);
    const estado = await gerenciador.ler();
    expect(estado.sincronizacaoBancos?.resultado).toBe('ok');
    expect(estado.sincronizacaoBancos?.origem).toBe('agendada');
    expect(estado.sincronizacaoBancos?.ultimoSucessoEm).toBeTruthy();
    expect(linhas.some(l => l.includes('"evento":"sync_bancos"'))).toBe(true);
  });

  it('falha preserva ultimoSucessoEm e audita erro', async () => {
    const estado = estadoVazio();
    estado.sincronizacaoBancos = {
      ultimaTentativaEm: '2026-12-01T12:00:00.000Z',
      resultado: 'ok',
      ultimoSucessoEm: '2026-12-01T12:00:00.000Z',
      origem: 'agendada',
      duracaoMs: 50,
    };
    const { sync, gerenciador, linhas, avancar } = montar({
      estadoInicial: estado,
      intervaloMin: 1,
      sincronizarBancos: async () => {
        throw new Error('pluggy fora');
      },
    });
    avancar(3 * 60 * 60_000);
    const r = await sync.executar();
    expect(r).toMatchObject({ resultado: 'erro' });
    const depois = await gerenciador.ler();
    expect(depois.sincronizacaoBancos?.resultado).toBe('erro');
    expect(depois.sincronizacaoBancos?.ultimoSucessoEm).toBe(
      '2026-12-01T12:00:00.000Z',
    );
    expect(linhas.join('\n')).toContain('"resultado":"erro"');
  });

  it('espera a abertura antes de sincronizar', async () => {
    const ordem: string[] = [];
    const { sync } = montar({
      intervaloMin: 1,
      esperarAbertura: async () => {
        ordem.push('abrir');
      },
      sincronizarBancos: async () => {
        ordem.push('sync');
      },
    });
    await sync.executar();
    expect(ordem).toEqual(['abrir', 'sync']);
  });

  it('falha de gravação do estado não derruba o resultado ok', async () => {
    const { sync } = montar({
      intervaloMin: 1,
      falhaGravacao: true,
    });
    await expect(sync.executar()).resolves.toMatchObject({ resultado: 'ok' });
  });
});
