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

describe('applyPluggyInvestmentValuationAdjustment per título', () => {
  const accountId = 'acct-xp';
  const EXTERNAL = 'pluggy-inv:item-1';

  beforeEach(async () => {
    await global.emptyDatabase()();
    await db.insertAccount({
      id: accountId,
      name: 'XP Investimentos',
      offbudget: 1,
      account_id: EXTERNAL,
      account_sync_source: 'pluggyai',
    });
  });

  async function addTx(
    amount: number,
    payeeName: string | null,
    extra: { date?: string; imported_id?: string } = {},
  ) {
    const payee = payeeName
      ? ((await db.getPayeeByName(payeeName))?.id ??
        (await db.insertPayee({ name: payeeName })))
      : null;
    await db.insertTransaction({
      account: accountId,
      amount,
      date: extra.date ?? '2026-04-20',
      cleared: true,
      payee,
      imported_id: extra.imported_id,
    });
  }

  async function run(
    positions: Array<{ name: string; balance: number }>,
    today = '2026-12-05',
  ) {
    return applyPluggyInvestmentValuationAdjustment({
      accountId,
      externalAccountId: EXTERNAL,
      currentBalance: positions.reduce((t, p) => t + p.balance, 0),
      today,
      positions,
    });
  }

  async function byPayee() {
    return db.all<{ name: string | null; total: number }>(
      `SELECT p.name AS name, sum(t.amount) AS total
         FROM transactions t LEFT JOIN payees p ON p.id = t.description
        WHERE t.acct = ? AND t.isParent = 0 AND t.tombstone = 0
        GROUP BY p.name ORDER BY p.name`,
      [accountId],
    );
  }

  it('books each título valuation under its own payee', async () => {
    await addTx(1000_00, 'Bbdc4');
    await addTx(500_00, 'Fundo X');

    await run([
      { name: 'Bbdc4', balance: 1200_00 },
      { name: 'Fundo X', balance: 450_00 },
    ]);

    expect(await byPayee()).toEqual([
      { name: 'Bbdc4', total: 1200_00 },
      { name: 'Fundo X', total: 450_00 },
    ]);
    const adj = await db.all<{ amount: number; name: string }>(
      `SELECT t.amount AS amount, p.name AS name FROM transactions t
         JOIN payees p ON p.id = t.description
        WHERE t.acct = ? AND t.financial_id LIKE 'pluggy-inv-adjust:%' AND t.tombstone = 0
        ORDER BY p.name`,
      [accountId],
    );
    expect(adj).toEqual([
      { amount: 200_00, name: 'Bbdc4' },
      { amount: -50_00, name: 'Fundo X' },
    ]);
  });

  it('counts manual entries with the same payee name (any case) in the título', async () => {
    await addTx(1000_00, 'Bbdc4');
    await run([{ name: 'BBDC4', balance: 1000_00 }]);

    expect(
      await db.all(
        "SELECT id FROM transactions WHERE acct = ? AND financial_id LIKE 'pluggy-inv-adjust:%'",
        [accountId],
      ),
    ).toHaveLength(0);
  });

  it('zeroes what belongs to no reported posição with a payee-less adjustment', async () => {
    await addTx(1000_00, 'Bbdc4');
    await addTx(300_00, 'Título vendido');
    await addTx(-250_00, null, {
      imported_id: `pluggy-inv-adjust:${accountId}:2026-12-04`,
    });

    await run([{ name: 'Bbdc4', balance: 1000_00 }]);

    const rows = await byPayee();
    expect(rows.reduce((t, r) => t + r.total, 0)).toBe(1000_00);
    expect(rows.find(r => r.name === 'Bbdc4')?.total).toBe(1000_00);
  });

  it('updates the same-day título adjustment in place and opens a new one next day', async () => {
    await addTx(1000_00, 'Bbdc4');
    await run([{ name: 'Bbdc4', balance: 1100_00 }]);
    await run([{ name: 'Bbdc4', balance: 1150_00 }]);
    await run([{ name: 'Bbdc4', balance: 1160_00 }], '2026-12-06');

    const adj = await db.all<{ amount: number; date: number }>(
      `SELECT amount, date FROM transactions
        WHERE acct = ? AND financial_id LIKE 'pluggy-inv-adjust:%' AND tombstone = 0
        ORDER BY date`,
      [accountId],
    );
    expect(adj.map(a => a.amount)).toEqual([150_00, 10_00]);
  });
});
