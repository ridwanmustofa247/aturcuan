import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { findEffectiveAllocationPeriod } from './allocation-rules';

describe('findEffectiveAllocationPeriod', () => {
  it('memakai periode aturan terbaru yang tidak melewati bulan transaksi', async () => {
    const findFirst = vi.fn().mockResolvedValue({ period: '2026-07' });
    const db = { budgetAllocation: { findFirst } };

    await expect(
      findEffectiveAllocationPeriod(db as never, 'company-1', '2026-08')
    ).resolves.toBe('2026-07');

    expect(findFirst).toHaveBeenCalledWith({
      where: {
        companyId: 'company-1',
        period: { lte: '2026-08' },
      },
      orderBy: { period: 'desc' },
      select: { period: true },
    });
  });

  it('mengembalikan null bila belum pernah ada aturan alokasi', async () => {
    const db = {
      budgetAllocation: { findFirst: vi.fn().mockResolvedValue(null) },
    };

    await expect(
      findEffectiveAllocationPeriod(db as never, 'company-1', '2026-08')
    ).resolves.toBeNull();
  });
});
