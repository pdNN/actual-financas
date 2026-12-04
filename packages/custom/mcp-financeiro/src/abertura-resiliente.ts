// Abertura do orçamento com retentativas (spec 012, R-2).
// A promessa só resolve no sucesso — nunca rejeita. Quem espera além do limite
// lê `ultimoErro()` (ou trata "carregando" se ainda não houve falha).

const ESPERAS_MS = [5_000, 10_000, 20_000, 40_000, 60_000] as const;
const TETO_ESPERA_MS = 60_000;

export type AbrirComRetentativasOpcoes<T> = {
  abrir: () => Promise<T>;
  /** Chamado no início de cada tentativa (1 = primeira). */
  aoTentar?: (tentativa: number) => void;
  /** Espera entre tentativas; padrão 5/10/20/40/60… s. */
  esperasMs?: readonly number[];
  dormir?: (ms: number) => Promise<void>;
};

export type AberturaResiliente<T> = Promise<T> & {
  ultimoErro: () => Error | undefined;
};

function dormirPadrao(ms: number): Promise<void> {
  return new Promise(resolve => {
    setTimeout(resolve, ms);
  });
}

function esperaPara(
  tentativaFalhou: number,
  esperas: readonly number[],
): number {
  if (tentativaFalhou <= esperas.length) {
    return esperas[tentativaFalhou - 1] ?? TETO_ESPERA_MS;
  }
  return esperas[esperas.length - 1] ?? TETO_ESPERA_MS;
}

/**
 * Laço infinito de tentativas com espera crescente. A Promise resultante
 * resolve só no sucesso; `ultimoErro()` expõe a última falha (se houver).
 */
export function abrirComRetentativas<T>(
  opcoes: AbrirComRetentativasOpcoes<T>,
): AberturaResiliente<T> {
  const esperas = opcoes.esperasMs ?? ESPERAS_MS;
  const dormir = opcoes.dormir ?? dormirPadrao;
  let ultimo: Error | undefined;

  const trabalho = (async (): Promise<T> => {
    let tentativa = 0;
    for (;;) {
      tentativa += 1;
      opcoes.aoTentar?.(tentativa);
      try {
        return await opcoes.abrir();
      } catch (erro) {
        ultimo =
          erro instanceof Error ? erro : new Error(String(erro ?? 'erro'));
        const espera = esperaPara(tentativa, esperas);
        await dormir(espera);
      }
    }
  })();

  const resultado = trabalho as AberturaResiliente<T>;
  resultado.ultimoErro = () => ultimo;
  return resultado;
}
