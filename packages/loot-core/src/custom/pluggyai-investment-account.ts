// >>> CUSTOM: actual-financas — Pluggy investment position accounts

import * as db from '#server/db';

export const PLUGGY_INVESTMENT_ACCOUNT_PREFIX = 'pluggy-inv:';

const ADJUSTMENT_ID_PREFIX = 'pluggy-inv-adjust:';
const ADJUSTMENT_NOTES = 'Ajuste de valorização';

/** External account ids look like `pluggy-inv:{investmentId}`. */
export function isPluggyInvestmentAccountId(
  accountId: string | null | undefined,
): boolean {
  return (
    typeof accountId === 'string' &&
    accountId.startsWith(PLUGGY_INVESTMENT_ACCOUNT_PREFIX) &&
    accountId.length > PLUGGY_INVESTMENT_ACCOUNT_PREFIX.length
  );
}

/** Investment positions are always off-budget (spec RF-004). */
export function resolvePluggyLinkOffBudget(
  accountId: string,
  requestedOffBudget: boolean,
): boolean {
  if (isPluggyInvestmentAccountId(accountId)) {
    return true;
  }
  return requestedOffBudget;
}

/**
 * Actual shows an account's balance as the sum of its transactions, but a
 * position's value also moves with interest and quotes, which no movement
 * records. After a sync, book the difference as one "Ajuste de valorização"
 * per account and day (updated in place on repeated syncs the same day) so the
 * ledger matches the aggregator (spec RF-003/RF-013).
 *
 * @returns the amount (cents) the ledger moved by; 0 when nothing changed.
 */
export async function applyPluggyInvestmentValuationAdjustment({
  accountId,
  externalAccountId,
  currentBalance,
  today,
}: {
  accountId: string;
  externalAccountId: string | null | undefined;
  /** Current value of the position, in cents. */
  currentBalance: number;
  /** YYYY-MM-DD */
  today: string;
}): Promise<number> {
  if (!isPluggyInvestmentAccountId(externalAccountId)) {
    return 0;
  }

  const ledger = await db.first<{ total: number | null }>(
    'SELECT sum(amount) AS total FROM transactions WHERE acct = ? AND isParent = 0 AND tombstone = 0',
    [accountId],
  );
  const delta = currentBalance - (ledger?.total ?? 0);
  if (delta === 0) {
    return 0;
  }

  const importedId = `${ADJUSTMENT_ID_PREFIX}${accountId}:${today}`;
  const existing = await db.first<{ id: string; amount: number }>(
    'SELECT id, amount FROM transactions WHERE acct = ? AND financial_id = ? AND tombstone = 0',
    [accountId, importedId],
  );

  if (existing) {
    await db.updateTransaction({
      id: existing.id,
      amount: existing.amount + delta,
    });
  } else {
    await db.insertTransaction({
      account: accountId,
      amount: delta,
      date: today,
      cleared: true,
      notes: ADJUSTMENT_NOTES,
      imported_id: importedId,
    });
  }

  return delta;
}

// <<< CUSTOM
