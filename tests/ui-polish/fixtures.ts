import type { Page } from '@playwright/test';
export const FIXED_NOW = '2026-11-01T12:00:00Z';
const benefit = (id: string, name: string, daysLeft: number, cardId = 'card-a') => ({
  id, name, type: 'CREDIT', stickerValue: 1500, userDeclaredValue: null,
  resetCadence: 'MONTHLY', claimingCadence: 'MONTHLY', claimingAmount: 1500,
  usage: 0 as number | null, status: 'ACTIVE', periodStatus: 'ACTIVE', isUsed: false, claimedAt: null as string | null,
  periodStart: '2026-11-01T00:00:00Z', periodEnd: `2026-11-${String(daysLeft + 1).padStart(2, '0')}T23:59:59Z`,
  daysLeft, userCardId: cardId, cardName: cardId === 'card-a' ? 'Everyday Rewards' : 'Travel Rewards', cardIssuer: 'Example Bank', masterBenefitId: null,
});
export async function installFixtures(page: Page, options: { failMark?: boolean; empty?: boolean; delayMark?: number; stale?: boolean; fallbackFee?: boolean; specialUsage?: boolean; initiallyUsed?: boolean; imminentDeadline?: boolean; delayCardsRefresh?: number; walletCount?: number; controlledClock?: boolean } = {}) {
  const benefits = [benefit('credit-later', 'Dining credit', 6), benefit('credit-soon', 'Travel credit', 1, 'card-b')];
  if (options.initiallyUsed) { benefits[1].isUsed = true; benefits[1].claimedAt = FIXED_NOW; }
  if (options.imminentDeadline) { benefits[1].periodEnd = '2026-11-01T12:01:00Z'; }
  if (options.specialUsage) { benefits[0].usage = null; benefits[0].name = 'Lounge visits'; benefits[1].usage = null; benefits[1].name = '3x dining points'; }
  if (options.stale) { benefits[0].periodEnd = '2026-10-31T23:59:59Z'; }
  let delayNextCardsRefresh = false;
  const requests: { path: string; method: string }[] = [];
  if (options.imminentDeadline || options.controlledClock) await page.clock.install({ time: new Date(FIXED_NOW) });
  else await page.clock.setFixedTime(new Date(FIXED_NOW));
  await page.route('**/api/**', async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    requests.push({ path, method: request.method() });
    const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (path.endsWith('/toggle-used')) {
      if (options.delayMark) await new Promise(resolve => setTimeout(resolve, options.delayMark));
      if (options.failMark) return json({ success: false, error: 'Unable to save benefit' }, 500);
      const item = benefits.find(item => path.includes(item.id))!;
      item.isUsed = !item.isUsed;
      item.claimedAt = item.isUsed ? FIXED_NOW : null;
      return json({ success: true, benefit: item });
    }
    if (path === '/api/cards/my-cards' && delayNextCardsRefresh) { delayNextCardsRefresh = false; await new Promise(resolve => setTimeout(resolve, options.delayCardsRefresh ?? 1200)); }
    if (path === '/api/cards/my-cards') return json({ success: true, benefitEngineEnabled: true, summary: { totalCards: 2, totalBenefits: 2, totalAnnualFees: 9500 }, cards: ['card-a', 'card-b', ...Array.from({ length: Math.max(0, (options.walletCount ?? 2) - 2) }, (_, i) => `extra-${i}`)].map((id, i) => ({ id, cardName: i === 0 ? 'Everyday Rewards' : i === 1 ? 'Travel Rewards' : `Extra Rewards ${i}`, issuer: 'Example Bank', type: 'visa', actualAnnualFee: options.fallbackFee ? null : 9500, defaultAnnualFee: 9500, renewalDate: '2027-01-01', benefits: benefits.filter(item => item.userCardId === id) })) });
    if (path === '/api/user/profile') return json({ success: true, user: { firstName: 'Alex' } });
    if (path === '/api/benefits/today-actions') return json({ success: true, sections: { urgent: options.empty ? [] : benefits.filter(item => !item.isUsed), availableThisMonth: [], upcomingResets: [], recentlyUsed: options.empty ? [] : benefits.filter(item => item.isUsed) } });
    if (path === '/api/benefits/expiring-soon') return json({ success: true, benefits: [], totalValue: 0 });
    if (path === '/api/benefits/history') return json({ success: true, benefits: [], pagination: { total: 0, page: 1, limit: 5, totalPages: 0, hasMore: false } });
    if (path === '/api/benefits/calendar') return json({ success: true, events: [] });
    if (path === '/api/benefits/tracker-state') return json({ success: true, trackerState: {} });
    return json({ success: false, error: `Unmocked QA API: ${path}` }, 500);
  });
  return { requests, benefits, delayNextCardsRefresh: () => { delayNextCardsRefresh = true; } };
}
