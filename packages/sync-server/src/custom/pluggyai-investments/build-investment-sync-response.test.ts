import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { buildInvestmentSyncResponse } from './build-investment-sync-response';

const fixture = JSON.parse(
  readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), 'fixtures/xp-holdings.json'),
    'utf8',
  ),
) as {
  investments: Array<{
    id: string;
    name: string;
    balance: number;
    status: string;
    currencyCode: string;
  }>;
  transactions: Array<{
    id: string;
    investmentName: string;
    type: string;
    movementType: string;
    amount: number;
    date: string;
    currencyCode: string;
  }>;
};

describe('buildInvestmentSyncResponse', () => {
  it('returns the aggregated balance in cents with empty txs when no movements', () => {
    const response = buildInvestmentSyncResponse({
      holdings: fixture.investments,
      movements: [],
      startDate: '2026-01-01',
      referenceDate: '2026-12-04',
    });

    expect(response.startingBalance).toBe(7724330);
    expect(response.balances[0]?.balanceAmount.amount).toBe(7724330);
    expect(response.balances[0]?.balanceAmount.currency).toBe('BRL');
    expect(response.transactions.all).toEqual([]);
    expect(response.transactions.pending).toEqual([]);
  });

  it('reports zero when every position was withdrawn', () => {
    const response = buildInvestmentSyncResponse({
      holdings: [],
      movements: [],
      startDate: '2026-01-01',
    });

    expect(response.startingBalance).toBe(0);
  });

  it('includes mapped movements with stable transactionIds across calls', () => {
    const input = {
      holdings: fixture.investments,
      movements: fixture.transactions,
      startDate: '2026-01-01',
      referenceDate: '2026-12-04',
    };
    const first = buildInvestmentSyncResponse(input);
    const second = buildInvestmentSyncResponse(input);

    expect(first.transactions.all.length).toBe(3);
    expect(first.transactions.booked.length).toBe(3);
    expect(first.transactions.all.map(t => t.transactionId).sort()).toEqual(
      second.transactions.all.map(t => t.transactionId).sort(),
    );
  });
});
