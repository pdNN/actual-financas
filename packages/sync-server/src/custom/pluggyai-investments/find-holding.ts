// >>> CUSTOM: actual-financas — find one Pluggy position for a sync

import type { PluggyInvestmentHolding } from './aggregate-holdings';

/**
 * Look the position up in the (cached) holdings list of each configured item,
 * which costs one call per item no matter how many positions sync. Only when
 * no list has it (fully withdrawn positions are filtered out of the lists) or
 * a list cannot be read, ask Pluggy for that single position.
 */
export async function findHolding({
  itemIds,
  investmentId,
  listHoldings,
  fetchOne,
}: {
  itemIds: readonly string[];
  investmentId: string;
  listHoldings: (itemId: string) => Promise<PluggyInvestmentHolding[]>;
  fetchOne: (investmentId: string) => Promise<PluggyInvestmentHolding | null>;
}): Promise<PluggyInvestmentHolding | null> {
  for (const itemId of itemIds) {
    try {
      const found = (await listHoldings(itemId)).find(
        holding => holding.id === investmentId,
      );
      if (found) {
        return found;
      }
    } catch {
      // Try the next item; the single lookup below is the safety net.
    }
  }
  return fetchOne(investmentId);
}

// <<< CUSTOM
