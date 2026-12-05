import { describe, expect, it } from 'vitest';

import { buildAggregateAccount } from './build-aggregate-account';

const itemId = '22222222-2222-2222-2222-222222222222';

// Real MeuPluggy item (14 positions). The naive float sum is 37461.96000000001,
// which the Contas Conectadas modal read as 3746196000000001 cents and crashed.
const balances = [
  1492.0, 1485.32, 1908.2, 1860.3, 1696.99, 1090.2, 1316.75, 2000.0, 2000.0,
  1304.71, 1384.72, 10010.94, 8564.91, 1346.92,
];
const holdings = balances.map((balance, index) => ({
  id: `h${index}`,
  name: `Holding ${index}`,
  balance,
  status: 'ACTIVE',
}));

describe('buildAggregateAccount', () => {
  it('builds one account per connection with an exact two-decimal total', () => {
    const account = buildAggregateAccount({
      itemId,
      ownerName: 'Pedro',
      holdings,
    });

    expect(account).toEqual({
      id: `pluggy-inv:${itemId}`,
      name: 'Investimentos - Pedro',
      type: 'INVESTMENT',
      subtype: 'AGGREGATE',
      balance: 37461.96,
      currencyCode: 'BRL',
      institutionName: '',
      itemId,
      investmentCount: 14,
    });
    expect(String(account?.balance)).toBe('37461.96');
  });

  it('names the account by owner so two connections stay distinguishable', () => {
    const pedro = buildAggregateAccount({
      itemId,
      ownerName: ' Pedro ',
      holdings,
    });
    const julia = buildAggregateAccount({
      itemId,
      ownerName: 'Julia',
      holdings,
    });
    const anonymous = buildAggregateAccount({ itemId, holdings });

    expect(pedro?.name).toBe('Investimentos - Pedro');
    expect(julia?.name).toBe('Investimentos - Julia');
    expect(anonymous?.name).toBe('Investimentos');
  });

  it('lists the institutions the aggregator reports, once each', () => {
    const account = buildAggregateAccount({
      itemId,
      holdings: [
        { id: 'a', name: 'A', balance: 1, institutionName: 'XP' },
        { id: 'b', name: 'B', balance: 1, institutionName: 'XP' },
        { id: 'c', name: 'C', balance: 1, institutionName: 'Banco Paulista' },
      ],
    });

    expect(account?.institutionName).toBe('XP, Banco Paulista');
  });

  it('returns null when there are no eligible holdings', () => {
    expect(
      buildAggregateAccount({
        itemId,
        holdings: [
          { id: 'x', name: 'gone', balance: 0, status: 'TOTAL_WITHDRAWAL' },
        ],
      }),
    ).toBeNull();
  });

  it('does not put the connector in the name (it is the same for every connection)', () => {
    const account = buildAggregateAccount({
      itemId,
      connectorName: ' MeuPluggy ',
      holdings,
    });

    expect(account?.name).toBe('Investimentos');
    expect(account?.institutionName).toBe('MeuPluggy');
  });

  it('names by owner and shows the connector as institution', () => {
    const account = buildAggregateAccount({
      itemId,
      ownerName: 'Pedro',
      connectorName: 'MeuPluggy',
      holdings,
    });

    expect(account?.name).toBe('Investimentos - Pedro');
    expect(account?.institutionName).toBe('MeuPluggy');
  });
});
