// Montagem do serviço remoto a partir do ambiente (spec 010): é o que
// bin/servidor-remoto.mjs usa. Aceita tudo que toca o mundo de fora (Actual,
// arquivo de pessoas, token do GCS, saída de log) por injeção, para teste.

import type { Express } from 'express';
import express from 'express';

import { abrirComRetentativas } from '../abertura-resiliente.ts';
import { diagnosticoErro } from '../erros.ts';
import { criarInterruptorDoEstado } from '../escrita/interruptor.ts';
import { createFinancasServer } from '../server.ts';
import {
  envolverComRefresh,
  esperarAbertura,
  fonteDeAberturaAssincrona,
} from '../source-refresh.ts';
import type { FonteComSync } from '../source-refresh.ts';

import { criarApp } from './app.ts';
import { criarAuditoria } from './auditoria.ts';
import { criarAutorizadas } from './autorizadas.ts';
import { loadConfig } from './config.ts';
import type { Config } from './config.ts';
import { criarEstadoGcs } from './estado-gcs.ts';
import {
  criarEstadoEmMemoria,
  criarGerenciadorEstado,
} from './estado-store.ts';
import type { EstadoStore } from './estado-store.ts';
import { criarVerificadorOidcAgendador } from './oidc-agendador.ts';
import { criarSincronizador } from './sincronizador.ts';

const ESPERA_ABERTURA_MS = 40_000;
const TTL_CACHE_MS = 30_000;

export type MontagemServico = {
  env: Record<string, string | undefined>;
  /** Abre o orçamento do Actual (download) — roda em segundo plano. */
  abrirOrcamento: (actual: Config['actual']) => Promise<FonteComSync>;
  /** Conteúdo do arquivo de pessoas autorizadas (ou `undefined` se ausente). */
  lerPessoas: () => Promise<string | undefined>;
  obterTokenGcs: () => Promise<string>;
  /** Para teste: não fala com o GCS. */
  estadoEmMemoria?: boolean;
  escrever?: (linha: string) => void;
  /** Para teste: esperas entre retentativas de abertura (012). */
  esperasAberturaMs?: readonly number[];
  /** Para teste: teto de espera nas leituras enquanto a abertura roda. */
  esperaAberturaMs?: number;
};

export type ServicoRemoto = {
  app: Express;
  configValida: boolean;
};

