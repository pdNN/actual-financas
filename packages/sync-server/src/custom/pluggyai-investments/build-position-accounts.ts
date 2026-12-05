// >>> CUSTOM: actual-financas — Contas Conectadas entries, one per Pluggy position

import { balanceToCents } from './aggregate-holdings';
import type { PluggyInvestmentHolding } from './aggregate-holdings';
import { toSyntheticAccountId } from './synthetic-id';

export type PluggyInvestmentPositionAccount = {
  id: string;
  name: string;
  type: 'INVESTMENT';
  subtype: string | null;
  /** Reais, always at most two decimals. */
  balance: number;
  currencyCode: string;
  institutionName: string;
  itemId: string;
};

/** A position can be linked while it is open and has a non-zero value. */
function isLinkable(holding: PluggyInvestmentHolding): boolean {
  const status = (holding.status ?? 'ACTIVE').toUpperCase();
  return (
    status !== 'TOTAL_WITHDRAWAL' &&
    Number.isFinite(holding.balance) &&
    balanceToCents(holding.balance) !== 0
  );
}

export function buildPositionAccounts(input: {
  itemId: string;
  holdings: readonly PluggyInvestmentHolding[];
}): PluggyInvestmentPositionAccount[] {
  return input.holdings.filter(isLinkable).map(holding => ({
    id: toSyntheticAccountId(holding.id),
    name: holding.name.trim() || holding.id,
    type: 'INVESTMENT',
    subtype: holding.subtype ?? holding.type ?? null,
    balance: balanceToCents(holding.balance) / 100,
    currencyCode: holding.currencyCode ?? 'BRL',
    institutionName: holding.institutionName ?? '',
    itemId: input.itemId,
  }));
}

// <<< CUSTOM
