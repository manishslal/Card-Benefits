import { test, expect } from '@playwright/test';
import { installFixtures } from './fixtures';

test('dashboard opens on Today by default', async ({ page }) => {
  await installFixtures(page);
  await page.goto('/');
  await expect(page.getByRole('tab', { name: 'Today', exact: true })).toHaveAttribute('aria-selected', 'true');
});

test('mark used and Undo refresh Today across cards', async ({ page }) => {
  const fixture = await installFixtures(page);
  await page.goto('/?view=today');
  await page.getByRole('tab', { name: 'Today', exact: true }).click();
  const urgent = page.getByRole('region', { name: /Needs Attention|Expiring soon/i });
  await expect(urgent.getByRole('button', { name: 'View Travel credit on Travel Rewards', exact: true })).toBeVisible();
  const item = urgent.getByRole('listitem').filter({ hasText: 'Travel credit' });
  await item.getByRole('button', { name: /Mark used/i }).click();
  await expect(page.getByText('Benefit marked as used', { exact: true })).toBeVisible();
  await expect(urgent.getByRole('button', { name: 'View Travel credit on Travel Rewards', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(urgent.getByRole('button', { name: 'View Travel credit on Travel Rewards', exact: true })).toBeVisible();
  expect(fixture.requests.filter(request => request.path.endsWith('/credit-soon/toggle-used'))).toHaveLength(2);
});

test('Today sorts across cards by deadline and shows plain dates', async ({ page }) => {
  await installFixtures(page);
  await page.goto('/');
  const urgent = page.getByRole('region', { name: 'Expiring soon', exact: true });
  const rows = urgent.getByRole('listitem');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('Travel credit');
  await expect(rows.nth(0)).toContainText('Travel Rewards');
  await expect(rows.nth(0)).toContainText('Expires tomorrow · Nov 2, 2026');
  await expect(rows.nth(1)).toContainText('Expires in 6 days · Nov 7, 2026');
});

test('failed save preserves the available benefit and offers retry', async ({ page }) => {
  await installFixtures(page, { failMark: true });
  await page.goto('/');
  const action = page.getByRole('button', { name: 'Mark used: Travel credit on Travel Rewards', exact: true });
  await action.click();
  await expect(page.getByRole('alert').filter({ hasText: 'This benefit could not be marked used' })).toBeVisible();
  await expect(action).toBeEnabled();
  await expect(page.getByRole('region', { name: 'Expiring soon', exact: true })).toContainText('Travel credit');
});

test('save disables the action while the request is pending', async ({ page }) => {
  await installFixtures(page, { delayMark: 1200 });
  await page.goto('/');
  const action = page.getByRole('button', { name: 'Mark used: Travel credit on Travel Rewards', exact: true });
  await action.click();
  await expect(action).toBeDisabled();
  await expect(action).toHaveAttribute('aria-busy', 'true');
  await expect(action).toHaveText('Saving…');
  await expect(page.getByText('Benefit marked as used', { exact: true })).toBeVisible();
});

test('empty Today has a working My Cards call to action', async ({ page }) => {
  await installFixtures(page, { empty: true });
  await page.goto('/');
  await page.getByRole('button', { name: 'View My Cards', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'My Cards', exact: true })).toHaveAttribute('aria-selected', 'true');
});

for (const width of [375, 768, 1440]) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`Today ${width}px ${colorScheme} has readable controls and no overflow`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 1000 });
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await installFixtures(page);
      await page.goto('/');
      const action = page.getByRole('button', { name: 'Mark used: Travel credit on Travel Rewards', exact: true });
      await expect(action).toBeVisible();
      await expect.poll(() => page.locator('html').evaluate(element => element.classList.contains('dark'))).toBe(colorScheme === 'dark');
      const dimensions = await action.evaluate(element => {
        const style = getComputedStyle(element);
        return { height: element.getBoundingClientRect().height, fontSize: parseFloat(style.fontSize), fontFamily: style.fontFamily, transition: style.transitionProperty };
      });
      const title = page.getByRole('button', { name: 'View Travel credit on Travel Rewards', exact: true });
      expect(await title.evaluate(element => getComputedStyle(element).justifyContent)).toBe('flex-start');
      expect(dimensions.height).toBeGreaterThanOrEqual(44);
      expect(dimensions.fontSize).toBeGreaterThanOrEqual(14);
      expect(dimensions.fontFamily).not.toBe('');
      expect(dimensions.transition).toBe('none');
      await action.focus();
      expect(await action.evaluate(element => getComputedStyle(element).outlineStyle)).not.toBe('none');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      await page.screenshot({ path: testInfo.outputPath(`today-${width}-${colorScheme}.png`), fullPage: true });
    });
  }
}

