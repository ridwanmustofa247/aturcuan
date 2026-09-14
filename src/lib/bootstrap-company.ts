import { prisma } from '@/lib/prisma';
import type { Prisma } from '@prisma/client';
import {
  entitlementSeedFromSubscription,
  getOwnerEntitlementSubscription,
} from '@/lib/subscription/service';
import { resolveEffectivePlan } from '@/lib/subscription/trial';

export const TRANSFER_FEE_CATEGORY = { name: 'Biaya Transfer', type: 'EXPENSE', icon: 'ArrowLeftRight', color: '#f59e0b' };

const DEFAULT_EXPENSE_CATEGORIES = [
  { name: 'Makan & Minum', type: 'EXPENSE', icon: 'UtensilsCrossed', color: '#f97316' },
  { name: 'Belanja / Kebutuhan', type: 'EXPENSE', icon: 'ShoppingCart', color: '#a855f7' },
  { name: 'Transportasi', type: 'EXPENSE', icon: 'Car', color: '#06b6d4' },
  { name: 'Bayar Utang', type: 'EXPENSE', icon: 'HandCoins', color: '#f43f5e' },
  { name: 'Tagihan Rumah', type: 'EXPENSE', icon: 'Home', color: '#3b82f6' },
  { name: 'Berikan Piutang', type: 'EXPENSE', icon: 'HandCoins', color: '#fb7185' },
  { name: 'Gaji Karyawan', type: 'EXPENSE', icon: 'Users', color: '#8b5cf6' },
  { name: 'Hiburan', type: 'EXPENSE', icon: 'Gamepad2', color: '#ec4899' },
  { name: 'Kesehatan', type: 'EXPENSE', icon: 'HeartPulse', color: '#ef4444' },
  { name: 'Lain-lain', type: 'EXPENSE', icon: 'MoreHorizontal', color: '#6b7280' },
  { name: 'Operasional Usaha', type: 'EXPENSE', icon: 'Building2', color: '#2563eb' },
  TRANSFER_FEE_CATEGORY,
];

export const UNALLOCATED_POCKET_NAME = 'Belum Dialokasikan';
export const ALLOCATION_KIND = {
  USER: 'USER',
  UNALLOCATED: 'UNALLOCATED',
} as const;

const DEFAULT_INCOME_CATEGORIES = [
  { name: 'Gaji / Penghasilan', type: 'INCOME', icon: 'Wallet', color: '#22c55e' },
  { name: 'Penjualan / Omzet', type: 'INCOME', icon: 'ShoppingBag', color: '#10b981' },
  { name: 'Jasa / Freelance', type: 'INCOME', icon: 'Briefcase', color: '#14b8a6' },
  { name: 'Pendapatan Lain', type: 'INCOME', icon: 'Plus', color: '#84cc16' },
  { name: 'Terima Piutang', type: 'INCOME', icon: 'HandCoins', color: '#06b6d4' },
  { name: 'Terima Utang', type: 'INCOME', icon: 'HandCoins', color: '#38bdf8' },
];

export const DEBT_SETTLEMENT_CATEGORY = {
  UTANG: { name: 'Bayar Utang', type: 'EXPENSE' as const, icon: 'HandCoins', color: '#f43f5e' },
  PIUTANG: { name: 'Terima Piutang', type: 'INCOME' as const, icon: 'HandCoins', color: '#06b6d4' },
};

/** Categories for cash movement when a debt/receivable is created. */
export const DEBT_OPENING_CATEGORY = {
  UTANG: { name: 'Terima Utang', type: 'INCOME' as const, icon: 'HandCoins', color: '#38bdf8' },
  PIUTANG: { name: 'Berikan Piutang', type: 'EXPENSE' as const, icon: 'HandCoins', color: '#fb7185' },
};

export const DEFAULT_CATEGORY_NAMES = new Set([
  ...DEFAULT_INCOME_CATEGORIES.map((c) => c.name),
  ...DEFAULT_EXPENSE_CATEGORIES.map((c) => c.name),
]);

type BootstrapInput = {
  name: string;
  email: string;
  companyName: string;
  accountType?: 'INDIVIDUAL' | 'BUSINESS';
  phone?: string | null;
  address?: string | null;
  password?: string | null;
  avatar?: string | null;
};

const companySessionSelect = {
  id: true,
  name: true,
  logo: true,
  accountType: true,
} satisfies Prisma.CompanySelect;

const userWithMembershipInclude = {
  members: {
    include: {
      company: { select: companySessionSelect },
    },
    orderBy: { id: 'asc' as const },
  },
} satisfies Prisma.UserInclude;

export type UserWithMembership = Prisma.UserGetPayload<{
  include: typeof userWithMembershipInclude;
}>;

export type AccountType = 'INDIVIDUAL' | 'BUSINESS';

