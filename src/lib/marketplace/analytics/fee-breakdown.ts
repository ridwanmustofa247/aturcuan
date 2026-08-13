export type MarketplaceFeeBreakdownItem = {
  type: string;
  label: string;
  amount: number;
};

type FeeInput = {
  type?: string | null;
  label?: string | null;
  amount: number;
};

const FEE_TOLERANCE = 0.01;

function safeAmount(value: number) {
  return Number.isFinite(value) ? Math.abs(value) : 0;
}

export function groupMarketplaceFeeBreakdown(
  fees: FeeInput[]
): MarketplaceFeeBreakdownItem[] {
  const grouped = new Map<string, MarketplaceFeeBreakdownItem>();

  for (const fee of fees) {
    const amount = safeAmount(fee.amount);
    if (amount <= FEE_TOLERANCE) continue;

    const type = fee.type?.trim().toUpperCase() || 'OTHER';
    const label = fee.label?.trim() || 'Biaya marketplace';
    const key = `${type}\u0000${label.toLocaleLowerCase('id-ID')}`;
    const existing = grouped.get(key);

    if (existing) {
      existing.amount += amount;
    } else {
      grouped.set(key, { type, label, amount });
    }
  }

  return [...grouped.values()].sort(
    (left, right) => right.amount - left.amount || left.label.localeCompare(right.label, 'id-ID')
  );
}

export function reconcileMarketplaceFeeBreakdown(input: {
  fees: FeeInput[];
  total: number;
  fallbackLabel?: string;
}): MarketplaceFeeBreakdownItem[] {
  const total = safeAmount(input.total);
  if (total <= FEE_TOLERANCE) return [];

  const grouped = groupMarketplaceFeeBreakdown(input.fees);
  const detailedTotal = grouped.reduce((sum, fee) => sum + fee.amount, 0);
  const fallbackLabel = input.fallbackLabel || 'Biaya lain / estimasi';

  if (detailedTotal <= FEE_TOLERANCE) {
    return [{ type: 'OTHER', label: fallbackLabel, amount: total }];
  }

  // Official order totals are authoritative. If legacy detail rows exceed that
  // total, avoid showing a misleading breakdown and fall back to the verified sum.
  if (detailedTotal - total > FEE_TOLERANCE) {
    return [{ type: 'SETTLEMENT', label: 'Total potongan marketplace', amount: total }];
  }

  const remainder = total - detailedTotal;
  if (remainder > FEE_TOLERANCE) {
    return [
      ...grouped,
      { type: 'OTHER', label: fallbackLabel, amount: remainder },
    ];
  }

  return grouped;
}
