import { describe, expect, it, vi } from 'vitest';

import { findHolding } from './find-holding';

const h = (id: string, balance = 1) => ({ id, name: id, balance });

describe('findHolding', () => {
  it('finds the position in an item list without a per-position call', async () => {
    const listHoldings = vi.fn(async (itemId: string) =>
      itemId === 'item-2' ? [h('b', 20), h('c', 30)] : [h('a', 10)],
    );
    const fetchOne = vi.fn();

    const holding = await findHolding({
      itemIds: ['item-1', 'item-2'],
      investmentId: 'c',
      listHoldings,
      fetchOne,
    });

    expect(holding?.balance).toBe(30);
    expect(fetchOne).not.toHaveBeenCalled();
  });

  it('falls back to a single lookup when no list has it (e.g. withdrawn)', async () => {
    const fetchOne = vi.fn(async () => ({
      ...h('gone', 0),
      status: 'TOTAL_WITHDRAWAL',
    }));

    const holding = await findHolding({
      itemIds: ['item-1'],
      investmentId: 'gone',
      listHoldings: async () => [h('a')],
      fetchOne,
    });

    expect(fetchOne).toHaveBeenCalledWith('gone');
    expect(holding?.status).toBe('TOTAL_WITHDRAWAL');
  });

  it('falls back when listing an item fails', async () => {
    const fetchOne = vi.fn(async () => h('a', 5));

    const holding = await findHolding({
      itemIds: ['item-1'],
      investmentId: 'a',
      listHoldings: async () => {
        throw new Error('item unavailable');
      },
      fetchOne,
    });

    expect(holding?.balance).toBe(5);
    expect(fetchOne).toHaveBeenCalledTimes(1);
  });
});