export async function createCompanyWorkspace(
  tx: Prisma.TransactionClient,
  userId: string,
  input: {
    companyName: string;
    accountType: AccountType;
    phone?: string | null;
    address?: string | null;
    subscription?: {
      plan?: string;
      status?: string;
      currentPeriodEnd?: Date | null;
      trialEndsAt?: Date | null;
      trialUsedAt?: Date | null;
      provider?: string | null;
    };
  }
) {
  const company = await tx.company.create({
    data: {
      name: input.companyName,
      accountType: input.accountType,
      phone: input.phone ?? null,
      address: input.address ?? null,
    },
  });

  await tx.member.create({
    data: {
      userId,
      companyId: company.id,
      role: 'OWNER',
    },
  });

  await tx.user.update({
    where: { id: userId },
    data: { activeCompanyId: company.id },
  });

  const allCategories = [
    ...DEFAULT_INCOME_CATEGORIES.map((cat, index) => ({ ...cat, sortOrder: index })),
    ...DEFAULT_EXPENSE_CATEGORIES.map((cat, index) => ({ ...cat, sortOrder: index })),
  ];
  await tx.category.createMany({
    data: allCategories.map((cat) => ({
      ...cat,
      companyId: company.id,
    })),
  });

  const sub = input.subscription;
  await tx.subscription.create({
    data: {
      companyId: company.id,
      plan: sub?.plan ?? 'FREE',
      status: sub?.status ?? 'ACTIVE',
      currentPeriodEnd: sub?.currentPeriodEnd ?? null,
      trialEndsAt: sub?.trialEndsAt ?? null,
      trialUsedAt: sub?.trialUsedAt ?? null,
      provider: sub?.provider ?? null,
    },
  });

  return company;
}

export async function bootstrapNewAccount(input: BootstrapInput): Promise<UserWithMembership> {
  const {
    name,
    email,
    companyName,
    accountType = 'BUSINESS',
    phone = null,
    address = null,
    password = null,
    avatar = null,
  } = input;

  const resolvedCompanyName = companyNameForAccountType(accountType, name, companyName);
  if (!resolvedCompanyName) {
    throw new Error('Nama perusahaan wajib diisi');
  }

  return prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        name,
        email,
        password,
        avatar,
      },
    });

    await createCompanyWorkspace(tx, user.id, {
      companyName: resolvedCompanyName,
      accountType,
      phone,
      address,
    });

    return tx.user.findUniqueOrThrow({
      where: { id: user.id },
      include: userWithMembershipInclude,
    });
  });
}

export function companyNameForAccountType(
  accountType: AccountType,
  name: string,
  companyName?: string
) {
  const trimmedName = name.trim();
  if (accountType === 'BUSINESS') {
    return companyName?.trim() || '';
  }
  return trimmedName ? `Keuangan Pribadi ${trimmedName}` : 'Keuangan Pribadi';
}

export async function findUserWithMembership(email: string) {
  return prisma.user.findUnique({
    where: { email },
    include: userWithMembershipInclude,
  });
}

export async function findUserWithMembershipById(userId: string) {
  return prisma.user.findUnique({
    where: { id: userId },
    include: userWithMembershipInclude,
  });
}

/** Google sign-in: create user only if new; never auto-create company. */
export async function ensureGoogleUser(input: {
  name: string;
  email: string;
  image?: string | null;
}): Promise<UserWithMembership> {
  const existing = await findUserWithMembership(input.email);

  if (existing) {
    const updates: { avatar?: string; emailVerified?: Date } = {};
    // Sync Google photo when empty, or when previous avatar was also a Google URL.
    // Don't overwrite a locally uploaded avatar (/uploads/...).
    const canSyncGoogleAvatar =
      Boolean(input.image) &&
      (!existing.avatar ||
        existing.avatar.includes('googleusercontent.com') ||
        existing.avatar.includes('ggpht.com'));
    if (canSyncGoogleAvatar && existing.avatar !== input.image) {
      updates.avatar = input.image!;
    }
    if (!existing.emailVerified) {
      updates.emailVerified = new Date();
    }
    if (Object.keys(updates).length > 0) {
      return prisma.user.update({
        where: { id: existing.id },
        data: updates,
        include: userWithMembershipInclude,
      });
    }
    return existing;
  }

  return prisma.user.create({
    data: {
      name: input.name,
      email: input.email,
      password: null,
      avatar: input.image || null,
      emailVerified: new Date(),
    },
    include: userWithMembershipInclude,
  });
}

export async function completeUserOnboarding(
  userId: string,
  input: {
    name: string;
    accountType: AccountType;
    companyName?: string;
    phone?: string;
    address?: string;
  }
) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { members: { take: 1 } },
  });

  if (!user) {
    throw new Error('User tidak ditemukan');
  }

  if (user.members.length > 0) {
    const existing = await findUserWithMembershipById(userId);
    if (!existing) {
      throw new Error('User tidak ditemukan');
    }
    return existing;
  }

  const companyName = companyNameForAccountType(
    input.accountType,
    input.name,
    input.companyName
  );

  if (!companyName) {
    throw new Error('Nama perusahaan wajib diisi');
  }

  return prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: { name: input.name.trim() },
    });

    await createCompanyWorkspace(tx, userId, {
      companyName,
      accountType: input.accountType,
      phone: input.phone?.trim() || null,
      address: input.address?.trim() || null,
    });

    return tx.user.findUniqueOrThrow({
      where: { id: userId },
      include: userWithMembershipInclude,
    });
  });
}