export function montarServicoRemoto(m: MontagemServico): ServicoRemoto {
  const auditoria = criarAuditoria({ escrever: m.escrever });
  const resultado = loadConfig(m.env);

  if (!resultado.ok) {
    // Falha fechada: sobe só com /saude e /pronto (o Cloud Run precisa de um
    // processo vivo para mostrar o erro) e recusa todo o resto. Registra só o
    // NOME da variável.
    for (const variavel of resultado.falhas) {
      auditoria.registrar({
        evento: 'configuracao_invalida',
        resultado: 'erro',
        variavel,
      });
    }
    const app = express();
    app.disable('x-powered-by');
    app.get('/saude', (_req, res) => {
      res.json({ ok: true });
    });
    // Config inválida: /pronto 200 imediato (012 T006) para a sonda não travar.
    app.get('/pronto', (_req, res) => {
      res.status(200).json({ ok: true });
    });
    app.use((_req, res) => {
      res.status(503).json({ error: 'service_unavailable' });
    });
    return { app, configValida: false };
  }

  const { config } = resultado;
  const agora = () => Date.now();
  // Uptime no início desta montagem ≈ "subida" (012).
  const subidaMs = Math.round(process.uptime() * 1000);

  const store: EstadoStore = m.estadoEmMemoria
    ? criarEstadoEmMemoria()
    : criarEstadoGcs({
        bucket: config.bucketEstado,
        obterToken: m.obterTokenGcs,
      });
  const gerenciador = criarGerenciadorEstado(store, {
    ttlMs: TTL_CACHE_MS,
    agora,
  });
  const autorizadas = criarAutorizadas({
    ler: m.lerPessoas,
    ttlMs: TTL_CACHE_MS,
    agora,
  });

  // O download do orçamento acontece em segundo plano com retentativas (012):
  // descoberta, registro e token respondem na hora, mesmo na partida a frio.
  const iniciadoEm = agora();
  let tentativaAtual = 0;
  const esperaLeituraMs = m.esperaAberturaMs ?? ESPERA_ABERTURA_MS;
  const abertura = abrirComRetentativas({
    abrir: async () => {
      const tentativaInicio = agora();
      const n = tentativaAtual;
      try {
        const aberta = await m.abrirOrcamento(config.actual);
        auditoria.registrar({
          evento: 'orcamento_aberto',
          resultado: 'ok',
          duracao_ms: agora() - tentativaInicio,
          tentativa: n,
          fases_ms: {
            subida: subidaMs,
            preparo: aberta.fases_ms?.preparo ?? 0,
            recebimento: aberta.fases_ms?.recebimento ?? 0,
            total:
              subidaMs +
              (aberta.fases_ms?.preparo ?? 0) +
              (aberta.fases_ms?.recebimento ?? 0),
          },
        });
        return aberta;
      } catch (erro) {
        auditoria.registrar({
          evento: 'orcamento_aberto',
          resultado: 'erro',
          duracao_ms: agora() - tentativaInicio,
          tentativa: n,
          erro: diagnosticoErro(erro),
        });
        throw erro;
      }
    },
    aoTentar: n => {
      tentativaAtual = n;
    },
    ...(m.esperasAberturaMs ? { esperasMs: m.esperasAberturaMs } : {}),
  });

  // Cache local do estado de sync de bancos (012): evita I/O a cada consulta.
  // O gerenciador já tem TTL 30 s; aqui só projetamos o campo.
  const infoSyncBancos = () => {
    // Leitura síncrona do cache do gerenciador via ler() — mas ler é async.
    // Mantemos um espelho atualizado em background / após sync.
    return espelhoSyncBancos;
  };
  let espelhoSyncBancos: {
    ultimoSucessoEm: string | null;
    resultadoUltima: 'ok' | 'erro' | null;
  } | null = null;
  const refrescarEspelho = async () => {
    try {
      const estado = await gerenciador.ler();
      const s = estado.sincronizacaoBancos;
      espelhoSyncBancos = s
        ? {
            ultimoSucessoEm: s.ultimoSucessoEm,
            resultadoUltima: s.resultado,
          }
        : { ultimoSucessoEm: null, resultadoUltima: null };
    } catch {
      espelhoSyncBancos = null;
    }
  };
  void refrescarEspelho();

  const fonte = fonteDeAberturaAssincrona(
    abertura.then(aberta => {
      const comRefresh = envolverComRefresh(
        {
          ...aberta,
          sincronizacaoBancos: infoSyncBancos,
        },
        {
          maxIdadeMs: config.syncMaxIdadeMin * 60_000,
          agora,
          iniciadoEm,
          aoSincronizar: r =>
            auditoria.registrar({
              evento: 'orcamento_sync',
              resultado: r.ok ? 'ok' : 'erro',
              duracao_ms: r.duracaoMs,
              ...(r.erro ? { erro: diagnosticoErro(r.erro) } : {}),
            }),
        },
      );
      return comRefresh;
    }),
    {
      esperaMaxMs: esperaLeituraMs,
      ultimoErro: () => abertura.ultimoErro(),
    },
  );
  const interruptor = criarInterruptorDoEstado(gerenciador);

  const sincronizador = criarSincronizador({
    ativa: config.syncBancosAtiva,
    intervaloMin: config.syncBancosIntervaloMin,
    gerenciador,
    auditoria,
    esperarAbertura: async () => {
      await esperarAbertura(abertura, esperaLeituraMs, {
        ultimoErro: () => abertura.ultimoErro(),
      });
    },
    sincronizarBancos: async () => {
      const aberta = await esperarAbertura(abertura, esperaLeituraMs, {
        ultimoErro: () => abertura.ultimoErro(),
      });
      if (!aberta.sincronizarBancos) {
        throw new Error('sincronizarBancos indisponível');
      }
      await aberta.sincronizarBancos();
    },
    agora,
  });
  const executarSync = async () => {
    const r = await sincronizador.executar();
    await refrescarEspelho();
    return r;
  };

  const verificadorOidc = config.sincronizadorEmail
    ? criarVerificadorOidcAgendador({
        audiencia: config.publicUrl.origin,
        emailEsperado: config.sincronizadorEmail,
        agora,
      })
    : null;

  const app = criarApp({
    config,
    gerenciador,
    autorizadas,
    auditoria,
    abertura,
    interno: {
      sincronizadorEmail: config.sincronizadorEmail,
      verificarOidc: token =>
        verificadorOidc
          ? verificadorOidc.verificar(token)
          : Promise.resolve({ ok: false as const }),
      executar: () => executarSync(),
    },
    fabricaMcp: contexto =>
      createFinancasServer(fonte, {
        ambiente: 'remoto',
        alertaAtualidadeHoras: config.syncBancosAlertaHoras,
        aoFalhar: erro =>
          auditoria.registrar({
            evento: 'falha_ferramenta',
            resultado: 'erro',
            ...(contexto.rotulo ? { rotulo: contexto.rotulo } : {}),
            erro: diagnosticoErro(erro),
          }),
        escrita: {
          escritor: async () => {
            const aberta = await esperarAbertura(abertura, esperaLeituraMs, {
              ultimoErro: () => abertura.ultimoErro(),
            });
            if (!aberta.escritor) {
              throw new Error('escritor indisponível');
            }
            return aberta.escritor;
          },
          interruptor,
          auditoria,
          ...(contexto.rotulo ? { rotulo: contexto.rotulo } : {}),
        },
      }),
  });
  return { app, configValida: true };
}
