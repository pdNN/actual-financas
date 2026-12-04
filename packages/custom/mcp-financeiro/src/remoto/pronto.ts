// Sonda de inicialização (spec 012, R-1): segura a instância com CPU até a
// abertura do orçamento assentar (ok ou erro), com teto de 15 s.

export type ProntoResultado = { status: 200 };

export type ProntoOpcoes = {
  /** Resolve ou rejeita quando a abertura terminou (sucesso ou falha). */
  abertura: Promise<unknown>;
  /** Teto em ms; padrão 15_000. */
  tetoMs?: number;
};

/**
 * Espera a abertura assentar ou o teto — o que vier primeiro — e sempre
 * devolve status 200 (a sonda do Cloud Run não deve falhar o deploy).
 */
export async function aguardarPronto(
  opcoes: ProntoOpcoes,
): Promise<ProntoResultado> {
  const tetoMs = opcoes.tetoMs ?? 15_000;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<void>(resolve => {
    timer = setTimeout(resolve, tetoMs);
  });
  try {
    await Promise.race([
      opcoes.abertura.then(
        () => undefined,
        () => undefined,
      ),
      limite,
    ]);
  } finally {
    clearTimeout(timer);
  }
  return { status: 200 };
}
