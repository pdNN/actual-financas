import { afterEach, describe, expect, it, vi } from 'vitest';

import { abrirComRetentativas } from './abertura-resiliente';

describe('abrirComRetentativas', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('resolve na primeira tentativa sem esperar', async () => {
    const abrir = vi.fn(async () => 'fonte');
    const r = await abrirComRetentativas({ abrir });
    expect(r).toBe('fonte');
    expect(abrir).toHaveBeenCalledOnce();
  });

  it('espera 5/10/20/40/60/60 s entre falhas (relógio falso) e para ao ter sucesso', async () => {
    vi.useFakeTimers();
    const abrir = vi
      .fn(async (): Promise<string> => {
        throw new Error('unused');
      })
      .mockRejectedValueOnce(new Error('e1'))
      .mockRejectedValueOnce(new Error('e2'))
      .mockRejectedValueOnce(new Error('e3'))
      .mockRejectedValueOnce(new Error('e4'))
      .mockRejectedValueOnce(new Error('e5'))
      .mockRejectedValueOnce(new Error('e6'))
      .mockResolvedValueOnce('ok');

    const tentativas: number[] = [];
    const promessa = abrirComRetentativas({
      abrir,
      aoTentar: n => {
        tentativas.push(n);
      },
    });

    // deixa a 1ª tentativa falhar
    await vi.advanceTimersByTimeAsync(0);
    expect(abrir).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(5_000);
    expect(abrir).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(10_000);
    expect(abrir).toHaveBeenCalledTimes(3);

    await vi.advanceTimersByTimeAsync(20_000);
    expect(abrir).toHaveBeenCalledTimes(4);

    await vi.advanceTimersByTimeAsync(40_000);
    expect(abrir).toHaveBeenCalledTimes(5);

    await vi.advanceTimersByTimeAsync(60_000);
    expect(abrir).toHaveBeenCalledTimes(6);

    await vi.advanceTimersByTimeAsync(60_000);
    expect(abrir).toHaveBeenCalledTimes(7);

    await expect(promessa).resolves.toBe('ok');
    expect(tentativas).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('nunca rejeita a promessa; expõe o último erro via getter', async () => {
    vi.useFakeTimers();
    const abrir = vi
      .fn(async (): Promise<string> => {
        throw new Error('unused');
      })
      .mockRejectedValueOnce(new Error('primeiro'))
      .mockRejectedValueOnce(new Error('segundo'))
      .mockResolvedValueOnce('fonte');

    const ctrl = abrirComRetentativas({ abrir });
    const espera = ctrl; // PromiseLike
    expect(ctrl.ultimoErro()).toBeUndefined();

    await vi.advanceTimersByTimeAsync(0);
    expect(ctrl.ultimoErro()?.message).toBe('primeiro');

    await vi.advanceTimersByTimeAsync(5_000);
    expect(ctrl.ultimoErro()?.message).toBe('segundo');

    await vi.advanceTimersByTimeAsync(10_000);
    await expect(espera).resolves.toBe('fonte');
    // após sucesso, último erro permanece o da última falha (histórico)
    expect(ctrl.ultimoErro()?.message).toBe('segundo');
  });

  it('chama callback por tentativa incluindo a primeira', async () => {
    const aoTentar = vi.fn();
    await abrirComRetentativas({
      abrir: async () => 'x',
      aoTentar,
    });
    expect(aoTentar).toHaveBeenCalledWith(1);
  });
});
