import { Prisma } from '@prisma/client';
import { computeAccountBalancesWithDb } from '@/lib/accounts';
import { getPocketBalances } from '@/lib/allocation-pockets';
import { invalidateCompanyData } from '@/lib/cache/company-view-cache';
import {
  allocateRepaymentOldestFirst,
  suggestedRepaymentAmount,
  wouldCreateAdvanceCycle,
} from '@/lib/pocket-advance-rules';
export {
  allocateRepaymentOldestFirst,
  suggestedRepaymentAmount,
  wouldCreateAdvanceCycle,
} from '@/lib/pocket-advance-rules';
import { prisma } from '@/lib/prisma';

export const POCKET_ADVANCE_STATUS = {
  ACTIVE: 'ACTIVE',
  PARTIAL: 'PARTIALLY_REPAID',
  SETTLED: 'SETTLED',
  REVERSED: 'REVERSED',
  CANCELLED: 'CANCELLED',
} as const;

export const POCKET_ADVANCE_TRANSFER_PURPOSE = {
  FUNDING: 'POCKET_ADVANCE_FUNDING',
  REPAYMENT: 'POCKET_ADVANCE_REPAYMENT',
  FUNDING_REVERSAL: 'POCKET_ADVANCE_FUNDING_REVERSAL',
  REPAYMENT_REVERSAL: 'POCKET_ADVANCE_REPAYMENT_REVERSAL',
} as const;

const OPEN_STATUSES = [
  POCKET_ADVANCE_STATUS.ACTIVE,
  POCKET_ADVANCE_STATUS.PARTIAL,
] as const;

type Db = Prisma.TransactionClient;

export class PocketAdvanceError extends Error {
  constructor(
    message: string,
    readonly status = 400,
    readonly code = 'POCKET_ADVANCE_INVALID'
  ) {
    super(message);
  }
}


function wholeRupiah(value: unknown, label = 'Nominal') {
  const amount = Number(value);
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new PocketAdvanceError(
      `${label} harus berupa rupiah bulat lebih dari 0`,
      400,
      'INVALID_RUPIAH_AMOUNT'
    );
  }
  return amount;
}

function transactionDate(value: Date | string, label = 'Tanggal') {
  const date = value instanceof Date ? new Date(value) : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new PocketAdvanceError(`${label} tidak valid`, 400, 'INVALID_DATE');
  }
  if (date.getTime() > Date.now() + 60_000) {
    throw new PocketAdvanceError(
      `${label} tidak boleh di masa depan`,
      400,
      'FUTURE_DATE'
    );
  }
  return date;
}

function isRetryable(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === 'P2034' || error.code === 'P2028')
  );
}

async function serializable<T>(work: (db: Db) => Promise<T>) {
  let latest: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await prisma.$transaction(work, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        timeout: 20_000,
      });
    } catch (error) {
      latest = error;
      if (!isRetryable(error) || attempt === 2) throw error;
    }
  }
  throw latest;
}

async function pocketState(db: Db, companyId: string) {
  const accounts = await computeAccountBalancesWithDb(db, companyId);
  const accountMap = new Map(accounts.map((account) => [account.id, account.balance]));
  const pockets = await getPocketBalances(companyId, {
    accountBalances: accountMap,
    db,
  });
  return {
    accounts,
    accountMap,
    pockets,
    pocketMap: new Map(pockets.map((pocket) => [pocket.id, pocket])),
  };
}

function ensureBalance(
  available: number,
  amount: number,
  label: string,
  code: string
) {
  if (Math.round(amount) > Math.round(available)) {
    throw new PocketAdvanceError(
      `Nominal melebihi saldo tersedia ${label}`,
      409,
      code
    );
  }
}

