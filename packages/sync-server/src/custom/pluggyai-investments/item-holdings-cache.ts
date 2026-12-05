// >>> CUSTOM: actual-financas — short-lived cache of an item's holdings

import type { PluggyInvestmentHolding } from './aggregate-holdings';

type Entry = {
  expiresAt: number;
  holdings: Promise<PluggyInvestmentHolding[]>;
};

/**
 * Syncing N positions of one item would otherwise ask Pluggy for the same
 * holdings list N times. This keeps the list for a short time and shares an
 * in-flight load between concurrent syncs. Failures are never cached.
 */
export function createItemHoldingsCache({
  ttlMs = 60_000,
  now = Date.now,
}: { ttlMs?: number; now?: () => number } = {}) {
  const entries = new Map<string, Entry>();

  return {
    get(
      key: string,
      load: () => Promise<PluggyInvestmentHolding[]>,
    ): Promise<PluggyInvestmentHolding[]> {
      const cached = entries.get(key);
      if (cached && cached.expiresAt > now()) {
        return cached.holdings;
      }

      const holdings = load();
      entries.set(key, { expiresAt: now() + ttlMs, holdings });
      holdings.catch(() => {
        if (entries.get(key)?.holdings === holdings) {
          entries.delete(key);
        }
      });
      return holdings;
    },
  };
}

// <<< CUSTOM
