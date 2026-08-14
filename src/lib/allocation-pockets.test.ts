import { beforeEach, describe, expect, it, vi } from 'vitest';

const trackingMocks = vi.hoisted(() => ({
  ensureAllocationTracking: vi.fn(),
  ensureIncomeAllocationPlan: vi.fn(),
  ensureUnallocatedIncomePlan: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/prisma', () => ({ prisma: {} }));
vi.mock('@/lib/allocation-tracking', () => trackingMocks);

import {
  getPocketBalances,
  resolvePocketForAccount,
  syncLedgerForTransaction,
} from './allocation-pockets';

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
    accountTransfer: {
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

  it('mewajibkan pilihan saat rekening sumber memiliki beberapa kantong', async () => {
    const db = fakeDb();
    db.allocationCategory.findMany.mockResolvedValue([
      { id: 'pocket-ops', name: 'Operasional' },
      { id: 'pocket-tax', name: 'Pajak' },
    ]);

    const result = await resolvePocketForAccount(db as never, {
      companyId: 'company-1',
      accountId: 'account-1',
      requireForMulti: true,
    });

    expect(result).toEqual({
      ok: false,
      error: 'Pilih kantong — rekening ini punya lebih dari satu kantong',
    });
  });

  it('mengurangi tepat kantong sumber tanpa mengubah saldo kantong saudaranya', async () => {
    const db = fakeDb();
    db.allocationCategory.findMany.mockResolvedValue([
      {
        id: 'pocket-ops',
        name: 'Operasional',
        color: '#10b981',
        kind: 'USER',
        accountId: 'account-1',
        account: {
          id: 'account-1',
          name: 'Bank',
          color: '#0f766e',
        },
        allocationGroupId: null,
        allocationGroup: null,
        budgets: [{ percentage: 50 }],
      },
      {
        id: 'pocket-tax',
        name: 'Pajak',
        color: '#f59e0b',
        kind: 'USER',
        accountId: 'account-1',
        account: {
          id: 'account-1',
          name: 'Bank',
          color: '#0f766e',
        },
        allocationGroupId: null,
        allocationGroup: null,
        budgets: [{ percentage: 50 }],
      },
    ]);
    db.accountTransfer.findMany.mockResolvedValue([
      {
        fromAllocationCategoryId: 'pocket-ops',
        amount: 200,
      },
    ]);

    const result = await getPocketBalances('company-1', {
      period: '2026-08',
      accountBalances: new Map([['account-1', 800]]),
      db: db as never,
    });

    expect(result.find((pocket) => pocket.id === 'pocket-ops')?.balance).toBe(300);
    expect(result.find((pocket) => pocket.id === 'pocket-tax')?.balance).toBe(500);
    expect(result.reduce((sum, pocket) => sum + pocket.balance, 0)).toBe(800);
  });
});
