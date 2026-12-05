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

const holding = fixture.investments[0];

describe('buildInvestmentSyncResponse', () => {
  it('returns the position balance in cents with no movements', () => {
    const response = buildInvestmentSyncResponse({
      holding,
      movements: [],
      startDate: '2026-01-01',
      referenceDate: '2026-12-04',
    });

    expect(response.startingBalance).toBe(5548927);
    expect(response.balances[0]?.balanceAmount.amount).toBe(5548927);
    expect(response.balances[0]?.balanceAmount.currency).toBe('BRL');
    expect(response.transactions.all).toEqual([]);
    expect(response.transactions.pending).toEqual([]);
  });

  it('reports zero for a fully withdrawn position', () => {
    const response = buildInvestmentSyncResponse({
      holding: { ...holding, status: 'TOTAL_WITHDRAWAL', balance: 123 },
      movements: [],
      startDate: '2026-01-01',
    });

    expect(response.startingBalance).toBe(0);
  });

  it('includes mapped movements with stable transactionIds across calls', () => {
    const input = {
      holding,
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
