import { describe, expect, it } from 'vitest';

import { buildPositionAccounts } from './build-position-accounts';

const itemId = '22222222-2222-2222-2222-222222222222';

describe('buildPositionAccounts', () => {
  it('lists one linkable entry per position, named after the asset', () => {
    const accounts = buildPositionAccounts({
      itemId,
      holdings: [
        {
          id: 'inv-1',
          name: 'BBDC4',
          type: 'EQUITY',
          subtype: 'STOCK',
          balance: 1492,
          status: 'ACTIVE',
          institutionName: 'XP INVESTIMENTOS',
        },
        {
          id: 'inv-2',
          name: 'CDB - BANCO PAULISTA S.A.',
          type: 'FIXED_INCOME',
          subtype: 'CDB',
          balance: 59580.95,
          status: 'ACTIVE',
        },
      ],
    });

    expect(accounts).toEqual([
      {
        id: 'pluggy-inv:inv-1',
        name: 'BBDC4',
        type: 'INVESTMENT',
        subtype: 'STOCK',
        balance: 1492,
        currencyCode: 'BRL',
        institutionName: 'XP INVESTIMENTOS',
        itemId,
      },
      {
        id: 'pluggy-inv:inv-2',
        name: 'CDB - BANCO PAULISTA S.A.',
        type: 'INVESTMENT',
        subtype: 'CDB',
        balance: 59580.95,
        currencyCode: 'BRL',
        institutionName: '',
        itemId,
      },
    ]);
  });

  it('does not offer withdrawn or empty positions', () => {
    const accounts = buildPositionAccounts({
      itemId,
      holdings: [
        { id: 'a', name: 'gone', balance: 0, status: 'TOTAL_WITHDRAWAL' },
        { id: 'b', name: 'empty', balance: 0, status: 'ACTIVE' },
        { id: 'c', name: 'kept', balance: 10, status: 'ACTIVE' },
      ],
    });

    expect(accounts.map(a => a.id)).toEqual(['pluggy-inv:c']);
  });

  it('keeps every balance at two decimals', () => {
    const [account] = buildPositionAccounts({
      itemId,
      holdings: [{ id: 'a', name: 'x', balance: 37461.96000000001 }],
    });

    expect(String(account.balance)).toBe('37461.96');
  });
});
