// >>> CUSTOM: actual-financas — BankSyncResponse for the investment aggregate

import {
  balanceToCents,
  holdingPositions,
  sumHoldingBalances,
} from './aggregate-holdings';
import type {
  InvestmentPosition,
  PluggyInvestmentHolding,
} from './aggregate-holdings';
import { mapInvestmentTransactions } from './map-investment-transactions';
import type { PluggyInvestmentMovement } from './map-investment-transactions';

export type InvestmentSyncResponse = {
  balances: Array<{
    balanceAmount: { amount: number; currency: string };
    balanceType: 'expected';
    referenceDate: string;
  }>;
  startingBalance: number;
  /** Value per título, so the client books valuation by título (RF-014). */
  positions: InvestmentPosition[];
  transactions: {
    all: ReturnType<typeof mapInvestmentTransactions>;
    booked: ReturnType<typeof mapInvestmentTransactions>;
    pending: [];
  };
};

export function buildInvestmentSyncResponse(input: {
  holdings: readonly PluggyInvestmentHolding[];
  movements: readonly PluggyInvestmentMovement[];
  startDate: string;
  referenceDate?: string;
  currencyCode?: string;
}): InvestmentSyncResponse {
  const currency = input.currencyCode ?? 'BRL';
  const startingBalance = balanceToCents(sumHoldingBalances(input.holdings));
  const referenceDate =
    input.referenceDate ?? new Date().toISOString().slice(0, 10);

  const mapped = mapInvestmentTransactions(input.movements, input.startDate);

  return {
    balances: [
      {
        balanceAmount: { amount: startingBalance, currency },
        balanceType: 'expected',
        referenceDate,
      },
    ],
    startingBalance,
    positions: holdingPositions(input.holdings),
    transactions: {
      all: mapped,
      booked: mapped,
      pending: [],
    },
  };
}

// <<< CUSTOM
