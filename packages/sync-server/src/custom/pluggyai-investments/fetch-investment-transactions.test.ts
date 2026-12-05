import { describe, expect, it } from 'vitest';

import { fetchInvestmentTransactionsForHoldings } from './fetch-investment-transactions';

const holdings = [
  { id: 'h1', name: 'CDB Banco', balance: 100, currencyCode: 'BRL' },
  { id: 'h2', name: 'Fundo X', balance: 200, currencyCode: 'BRL' },
];

describe('fetchInvestmentTransactionsForHoldings', () => {
  it('tags each movement with its holding', async () => {
    const movements = await fetchInvestmentTransactionsForHoldings(
      {
        fetchAllInvestmentTransactions: async investmentId => [
          {
            id: `tx-${investmentId}`,
            amount: 10,
            date: '2026-12-01',
            movementType: 'CREDIT',
          },
        ],
      },
      holdings,
    );

    expect(
      movements.map(m => [m.id, m.investmentId, m.investmentName]),
    ).toEqual([
      ['tx-h1', 'h1', 'CDB Banco'],
      ['tx-h2', 'h2', 'Fundo X'],
    ]);
  });

  it('fails the whole sync when one holding cannot be read', async () => {
    // Importing a partial movement list would advance the sync cursor past the
    // missing movements, losing them for good. Failing loudly is safer.
    await expect(
      fetchInvestmentTransactionsForHoldings(
        {
          fetchAllInvestmentTransactions: async investmentId => {
            if (investmentId === 'h2') {
              throw new Error('Request failed with status code 403');
            }
            return [];
          },
        },
        holdings,
      ),
    ).rejects.toThrow('403');
  });
});
