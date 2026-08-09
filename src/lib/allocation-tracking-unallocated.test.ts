import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/prisma', () => ({ prisma: {} }));

import { ensureUnallocatedIncomePlan } from './allocation-tracking';

describe('ensureUnallocatedIncomePlan', () => {
  it('menyimpan mode NONE dan membersihkan target alokasi lama', async () => {
    const upsert = vi.fn().mockResolvedValue({ id: 'plan-1', mode: 'NONE', targets: [] });
    const db = {
      account: {
        findFirst: vi.fn().mockResolvedValue({ id: 'account-1', name: 'Seabank' }),
      },
      incomeAllocationPlan: { upsert },
    };
    const transaction = {
      id: 'tx-income',
      date: new Date('2026-08-10T00:00:00.000Z'),
      amount: 1_000_000,
      type: 'INCOME',
      companyId: 'company-1',
      accountId: 'account-1',
    };

    await ensureUnallocatedIncomePlan(db as never, transaction);

    expect(upsert).toHaveBeenCalledWith({
      where: { transactionId: transaction.id },
      create: expect.objectContaining({
        transactionId: transaction.id,
        mode: 'NONE',
        tracked: true,
        sourceAccountName: 'Seabank',
      }),
      update: expect.objectContaining({
        mode: 'NONE',
        tracked: true,
        targets: { deleteMany: {} },
      }),
      include: { targets: true },
    });
  });

  it('mengabaikan transaksi selain pemasukan', async () => {
    const db = {
      account: { findFirst: vi.fn() },
      incomeAllocationPlan: { upsert: vi.fn() },
    };

    await expect(
      ensureUnallocatedIncomePlan(db as never, {
        id: 'tx-expense',
        date: new Date('2026-08-10T00:00:00.000Z'),
        amount: 100_000,
        type: 'EXPENSE',
        companyId: 'company-1',
        accountId: 'account-1',
      })
    ).resolves.toBeNull();

    expect(db.incomeAllocationPlan.upsert).not.toHaveBeenCalled();
  });
});