async function systemTransfer(
  db: Db,
  input: {
    companyId: string;
    userId: string;
    date: Date;
    amount: number;
    fromAccountId: string;
    toAccountId: string;
    description: string;
    purpose: string;
    reference: Record<string, unknown>;
  }
) {
  if (input.fromAccountId === input.toAccountId) return null;
  return db.accountTransfer.create({
    data: {
      companyId: input.companyId,
      createdById: input.userId,
      date: input.date,
      amount: input.amount,
      description: input.description,
      fromAccountId: input.fromAccountId,
      toAccountId: input.toAccountId,
      purpose: input.purpose,
      recommendationDetails: input.reference as Prisma.InputJsonValue,
    },
  });
}

const advanceInclude = {
  lenderPocket: {
    select: {
      id: true,
      name: true,
      color: true,
      minimumSafeBalance: true,
      accountId: true,
    },
  },
  borrowerPocket: {
    select: {
      id: true,
      name: true,
      color: true,
      minimumSafeBalance: true,
      accountId: true,
    },
  },
  repayments: {
    orderBy: [{ date: 'asc' as const }, { createdAt: 'asc' as const }],
  },
};

export function serializePocketAdvance<
  T extends {
    principalAmount: number;
    outstandingAmount: number;
    repayments: { amount: number; status: string }[];
  },
>(advance: T) {
  const confirmedPaid = advance.repayments
    .filter((payment) => payment.status === 'CONFIRMED')
    .reduce((sum, payment) => sum + payment.amount, 0);
  return {
    ...advance,
    paidAmount: confirmedPaid,
    remainingAmount: advance.outstandingAmount,
  };
}

export async function listPocketAdvances(companyId: string) {
  const advances = await prisma.pocketAdvance.findMany({
    where: { companyId },
    include: advanceInclude,
    orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
  });
  return advances.map(serializePocketAdvance);
}

export async function getPocketAdvance(companyId: string, id: string) {
  const advance = await prisma.pocketAdvance.findFirst({
    where: { id, companyId },
    include: advanceInclude,
  });
  return advance ? serializePocketAdvance(advance) : null;
}

