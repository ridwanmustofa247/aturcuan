export type TransferRecommendation = {
  fromAccountId: string;
  fromAccountName: string;
  fromAccountColor: string | null;
  toAccountId: string;
  toAccountName: string;
  toAccountColor: string | null;
  amount: number;
  reason: string;
};

type AllocationPocketTarget = {
  accountId: string;
  accountName: string;
  accountColor: string | null;
  percentage: number;
};

type RecommendationAccount = {
  id: string;
  name: string;
  color: string | null;
  balance: number;
};

type RecommendationPool = {
  accountId: string;
  accountName: string;
  accountColor: string | null;
  amount: number;
  targetPercentage: number;
};

const EPS = 1;
const PAIR_SEPARATOR = '→';

/**
 * Balance current-period income across linked accounts.
 *
 * The calculation is intentionally account-based instead of source→destination
 * based. This means a partial transfer and a later income are reconciled from
 * each account's current net position, without producing circular suggestions.
 */
export function buildIncomeTransferRecommendations(params: {
  pockets: AllocationPocketTarget[];
  incomeByAccount: Map<string, number>;
  transferByPair: Map<string, number>;
  accounts: RecommendationAccount[];
}): TransferRecommendation[] {
  const accountMeta = new Map(params.accounts.map((account) => [account.id, account]));
  const targets = new Map<
    string,
    {
      accountId: string;
      accountName: string;
      accountColor: string | null;
      percentage: number;
    }
  >();

  for (const pocket of params.pockets) {
    if (!pocket.accountId || pocket.percentage <= 0) continue;
    const account = accountMeta.get(pocket.accountId);
    const current = targets.get(pocket.accountId);
    if (current) {
      current.percentage += pocket.percentage;
      continue;
    }
    targets.set(pocket.accountId, {
      accountId: pocket.accountId,
      accountName: pocket.accountName || account?.name || 'Rekening',
      accountColor: pocket.accountColor ?? account?.color ?? null,
      percentage: pocket.percentage,
    });
  }

  if (targets.size <= 1) return [];

  const totalPercentage = Array.from(targets.values()).reduce(
    (sum, target) => sum + target.percentage,
    0
  );
  if (totalPercentage <= EPS) return [];

  // Preserve the existing rule: income received by an unlinked account does
  // not participate in allocation transfer recommendations.
  let totalIncome = 0;
  const actualByAccount = new Map<string, number>();
  for (const accountId of targets.keys()) {
    const income = Math.max(0, params.incomeByAccount.get(accountId) || 0);
    actualByAccount.set(accountId, income);
    totalIncome += income;
  }
  if (totalIncome <= EPS) return [];

  // Only movements between two allocation-linked accounts affect this
  // reconciliation. Transfers to unrelated accounts keep their old behavior.
  for (const [pair, amount] of params.transferByPair) {
    if (amount <= EPS) continue;
    const separatorIndex = pair.indexOf(PAIR_SEPARATOR);
    if (separatorIndex <= 0) continue;
    const fromAccountId = pair.slice(0, separatorIndex);
    const toAccountId = pair.slice(separatorIndex + PAIR_SEPARATOR.length);
    if (!targets.has(fromAccountId) || !targets.has(toAccountId)) continue;

    actualByAccount.set(
      fromAccountId,
      (actualByAccount.get(fromAccountId) || 0) - amount
    );
    actualByAccount.set(
      toAccountId,
      (actualByAccount.get(toAccountId) || 0) + amount
    );
  }

  const surpluses: RecommendationPool[] = [];
  const deficits: RecommendationPool[] = [];

  for (const target of targets.values()) {
    const targetAmount = totalIncome * (target.percentage / 100);
    const actualAmount = actualByAccount.get(target.accountId) || 0;
    const difference = actualAmount - targetAmount;

    if (difference > EPS) {
      const availableBalance = Math.max(
        0,
        accountMeta.get(target.accountId)?.balance ?? difference
      );
      const actionableAmount = Math.min(difference, availableBalance);
      if (actionableAmount > EPS) {
        surpluses.push({
          accountId: target.accountId,
          accountName: target.accountName,
          accountColor: target.accountColor,
          amount: actionableAmount,
          targetPercentage: target.percentage,
        });
      }
    } else if (difference < -EPS) {
      deficits.push({
        accountId: target.accountId,
        accountName: target.accountName,
        accountColor: target.accountColor,
        amount: Math.abs(difference),
        targetPercentage: target.percentage,
      });
    }
  }

  surpluses.sort((a, b) => b.amount - a.amount);
  deficits.sort((a, b) => b.amount - a.amount);

  const recommendations: TransferRecommendation[] = [];
  let surplusIndex = 0;
  let deficitIndex = 0;

  while (surplusIndex < surpluses.length && deficitIndex < deficits.length) {
    const from = surpluses[surplusIndex];
    const to = deficits[deficitIndex];
    const amount = Math.min(from.amount, to.amount);

    if (amount > EPS) {
      recommendations.push({
        fromAccountId: from.accountId,
        fromAccountName: from.accountName,
        fromAccountColor: from.accountColor,
        toAccountId: to.accountId,
        toAccountName: to.accountName,
        toAccountColor: to.accountColor,
        amount,
        reason: `Posisi income di ${from.accountName} berlebih — ${to.accountName} masih kurang dari target ${to.targetPercentage}%`,
      });
      from.amount -= amount;
      to.amount -= amount;
    }

    if (from.amount <= EPS) surplusIndex += 1;
    if (to.amount <= EPS) deficitIndex += 1;
  }

  return recommendations
    .map((recommendation) => ({
      ...recommendation,
      amount: Math.round(recommendation.amount),
    }))
    .filter((recommendation) => recommendation.amount > EPS);
}
