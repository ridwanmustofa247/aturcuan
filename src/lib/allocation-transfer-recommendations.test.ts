import { describe, expect, it } from 'vitest';
import { buildIncomeTransferRecommendations } from './allocation-transfer-recommendations';

const accounts = [
  { id: 'a', name: 'Seabank', color: '#f97316', balance: 10_000_000 },
  { id: 'b', name: 'Bank Jago', color: '#eab308', balance: 10_000_000 },
  { id: 'c', name: 'Krom Bank', color: '#a855f7', balance: 10_000_000 },
  { id: 'unlinked', name: 'Rekening Lain', color: null, balance: 10_000_000 },
];

const pockets = [
  {
    accountId: 'a',
    accountName: 'Seabank',
    accountColor: '#f97316',
    percentage: 50,
  },
  {
    accountId: 'b',
    accountName: 'Bank Jago',
    accountColor: '#eab308',
    percentage: 30,
  },
  {
    accountId: 'c',
    accountName: 'Krom Bank',
    accountColor: '#a855f7',
    percentage: 20,
  },
];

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
  it('membagi income pertama sesuai target 50/30/20', () => {
    expect(
      summarize(
        buildIncomeTransferRecommendations({
          pockets,
          incomeByAccount: new Map([['a', 1_000_000]]),
          transferByPair: new Map(),
          accounts,
        })
      )
    ).toEqual([
      { from: 'a', to: 'b', amount: 300_000 },
      { from: 'a', to: 'c', amount: 200_000 },
    ]);
  });

  it('membawa kekurangan lama setelah hanya satu saran dijalankan', () => {
    expect(
      summarize(
        buildIncomeTransferRecommendations({
          pockets,
          incomeByAccount: new Map([['a', 2_000_000]]),
          transferByPair: new Map([['a→b', 300_000]]),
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
          pockets,
          incomeByAccount: new Map([
            ['a', 1_000_000],
            ['b', 1_000_000],
          ]),
          transferByPair: new Map([['a→b', 300_000]]),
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
          pockets,
          incomeByAccount: new Map([['a', 1_000_000]]),
          transferByPair: new Map([['a→b', 500_000]]),
          accounts,
        })
      )
    ).toEqual([{ from: 'b', to: 'c', amount: 200_000 }]);
  });

  it('menggabungkan beberapa kantong yang tertaut ke rekening yang sama', () => {
    expect(
      summarize(
        buildIncomeTransferRecommendations({
          pockets: [
            pockets[0],
            { ...pockets[1], percentage: 10 },
            { ...pockets[1], percentage: 20 },
            pockets[2],
          ],
          incomeByAccount: new Map([['a', 1_000_000]]),
          transferByPair: new Map([['a→b', 100_000]]),
          accounts,
        })
      )
    ).toEqual([
      { from: 'a', to: 'b', amount: 200_000 },
      { from: 'a', to: 'c', amount: 200_000 },
    ]);
  });

  it('mengabaikan income pada rekening tanpa kantong alokasi', () => {
    expect(
      buildIncomeTransferRecommendations({
        pockets,
        incomeByAccount: new Map([['unlinked', 1_000_000]]),
        transferByPair: new Map(),
        accounts,
      })
    ).toEqual([]);
  });
});
