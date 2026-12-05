import * as db from '#server/db';

import {
  applyPluggyInvestmentValuationAdjustment,
  isPluggyInvestmentAccountId,
  resolvePluggyLinkOffBudget,
} from './pluggyai-investment-account';

const POSITION_ID = 'pluggy-inv:11111111-1111-1111-1111-111111111111';

describe('pluggyai-investment-account ids', () => {
  it('detects synthetic position ids', () => {
    expect(isPluggyInvestmentAccountId(POSITION_ID)).toBe(true);
    expect(
      isPluggyInvestmentAccountId('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'),
    ).toBe(false);
    expect(isPluggyInvestmentAccountId('pluggy-inv:')).toBe(false);
    expect(isPluggyInvestmentAccountId(null)).toBe(false);
  });

  it('forces off-budget for position ids even when requested on-budget', () => {
    expect(resolvePluggyLinkOffBudget(POSITION_ID, false)).toBe(true);
    expect(
      resolvePluggyLinkOffBudget('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee', false),
    ).toBe(false);
    expect(
      resolvePluggyLinkOffBudget('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee', true),
    ).toBe(true);
  });
});

describe('applyPluggyInvestmentValuationAdjustment', () => {
  const accountId = 'acct-position';

  beforeEach(async () => {
    await global.emptyDatabase()();
    await db.insertAccount({
      id: accountId,
      name: 'BBDC4',
      offbudget: 1,
      account_id: POSITION_ID,
      account_sync_source: 'pluggyai',
    });
    await db.insertTransaction({
      account: accountId,
      amount: 100000,
      date: '2026-11-01',
      cleared: true,
      starting_balance_flag: true,
    });
  });

  async function ledger() {
    const row = await db.first<{ total: number }>(
      'SELECT sum(amount) AS total FROM transactions WHERE acct = ? AND isParent = 0 AND tombstone = 0',
      [accountId],
    );
    return row?.total ?? 0;
  }

  async function adjustments() {
    return db.all<{ amount: number; date: number; notes: string }>(
      "SELECT amount, date, notes FROM transactions WHERE acct = ? AND financial_id LIKE 'pluggy-inv-adjust:%' AND tombstone = 0",
      [accountId],
    );
  }

  it('books the difference so the ledger matches the reported value', async () => {
    const applied = await applyPluggyInvestmentValuationAdjustment({
      accountId,
      externalAccountId: POSITION_ID,
      currentBalance: 103550,
      today: '2026-12-05',
    });

    expect(applied).toBe(3550);
    expect(await ledger()).toBe(103550);
    const rows = await adjustments();
    expect(rows).toHaveLength(1);
    expect(rows[0].notes).toBe('Ajuste de valorização');
  });

  it('creates nothing when the ledger already matches', async () => {
    const applied = await applyPluggyInvestmentValuationAdjustment({
      accountId,
      externalAccountId: POSITION_ID,
      currentBalance: 100000,
      today: '2026-12-05',
    });

    expect(applied).toBe(0);
    expect(await adjustments()).toHaveLength(0);
  });

  it('updates the same-day adjustment instead of stacking new ones', async () => {
    await applyPluggyInvestmentValuationAdjustment({
      accountId,
      externalAccountId: POSITION_ID,
      currentBalance: 103550,
      today: '2026-12-05',
    });
    await applyPluggyInvestmentValuationAdjustment({
      accountId,
      externalAccountId: POSITION_ID,
      currentBalance: 99000,
      today: '2026-12-05',
    });

    const rows = await adjustments();
    expect(rows).toHaveLength(1);
    expect(rows[0].amount).toBe(-1000);
    expect(await ledger()).toBe(99000);
  });

  it('opens a new adjustment on a later day', async () => {
    await applyPluggyInvestmentValuationAdjustment({
      accountId,
      externalAccountId: POSITION_ID,
      currentBalance: 103550,
      today: '2026-12-05',
    });
    await applyPluggyInvestmentValuationAdjustment({
      accountId,
      externalAccountId: POSITION_ID,
      currentBalance: 104000,
      today: '2026-12-06',
    });

    expect(await adjustments()).toHaveLength(2);
    expect(await ledger()).toBe(104000);
  });

  it('ignores accounts that are not Pluggy investment positions', async () => {
    const applied = await applyPluggyInvestmentValuationAdjustment({
      accountId,
      externalAccountId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
      currentBalance: 555,
      today: '2026-12-05',
    });

    expect(applied).toBe(0);
    expect(await ledger()).toBe(100000);
  });
});
