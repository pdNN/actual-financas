import { describe, expect, it, vi } from 'vitest';

import { createItemHoldingsCache } from './item-holdings-cache';

const holdings = [{ id: 'a', name: 'A', balance: 1 }];

describe('createItemHoldingsCache', () => {
  it('serves a fresh entry without calling the loader again', async () => {
    let now = 1_000;
    const cache = createItemHoldingsCache({ ttlMs: 60_000, now: () => now });
    const load = vi.fn(async () => holdings);

    await cache.get('item-1', load);
    now += 59_000;
    await cache.get('item-1', load);

    expect(load).toHaveBeenCalledTimes(1);
  });

  it('reloads after the ttl', async () => {
    let now = 1_000;
    const cache = createItemHoldingsCache({ ttlMs: 60_000, now: () => now });
    const load = vi.fn(async () => holdings);

    await cache.get('item-1', load);
    now += 60_001;
    await cache.get('item-1', load);

    expect(load).toHaveBeenCalledTimes(2);
  });

  it('shares one in-flight load between concurrent callers', async () => {
    const cache = createItemHoldingsCache({ ttlMs: 60_000 });
    const load = vi.fn(async () => holdings);

    await Promise.all([
      cache.get('item-1', load),
      cache.get('item-1', load),
      cache.get('item-1', load),
    ]);

    expect(load).toHaveBeenCalledTimes(1);
  });

  it('keeps separate entries per key', async () => {
    const cache = createItemHoldingsCache({ ttlMs: 60_000 });
    const load = vi.fn(async () => holdings);

    await cache.get('file-1:item-1', load);
    await cache.get('file-2:item-1', load);

    expect(load).toHaveBeenCalledTimes(2);
  });

  it('does not cache failures', async () => {
    const cache = createItemHoldingsCache({ ttlMs: 60_000 });
    const load = vi
      .fn<() => Promise<typeof holdings>>()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce(holdings);

    await expect(cache.get('item-1', load)).rejects.toThrow('boom');
    await expect(cache.get('item-1', load)).resolves.toEqual(holdings);
  });
});
