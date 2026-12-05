import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  balanceToCents,
  filterEligibleHoldings,
  sumHoldingBalances,
} from './aggregate-holdings';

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
};

describe('aggregate-holdings', () => {
  it('sums eligible balances and excludes TOTAL_WITHDRAWAL', () => {
    const eligible = filterEligibleHoldings(fixture.investments);
    expect(eligible).toHaveLength(4);
    expect(eligible.some(h => h.status === 'TOTAL_WITHDRAWAL')).toBe(false);

    const sum = sumHoldingBalances(fixture.investments);
    expect(sum).toBeCloseTo(77243.3, 2);
    expect(balanceToCents(sum)).toBe(7724330);
  });

  it('returns an exact two-decimal total (no float noise)', () => {
    // Regression: real MeuPluggy item (14 holdings). The naive float sum was
    // 37461.96000000001; the Contas Conectadas modal strips the dot and read
    // it as 3746196000000001 cents, which overflows safeNumber (2^51).
    const balances = [
      1492.0, 1485.32, 1908.2, 1860.3, 1696.99, 1090.2, 1316.75, 2000.0, 2000.0,
      1304.71, 1384.72, 10010.94, 8564.91, 1346.92,
    ];
    const holdings = balances.map((balance, index) => ({
      id: `h${index}`,
      name: `Holding ${index}`,
      balance,
    }));

    const sum = sumHoldingBalances(holdings);

    expect(sum).toBe(37461.96);
    expect(String(sum)).toBe('37461.96');
  });

  it('returns zero for an empty list', () => {
    expect(sumHoldingBalances([])).toBe(0);
    expect(balanceToCents(0)).toBe(0);
  });
});
