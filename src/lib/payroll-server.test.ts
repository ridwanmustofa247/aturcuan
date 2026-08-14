import { beforeEach, describe, expect, it, vi } from 'vitest';

const infrastructureMocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  resolvePocket: vi.fn(),
  syncLedger: vi.fn(),
  removeLedger: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/prisma', () => ({
  prisma: { $transaction: infrastructureMocks.transaction },
}));
vi.mock('@/lib/allocation-pockets', () => ({
  resolvePocketForAccount: infrastructureMocks.resolvePocket,
  syncLedgerForTransaction: infrastructureMocks.syncLedger,
  removeLedgerForTransaction: infrastructureMocks.removeLedger,
}));

import {
  deletePayrollRunAtomically,
  payPayrollRunAtomically,
} from '@/lib/payroll-server';

const draftRun = () => ({
  id: 'payroll-1',
  companyId: 'company-1',
  period: '2026-08',
  status: 'PROCESSING',
  payDate: new Date('2026-08-31T00:00:00.000Z'),
  items: [
    {
      id: 'item-1',
      payrollRunId: 'payroll-1',
      companyId: 'company-1',
      netAmount: 1_500_000,
      grossAmount: 1_500_000,
      transactionId: null,
      employee: { name: 'Ayu' },
      lines: [],
    },
  ],
});

function executeWith(db: object) {
  infrastructureMocks.transaction.mockImplementation(
    (work: (client: object) => Promise<unknown>) => work(db)
  );
}

describe('atomic payroll actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    infrastructureMocks.resolvePocket.mockResolvedValue({
      ok: true,
      allocationCategoryId: 'pocket-1',
    });
  });

  it('claims, pays, links, and finalizes a draft in one serializable transaction', async () => {
    const run = draftRun();
    const updatedRun = { ...run, status: 'PAID' };
    const updateMany = vi
      .fn()
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 1 });
    const createTransaction = vi.fn().mockResolvedValue({ id: 'transaction-1' });
    const linkItem = vi.fn().mockResolvedValue({ count: 1 });
    const db = {
      payrollRun: {
        updateMany,
        findFirstOrThrow: vi
          .fn()
          .mockResolvedValueOnce(run)
          .mockResolvedValueOnce(updatedRun),
      },
      account: {
        findFirst: vi.fn().mockResolvedValue({ id: 'account-1', name: 'Bank Utama' }),
      },
      category: {
        findFirst: vi.fn().mockResolvedValue({ id: 'salary-category' }),
      },
      transaction: {
        count: vi.fn().mockResolvedValue(3),
        create: createTransaction,
      },
      payrollItem: { updateMany: linkItem },
    };
    executeWith(db);

    const result = await payPayrollRunAtomically({
      id: 'payroll-1',
      companyId: 'company-1',
      userId: 'user-1',
      accountId: 'account-1',
      allocationCategoryId: 'pocket-1',
      transactionLimit: 10,
    });

    expect(infrastructureMocks.transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: 'Serializable',
      timeout: 20_000,
    });
    expect(updateMany.mock.calls[0][0].data.status).toBe('PROCESSING');
    expect(updateMany.mock.calls[1][0].data.status).toBe('PAID');
    expect(createTransaction).toHaveBeenCalledTimes(1);
    expect(createTransaction.mock.calls[0][0].data).toMatchObject({
      companyId: 'company-1',
      accountId: 'account-1',
      allocationCategoryId: 'pocket-1',
      amount: 1_500_000,
    });
    expect(linkItem.mock.calls[0][0].where.transactionId).toBeNull();
    expect(infrastructureMocks.syncLedger).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ accountName: 'Bank Utama', payableCount: 1 });
  });

  it('rejects a second payment attempt when the draft claim is already gone', async () => {
    const createTransaction = vi.fn();
    const db = {
      payrollRun: {
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        findFirst: vi.fn().mockResolvedValue({ status: 'PAID' }),
      },
      transaction: { create: createTransaction },
    };
    executeWith(db);

    await expect(
      payPayrollRunAtomically({
        id: 'payroll-1',
        companyId: 'company-1',
        userId: 'user-1',
        accountId: 'account-1',
        transactionLimit: null,
      })
    ).rejects.toMatchObject({ code: 'PAYROLL_STATE_CONFLICT', status: 409 });
    expect(createTransaction).not.toHaveBeenCalled();
  });

  it('enforces the monthly transaction quota inside the same transaction', async () => {
    const createTransaction = vi.fn();
    const db = {
      payrollRun: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        findFirstOrThrow: vi.fn().mockResolvedValue(draftRun()),
      },
      account: {
        findFirst: vi.fn().mockResolvedValue({ id: 'account-1', name: 'Bank Utama' }),
      },
      transaction: {
        count: vi.fn().mockResolvedValue(10),
        create: createTransaction,
      },
    };
    executeWith(db);

    await expect(
      payPayrollRunAtomically({
        id: 'payroll-1',
        companyId: 'company-1',
        userId: 'user-1',
        accountId: 'account-1',
        transactionLimit: 10,
      })
    ).rejects.toMatchObject({ code: 'TRANSACTION_LIMIT', status: 403 });
    expect(createTransaction).not.toHaveBeenCalled();
  });

  it('cancels a paid run and removes linked ledger transactions atomically', async () => {
    const updateMany = vi
      .fn()
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 1 });
    const unlinkItem = vi.fn().mockResolvedValue({ count: 1 });
    const deleteTransaction = vi.fn().mockResolvedValue({ count: 1 });
    const db = {
      payrollRun: {
        updateMany,
        findFirstOrThrow: vi.fn().mockResolvedValue({
          id: 'payroll-1',
          period: '2026-08',
          items: [{ id: 'item-1', transactionId: 'transaction-1' }],
        }),
      },
      payrollItem: { updateMany: unlinkItem },
      transaction: { deleteMany: deleteTransaction },
    };
    executeWith(db);

    const result = await deletePayrollRunAtomically({
      id: 'payroll-1',
      companyId: 'company-1',
    });

    expect(updateMany.mock.calls[0][0].data.status).toBe('CANCELING');
    expect(infrastructureMocks.removeLedger).toHaveBeenCalledWith(db, 'transaction-1');
    expect(unlinkItem).toHaveBeenCalledTimes(1);
    expect(deleteTransaction).toHaveBeenCalledWith({
      where: { id: 'transaction-1', companyId: 'company-1' },
    });
    expect(updateMany.mock.calls[1][0].data).toMatchObject({
      status: 'CANCELED',
      accountId: null,
      allocationCategoryId: null,
    });
    expect(result).toEqual({ kind: 'canceled', period: '2026-08' });
  });
});
