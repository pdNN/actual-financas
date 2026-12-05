import { describe, expect, it, vi } from 'vitest';

import { fetchInvestmentsForItem } from './fetch-investments-for-item';

function holding(id: string, balance: number, status = 'ACTIVE') {
  return { id, name: `Holding ${id}`, balance, status };
}

describe('fetchInvestmentsForItem', () => {
  it('follows every page so holdings beyond the first page are not dropped', async () => {
    const fetchInvestments = vi.fn(async (_itemId: string, page: number) => ({
      results:
        page === 1
          ? [holding('a', 10), holding('b', 20)]
          : [holding('c', 30.5)],
      totalPages: 2,
    }));

    const holdings = await fetchInvestmentsForItem(
      { fetchInvestments },
      'item-1',
    );

    expect(holdings.map(h => h.id)).toEqual(['a', 'b', 'c']);
    expect(fetchInvestments).toHaveBeenCalledTimes(2);
    expect(fetchInvestments).toHaveBeenNthCalledWith(1, 'item-1', 1);
    expect(fetchInvestments).toHaveBeenNthCalledWith(2, 'item-1', 2);
  });

  it('works when the client reports no paging info', async () => {
    const fetchInvestments = vi.fn(async () => ({
      results: [holding('a', 10)],
    }));

    const holdings = await fetchInvestmentsForItem(
      { fetchInvestments },
      'item-1',
    );

    expect(holdings).toHaveLength(1);
    expect(fetchInvestments).toHaveBeenCalledTimes(1);
  });

  it('drops fully withdrawn and malformed holdings', async () => {
    const holdings = await fetchInvestmentsForItem(
      {
        fetchInvestments: async () => ({
          results: [
            holding('a', 10),
            holding('b', 99, 'TOTAL_WITHDRAWAL'),
            { id: 'c', name: 'No balance', balance: Number.NaN },
          ],
          totalPages: 1,
        }),
      },
      'item-1',
    );

    expect(holdings.map(h => h.id)).toEqual(['a']);
  });

  it('keeps the institution and owner the aggregator reports', async () => {
    const [holding] = await fetchInvestmentsForItem(
      {
        fetchInvestments: async () => ({
          results: [
            {
              ...holding_('a', 10),
              owner: ' Pedro ',
              institution: { name: 'XP INVESTIMENTOS' },
            },
          ],
          totalPages: 1,
        }),
      },
      'item-1',
    );

    expect(holding.institutionName).toBe('XP INVESTIMENTOS');
    expect(holding.ownerName).toBe('Pedro');
  });
});

function holding_(id: string, balance: number) {
  return { id, name: `Holding ${id}`, balance, status: 'ACTIVE' };
}
