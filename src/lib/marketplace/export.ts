type MarketplaceExportData = {
  period: string;
  orders: Array<{
    orderNumber?: string | null;
    platform: string;
    shopName: string;
    status: string;
    orderedAt: string;
    grossSales: number;
    netRevenue: number;
    costOfGoods: number;
    profitBeforeAds: number;
  }>;
  campaigns: Array<{
    name: string;
    platform: string;
    shopName: string;
    spend: number;
    attributedSales: number;
    roas: number | null;
    acosPercent: number | null;
  }>;
};

export async function exportMarketplaceExcel(data: MarketplaceExportData) {
  const XLSX = await import('xlsx');
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet(
      data.orders.map((order) => ({
        'No. Pesanan': order.orderNumber ?? '-',
        Platform: order.platform,
        Toko: order.shopName,
        Status: order.status,
        Tanggal: new Date(order.orderedAt).toLocaleDateString('id-ID'),
        'Penjualan Kotor': order.grossSales,
        'Pendapatan Bersih': order.netRevenue,
        HPP: order.costOfGoods,
        'Laba sebelum Iklan': order.profitBeforeAds,
      }))
    ),
    'Pesanan'
  );
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet(
      data.campaigns.map((campaign) => ({
        Kampanye: campaign.name,
        Platform: campaign.platform,
        Toko: campaign.shopName,
        'Biaya Iklan': campaign.spend,
        'Penjualan Teratribusi': campaign.attributedSales,
        ROAS: campaign.roas,
        'ACOS (%)': campaign.acosPercent,
      }))
    ),
    'Iklan'
  );
  XLSX.writeFile(workbook, `marketplace-${data.period}.xlsx`);
}
