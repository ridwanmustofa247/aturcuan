import { describe, expect, it } from 'vitest';
import {
  buildIncomeTransferRecommendations,
  type AllocationRecommendationPosition,
} from './allocation-transfer-recommendations';

const accounts = [
  { id: 'a', name: 'Seabank', color: '#f97316', balance: 10_000_000 },
  { id: 'b', name: 'Bank Jago', color: '#eab308', balance: 10_000_000 },
  { id: 'c', name: 'Krom Bank', color: '#a855f7', balance: 10_000_000 },
  { id: 'unlinked', name: 'Rekening Lain', color: null, balance: 10_000_000 },
];

function position(
  accountId: string,
  targetAmount: number,
  incomeReceived = 0,
  allocationTransferIn = 0,
  allocationTransferOut = 0
): AllocationRecommendationPosition {
  const account = accounts.find((item) => item.id === accountId)!;
  return {
    accountId,
    accountName: account.name,
    accountColor: account.color,
    targetAmount,
    incomeReceived,
    allocationTransferIn,
    allocationTransferOut,
    targetBreakdown: [{ pocketName: `Kantong ${account.name}`, amount: targetAmount }],
  };
}

function summarize(
  recommendations: ReturnType<typeof buildIncomeTransferRecommendations>
) {
  return recommendations.map((recommendation) => ({
    from: recommendation.fromAccountId,
    to: recommendation.toAccountId,
    amount: recommendation.amount,
  }));
}

describe('buildIncomeTransferRecommendations', () => {
  it('membagi income pertama sesuai target snapshot 50/30/20', () => {
    expect(
      summarize(
        buildIncomeTransferRecommendations({
          positions: [
            position('a', 500_000, 1_000_000),
            position('b', 300_000),
            position('c', 200_000),
          ],
          accounts,
        })
      )
    ).toEqual([
      { from: 'a', to: 'b', amount: 300_000 },
      { from: 'a', to: 'c', amount: 200_000 },
    ]);
  });

  it('membawa kekurangan lama setelah satu saran dijalankan dan income baru masuk', () => {
    expect(
      summarize(
        buildIncomeTransferRecommendations({
          positions: [
            position('a', 1_000_000, 2_000_000, 0, 300_000),
            position('b', 600_000, 0, 300_000),
            position('c', 400_000),
          ],
          accounts,
        })
      )
    ).toEqual([
      { from: 'a', to: 'c', amount: 400_000 },
      { from: 'a', to: 'b', amount: 300_000 },
    ]);
  });

  it('menghasilkan transfer minimum ketika income berikutnya masuk ke rekening berbeda', () => {
    expect(
      summarize(
        buildIncomeTransferRecommendations({
          positions: [
            position('a', 1_000_000, 1_000_000, 0, 300_000),
            position('b', 600_000, 1_000_000, 300_000),
            position('c', 400_000),
          ],
          accounts,
        })
      )
    ).toEqual([
      { from: 'b', to: 'c', amount: 400_000 },
      { from: 'b', to: 'a', amount: 300_000 },
    ]);
  });

  it('mengalihkan kelebihan transfer ke rekening yang masih kekurangan', () => {
    expect(
      summarize(
        buildIncomeTransferRecommendations({
          positions: [
            position('a', 500_000, 1_000_000, 0, 500_000),
            position('b', 300_000, 0, 500_000),
            position('c', 200_000),
          ],
          accounts,
        })
      )
    ).toEqual([{ from: 'b', to: 'c', amount: 200_000 }]);
  });

  it('mempertahankan gabungan target lama dan target baru saat persentase berubah', () => {
    expect(
      summarize(
        buildIncomeTransferRecommendations({
          positions: [
            position('a', 1_100_000, 2_000_000, 0, 300_000),
            position('b', 550_000, 0, 300_000),
            position('c', 350_000),
          ],
          accounts,
        })
      )
    ).toEqual([
      { from: 'a', to: 'c', amount: 350_000 },
      { from: 'a', to: 'b', amount: 250_000 },
    ]);
  });

  it('mengabaikan income pada rekening tanpa target alokasi', () => {
    expect(
      buildIncomeTransferRecommendations({
        positions: [
          position('a', 500_000),
          position('b', 300_000),
          position('c', 200_000),
        ],
        accounts,
      })
    ).toEqual([]);
  });

  it('menyertakan rincian angka yang dipakai UI lihat perhitungan', () => {
    const [recommendation] = buildIncomeTransferRecommendations({
      positions: [
        position('a', 500_000, 1_000_000),
        position('b', 300_000),
        position('c', 200_000),
      ],
      accounts,
    });

    expect(recommendation.id).toBe('allocation:a:b');
    expect(recommendation.calculation).toMatchObject({
      trackedIncomeTotal: 1_000_000,
      from: { targetAmount: 500_000, actualAmount: 1_000_000, surplus: 500_000 },
      to: { targetAmount: 300_000, actualAmount: 0, deficit: 300_000 },
      suggestedAmount: 300_000,
    });
  });
});