export async function createPocketAdvance(input: {
  companyId: string;
  userId: string;
  lenderPocketId: string;
  borrowerPocketId: string;
  amount: number;
  date: Date | string;
  reason?: string | null;
}) {
  const amount = wholeRupiah(input.amount);
  const date = transactionDate(input.date);

  const result = await serializable(async (db) => {
    if (!input.lenderPocketId || !input.borrowerPocketId) {
      throw new PocketAdvanceError('Pilih kantong pemberi dan penerima');
    }
    if (input.lenderPocketId === input.borrowerPocketId) {
      throw new PocketAdvanceError(
        'Kantong pemberi dan penerima harus berbeda',
        400,
        'SAME_POCKET'
      );
    }

    const pockets = await db.allocationCategory.findMany({
      where: {
        companyId: input.companyId,
        id: { in: [input.lenderPocketId, input.borrowerPocketId] },
        kind: { not: 'UNALLOCATED' },
      },
      include: { account: true },
    });
    const lender = pockets.find((pocket) => pocket.id === input.lenderPocketId);
    const borrower = pockets.find((pocket) => pocket.id === input.borrowerPocketId);
    if (!lender?.account || !borrower?.account) {
      throw new PocketAdvanceError(
        'Kantong atau rekening terkait tidak valid',
        400,
        'INVALID_POCKET'
      );
    }

    const active = await db.pocketAdvance.findMany({
      where: {
        companyId: input.companyId,
        status: { in: [...OPEN_STATUSES] },
        borrowerPocketId: { not: null },
        lenderPocketId: { not: null },
      },
      select: { borrowerPocketId: true, lenderPocketId: true },
    });
    const edges = active
      .filter(
        (edge): edge is { borrowerPocketId: string; lenderPocketId: string } =>
          Boolean(edge.borrowerPocketId && edge.lenderPocketId)
      );
    if (
      wouldCreateAdvanceCycle(
        edges,
        borrower.id,
        lender.id
      )
    ) {
      throw new PocketAdvanceError(
        'Talangan ini akan membuat kewajiban antar kantong berputar',
        409,
        'POCKET_ADVANCE_CYCLE'
      );
    }

    const state = await pocketState(db, input.companyId);
    const lenderBalance = state.pocketMap.get(lender.id)?.displayBalance ?? 0;
    ensureBalance(
      lenderBalance,
      amount,
      lender.name,
      'INSUFFICIENT_LENDER_POCKET'
    );
    if (lender.accountId !== borrower.accountId) {
      ensureBalance(
        state.accountMap.get(lender.accountId!) ?? 0,
        amount,
        lender.account.name,
        'INSUFFICIENT_LENDER_ACCOUNT'
      );
    }

    const advance = await db.pocketAdvance.create({
      data: {
        companyId: input.companyId,
        lenderPocketId: lender.id,
        borrowerPocketId: borrower.id,
        lenderPocketName: lender.name,
        borrowerPocketName: borrower.name,
        lenderPocketColor: lender.color,
        borrowerPocketColor: borrower.color,
        lenderAccountId: lender.account.id,
        borrowerAccountId: borrower.account.id,
        lenderAccountName: lender.account.name,
        borrowerAccountName: borrower.account.name,
        principalAmount: amount,
        outstandingAmount: amount,
        status: POCKET_ADVANCE_STATUS.ACTIVE,
        reason: input.reason?.trim() || null,
        date,
        createdById: input.userId,
      },
    });

    const transfer = await systemTransfer(db, {
      companyId: input.companyId,
      userId: input.userId,
      date,
      amount,
      fromAccountId: lender.account.id,
      toAccountId: borrower.account.id,
      description: `Talangan ${lender.name} ke ${borrower.name}`,
      purpose: POCKET_ADVANCE_TRANSFER_PURPOSE.FUNDING,
      reference: { pocketAdvanceId: advance.id },
    });

    await db.allocationLedger.createMany({
      data: [
        {
          companyId: input.companyId,
          allocationCategoryId: lender.id,
          pocketAdvanceId: advance.id,
          date,
          amount: -amount,
          type: 'ADVANCE_OUT',
          note: `Talangan ke ${borrower.name}`,
        },
        {
          companyId: input.companyId,
          allocationCategoryId: borrower.id,
          pocketAdvanceId: advance.id,
          date,
          amount,
          type: 'ADVANCE_IN',
          note: `Talangan dari ${lender.name}`,
        },
      ],
    });

    return db.pocketAdvance.update({
      where: { id: advance.id },
      data: transfer ? { fundingTransferId: transfer.id } : {},
      include: advanceInclude,
    });
  });

  await invalidateCompanyData(input.companyId);
  return serializePocketAdvance(result);
}

export type PocketAdvanceRecommendation = {
  id: string;
  kind: 'POCKET_ADVANCE_REPAYMENT';
  borrowerPocketId: string;
  borrowerPocketName: string;
  borrowerPocketColor: string | null;
  fromAccountId: string;
  fromAccountName: string;
  amount: number;
  safeBalance: number;
  currentBalance: number;
  reason: string;
  status: 'PENDING';
  allocations: {
    pocketAdvanceId: string;
    lenderPocketName: string;
    lenderAccountId: string;
    lenderAccountName: string;
    amount: number;
  }[];
};

