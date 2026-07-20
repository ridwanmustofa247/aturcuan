import { Prisma } from '@prisma/client';

type DecimalValue = Prisma.Decimal | string | number;

export type ProfitInput = {
  itemGrossSales: DecimalValue[];
  sellerDiscount: DecimalValue;
  platformDiscount: DecimalValue;
  refunds: DecimalValue[];
  fees: DecimalValue[];
  sellerShippingCost: DecimalValue;
  reimbursement: DecimalValue;
  costOfGoods: DecimalValue[];
  adSpend?: DecimalValue;
};

const decimal = (value: DecimalValue) => new Prisma.Decimal(value);
const sum = (values: DecimalValue[]) =>
  values.reduce<Prisma.Decimal>((total, value) => total.plus(decimal(value)), new Prisma.Decimal(0));

export function calculateProfit(input: ProfitInput) {
  const grossSales = sum(input.itemGrossSales);
  const sellerDiscount = decimal(input.sellerDiscount);
  const platformDiscount = decimal(input.platformDiscount);
  const refundAmount = sum(input.refunds);
  const marketplaceFee = sum(input.fees);
  const sellerShippingCost = decimal(input.sellerShippingCost);
  const reimbursement = decimal(input.reimbursement);
  const costOfGoods = sum(input.costOfGoods);
  const adSpend = decimal(input.adSpend ?? 0);

  // Platform-funded discounts do not reduce seller revenue. They remain exposed
  // separately so the UI can explain the buyer price versus seller settlement.
  const netRevenue = grossSales
    .minus(sellerDiscount)
    .minus(refundAmount)
    .minus(marketplaceFee)
    .minus(sellerShippingCost)
    .plus(reimbursement);
  const profitBeforeAds = netRevenue.minus(costOfGoods);
  const profitAfterAds = profitBeforeAds.minus(adSpend);

  return {
    grossSales,
    sellerDiscount,
    platformDiscount,
    refundAmount,
    marketplaceFee,
    sellerShippingCost,
    reimbursement,
    netRevenue,
    costOfGoods,
    adSpend,
    profitBeforeAds,
    profitAfterAds,
  };
}

export function calculateAdRatios(input: {
  spend: DecimalValue;
  attributedSales: DecimalValue;
  impressions: number;
  clicks: number;
  orders: number;
}) {
  const spend = decimal(input.spend);
  const sales = decimal(input.attributedSales);
  const ratio = (numerator: Prisma.Decimal, denominator: Prisma.Decimal) =>
    denominator.isZero() ? null : numerator.dividedBy(denominator);

  return {
    roas: ratio(sales, spend)?.toNumber() ?? null,
    acosPercent: ratio(spend, sales)?.times(100).toNumber() ?? null,
    ctrPercent: input.impressions > 0 ? (input.clicks / input.impressions) * 100 : null,
    cpc: input.clicks > 0 ? spend.dividedBy(input.clicks).toNumber() : null,
    conversionRatePercent: input.clicks > 0 ? (input.orders / input.clicks) * 100 : null,
  };
}
