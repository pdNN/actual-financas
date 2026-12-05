// Sincronização agendada com os bancos (spec 012): trava, intervalo mínimo,
// interruptor, estado e auditoria. A requisição do Scheduler fica aberta até
// terminar — é o que mantém a CPU no Cloud Run.

import { diagnosticoErro } from '../erros.ts';

import type { SincronizacaoBancos } from './acessos.ts';
import type { Auditoria } from './auditoria.ts';
import type { GerenciadorEstado } from './estado-store.ts';

export type ResultadoSync =
  | { resultado: 'ok'; duracao_ms: number }
  | { resultado: 'erro'; duracao_ms: number }
  | { resultado: 'em_andamento' }
  | { resultado: 'dispensada' }
  | { resultado: 'desligada' };

export type Sincronizador = {
  executar(): Promise<ResultadoSync>;
};

export type SincronizadorOpcoes = {
  ativa: boolean;
  intervaloMin: number;
  gerenciador: GerenciadorEstado;
  auditoria: Auditoria;
  esperarAbertura: () => Promise<void>;
  sincronizarBancos: () => Promise<void>;
  agora?: () => number;
};

function auditoriaResultado(
  r: ResultadoSync,
): 'ok' | 'erro' | 'desligado' | 'limitado' {
  switch (r.resultado) {
    case 'ok':
      return 'ok';
    case 'erro':
      return 'erro';
    case 'desligada':
      return 'desligado';
    case 'em_andamento':
    case 'dispensada':
      return 'limitado';
    default:
      return 'limitado';
  }
}

export function criarSincronizador(opcoes: SincronizadorOpcoes): Sincronizador {
  const agora = opcoes.agora ?? (() => Date.now());
  let emAndamento: Promise<ResultadoSync> | null = null;

  async function gravarEstado(
    sync: SincronizacaoBancos,
  ): Promise<'ok' | 'conflito'> {
    try {
      await opcoes.gerenciador.atualizar(estado => ({
        ...estado,
        sincronizacaoBancos: sync,
      }));
      return 'ok';
    } catch (erro) {
      opcoes.auditoria.registrar({
        evento: 'estado_conflito',
        resultado: 'erro',
        erro: diagnosticoErro(erro),
      });
      return 'conflito';
    }
  }

  async function rodar(): Promise<ResultadoSync> {
    if (!opcoes.ativa) {
      const r: ResultadoSync = { resultado: 'desligada' };
      opcoes.auditoria.registrar({
        evento: 'sync_bancos',
        resultado: auditoriaResultado(r),
        origem: 'agendada',
      });
      return r;
    }

    const estado = await opcoes.gerenciador.ler();
    const anterior = estado.sincronizacaoBancos;
    if (anterior) {
      const desde = agora() - Date.parse(anterior.ultimaTentativaEm);
      if (desde < opcoes.intervaloMin * 60_000) {
        const r: ResultadoSync = { resultado: 'dispensada' };
        opcoes.auditoria.registrar({
          evento: 'sync_bancos',
          resultado: auditoriaResultado(r),
          origem: 'agendada',
        });
        return r;
      }
    }

    const inicio = agora();
    try {
      await opcoes.esperarAbertura();
      await opcoes.sincronizarBancos();
      const duracao_ms = Math.max(0, agora() - inicio);
      const iso = new Date(agora()).toISOString();
      await gravarEstado({
        ultimaTentativaEm: iso,
        resultado: 'ok',
        ultimoSucessoEm: iso,
        origem: 'agendada',
        duracaoMs: duracao_ms,
      });
      const r: ResultadoSync = { resultado: 'ok', duracao_ms };
      opcoes.auditoria.registrar({
        evento: 'sync_bancos',
        resultado: 'ok',
        origem: 'agendada',
        duracao_ms,
      });
      return r;
    } catch (erro) {
      const duracao_ms = Math.max(0, agora() - inicio);
      const iso = new Date(agora()).toISOString();
      await gravarEstado({
        ultimaTentativaEm: iso,
        resultado: 'erro',
        ultimoSucessoEm: anterior?.ultimoSucessoEm ?? null,
        origem: 'agendada',
        duracaoMs: duracao_ms,
      });
      const r: ResultadoSync = { resultado: 'erro', duracao_ms };
      opcoes.auditoria.registrar({
        evento: 'sync_bancos',
        resultado: 'erro',
        origem: 'agendada',
        duracao_ms,
        erro: diagnosticoErro(erro),
      });
      return r;
    }
  }

  return {
    async executar() {
      if (emAndamento) {
        const r: ResultadoSync = { resultado: 'em_andamento' };
        opcoes.auditoria.registrar({
          evento: 'sync_bancos',
          resultado: auditoriaResultado(r),
          origem: 'agendada',
        });
        return r;
      }
      emAndamento = rodar().finally(() => {
        emAndamento = null;
      });
      return emAndamento;
    },
  };
}
