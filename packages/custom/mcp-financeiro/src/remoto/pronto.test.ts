import { describe, expect, it, vi } from 'vitest';

import { aguardarPronto } from './pronto';

describe('aguardarPronto', () => {
  it('espera a abertura assentar e devolve 200 em sucesso', async () => {
    let resolve!: (v: string) => void;
    const abertura = new Promise<string>(r => {
      resolve = r;
    });
    const pendente = aguardarPronto({ abertura });
    resolve('ok');
    await expect(pendente).resolves.toEqual({ status: 200 });
  });

  it('devolve 200 também quando a abertura falha', async () => {
    const abertura = Promise.reject(new Error('actual fora'));
    // evita rejeição solta no Node
    abertura.catch(() => undefined);
    await expect(aguardarPronto({ abertura })).resolves.toEqual({
      status: 200,
    });
  });

  it('respeita o teto de 15 s sem esperar a abertura terminar', async () => {
    vi.useFakeTimers();
    try {
      const abertura = new Promise(() => undefined);
      const pendente = aguardarPronto({ abertura, tetoMs: 15_000 });
      await vi.advanceTimersByTimeAsync(15_000);
      await expect(pendente).resolves.toEqual({ status: 200 });
    } finally {
      vi.useRealTimers();
    }
  });

  it('com configuração inválida responde 200 na hora (abertura já assentada)', async () => {
    await expect(
      aguardarPronto({ abertura: Promise.resolve(null) }),
    ).resolves.toEqual({ status: 200 });
  });
});
