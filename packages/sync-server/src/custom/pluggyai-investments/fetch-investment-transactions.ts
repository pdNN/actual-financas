// >>> CUSTOM: actual-financas — fetch Pluggy investment movements for holdings
// The Pluggy SDK has no date filter for investment movements; callers filter by
// date when mapping (see map-investment-transactions).

import type { PluggyInvestmentHolding } from './aggregate-holdings';
import type { PluggyInvestmentMovement } from './map-investment-transactions';

export type PluggyInvestmentTransactionsClient = {
  fetchAllInvestmentTransactions: (
    investmentId: string,
  ) => Promise<PluggyInvestmentMovement[]>;
};

export async function fetchInvestmentTransactionsForHoldings(
  client: PluggyInvestmentTransactionsClient,
  holdings: readonly PluggyInvestmentHolding[],
): Promise<PluggyInvestmentMovement[]> {
  const all: PluggyInvestmentMovement[] = [];

  for (const holding of holdings) {
    // No try/catch on purpose: skipping a holding would import a partial
    // movement list and the sync cursor would move past what was missed.
    const rows = await client.fetchAllInvestmentTransactions(holding.id);
    for (const row of rows ?? []) {
      all.push({
        ...row,
        investmentId: row.investmentId ?? holding.id,
        investmentName: row.investmentName ?? holding.name,
        currencyCode: row.currencyCode ?? holding.currencyCode ?? 'BRL',
      });
    }
  }

  return all;
}

// <<< CUSTOM
