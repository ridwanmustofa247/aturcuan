import { describe, expect, it } from 'vitest';
import {
  groupMarketplaceFeeBreakdown,
  reconcileMarketplaceFeeBreakdown,
} from './fee-breakdown';

describe('marketplace fee breakdown', () => {
  it('menggabungkan jenis dan label biaya yang sama', () => {
    expect(
      groupMarketplaceFeeBreakdown([
        { type: 'service', label: 'Biaya layanan', amount: 3_000 },
        { type: 'SERVICE', label: 'Biaya layanan', amount: 2_000 },
        { type: 'transaction', label: 'Biaya transaksi', amount: 1_500 },
      ])
    ).toEqual([
      { type: 'SERVICE', label: 'Biaya layanan', amount: 5_000 },
      { type: 'TRANSACTION', label: 'Biaya transaksi', amount: 1_500 },
    ]);
  });

  it('menambahkan sisa biaya agar rincian sama dengan total resmi', () => {
    expect(
      reconcileMarketplaceFeeBreakdown({
        fees: [{ type: 'COMMISSION', label: 'Biaya komisi platform', amount: 7_000 }],
        total: 10_000,
      })
    ).toEqual([
      { type: 'COMMISSION', label: 'Biaya komisi platform', amount: 7_000 },
      { type: 'OTHER', label: 'Biaya lain / estimasi', amount: 3_000 },
    ]);
  });

  it('memakai total terverifikasi saat detail lama melebihi total resmi', () => {
    expect(
      reconcileMarketplaceFeeBreakdown({
        fees: [
          { type: 'COMMISSION', label: 'Biaya komisi', amount: 8_000 },
          { type: 'SERVICE', label: 'Biaya layanan', amount: 4_000 },
        ],
        total: 10_000,
      })
    ).toEqual([
      { type: 'SETTLEMENT', label: 'Total potongan marketplace', amount: 10_000 },
    ]);
  });

  it('memberi label estimasi ketika belum ada detail biaya', () => {
    expect(
      reconcileMarketplaceFeeBreakdown({
        fees: [],
        total: 7_000,
        fallbackLabel: 'Estimasi potongan marketplace',
      })
    ).toEqual([
      { type: 'OTHER', label: 'Estimasi potongan marketplace', amount: 7_000 },
    ]);
  });
});