export async function getPocketAdvanceRecommendations(
  companyId: string
): Promise<PocketAdvanceRecommendation[]> {
  const [advances, accounts] = await Promise.all([
    prisma.pocketAdvance.findMany({
      where: { companyId, status: { in: [...OPEN_STATUSES] } },
      orderBy: [{ date: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    }),
    computeAccountBalancesWithDb(prisma, companyId),
  ]);
  if (!advances.length) return [];

  const accountMap = new Map(accounts.map((account) => [account.id, account]));
  const pockets = await getPocketBalances(companyId, {
    accountBalances: new Map(accounts.map((account) => [account.id, account.balance])),
  });
  const pocketMap = new Map(pockets.map((pocket) => [pocket.id, pocket]));
  const byBorrower = new Map<string, typeof advances>();
  for (const advance of advances) {
    if (!advance.borrowerPocketId) continue;
    const rows = byBorrower.get(advance.borrowerPocketId) ?? [];
    rows.push(advance);
    byBorrower.set(advance.borrowerPocketId, rows);
  }

  const recommendations: PocketAdvanceRecommendation[] = [];
  for (const [borrowerPocketId, rows] of byBorrower) {
    const pocket = pocketMap.get(borrowerPocketId);
    const category = await prisma.allocationCategory.findFirst({
      where: { id: borrowerPocketId, companyId },
      select: { minimumSafeBalance: true },
    });
    if (!pocket || category?.minimumSafeBalance == null || !pocket.accountId) continue;

    const safeBalance = Math.max(0, Math.floor(category.minimumSafeBalance));
    const accountBalance = Math.max(
      0,
      Math.floor(accountMap.get(pocket.accountId)?.balance ?? 0)
    );
    const totalOutstanding = rows.reduce(
      (sum, advance) => sum + advance.outstandingAmount,
      0
    );
    const amount = suggestedRepaymentAmount({
      borrowerBalance: pocket.displayBalance,
      minimumSafeBalance: safeBalance,
      outstandingAmount: totalOutstanding,
      accountBalance,
    });
    if (amount <= 0) continue;

    const allocations = allocateRepaymentOldestFirst(rows, amount).map((allocation) => {
      const advance = rows.find((row) => row.id === allocation.pocketAdvanceId)!;
      return {
        ...allocation,
        lenderPocketName: advance.lenderPocketName,
        lenderAccountId: advance.lenderAccountId,
        lenderAccountName: advance.lenderAccountName,
      };
    });
    recommendations.push({
      id: `pocket-advance:${borrowerPocketId}:${rows
        .map((row) => `${row.id}.${row.version}`)
        .join(':')}`,
      kind: 'POCKET_ADVANCE_REPAYMENT',
      borrowerPocketId,
      borrowerPocketName: rows[0].borrowerPocketName,
      borrowerPocketColor: rows[0].borrowerPocketColor,
      fromAccountId: rows[0].borrowerAccountId,
      fromAccountName: rows[0].borrowerAccountName,
      amount,
      safeBalance,
      currentBalance: pocket.displayBalance,
      reason: `Ada ${amount.toLocaleString('id-ID')} yang aman dikembalikan dari ${rows[0].borrowerPocketName}`,
      status: 'PENDING',
      allocations,
    });
  }
  return recommendations;
}

export async function repayPocketAdvances(input: {
  companyId: string;
  userId: string;
  borrowerPocketId: string;
  amount: number;
  date: Date | string;
  note?: string | null;
  requestKey: string;
}) {
  const amount = wholeRupiah(input.amount);
  const date = transactionDate(input.date);
  const requestKey = input.requestKey.trim();
  if (!requestKey || requestKey.length > 191) {
    throw new PocketAdvanceError(
      'Kunci idempotensi pengembalian wajib diisi dan maksimal 191 karakter',
      400,
      'INVALID_IDEMPOTENCY_KEY'
    );
  }

  let result;
  try {
    result = await serializable(async (db) => {
    const duplicate = await db.pocketAdvanceRepayment.findFirst({
      where: { companyId: input.companyId, idempotencyKey: requestKey },
      select: { id: true },
    });
    if (duplicate) {
      throw new PocketAdvanceError(
        'Permintaan pengembalian ini sudah diproses',
        409,
        'DUPLICATE_REPAYMENT_REQUEST'
      );
    }

    const borrower = await db.allocationCategory.findFirst({
      where: {
        id: input.borrowerPocketId,
        companyId: input.companyId,
        kind: { not: 'UNALLOCATED' },
      },
      include: { account: true },
    });
    if (!borrower?.account) {
      throw new PocketAdvanceError('Kantong peminjam tidak ditemukan', 404);
    }

    const advances = await db.pocketAdvance.findMany({
      where: {
        companyId: input.companyId,
        borrowerPocketId: borrower.id,
        status: { in: [...OPEN_STATUSES] },
        date: { lte: date },
      },
      orderBy: [{ date: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    });
    if (!advances.length) {
      throw new PocketAdvanceError(
        'Tidak ada talangan aktif yang dapat dikembalikan',
        409,
        'NO_ACTIVE_ADVANCE'
      );
    }

    const totalOutstanding = advances.reduce(
      (sum, advance) => sum + advance.outstandingAmount,
      0
    );
    if (amount > totalOutstanding) {
      throw new PocketAdvanceError(
        'Nominal melebihi total sisa talangan',
        409,
        'REPAYMENT_EXCEEDS_OUTSTANDING'
      );
    }

    const state = await pocketState(db, input.companyId);
    const currentBalance = state.pocketMap.get(borrower.id)?.displayBalance ?? 0;
    const safeBalance = borrower.minimumSafeBalance ?? 0;
    const available = Math.max(0, currentBalance - safeBalance);
    ensureBalance(
      available,
      amount,
      borrower.name,
      'REPAYMENT_BELOW_SAFE_BALANCE'
    );
    ensureBalance(
      state.accountMap.get(borrower.account.id) ?? 0,
      amount,
      borrower.account.name,
      'INSUFFICIENT_REPAYMENT_ACCOUNT'
    );

    const allocations = allocateRepaymentOldestFirst(advances, amount);
    const payments = [];
    for (const [allocationIndex, allocation] of allocations.entries()) {
      const advance = advances.find(
        (row) => row.id === allocation.pocketAdvanceId
      )!;
      if (!advance.lenderPocketId || !advance.borrowerPocketId) {
        throw new PocketAdvanceError(
          'Referensi kantong talangan sudah tidak tersedia',
          409,
          'ADVANCE_REFERENCE_MISSING'
        );
      }

      const payment = await db.pocketAdvanceRepayment.create({
        data: {
          pocketAdvanceId: advance.id,
          companyId: input.companyId,
          amount: allocation.amount,
          status: 'CONFIRMED',
          date,
          note: input.note?.trim() || null,
          createdById: input.userId,
          idempotencyKey: allocationIndex === 0 ? requestKey : null,
        },
      });
      const transfer = await systemTransfer(db, {
        companyId: input.companyId,
        userId: input.userId,
        date,
        amount: allocation.amount,
        fromAccountId: advance.borrowerAccountId,
        toAccountId: advance.lenderAccountId,
        description: `Pengembalian talangan ${advance.borrowerPocketName} ke ${advance.lenderPocketName}`,
        purpose: POCKET_ADVANCE_TRANSFER_PURPOSE.REPAYMENT,
        reference: {
          pocketAdvanceId: advance.id,
          advanceRepaymentId: payment.id,
        },
      });

      await db.allocationLedger.createMany({
        data: [
          {
            companyId: input.companyId,
            allocationCategoryId: advance.borrowerPocketId,
            pocketAdvanceId: advance.id,
            advanceRepaymentId: payment.id,
            date,
            amount: -allocation.amount,
            type: 'ADVANCE_REPAYMENT_OUT',
            note: `Pengembalian ke ${advance.lenderPocketName}`,
          },
          {
            companyId: input.companyId,
            allocationCategoryId: advance.lenderPocketId,
            pocketAdvanceId: advance.id,
            advanceRepaymentId: payment.id,
            date,
            amount: allocation.amount,
            type: 'ADVANCE_REPAYMENT_IN',
            note: `Pengembalian dari ${advance.borrowerPocketName}`,
          },
        ],
      });

      const outstandingAmount = advance.outstandingAmount - allocation.amount;
      await db.pocketAdvance.update({
        where: { id: advance.id, version: advance.version },
        data: {
          outstandingAmount,
          status:
            outstandingAmount === 0
              ? POCKET_ADVANCE_STATUS.SETTLED
              : POCKET_ADVANCE_STATUS.PARTIAL,
          version: { increment: 1 },
        },
      });
      payments.push(
        await db.pocketAdvanceRepayment.update({
          where: { id: payment.id },
          data: transfer ? { transferId: transfer.id } : {},
        })
      );
    }
    return { payments, allocations };
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      throw new PocketAdvanceError(
        'Permintaan pengembalian ini sudah diproses',
        409,
        'DUPLICATE_REPAYMENT_REQUEST'
      );
    }
    throw error;
  }

  await invalidateCompanyData(input.companyId);
  return result;
}

export async function reversePocketAdvanceRepayment(input: {
  companyId: string;
  userId: string;
  repaymentId: string;
}) {
  const result = await serializable(async (db) => {
    const payment = await db.pocketAdvanceRepayment.findFirst({
      where: { id: input.repaymentId, companyId: input.companyId },
      include: { pocketAdvance: true },
    });
    if (!payment) throw new PocketAdvanceError('Pembayaran tidak ditemukan', 404);
    if (payment.status !== 'CONFIRMED') {
      throw new PocketAdvanceError(
        'Pembayaran ini sudah direversal',
        409,
        'REPAYMENT_ALREADY_REVERSED'
      );
    }
    const advance = payment.pocketAdvance;
    if (!advance.lenderPocketId || !advance.borrowerPocketId) {
      throw new PocketAdvanceError(
        'Referensi kantong tidak tersedia untuk reversal',
        409,
        'ADVANCE_REFERENCE_MISSING'
      );
    }

    const state = await pocketState(db, input.companyId);
    ensureBalance(
      state.pocketMap.get(advance.lenderPocketId)?.displayBalance ?? 0,
      payment.amount,
      advance.lenderPocketName,
      'INSUFFICIENT_REVERSAL_POCKET'
    );
    if (advance.lenderAccountId !== advance.borrowerAccountId) {
      ensureBalance(
        state.accountMap.get(advance.lenderAccountId) ?? 0,
        payment.amount,
        advance.lenderAccountName,
        'INSUFFICIENT_REVERSAL_ACCOUNT'
      );
    }

    const date = new Date();
    const transfer = await systemTransfer(db, {
      companyId: input.companyId,
      userId: input.userId,
      date,
      amount: payment.amount,
      fromAccountId: advance.lenderAccountId,
      toAccountId: advance.borrowerAccountId,
      description: `Reversal pengembalian ${advance.lenderPocketName} ke ${advance.borrowerPocketName}`,
      purpose: POCKET_ADVANCE_TRANSFER_PURPOSE.REPAYMENT_REVERSAL,
      reference: { pocketAdvanceId: advance.id, advanceRepaymentId: payment.id },
    });

    await db.allocationLedger.createMany({
      data: [
        {
          companyId: input.companyId,
          allocationCategoryId: advance.lenderPocketId,
          pocketAdvanceId: advance.id,
          advanceRepaymentId: payment.id,
          date,
          amount: -payment.amount,
          type: 'ADVANCE_REPAYMENT_REVERSAL_OUT',
          note: 'Reversal pengembalian talangan',
        },
        {
          companyId: input.companyId,
          allocationCategoryId: advance.borrowerPocketId,
          pocketAdvanceId: advance.id,
          advanceRepaymentId: payment.id,
          date,
          amount: payment.amount,
          type: 'ADVANCE_REPAYMENT_REVERSAL_IN',
          note: 'Reversal pengembalian talangan',
        },
      ],
    });

    const outstandingAmount = advance.outstandingAmount + payment.amount;
    await db.pocketAdvance.update({
      where: { id: advance.id, version: advance.version },
      data: {
        outstandingAmount,
        status:
          outstandingAmount === advance.principalAmount
            ? POCKET_ADVANCE_STATUS.ACTIVE
            : POCKET_ADVANCE_STATUS.PARTIAL,
        version: { increment: 1 },
      },
    });
    return db.pocketAdvanceRepayment.update({
      where: { id: payment.id },
      data: {
        status: 'REVERSED',
        reversedAt: date,
        reversalTransferId: transfer?.id ?? null,
      },
    });
  });

  await invalidateCompanyData(input.companyId);
  return result;
}

export async function reversePocketAdvance(input: {
  companyId: string;
  userId: string;
  pocketAdvanceId: string;
}) {
  const result = await serializable(async (db) => {
    const advance = await db.pocketAdvance.findFirst({
      where: { id: input.pocketAdvanceId, companyId: input.companyId },
      include: { repayments: true },
    });
    if (!advance) throw new PocketAdvanceError('Talangan tidak ditemukan', 404);
    if (!OPEN_STATUSES.includes(advance.status as (typeof OPEN_STATUSES)[number])) {
      throw new PocketAdvanceError(
        'Hanya talangan aktif yang dapat direversal',
        409,
        'ADVANCE_NOT_REVERSIBLE'
      );
    }
    if (advance.repayments.some((payment) => payment.status === 'CONFIRMED')) {
      throw new PocketAdvanceError(
        'Reverse seluruh pengembalian terlebih dahulu',
        409,
        'ACTIVE_REPAYMENTS_EXIST'
      );
    }
    if (!advance.lenderPocketId || !advance.borrowerPocketId) {
      throw new PocketAdvanceError(
        'Referensi kantong tidak tersedia untuk reversal',
        409,
        'ADVANCE_REFERENCE_MISSING'
      );
    }

    const state = await pocketState(db, input.companyId);
    ensureBalance(
      state.pocketMap.get(advance.borrowerPocketId)?.displayBalance ?? 0,
      advance.principalAmount,
      advance.borrowerPocketName,
      'INSUFFICIENT_ADVANCE_REVERSAL_POCKET'
    );
    if (advance.lenderAccountId !== advance.borrowerAccountId) {
      ensureBalance(
        state.accountMap.get(advance.borrowerAccountId) ?? 0,
        advance.principalAmount,
        advance.borrowerAccountName,
        'INSUFFICIENT_ADVANCE_REVERSAL_ACCOUNT'
      );
    }

    const date = new Date();
    const transfer = await systemTransfer(db, {
      companyId: input.companyId,
      userId: input.userId,
      date,
      amount: advance.principalAmount,
      fromAccountId: advance.borrowerAccountId,
      toAccountId: advance.lenderAccountId,
      description: `Reversal talangan ${advance.borrowerPocketName} ke ${advance.lenderPocketName}`,
      purpose: POCKET_ADVANCE_TRANSFER_PURPOSE.FUNDING_REVERSAL,
      reference: { pocketAdvanceId: advance.id },
    });
    await db.allocationLedger.createMany({
      data: [
        {
          companyId: input.companyId,
          allocationCategoryId: advance.borrowerPocketId,
          pocketAdvanceId: advance.id,
          date,
          amount: -advance.principalAmount,
          type: 'ADVANCE_REVERSAL_OUT',
          note: 'Reversal pencairan talangan',
        },
        {
          companyId: input.companyId,
          allocationCategoryId: advance.lenderPocketId,
          pocketAdvanceId: advance.id,
          date,
          amount: advance.principalAmount,
          type: 'ADVANCE_REVERSAL_IN',
          note: 'Reversal pencairan talangan',
        },
      ],
    });

    return db.pocketAdvance.update({
      where: { id: advance.id, version: advance.version },
      data: {
        outstandingAmount: 0,
        status: POCKET_ADVANCE_STATUS.REVERSED,
        reversedAt: date,
        reversalTransferId: transfer?.id ?? null,
        version: { increment: 1 },
      },
      include: advanceInclude,
    });
  });

  await invalidateCompanyData(input.companyId);
  return serializePocketAdvance(result);
}

export async function hasOpenAdvanceForPocket(
  companyId: string,
  pocketId: string
) {
  return (
    (await prisma.pocketAdvance.count({
      where: {
        companyId,
        status: { in: [...OPEN_STATUSES] },
        OR: [{ lenderPocketId: pocketId }, { borrowerPocketId: pocketId }],
      },
    })) > 0
  );
}


export async function hasOpenAdvanceForAccount(
  companyId: string,
  accountId: string
) {
  return (
    (await prisma.pocketAdvance.count({
      where: {
        companyId,
        status: { in: [...OPEN_STATUSES] },
        OR: [{ lenderAccountId: accountId }, { borrowerAccountId: accountId }],
      },
    })) > 0
  );
}
