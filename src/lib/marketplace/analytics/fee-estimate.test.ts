import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MARKETPLACE_FEE_RATE,
  averageMarketplaceFeeRate,
  estimateMarketplaceFee,
} from './calculations';

describe('marketplace fee estimate', () => {
  it('menghitung rata-rata fee rate dari pesanan settled', () => {
    expect(
      averageMarketplaceFeeRate([
        {
          marketplaceFee: 7000,
          grossSales: 100000,
          sellerDiscount: 0,
        },
        {
          marketplaceFee: 14000,
          grossSales: 200000,
          sellerDiscount: 0,
        },
      ])
    ).toBeCloseTo(0.07, 5);
  });

  it('menggunakan fallback jika belum ada riwayat fee', () => {
    expect(averageMarketplaceFeeRate([])).toBe(DEFAULT_MARKETPLACE_FEE_RATE);
  });

  it('mengestimasi potongan dari basis penjualan bersih diskon', () => {
    expect(
      estimateMarketplaceFee({
        grossSales: 100000,
        sellerDiscount: 10000,
        feeRate: 0.1,
      }).toNumber()
    ).toBe(9000);
  });
});
