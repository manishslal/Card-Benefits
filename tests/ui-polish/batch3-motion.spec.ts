import { test, expect } from '@playwright/test';
import { installFixtures } from './fixtures';

test('loading shimmer stops when reduced motion is requested', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await installFixtures(page);
  let release!: () => void;
  const blocked = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/cards/my-cards', async route => { await blocked; await route.fallback(); });
  try {
    await page.goto('/?view=current');
    const shimmer = page.locator('.skeleton-shimmer').first();
    await expect(shimmer).toBeVisible();
    await expect(shimmer).toHaveCSS('animation-duration', '1e-05s');
    await expect(shimmer).toHaveCSS('animation-iteration-count', '1');
  } finally {
    release();
  }
});

test('a pending Add Card action does not spin continuously with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await installFixtures(page);
  await page.route('**/api/cards/available?*', route => route.fulfill({ json: { success: true, cards: [{ id: 'catalog-card', issuer: 'Example', cardName: 'Example Card', defaultAnnualFee: 9500 }], pagination: { page: 1, totalPages: 1, hasMore: false } } }));
  let release!: () => void;
  const blocked = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/cards/add', async route => { await blocked; await route.fulfill({ status: 400, json: { error: 'Test' } }); });
  try {
    await page.goto('/?view=current');
    await page.getByRole('button', { name: 'Add Card', exact: true }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('combobox', { name: /Select Card/ }).click();
    await page.getByRole('option', { name: /Example Card/ }).click();
    await dialog.getByLabel(/Card Renewal Date/).fill('2030-12-01');
    await dialog.getByRole('button', { name: 'Add Card', exact: true }).click();
    const spinner = dialog.locator('.animate-spin');
    await expect(spinner).toBeVisible();
    await expect(spinner).toHaveCSS('animation-iteration-count', '1');
    await expect(spinner).toHaveCSS('animation-duration', '1e-05s');
  } finally {
    release();
  }
});

test('reduced motion shows benefit cards immediately and disables smooth scrolling', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await installFixtures(page);
  await page.goto('/?view=current');
  const card = page.locator('[data-benefit-card]').filter({ hasText: 'Dining credit' });
  await expect(card).toBeVisible();
  await expect(card).toHaveCSS('animation-name', 'none');
  await expect(card).toHaveCSS('opacity', '1');
  await expect(page.locator('html')).toHaveCSS('scroll-behavior', 'auto');
});

test('card artwork remains keyboard navigable with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await installFixtures(page);
  await page.goto('/?view=current');
  await page.getByRole('button', { name: 'Show card designs' }).click();
  const tabs = page.getByRole('tablist', { name: 'Credit cards' }).getByRole('tab');
  await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
  await tabs.first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(tabs.nth(1)).toBeFocused();
  await expect(tabs.nth(1)).toHaveCSS('transition-duration', '1e-05s');
});
