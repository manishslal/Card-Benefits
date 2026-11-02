import { test, expect } from '@playwright/test';
import { installFixtures } from './fixtures';

test('My Cards starts with a compact selector and collapsed card designs', async ({ page }) => {
  await installFixtures(page);
  await page.goto('/?view=current');
  const toggle = page.getByRole('button', { name: 'Show card designs', exact: true });
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
});

test('compact card selection and optional card artwork stay synchronized', async ({ page }) => {
  await installFixtures(page);
  await page.goto('/?view=current');
  const selector = page.getByRole('combobox', { name: 'Your card', exact: true });
  await expect(selector).toHaveValue('card-a');
  await selector.selectOption('card-b');
  await expect(page.getByRole('heading', { name: 'Benefits on Travel Rewards', exact: true })).toBeVisible();
  const toggle = page.getByRole('button', { name: 'Show card designs', exact: true });
  await toggle.click();
  await expect(page.getByRole('button', { name: 'Hide card designs', exact: true })).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('tablist', { name: 'Credit cards', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Hide card designs', exact: true }).click();
  await expect(selector).toHaveValue('card-b');
  await expect(page.getByRole('tablist', { name: 'Credit cards', exact: true })).toBeHidden();
});

test('large wallets can search without losing the selected card', async ({ page }) => {
  await installFixtures(page, { walletCount: 8 });
  await page.goto('/?view=current');
  const search = page.getByRole('searchbox', { name: 'Find a card by name or issuer', exact: true });
  await search.fill('Travel');
  const selector = page.getByRole('combobox', { name: 'Your card', exact: true });
  await expect(selector.locator('option')).toHaveCount(2);
  await expect(selector).toHaveValue('card-a');
  await selector.selectOption('card-b');
  await expect(page.getByRole('heading', { name: 'Benefits on Travel Rewards', exact: true })).toBeVisible();
  await search.fill('no-such-card');
  await expect(selector).toHaveValue('card-b');
  await expect(selector.locator('option')).toHaveCount(1);
});

test('Clear filters resets period, search, quick view and sort together', async ({ page }) => {
  await installFixtures(page, { controlledClock: true });
  await page.goto('/?view=current');
  const period = page.getByLabel('Period', { exact: true });
  const nonDefaultPeriod = await period.locator('option').nth(1).getAttribute('value');
  expect(nonDefaultPeriod).toBeTruthy();
  await period.selectOption(nonDefaultPeriod!);
  await page.getByRole('radio', { name: 'Filter: Unused', exact: true }).click();
  await page.getByLabel('Sort by', { exact: true }).selectOption('name');
  const search = page.getByRole('searchbox', { name: 'Search benefits', exact: true });
  await search.fill('no-such-benefit');
  await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
  await expect(search).toHaveValue('');
  await expect(period).toHaveValue('all-time');
  await expect(page.getByRole('radio', { name: 'Filter: All', exact: true })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByLabel('Sort by', { exact: true })).toHaveValue('default');
  // Advance the pending debounce deterministically; an uncancelled timer would reapply the search.
  await page.clock.runFor(450);
  await expect(search).toHaveValue('');
  await expect(page.getByText('Dining credit', { exact: true })).toBeVisible();
});

test('History hides controls that only filter current benefits', async ({ page }) => {
  await installFixtures(page);
  await page.goto('/?view=current');
  await page.getByRole('tab', { name: 'History', exact: true }).click();
  await expect(page.getByLabel('Period', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('radiogroup', { name: 'Quick filter views' })).toHaveCount(0);
});

test('native card picker and tabs retain arrow-key navigation', async ({ page }) => {
  await installFixtures(page);
  await page.goto('/?view=current');
  const selector = page.getByRole('combobox', { name: 'Your card', exact: true });
  await page.evaluate(() => {
    window.addEventListener('keydown', event => {
      if (event.key === 'ArrowDown') document.documentElement.dataset.arrowPrevented = String(event.defaultPrevented);
    });
  });
  await selector.focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('html')).toHaveAttribute('data-arrow-prevented', 'false');
  const currentTab = page.getByRole('tab', { name: 'My Cards', exact: true });
  await currentTab.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'History', exact: true })).toBeFocused();
});

for (const width of [375, 768, 1440]) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`My Cards ${width}px ${colorScheme} has a visible selected tab and compact controls`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1000 });
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await installFixtures(page);
      await page.goto('/?view=current');
      await expect(page.locator('html')).toHaveClass(colorScheme === 'dark' ? /\bdark\b/ : /^(?!.*\bdark\b).*$/);
      const active = page.getByRole('tab', { name: 'My Cards', exact: true });
      const inactive = page.getByRole('tab', { name: 'Today', exact: true });
      await expect(active).toHaveAttribute('aria-selected', 'true');
      await expect(page.getByRole('combobox', { name: 'Your card', exact: true })).toBeVisible();
      const selectedStyle = await active.evaluate(element => {
        const style = getComputedStyle(element);
        const after = getComputedStyle(element, '::after');
        return { height: element.getBoundingClientRect().height, color: style.color, background: style.backgroundColor, underline: after.opacity };
      });
      const otherStyle = await inactive.evaluate(element => {
        const style = getComputedStyle(element);
        return { color: style.color, background: style.backgroundColor, underline: getComputedStyle(element, '::after').opacity };
      });
      expect(selectedStyle.height).toBeGreaterThanOrEqual(44);
      for (const control of [page.getByRole('combobox', { name: 'Your card', exact: true }), page.getByRole('button', { name: 'Show card designs', exact: true }), page.getByLabel('Period', { exact: true }), page.getByRole('searchbox', { name: 'Search benefits', exact: true }), page.getByLabel('Sort by', { exact: true })]) {
        await expect(control).toBeVisible();
        expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      const periodFits = await page.getByLabel('Period', { exact: true }).evaluate((element: HTMLSelectElement) => {
        const style = getComputedStyle(element);
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d')!;
        context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        const labelWidth = context.measureText(element.selectedOptions[0].text).width;
        return element.clientWidth >= labelWidth + parseFloat(style.paddingLeft) + 20;
      });
      expect(periodFits, 'The selected period label should fit alongside the select arrow').toBe(true);
      for (const chip of await page.getByRole('radiogroup', { name: 'Quick filter views' }).getByRole('radio').all()) {
        const dimensions = await chip.evaluate(element => ({ width: element.clientWidth, contentWidth: element.scrollWidth, height: element.getBoundingClientRect().height }));
        expect(dimensions.contentWidth, 'Quick filter labels should not be clipped').toBeLessThanOrEqual(dimensions.width);
        expect(dimensions.height, 'Quick filters should provide a 44px touch target').toBeGreaterThanOrEqual(44);
      }
      expect([selectedStyle.color, selectedStyle.background, selectedStyle.underline]).not.toEqual([otherStyle.color, otherStyle.background, otherStyle.underline]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      await page.screenshot({ path: `/tmp/cardtrack-batch2-evidence/my-cards-${width}-${colorScheme}.png`, fullPage: true });
    });
  }
}
