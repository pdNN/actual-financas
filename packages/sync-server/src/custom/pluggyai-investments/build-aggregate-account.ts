// >>> CUSTOM: actual-financas — Contas Conectadas entry: one account per connection

import {
  filterEligibleHoldings,
  sumHoldingBalances,
} from './aggregate-holdings';
import type { PluggyInvestmentHolding } from './aggregate-holdings';
import { toSyntheticAccountId } from './synthetic-id';

export type PluggyInvestmentAggregateAccount = {
  id: string;
  name: string;
  type: 'INVESTMENT';
  subtype: 'AGGREGATE';
  /** Reais, always at most two decimals. */
  balance: number;
  currencyCode: string;
  /** Institutions the aggregator reports for the positions, once each. */
  institutionName: string;
  itemId: string;
  investmentCount: number;
};

export function buildAggregateAccount(input: {
  itemId: string;
  /** Owner of the connection, to tell two connections of the couple apart. */
  ownerName?: string;
  /** Name Pluggy gives the connection (always "MeuPluggy" here): institution column only, never the account name. */
  connectorName?: string;
  holdings: readonly PluggyInvestmentHolding[];
}): PluggyInvestmentAggregateAccount | null {
  const eligible = filterEligibleHoldings(input.holdings);
  if (eligible.length === 0) {
    return null;
  }

  const owner = input.ownerName?.trim();
  const connector = input.connectorName?.trim();
  const institutions = [
    ...new Set(eligible.map(h => h.institutionName).filter(Boolean)),
  ];

  return {
    id: toSyntheticAccountId(input.itemId),
    name: owner ? `Investimentos - ${owner}` : 'Investimentos',
    type: 'INVESTMENT',
    subtype: 'AGGREGATE',
    balance: sumHoldingBalances(eligible),
    currencyCode: eligible[0]?.currencyCode ?? 'BRL',
    institutionName: institutions.join(', ') || connector || '',
    itemId: input.itemId,
    investmentCount: eligible.length,
  };
}

// <<< CUSTOM
