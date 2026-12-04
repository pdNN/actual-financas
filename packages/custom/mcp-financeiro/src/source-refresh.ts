// Fonte do orçamento para o serviço remoto (spec 010, R-10 e R-12): sincroniza
// antes de ler quando o orçamento tem mais de N minutos, e deixa a abertura inicial
// (download do Actual) acontecer em segundo plano sem bloquear o OAuth.

import { OrcamentoCarregandoError } from './erros.ts';
import type { Escritor } from './escrita/escritor.ts';
import type { BudgetSource } from './source.ts';

export type FonteComSync = BudgetSource & {
  sync(): Promise<void>;
  /** Spec 012: runBankSync + sync do orçamento. */
  sincronizarBancos?(): Promise<void>;
  escritor?: Escritor;
  fases_ms?: { preparo: number; recebimento: number; total: number };
};

export type EsperarAberturaOpcoes = {
  /** Se a espera estourar e houver erro de tentativa anterior, propaga esse erro (012). */
  ultimoErro?: () => Error | undefined;
};

/** Espera `promessa` por no máximo `esperaMaxMs`; passado disso, último erro ou "carregando". */
export async function esperarAbertura<T>(
  promessa: Promise<T>,
  esperaMaxMs: number,
  opcoes: EsperarAberturaOpcoes = {},
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<never>((_, rejeitar) => {
    timer = setTimeout(() => {
      const anterior = opcoes.ultimoErro?.();
      rejeitar(anterior ?? new OrcamentoCarregandoError());
    }, esperaMaxMs);
  });
  try {
    return await Promise.race([promessa, limite]);
  } finally {
    clearTimeout(timer);
  }
}

export function envolverComRefresh(
  interna: FonteComSync,
  opcoes: {
    maxIdadeMs: number;
    agora: () => number;
    iniciadoEm: number;
    /** Telemetria: resultado de cada sincronização (a falha continua indo à leitura). */
    aoSincronizar?: (r: {
      ok: boolean;
      duracaoMs: number;
      erro?: Error;
    }) => void;
  },
): BudgetSource {
  let ultimaSync = opcoes.iniciadoEm;
  let emAndamento: Promise<void> | null = null;

  const garantirFresco = async (): Promise<void> => {
    if (opcoes.agora() - ultimaSync < opcoes.maxIdadeMs) {
      return;
    }
    if (!emAndamento) {
      const inicio = opcoes.agora();
      emAndamento = interna
        .sync()
        .then(
          () => {
            ultimaSync = opcoes.agora();
            opcoes.aoSincronizar?.({
              ok: true,
              duracaoMs: opcoes.agora() - inicio,
            });
          },
          (erro: unknown) => {
            opcoes.aoSincronizar?.({
              ok: false,
              duracaoMs: opcoes.agora() - inicio,
              ...(erro instanceof Error ? { erro } : {}),
            });
            throw erro;
          },
        )
        .finally(() => {
          emAndamento = null;
        });
    }
    await emAndamento;
  };

  return {
    async loadTransactions(range) {
      await garantirFresco();
      return interna.loadTransactions(range);
    },
    async listAccounts() {
      await garantirFresco();
      return interna.listAccounts();
    },
    async listCategories() {
      await garantirFresco();
      return interna.listCategories();
    },
    close: () => interna.close(),
    atualizadoEm: () => new Date(ultimaSync).toISOString(),
    sincronizacaoBancos: () => interna.sincronizacaoBancos?.() ?? null,
  };
}

/**
 * As leituras esperam a abertura terminar, por no máximo `esperaMaxMs`; passado
 * disso respondem o último erro (012) ou "carregando", e a abertura segue.
 */
export function fonteDeAberturaAssincrona(
  abertura: Promise<BudgetSource>,
  opcoes: { esperaMaxMs: number; ultimoErro?: () => Error | undefined },
): BudgetSource {
  let aberta: BudgetSource | null = null;
  abertura.then(
    fonte => {
      aberta = fonte;
    },
    () => undefined, // o erro volta às leituras pelo `esperar`; aqui só evitamos rejeição solta
  );

  const esperar = async (): Promise<BudgetSource> => {
    if (aberta) {
      return aberta;
    }
    return esperarAbertura(abertura, opcoes.esperaMaxMs, {
      ultimoErro: opcoes.ultimoErro,
    });
  };

  return {
    loadTransactions: async range => (await esperar()).loadTransactions(range),
    listAccounts: async () => (await esperar()).listAccounts(),
    listCategories: async () => (await esperar()).listCategories(),
    close: async () => {
      if (aberta) {
        await aberta.close();
      }
    },
    atualizadoEm: () => aberta?.atualizadoEm?.() ?? null,
    sincronizacaoBancos: () => aberta?.sincronizacaoBancos?.() ?? null,
  };
}
