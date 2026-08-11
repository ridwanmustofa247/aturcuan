import { beforeEach, describe, expect, it, vi } from 'vitest';

const trackingMocks = vi.hoisted(() => ({
  ensureAllocationTracking: vi.fn(),
  ensureIncomeAllocationPlan: vi.fn(),
  ensureUnallocatedIncomePlan: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/prisma', () => ({ prisma: {} }));
vi.mock('@/lib/allocation-tracking', () => trackingMocks);

import { getPocketBalances, syncLedgerForTransaction } from './allocation-pockets';

const incomeTransaction = {
  id: 'tx-income',
  date: new Date('2026-08-10T00:00:00.000Z'),
  amount: 1_000_000,
  type: 'INCOME',
  categoryId: 'category-income',
  companyId: 'company-1',
  accountId: 'account-1',
  description: 'Penjualan',
};

function fakeDb() {
  return {
    allocationLedger: {
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      findMany: vi.fn().mockResolvedValue([]),
    },
    incomeAllocationPlan: {
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    allocationCategory: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    budgetAllocation: {
      findFirst: vi.fn().mockResolvedValue(null),
    },
  };
}

describe('syncLedgerForTransaction income allocation choice', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    trackingMocks.ensureIncomeAllocationPlan.mockResolvedValue(null);
    trackingMocks.ensureUnallocatedIncomePlan.mockResolvedValue(null);
  });

  it('menyimpan mode tanpa alokasi dan tidak membuat pembagian kantong', async () => {
    const db = fakeDb();

    await syncLedgerForTransaction(db as never, incomeTransaction, {
      allocateIncome: false,
    });

    expect(db.allocationLedger.deleteMany).toHaveBeenCalledWith({
      where: { transactionId: incomeTransaction.id },
    });
    expect(trackingMocks.ensureUnallocatedIncomePlan).toHaveBeenCalledWith(
      db,
      incomeTransaction
    );
    expect(trackingMocks.ensureIncomeAllocationPlan).not.toHaveBeenCalled();
  });

  it('menghapus mode NONE lalu membuat pembagian saat alokasi diaktifkan', async () => {
    const db = fakeDb();

    await syncLedgerForTransaction(db as never, incomeTransaction, {
      allocateIncome: true,
    });

    expect(db.incomeAllocationPlan.deleteMany).toHaveBeenCalledWith({
      where: { transactionId: incomeTransaction.id, mode: 'NONE' },
    });
    expect(trackingMocks.ensureIncomeAllocationPlan).toHaveBeenCalledWith(
      db,
      incomeTransaction
    );
    expect(trackingMocks.ensureUnallocatedIncomePlan).not.toHaveBeenCalled();
  });

  it('mempertahankan pilihan tersimpan ketika opsi tidak dikirim', async () => {
    const db = fakeDb();

    await syncLedgerForTransaction(db as never, incomeTransaction);

    expect(db.incomeAllocationPlan.deleteMany).not.toHaveBeenCalled();
    expect(trackingMocks.ensureIncomeAllocationPlan).toHaveBeenCalledWith(
      db,
      incomeTransaction
    );
  });

  it('memisahkan ledger talangan dari income dan expense bulanan', async () => {
    const db = fakeDb();

    await getPocketBalances('company-1', {
      period: '2026-08',
      db: db as never,
    });

    expect(db.allocationLedger.findMany).toHaveBeenNthCalledWith(1,
      expect.objectContaining({
        where: expect.objectContaining({
          type: { in: ['INCOME_ALLOC', 'EXPENSE'] },
        }),
      })
    );
    expect(db.allocationLedger.findMany).toHaveBeenNthCalledWith(2,
      expect.objectContaining({
        where: expect.objectContaining({
          type: expect.objectContaining({
            in: expect.arrayContaining(['ADVANCE_OUT', 'ADVANCE_IN']),
          }),
        }),
      })
    );
  });
});
