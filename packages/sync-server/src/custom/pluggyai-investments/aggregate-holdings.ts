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

export type InvestmentPosition = {
  /** Título name, as the aggregator reports it. */
  name: string;
  /** Current value in cents. */
  balance: number;
};

/**
 * Current value per título, in cents. Holdings sharing a name (case-insensitive)
 * count as one título, since the ledger groups them under one payee.
 */
export function holdingPositions(
  holdings: readonly PluggyInvestmentHolding[],
): InvestmentPosition[] {
  const byName = new Map<string, InvestmentPosition>();
  for (const holding of filterEligibleHoldings(holdings)) {
    const name = holding.name.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    const current = byName.get(key);
    const cents = balanceToCents(holding.balance);
    if (current) {
      current.balance += cents;
    } else {
      byName.set(key, { name, balance: cents });
    }
  }
  return [...byName.values()];
}

export function balanceToCents(balance: number): number {
  return Math.round(balance * 100);
}

// <<< CUSTOM
