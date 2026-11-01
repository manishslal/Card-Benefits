import { describe, expect, it } from 'vitest';
import { getBenefitAvailability } from '@/lib/benefit-availability';

const now = new Date('2026-11-01T12:00:00Z');
describe('benefit availability', () => {
  it('treats the period end as exclusive even if persisted ACTIVE', () => {
    expect(getBenefitAvailability({ periodStatus: 'ACTIVE', periodEnd: now.toISOString(), status: 'active' }, now)).toBe('ended');
    expect(getBenefitAvailability({ periodEnd: '2026-11-01T11:59:59Z' }, now)).toBe('ended');
  });
  it('keeps future periods unavailable until their start', () => {
    expect(getBenefitAvailability({ periodStart: '2026-12-01T00:00:00Z', periodStatus: 'ACTIVE' }, now)).toBe('upcoming');
    expect(getBenefitAvailability({ periodStart: now.toISOString(), periodEnd: '2026-12-01T00:00:00Z' }, now)).toBe('available');
  });
  it('respects persisted closed periods and legacy statuses without dates', () => {
    expect(getBenefitAvailability({ periodStatus: 'EXPIRED' }, now)).toBe('ended');
    expect(getBenefitAvailability({ status: 'expired' }, now)).toBe('ended');
    expect(getBenefitAvailability({ status: 'pending' }, now)).toBe('unavailable');
    expect(getBenefitAvailability({ status: 'expiring' }, now)).toBe('available');
    expect(getBenefitAvailability({ status: 'active' }, now)).toBe('available');
  });
  it('uses legacy expiration dates but prefers engine period dates', () => {
    expect(getBenefitAvailability({ expirationDate: '2026-10-01' }, now)).toBe('ended');
    expect(getBenefitAvailability({ expirationDate: '2026-10-01', periodEnd: '2026-12-01' }, now)).toBe('available');
  });
  it('fails closed for invalid dates rather than offering a claim', () => {
    expect(getBenefitAvailability({ periodEnd: 'invalid' }, now)).toBe('unavailable');
  });
});
