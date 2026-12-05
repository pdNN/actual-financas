// >>> CUSTOM: actual-financas — aggregate Pluggy investment holdings

export type PluggyInvestmentHolding = {
  id: string;
  name: string;
  type?: string;
  subtype?: string;
  balance: number;
  status?: string;
  currencyCode?: string;
  /** Institution the aggregator reports for this position (may differ from the item). */
  institutionName?: string;
  /** Owner the aggregator reports for the position. */
  ownerName?: string;
};

export function isEligibleHolding(holding: PluggyInvestmentHolding): boolean {
  const status = (holding.status ?? 'ACTIVE').toUpperCase();
  if (status === 'TOTAL_WITHDRAWAL') {
    return false;
  }
  return (
    typeof holding.balance === 'number' && Number.isFinite(holding.balance)
  );
}

export function filterEligibleHoldings(
  holdings: readonly PluggyInvestmentHolding[],
): PluggyInvestmentHolding[] {
  return holdings.filter(isEligibleHolding);
}

/**
 * Sum in whole cents, then convert back: adding BRL floats directly yields
 * noise like 37461.96000000001, which downstream code reads as a huge amount.
 * The result always has at most two decimals.
 */
export function sumHoldingBalances(
  holdings: readonly PluggyInvestmentHolding[],
): number {
  const cents = filterEligibleHoldings(holdings).reduce(
    (total, holding) => total + balanceToCents(holding.balance),
    0,
  );
  return cents / 100;
}

export function balanceToCents(balance: number): number {
  return Math.round(balance * 100);
}

// <<< CUSTOM
