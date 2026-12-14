import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const db = vi.hoisted(() => ({
  userBenefit: { findUnique: vi.fn() },
  benefitUsageRecord: { findMany: vi.fn() },
}));
vi.mock('@/shared/lib/prisma', () => ({ prisma: db }));
vi.mock('@/lib/error-logging', () => ({ logSafeError: vi.fn() }));

import { GET } from '@/app/api/benefits/[id]/status/route';

const benefit = {
  id: 'benefit-b', userCardId: 'card-b', name: 'Credit', type: 'CREDIT',
  stickerValue: 12000, resetCadence: 'MONTHLY',
  userCard: {
    createdAt: new Date('2025-01-01T00:00:00Z'),
    player: { userId: 'user-b' },
    masterCard: { id: 'master-b', cardName: 'Card', issuer: 'Issuer' },
  },
};

function request(userId?: string, cardId = 'card-b') {
  return new NextRequest(`http://localhost/api/benefits/benefit-b/status?userCardId=${cardId}`, {
    headers: userId ? { 'x-user-id': userId } : {},
  });
}
const params = { params: Promise.resolve({ id: 'benefit-b' }) };

beforeEach(() => {
  vi.clearAllMocks();
  db.userBenefit.findUnique.mockResolvedValue(benefit);
  db.benefitUsageRecord.findMany.mockResolvedValue([]);
});

describe('benefit status ownership', () => {
  it('does not reveal another account’s benefit or query its claims', async () => {
    const response = await GET(request('user-a'), params);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ success: false, error: 'NOT_FOUND', message: 'Benefit not found', statusCode: 404 });
    expect(db.benefitUsageRecord.findMany).not.toHaveBeenCalled();
    expect(db.userBenefit.findUnique).toHaveBeenCalledWith(expect.objectContaining({
      include: expect.objectContaining({ userCard: { include: expect.objectContaining({ player: { select: { userId: true } } }) } }),
    }));
  });

  it('allows the card owner to see their benefit status', async () => {
    const response = await GET(request('user-b'), params);
    expect(response.status).toBe(200);
    expect((await response.json()).benefit.id).toBe('benefit-b');
    expect(db.benefitUsageRecord.findMany).toHaveBeenCalledTimes(2);
  });

  it('excludes other accounts’ claims from current totals and recent history', async () => {
    const now = new Date();
    const current = [
      { userId: 'user-b', usageDate: now, usageAmount: 2, notes: 'owner current' },
      { userId: 'user-a', usageDate: now, usageAmount: 99, notes: 'other current' },
    ];
    const recent = [
      { userId: 'user-b', usageDate: new Date('2024-01-01'), usageAmount: 3, notes: 'owner history' },
      { userId: 'user-a', usageDate: new Date('2024-01-01'), usageAmount: 98, notes: 'other history' },
    ];
    db.benefitUsageRecord.findMany.mockImplementation(async ({ where }) => {
      const records = where.usageDate.gte ? current : recent;
      return where.userId ? records.filter(record => record.userId === where.userId) : records;
    });

    const response = await GET(request('user-b'), params);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.currentPeriod.amountClaimed).toBe(200);
    expect(body.recentClaims).toHaveLength(1);
    expect(body.recentClaims[0].notes).toBe('owner history');
  });

  it('rejects a mismatched card without looking up claims', async () => {
    const response = await GET(request('user-b', 'another-card'), params);
    expect(response.status).toBe(404);
    expect(db.benefitUsageRecord.findMany).not.toHaveBeenCalled();
  });

  it('requires authentication before looking up a benefit', async () => {
    const response = await GET(request(), params);
    expect(response.status).toBe(401);
    expect(db.userBenefit.findUnique).not.toHaveBeenCalled();
  });

  it('returns the same response for a missing benefit', async () => {
    db.userBenefit.findUnique.mockResolvedValueOnce(null);
    const response = await GET(request('user-b'), params);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ success: false, error: 'NOT_FOUND', message: 'Benefit not found', statusCode: 404 });
    expect(db.benefitUsageRecord.findMany).not.toHaveBeenCalled();
  });
});