test('My Cards uses the default fee when no custom fee is set', async ({ page }) => {
  await installFixtures(page, { fallbackFee: true });
  await page.goto('/?view=current');
  await expect(page.getByRole('tab', { name: 'My Cards', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Free Card', { exact: true })).toHaveCount(0);
  await expect(page.getByTitle(/\$95\.00 annual fee recovered/)).toBeVisible();
});

test('an expired period with a stale ACTIVE API status has no Mark used action', async ({ page }) => {
  await installFixtures(page, { stale: true });
  await page.goto('/?view=current');
  await expect(page.getByText('Dining credit', { exact: true })).toBeVisible();
  await expect(page.getByText('Period ended', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: /Mark Dining credit as used/ })).toHaveCount(0);
});

test('unlimited and multiplier benefits open details instead of finite-credit mutation', async ({ page }) => {
  const fixture = await installFixtures(page, { specialUsage: true });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'View details: Lounge visits on Everyday Rewards', exact: true })).toBeVisible();
  const action = page.getByRole('button', { name: 'View details: 3x dining points on Travel Rewards', exact: true });
  await expect(action).toBeVisible();
  await expect(page.getByRole('button', { name: /^Mark used:/ })).toHaveCount(0);
  await action.click();
  await expect(page.getByRole('tab', { name: 'My Cards', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: 'Benefits on Travel Rewards', exact: true })).toBeVisible();
  expect(fixture.requests.filter(request => request.path.endsWith('/toggle-used'))).toHaveLength(0);
});

test('returning to Today synchronizes an externally undone benefit before marking again', async ({ page }) => {
  const fixture = await installFixtures(page, { initiallyUsed: true });
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Recently used', exact: true })).toContainText('Travel credit');
  // Simulate an Undo in another browser: server data changes while parent state is stale.
  fixture.benefits[1].isUsed = false;
  fixture.benefits[1].claimedAt = null;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  const action = page.getByRole('button', { name: 'Mark used: Travel credit on Travel Rewards', exact: true });
  await expect(action).toBeVisible();
  await action.click();
  await expect(page.getByText('Benefit marked as used', { exact: true })).toBeVisible();
  expect(fixture.requests.filter(request => request.path.endsWith('/credit-soon/toggle-used'))).toHaveLength(1);
});

test('a benefit deadline elapsing while Today stays open removes its Mark used action', async ({ page }) => {
  await installFixtures(page, { imminentDeadline: true });
  await page.goto('/');
  const action = page.getByRole('button', { name: 'Mark used: Travel credit on Travel Rewards', exact: true });
  await expect(action).toBeVisible();
  await page.clock.fastForward(61_000);
  await expect(action).toHaveCount(0);
});

test('a delayed refresh cannot overwrite the card selected while it was in flight', async ({ page }) => {
  const fixture = await installFixtures(page, { delayCardsRefresh: 1500 });
  await page.goto('/');
  const title = page.getByRole('button', { name: 'View Travel credit on Travel Rewards', exact: true });
  await expect(title).toBeVisible();
  fixture.delayNextCardsRefresh();
  const refreshStarted = page.waitForRequest(request => request.url().endsWith('/api/cards/my-cards'));
  const refreshFinished = page.waitForResponse(response => response.url().endsWith('/api/cards/my-cards'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await refreshStarted;
  await title.click();
  await expect(page.getByRole('heading', { name: 'Benefits on Travel Rewards', exact: true })).toBeVisible();
  await refreshFinished;
  await expect(page.getByText('Travel credit', { exact: true })).toBeVisible();
  await expect(page.getByText('Dining credit', { exact: true })).toHaveCount(0);
});
