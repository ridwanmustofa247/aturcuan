import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ create: vi.fn(), findUnique: vi.fn() }));
vi.mock('@/lib/prisma', () => ({
  prisma: { apiIdempotencyKey: { create: mocks.create, findUnique: mocks.findUnique } },
}));

import { claimMobileIdempotency } from './idempotency';

describe('mobile idempotency claim', () => {
  it('requires a valid key and scope for a mobile mutation', async () => {
    await expect(claimMobileIdempotency({ companyId: 'c', userId: 'u', key: null, scope: null, requestHash: null })).resolves.toEqual({ ok: false, reason: 'missing' });
  });

  it('records a fresh request once', async () => {
    mocks.create.mockResolvedValue({ id: 'one' });
    await expect(claimMobileIdempotency({ companyId: 'company', userId: 'user', key: 'key-123456789012', scope: 'POST:/api/transactions', requestHash: 'same-body' })).resolves.toEqual({ ok: true });
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ scope: 'mobile:user:company:POST:/api/transactions' }) }));
  });

  it('rejects a repeated key rather than executing a second mutation', async () => {
    mocks.create.mockRejectedValue(new Error('unique conflict'));
    mocks.findUnique.mockResolvedValue({ requestHash: 'same-body' });
    await expect(claimMobileIdempotency({ companyId: 'company', userId: 'user', key: 'key-123456789012', scope: 'POST:/api/transactions', requestHash: 'same-body' })).resolves.toEqual({ ok: false, reason: 'duplicate' });
  });
});
