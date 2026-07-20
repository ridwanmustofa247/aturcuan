import { describe, expect, it } from 'vitest';
import { calculateAdRatios, calculateProfit } from './calculations';

describe('calculateProfit', () => {
  it('memisahkan diskon platform dan menghitung laba setelah seluruh biaya', () => {
    const result = calculateProfit({
      itemGrossSales: ['100000', '50000'],
      sellerDiscount: '10000',
      platformDiscount: '5000',
      refunds: ['15000'],
      fees: ['7500', '2500'],
      sellerShippingCost: '5000',
      reimbursement: '2000',
      costOfGoods: ['40000', '20000'],
      adSpend: '12000',
    });

    expect(result.grossSales.toNumber()).toBe(150000);
    expect(result.platformDiscount.toNumber()).toBe(5000);
    expect(result.netRevenue.toNumber()).toBe(112000);
    expect(result.profitBeforeAds.toNumber()).toBe(52000);
    expect(result.profitAfterAds.toNumber()).toBe(40000);
  });

  it('menangani refund parsial dan reimbursement bernilai negatif', () => {
    const result = calculateProfit({
      itemGrossSales: ['100000'],
      sellerDiscount: 0,
      platformDiscount: 0,
      refunds: ['25000'],
      fees: ['5000'],
      sellerShippingCost: 0,
      reimbursement: '-1000',
      costOfGoods: ['30000'],
    });
    expect(result.netRevenue.toNumber()).toBe(69000);
    expect(result.profitBeforeAds.toNumber()).toBe(39000);
  });
});

describe('calculateAdRatios', () => {
  it('menghitung ROAS, ACOS, CTR, CPC, dan conversion rate', () => {
    expect(
      calculateAdRatios({
        spend: 10000,
        attributedSales: 50000,
        impressions: 1000,
        clicks: 100,
        orders: 10,
      })
    ).toEqual({
      roas: 5,
      acosPercent: 20,
      ctrPercent: 10,
      cpc: 100,
      conversionRatePercent: 10,
    });
  });

  it('tidak membagi dengan nol', () => {
    expect(
      calculateAdRatios({
        spend: 0,
        attributedSales: 0,
        impressions: 0,
        clicks: 0,
        orders: 0,
      })
    ).toEqual({
      roas: null,
      acosPercent: null,
      ctrPercent: null,
      cpc: null,
      conversionRatePercent: null,
    });
  });
});
