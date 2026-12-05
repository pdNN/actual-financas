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

export type PluggyInvestmentPosition = {
  /** Título name, as the aggregator reports it. */
  name: string;
  /** Current value of the título, in cents. */
  balance: number;
};

async function ledgerTotal(accountId: string, payeeId?: string) {
  const row = payeeId
    ? await db.first<{ total: number | null }>(
        'SELECT sum(amount) AS total FROM transactions WHERE acct = ? AND description = ? AND isParent = 0 AND tombstone = 0',
        [accountId, payeeId],
      )
    : await db.first<{ total: number | null }>(
        'SELECT sum(amount) AS total FROM transactions WHERE acct = ? AND isParent = 0 AND tombstone = 0',
        [accountId],
      );
  return row?.total ?? 0;
}

/** Add `delta` to the account's adjustment for `today`, creating it if needed. */
async function bookAdjustment({
  accountId,
  payeeId,
  delta,
  today,
}: {
  accountId: string;
  payeeId?: string;
  delta: number;
  today: string;
}) {
  const importedId = `${ADJUSTMENT_ID_PREFIX}${accountId}:${payeeId ? `${payeeId}:` : ''}${today}`;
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
      ...(payeeId ? { payee: payeeId } : {}),
    });
  }
}

/**
 * Actual shows an account's balance as the sum of its transactions, but a
 * position's value also moves with interest and quotes, which no movement
 * records. After a sync, book the difference as "Ajuste de valorização" so the
 * ledger matches the aggregator (spec RF-003/RF-013).
 *
 * With `positions`, the adjustment is booked per título under that título's
 * payee (RF-014), so grouping the account by payee shows each yield; whatever
 * belongs to no reported título is then zeroed by one payee-less adjustment.
 * Each adjustment is one per day and updated in place on repeated syncs.
 *
 * @returns the amount (cents) the ledger moved by; 0 when nothing changed.
 */
export async function applyPluggyInvestmentValuationAdjustment({
  accountId,
  externalAccountId,
  currentBalance,
  today,
  positions,
}: {
  accountId: string;
  externalAccountId: string | null | undefined;
  /** Current value of the whole account, in cents. */
  currentBalance: number;
  /** YYYY-MM-DD */
  today: string;
  /** Value per título; without it the whole account is adjusted at once. */
  positions?: readonly PluggyInvestmentPosition[];
}): Promise<number> {
  if (!isPluggyInvestmentAccountId(externalAccountId)) {
    return 0;
  }

  const before = await ledgerTotal(accountId);

  for (const position of positions ?? []) {
    const name = position.name.trim();
    if (!name || !Number.isFinite(position.balance)) {
      continue;
    }
    const payeeId =
      (await db.getPayeeByName(name))?.id ?? (await db.insertPayee({ name }));
    const delta = position.balance - (await ledgerTotal(accountId, payeeId));
    if (delta !== 0) {
      await bookAdjustment({ accountId, payeeId, delta, today });
    }
  }

  const rest = currentBalance - (await ledgerTotal(accountId));
  if (rest !== 0) {
    await bookAdjustment({ accountId, delta: rest, today });
  }

  return (await ledgerTotal(accountId)) - before;
}

// <<< CUSTOM
