import { describe, expect, it } from 'vitest';
import { getTodaySections, getDeadlineLabel, type TodayBenefit, type TodaySections } from '../todayBenefits';

const now = new Date('2026-11-01T12:00:00Z');
const benefit = (id: string, end: string | null, extra: Partial<TodayBenefit> = {}): TodayBenefit => ({
  id, periodEnd: end, periodStart: '2026-10-01T00:00:00Z', name: id,
  type: 'StatementCredit', stickerValue: 1000, isUsed: false, resetCadence: 'Monthly',
  claimedAt: null, daysLeft: 999, cardName: 'Example card', cardIssuer: 'Example', userCardId: 'card', ...extra,
});
const sections = (items: TodayBenefit[]): TodaySections => ({ urgent: items, availableThisMonth: [], upcomingResets: [], recentlyUsed: [] });

describe('Today expiration priorities', () => {
  it('sorts across API buckets by actual deadline, ignoring stale daysLeft', () => {
    const input = sections([benefit('later', '2026-11-06T18:00:00Z')]);
    input.availableThisMonth = [benefit('first', '2026-11-02T18:00:00Z')];
    expect(getTodaySections(input, now).urgent.map(b => b.id)).toEqual(['first', 'later']);
  });
  it('excludes used, expired, future-period and malformed dates from available actions', () => {
    const input = sections([
      benefit('used', '2026-11-03T18:00:00Z', { isUsed: true }),
      benefit('expired', '2026-11-01T11:59:59Z'),
      benefit('future', '2026-11-03T18:00:00Z', { periodStart: '2026-11-02T00:00:00Z' }),
      benefit('invalid-end', 'bad-date'),
      benefit('invalid-start', '2026-11-03T18:00:00Z', { periodStart: 'bad-date' }),
    ]);
    expect(getTodaySections(input, now).urgent).toEqual([]);
  });
  it('removes an action at its exact expiration boundary', () => {
    const input = sections([benefit('ending-now', now.toISOString())]);
    expect(getTodaySections(input, now).urgent).toEqual([]);
    expect(getDeadlineLabel(now.toISOString(), now, 'UTC')).toBe('Period ended · Nov 1, 2026');
  });
  it('keeps longer deadlines and undated benefits outside the urgent section', () => {
    const output = getTodaySections(sections([
      benefit('later', '2026-11-20T18:00:00Z'), benefit('undated', null),
    ]), now);
    expect(output.urgent).toEqual([]);
    expect(output.availableThisMonth.map(b => b.id)).toEqual(['later', 'undated']);
  });
  it('deduplicates repeated API items without mutating the response', () => {
    const first = benefit('same', '2026-11-03T18:00:00Z');
    const input = sections([first]);
    input.availableThisMonth = [first];
    expect(getTodaySections(input, now).urgent).toHaveLength(1);
    expect(first.daysLeft).toBe(999);
  });
  it('keeps next-month urgent deadlines near month boundaries', () => {
    const output = getTodaySections(sections([benefit('next-month', '2026-12-02T12:00:00Z')]), new Date('2026-11-29T12:00:00Z'));
    expect(output.urgent.map(b => b.id)).toEqual(['next-month']);
  });
  it('does not present future-dated claims as recent use', () => {
    const input = sections([]);
    input.recentlyUsed = [benefit('future-claim', null, { isUsed: true, claimedAt: '2026-11-02T12:00:00Z' })];
    expect(getTodaySections(input, now).recentlyUsed).toEqual([]);
  });
});

describe('calendar-day deadline copy', () => {
  it('shows today, tomorrow, and an explicit date in a consistent timezone', () => {
    expect(getDeadlineLabel('2026-11-01T23:00:00Z', now, 'UTC')).toBe('Expires today · Nov 1, 2026');
    expect(getDeadlineLabel('2026-11-02T23:00:00Z', now, 'UTC')).toBe('Expires tomorrow · Nov 2, 2026');
    expect(getDeadlineLabel('2026-11-04T23:00:00Z', now, 'UTC')).toBe('Expires in 3 days · Nov 4, 2026');
  });
  it('uses calendar days across daylight saving rather than 24-hour rounding', () => {
    expect(getDeadlineLabel('2026-11-02T04:30:00Z', new Date('2026-11-01T04:30:00Z'), 'America/New_York')).toBe('Expires today · Nov 1, 2026');
  });
  it('does not label a passed deadline as usable today', () => {
    expect(getDeadlineLabel('2026-11-01T11:59:59Z', now, 'UTC')).toBe('Period ended · Nov 1, 2026');
  });
  it('has safe text for unknown dates', () => {
    expect(getDeadlineLabel(null, now, 'UTC')).toBe('No expiration date');
    expect(getDeadlineLabel('bad-date', now, 'UTC')).toBe('Expiration date unavailable');
  });
});
