import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BenefitsGrid from '@/features/benefits/components/grids/BenefitsGrid';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

const benefit = { id: 'credit', name: 'Dining credit', status: 'active' as const, usage: 0, value: 10, periodStatus: 'ACTIVE', periodStart: '2026-11-01T00:00:00Z', periodEnd: '2026-12-01T00:00:00Z', resetCadence: 'MONTHLY' };
const render = (overrides = {}) => renderToStaticMarkup(createElement(BenefitsGrid, { benefits: [{ ...benefit, ...overrides }], onMarkUsed: vi.fn() }));

describe('benefit grid actions', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-01T12:00:00Z')); });
  afterEach(() => vi.useRealTimers());
  it('renders a visible Mark used label and explains the elapsed-time bar', () => {
    const html = render();
    expect(html).toContain('Mark used');
    expect(html).toContain('% of period elapsed');
    expect(html).toContain('Yearly use');
  });
  it('does not present stale ACTIVE periods as actionable', () => {
    const html = render({ periodEnd: '2026-11-01T00:00:00Z' });
    expect(html).toContain('Period ended');
    expect(html).not.toContain('Mark used');
    expect(html).not.toContain('>Available<');
  });
  it('does not offer future or used credits for claiming', () => {
    expect(render({ periodStart: '2026-12-01T00:00:00Z', periodEnd: '2027-01-01T00:00:00Z' })).not.toContain('Mark used');
    expect(render({ isUsed: true })).not.toContain('Mark used');
  });
  it('retains labeled multiplier entry and unlimited counters', () => {
    const multiplier = renderToStaticMarkup(createElement(BenefitsGrid, { benefits: [{ ...benefit, name: '3x points on Dining', usage: null }], onMarkUsed: vi.fn(), onOpenMultiplierEntry: vi.fn() }));
    expect(multiplier).toContain('Add Spend');
    expect(multiplier).not.toContain('Mark used');
    const unlimited = renderToStaticMarkup(createElement(BenefitsGrid, { benefits: [{ ...benefit, usage: null }], onMarkUsed: vi.fn(), onAdjustUnlimitedUsage: vi.fn() }));
    expect(unlimited).toContain('Add one use to Dining credit');
    expect(unlimited).not.toContain('Mark used');
  });
});
