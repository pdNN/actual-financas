// >>> CUSTOM: actual-financas — BankSyncResponse for one investment position

import { balanceToCents } from './aggregate-holdings';
import type { PluggyInvestmentHolding } from './aggregate-holdings';
import { mapInvestmentTransactions } from './map-investment-transactions';
import type { PluggyInvestmentMovement } from './map-investment-transactions';

export type InvestmentSyncResponse = {
  balances: Array<{
    balanceAmount: { amount: number; currency: string };
    balanceType: 'expected';
    referenceDate: string;
  }>;
  startingBalance: number;
  transactions: {
    all: ReturnType<typeof mapInvestmentTransactions>;
    booked: ReturnType<typeof mapInvestmentTransactions>;
    pending: [];
  };
};

export function buildInvestmentSyncResponse(input: {
  holding: PluggyInvestmentHolding;
  movements: readonly PluggyInvestmentMovement[];
  startDate: string;
  referenceDate?: string;
  currencyCode?: string;
}): InvestmentSyncResponse {
  const currency = input.currencyCode ?? 'BRL';
  const withdrawn =
    (input.holding.status ?? 'ACTIVE').toUpperCase() === 'TOTAL_WITHDRAWAL';
  const startingBalance = withdrawn ? 0 : balanceToCents(input.holding.balance);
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
    transactions: {
      all: mapped,
      booked: mapped,
      pending: [],
    },
  };
}

// <<< CUSTOM
