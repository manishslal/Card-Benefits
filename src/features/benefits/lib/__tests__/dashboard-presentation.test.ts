import { describe, expect, it } from 'vitest';
import { getAnnualFeeCents, getInitialDashboardView, getTodayBenefitAction } from '../dashboard-presentation';

describe('dashboard presentation', () => {
  it('opens Today by default while preserving explicit My Cards and History links', () => {
    expect(getInitialDashboardView('')).toBe('today');
    expect(getInitialDashboardView('?view=current')).toBe('current');
    expect(getInitialDashboardView('?view=history')).toBe('history');
    expect(getInitialDashboardView('?view=invalid')).toBe('today');
  });

  it('uses the catalog fee when no personal override exists', () => {
    expect(getAnnualFeeCents({ actualAnnualFee: null, defaultAnnualFee: 79500 })).toBe(79500);
    expect(getAnnualFeeCents({ actualAnnualFee: 0, defaultAnnualFee: 79500 })).toBe(0);
    expect(getAnnualFeeCents({ actualAnnualFee: null, defaultAnnualFee: null })).toBeNull();
  });

  it('only offers one-click use for known finite benefits', () => {
    expect(getTodayBenefitAction({ name: 'Dining credit', usage: 0 })).toBe('mark-used');
    expect(getTodayBenefitAction({ name: 'Lounge access', usage: null })).toBe('view-details');
    expect(getTodayBenefitAction({ name: '3x travel points', usage: null })).toBe('view-details');
    expect(getTodayBenefitAction(undefined)).toBe('view-details');
  });
});
