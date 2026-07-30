export type AllocationRecommendationAccountCalculation = {
  accountId: string;
  accountName: string;
  targetAmount: number;
  incomeReceived: number;
  allocationTransferIn: number;
  allocationTransferOut: number;
  actualAmount: number;
  difference: number;
  targetBreakdown: {
    pocketName: string;
    amount: number;
  }[];
};

export type TransferRecommendationCalculation = {
  trackedIncomeTotal: number;
  from: AllocationRecommendationAccountCalculation & {
    availableBalance: number;
    surplus: number;
  };
  to: AllocationRecommendationAccountCalculation & {
    deficit: number;
  };
  suggestedAmount: number;
};

export type TransferRecommendation = {
  id: string;
  fromAccountId: string;
  fromAccountName: string;
  fromAccountColor: string | null;
  toAccountId: string;
  toAccountName: string;
  toAccountColor: string | null;
  amount: number;
  reason: string;
  status: 'PENDING';
  calculation: TransferRecommendationCalculation;
};

export type AllocationRecommendationPosition = {
  accountId: string;
  accountName: string;
  accountColor: string | null;
  targetAmount: number;
  incomeReceived: number;
  allocationTransferIn: number;
  allocationTransferOut: number;
  targetBreakdown: {
    pocketName: string;
    amount: number;
  }[];
};

type RecommendationAccount = {
  id: string;
  name: string;
  color: string | null;
  balance: number;
};

type RecommendationPool = {
  position: AllocationRecommendationPosition;
  calculation: AllocationRecommendationAccountCalculation;
  amount: number;
};

const EPS = 1;

function accountCalculation(
  position: AllocationRecommendationPosition
): AllocationRecommendationAccountCalculation {
  const actualAmount =
    position.incomeReceived +
    position.allocationTransferIn -
    position.allocationTransferOut;
  return {
    accountId: position.accountId,
    accountName: position.accountName,
    targetAmount: position.targetAmount,
    incomeReceived: position.incomeReceived,
    allocationTransferIn: position.allocationTransferIn,
    allocationTransferOut: position.allocationTransferOut,
    actualAmount,
    difference: actualAmount - position.targetAmount,
    targetBreakdown: position.targetBreakdown,
  };
}

/**
 * Balance all tracked income snapshots across linked accounts.
 *
 * Positions already contain frozen target amounts and only allocation-tagged
 * transfers. Because the input is not month-scoped, unfinished deficits carry
 * forward until a linked transfer settles them.
 */
export function buildIncomeTransferRecommendations(params: {
  positions: AllocationRecommendationPosition[];
  accounts: RecommendationAccount[];
}): TransferRecommendation[] {
  const accountMeta = new Map(params.accounts.map((account) => [account.id, account]));
  const trackedIncomeTotal = params.positions.reduce(
    (sum, position) => sum + position.incomeReceived,
    0
  );
  if (trackedIncomeTotal <= EPS || params.positions.length <= 1) return [];

  const surpluses: RecommendationPool[] = [];
  const deficits: RecommendationPool[] = [];

  for (const position of params.positions) {
    const calculation = accountCalculation(position);
    if (calculation.difference > EPS) {
      const availableBalance = Math.max(
        0,
        accountMeta.get(position.accountId)?.balance ?? calculation.difference
      );
      const actionableAmount = Math.min(calculation.difference, availableBalance);
      if (actionableAmount > EPS) {
        surpluses.push({ position, calculation, amount: actionableAmount });
      }
    } else if (calculation.difference < -EPS) {
      deficits.push({
        position,
        calculation,
        amount: Math.abs(calculation.difference),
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
      const roundedAmount = Math.round(amount);
      const availableBalance = Math.max(
        0,
        accountMeta.get(from.position.accountId)?.balance ?? from.calculation.difference
      );
      recommendations.push({
        id: `allocation:${from.position.accountId}:${to.position.accountId}`,
        fromAccountId: from.position.accountId,
        fromAccountName: from.position.accountName,
        fromAccountColor: from.position.accountColor,
        toAccountId: to.position.accountId,
        toAccountName: to.position.accountName,
        toAccountColor: to.position.accountColor,
        amount: roundedAmount,
        reason: `${from.position.accountName} berlebih ${Math.round(
          Math.max(0, from.calculation.difference)
        ).toLocaleString('id-ID')} — ${to.position.accountName} masih kurang ${Math.round(
          Math.abs(Math.min(0, to.calculation.difference))
        ).toLocaleString('id-ID')}`,
        status: 'PENDING',
        calculation: {
          trackedIncomeTotal,
          from: {
            ...from.calculation,
            availableBalance,
            surplus: Math.max(0, from.calculation.difference),
          },
          to: {
            ...to.calculation,
            deficit: Math.abs(Math.min(0, to.calculation.difference)),
          },
          suggestedAmount: roundedAmount,
        },
      });
      from.amount -= amount;
      to.amount -= amount;
    }

    if (from.amount <= EPS) surplusIndex += 1;
    if (to.amount <= EPS) deficitIndex += 1;
  }

  return recommendations.filter((recommendation) => recommendation.amount > EPS);
}