export function mapUserToSession(
  user: UserWithMembership,
  preferredCompanyId?: string | null
) {
  const membership =
    (preferredCompanyId
      ? user.members.find((m) => m.companyId === preferredCompanyId)
      : undefined) ?? user.members[0];

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    image: user.avatar,
    isSuperAdmin: user.isSuperAdmin,
    adminRole: user.adminRole,
    adminAccessEnabled: user.adminAccessEnabled,
    authVersion: user.authVersion,
    companyId: membership?.companyId || null,
    companyName: membership?.company?.name || null,
    companyLogo: membership?.company?.logo || null,
    accountType: membership?.company?.accountType || null,
    role: membership?.role || null,
  };
}

export function userNeedsOnboarding(user: UserWithMembership) {
  return user.members.length === 0;
}

/** Create another owned workspace; inherits owner Business/Pro entitlement when available. */
export async function createAdditionalWorkspace(
  userId: string,
  input: {
    name: string;
    accountType: AccountType;
    phone?: string | null;
    address?: string | null;
  }
) {
  const workspaceName = input.name.trim();
  if (!workspaceName || workspaceName.length < 2) {
    throw new Error('Nama workspace minimal 2 karakter');
  }

  if (input.accountType !== 'INDIVIDUAL' && input.accountType !== 'BUSINESS') {
    throw new Error('Tipe akun tidak valid');
  }

  const ownerSub = await getOwnerEntitlementSubscription(userId);
  const effective = ownerSub ? resolveEffectivePlan(ownerSub) : 'FREE';
  const seed =
    ownerSub && (effective === 'BUSINESS' || effective === 'PRO')
      ? entitlementSeedFromSubscription(ownerSub)
      : null;

  return prisma.$transaction(async (tx) => {
    const company = await createCompanyWorkspace(tx, userId, {
      companyName: workspaceName,
      accountType: input.accountType,
      phone: input.phone ?? null,
      address: input.address ?? null,
      subscription: seed
        ? {
            plan: seed.plan,
            status: seed.status,
            currentPeriodEnd: seed.currentPeriodEnd,
            trialEndsAt: seed.trialEndsAt,
            trialUsedAt: seed.trialUsedAt,
            provider: 'owner_entitlement',
          }
        : { plan: 'FREE', status: 'ACTIVE', provider: null },
    });

    return tx.company.findUniqueOrThrow({
      where: { id: company.id },
      include: {
        subscription: true,
        members: { where: { userId }, take: 1 },
      },
    });
  });
}

/** Ensure settlement categories exist for existing companies. */
export async function ensureDebtSettlementCategories(companyId: string) {
  const needed = [DEBT_SETTLEMENT_CATEGORY.UTANG, DEBT_SETTLEMENT_CATEGORY.PIUTANG];
  for (const cat of needed) {
    const existing = await prisma.category.findFirst({
      where: { companyId, name: cat.name, type: cat.type },
    });
    if (!existing) {
      await prisma.category.create({
        data: {
          companyId,
          name: cat.name,
          type: cat.type,
          icon: cat.icon,
          color: cat.color,
        },
      });
    }
  }

  const expense = await prisma.category.findFirst({
    where: {
      companyId,
      name: DEBT_SETTLEMENT_CATEGORY.UTANG.name,
      type: 'EXPENSE',
    },
  });
  const income = await prisma.category.findFirst({
    where: {
      companyId,
      name: DEBT_SETTLEMENT_CATEGORY.PIUTANG.name,
      type: 'INCOME',
    },
  });

  if (!expense || !income) {
    throw new Error('Gagal menyiapkan kategori pelunasan utang/piutang');
  }

  return { expenseCategoryId: expense.id, incomeCategoryId: income.id };
}

/** Ensure opening (cash disbursement/receipt) categories exist for existing companies. */
export async function ensureDebtOpeningCategories(companyId: string) {
  const needed = [DEBT_OPENING_CATEGORY.UTANG, DEBT_OPENING_CATEGORY.PIUTANG];
  for (const cat of needed) {
    const existing = await prisma.category.findFirst({
      where: { companyId, name: cat.name, type: cat.type },
    });
    if (!existing) {
      await prisma.category.create({
        data: {
          companyId,
          name: cat.name,
          type: cat.type,
          icon: cat.icon,
          color: cat.color,
        },
      });
    }
  }

  const income = await prisma.category.findFirst({
    where: {
      companyId,
      name: DEBT_OPENING_CATEGORY.UTANG.name,
      type: 'INCOME',
    },
  });
  const expense = await prisma.category.findFirst({
    where: {
      companyId,
      name: DEBT_OPENING_CATEGORY.PIUTANG.name,
      type: 'EXPENSE',
    },
  });

  if (!expense || !income) {
    throw new Error('Gagal menyiapkan kategori pembukaan utang/piutang');
  }

  return { incomeCategoryId: income.id, expenseCategoryId: expense.id };
}
