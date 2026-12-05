// >>> CUSTOM: actual-financas — map Pluggy investment movements to bank-sync shape

export type PluggyInvestmentMovement = {
  id: string;
  investmentId?: string;
  investmentName?: string;
  type?: string;
  movementType?: string;
  amount: number;
  date: string | Date;
  currencyCode?: string;
};

export type BankSyncShapedTransaction = {
  transactionId: string;
  date: string;
  payeeName: string;
  notes: string;
  booked: boolean;
  transactionAmount: {
    amount: number;
    currency: string;
  };
  sortOrder: number;
};

/**
 * Map Pluggy investment movements into the same shape Account sync uses.
 * Amounts are signed by their effect on the position (see signedMovementAmount).
 */
export function mapInvestmentTransactions(
  movements: readonly PluggyInvestmentMovement[],
  startDate: string,
): BankSyncShapedTransaction[] {
  const result: BankSyncShapedTransaction[] = [];

  for (const movement of movements) {
    const date = toDateString(movement.date);
    if (date < startDate) {
      continue;
    }

    if (
      typeof movement.amount !== 'number' ||
      !Number.isFinite(movement.amount)
    ) {
      continue;
    }

    const signedAmount = signedMovementAmount(movement);
    result.push({
      transactionId: movement.id,
      date,
      payeeName:
        movement.investmentName?.trim() || movement.type || 'Investment',
      notes: [movement.type, movement.investmentName]
        .filter(Boolean)
        .join(' · '),
      booked: true,
      transactionAmount: {
        amount: round2(signedAmount),
        currency: movement.currencyCode || 'BRL',
      },
      sortOrder: Date.parse(
        typeof movement.date === 'string'
          ? movement.date
          : movement.date.toISOString(),
      ),
    });
  }

  return result.sort((a, b) => b.sortOrder - a.sortOrder);
}

function signedMovementAmount(movement: PluggyInvestmentMovement): number {
  const abs = Math.abs(movement.amount);
  // The Actual account is the position itself, so the sign is the effect on
  // the position's value: a purchase grows it, a sale or tax shrinks it.
  switch ((movement.type ?? '').toUpperCase()) {
    case 'BUY':
      return abs;
    case 'SELL':
    case 'TAX':
      return -abs;
    default:
      // TRANSFER and unknown types: Pluggy movementType is the direction on
      // the investment (CREDIT increases it, DEBIT decreases it).
      return (movement.movementType ?? '').toUpperCase() === 'DEBIT'
        ? -abs
        : abs;
  }
}

function toDateString(date: string | Date): string {
  if (typeof date === 'string') {
    return date.slice(0, 10);
  }
  return date.toISOString().slice(0, 10);
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

// <<< CUSTOM
