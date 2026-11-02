import { test, expect } from '@playwright/test';
import { installFixtures } from './fixtures';

async function colorContrast(locator: import('@playwright/test').Locator) {
  return locator.evaluate(element => {
    const style = getComputedStyle(element);
    const values = (color: string) => color.match(/[\d.]+/g)!.slice(0, 3).map(Number);
    const luminance = (color: string) => values(color).map(value => value / 255).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
    const colors = [luminance(style.color), luminance(style.backgroundColor)].sort((a, b) => b - a);
    return (colors[0] + 0.05) / (colors[1] + 0.05);
  });
}

for (const theme of ['light', 'dark'] as const) {
  test(`primary actions have sufficient contrast in ${theme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    await installFixtures(page);
    await page.goto('/');
    const mark = page.getByRole('button', { name: 'Mark used: Travel credit on Travel Rewards', exact: true });
    await expect(mark).toBeVisible();
    const markContrast = await colorContrast(mark);
    expect(markContrast, 'Mark used text contrast').toBeGreaterThanOrEqual(4.5);
    await page.getByRole('tab', { name: 'My Cards', exact: true }).click();
    const selected = page.getByRole('radio', { name: 'Filter: All', exact: true });
    await expect(selected).toHaveAttribute('aria-checked', 'true');
    const selectedContrast = await colorContrast(selected);
    console.log(`${theme}: Mark used ${markContrast.toFixed(2)}:1; selected filter ${selectedContrast.toFixed(2)}:1`);
    expect(selectedContrast, 'Selected quick filter text contrast').toBeGreaterThanOrEqual(4.5);
  });
}

test('add card labels its required fields and keeps optional details accessible', async ({ page }) => {
  await installFixtures(page);
  await page.route('**/api/cards/available?*', route => route.fulfill({ json: { success: true, cards: [{ id: 'catalog-card', issuer: 'Example', cardName: 'Example Card', defaultAnnualFee: 9500 }], pagination: { page: 1, totalPages: 1, hasMore: false } } }));
  await page.goto('/?view=current');
  await page.getByRole('button', { name: 'Add Card', exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  const cardSelect = dialog.getByRole('combobox', { name: /Select Card/ });
  await expect(cardSelect).toBeVisible();
  await expect(cardSelect).toHaveAttribute('aria-labelledby', 'add-card-select-label');
  await expect(dialog.getByText(/benefit reset schedules can differ/i)).toBeVisible();
  const details = dialog.locator('details');
  await expect(details).not.toHaveAttribute('open', '');
  await details.locator('summary').click();
  await dialog.getByLabel(/Card Nickname/).fill('Travel');
  await details.locator('summary').click();
  await details.locator('summary').click();
  await expect(dialog.getByLabel(/Card Nickname/)).toHaveValue('Travel');
});

test('header settings link has a comfortable touch target', async ({ page }) => {
  await installFixtures(page);
  await page.goto('/?view=current');
  const settings = page.getByRole('link', { name: 'Settings', exact: true }).first();
  await expect(settings).toBeVisible();
  expect((await settings.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await settings.focus();
  expect(await settings.evaluate(element => getComputedStyle(element).outlineStyle)).not.toBe('none');
});

test('an optional field error reopens details and retains the entered value', async ({ page }) => {
  await installFixtures(page);
  await page.route('**/api/cards/available?*', route => route.fulfill({ json: { success: true, cards: [{ id: 'catalog-card', issuer: 'Example', cardName: 'Example Card', defaultAnnualFee: 9500 }], pagination: { page: 1, totalPages: 1, hasMore: false } } }));
  await page.route('**/api/cards/add', route => route.fulfill({ status: 400, json: { error: 'Check your details', fieldErrors: { customName: 'Please choose a different nickname' } } }));
  await page.goto('/?view=current');
  await page.getByRole('button', { name: 'Add Card', exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox', { name: /Select Card/ }).click();
  await page.getByRole('option', { name: /Example Card/ }).click();
  await dialog.getByLabel(/Card Renewal Date/).fill('2030-12-01');
  const details = dialog.locator('details');
  await details.locator('summary').click();
  await dialog.getByLabel(/Card Nickname/).fill('Travel');
  await details.locator('summary').click();
  await dialog.getByRole('button', { name: 'Add Card', exact: true }).click();
  await expect(details).toHaveAttribute('open', '');
  await expect(dialog.getByText('Please choose a different nickname')).toBeVisible();
  await expect(dialog.getByLabel(/Card Nickname/)).toHaveValue('Travel');
  await expect(dialog.getByLabel(/Card Renewal Date/)).toHaveValue('2030-12-01');
});

for (const width of [375, 768, 1440]) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`artwork and Add Card form fit ${width}px ${colorScheme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1000 });
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await installFixtures(page);
      await page.route('**/api/cards/available?*', route => route.fulfill({ json: { success: true, cards: [{ id: 'catalog-card', issuer: 'Example', cardName: 'Example Card', defaultAnnualFee: 9500 }], pagination: { page: 1, totalPages: 1, hasMore: false } } }));
      await page.goto('/?view=current');
      await expect.poll(() => page.locator('html').evaluate(element => element.classList.contains('dark'))).toBe(colorScheme === 'dark');
      await page.getByRole('button', { name: 'Show card designs', exact: true }).click();
      const cards = page.getByRole('tablist', { name: 'Credit cards' });
      await expect(cards.getByRole('tab').first()).toHaveAttribute('aria-selected', 'true');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      await page.screenshot({ path: `/tmp/cardtrack-batch3-evidence/artwork-${width}-${colorScheme}.png`, fullPage: true });
      await page.getByRole('button', { name: 'Add Card', exact: true }).first().click();
      const dialog = page.getByRole('dialog');
      await expect(dialog.getByRole('combobox', { name: /Select Card/ })).toBeVisible();
      await expect(dialog.getByText(/benefit reset schedules can differ/i)).toBeVisible();
      const box = await dialog.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(width);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      await page.screenshot({ path: `/tmp/cardtrack-batch3-evidence/form-${width}-${colorScheme}.png` });
    });
  }
}

test('card catalog search filters choices and retains the selected card', async ({ page }) => {
  await installFixtures(page);
  await page.route('**/api/cards/available?*', route => route.fulfill({ json: { success: true, cards: [
    { id: 'one', issuer: 'Blue Bank', cardName: 'Everyday Card', defaultAnnualFee: 0 },
    { id: 'two', issuer: 'Red Bank', cardName: 'Travel Card', defaultAnnualFee: 9500 },
  ], pagination: { page: 1, totalPages: 1, hasMore: false } } }));
  await page.goto('/?view=current');
  await page.getByRole('button', { name: 'Add Card', exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  const search = dialog.getByRole('searchbox', { name: 'Search available cards' });
  await search.fill('red bank');
  await dialog.getByRole('combobox', { name: /Select Card/ }).click();
  await expect(page.getByRole('option', { name: /Travel Card/ })).toBeVisible();
  await expect(page.getByRole('option', { name: /Everyday Card/ })).toHaveCount(0);
  await page.getByRole('option', { name: /Travel Card/ }).click();
  await search.fill('no matches');
  await expect(dialog.getByText(/no matching cards/i)).toBeVisible();
  await expect(dialog.getByRole('combobox', { name: /Select Card/ })).toContainText('Travel Card');
});

test('edit card provides clear renewal guidance and retains input after an error', async ({ page }) => {
  await installFixtures(page);
  await page.route('**/api/cards/card-a', route => route.fulfill({ status: 400, json: { error: 'Could not save changes' } }));
  await page.goto('/?view=current');
  await page.getByRole('button', { name: /edit.*card/i }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Edit Card' });
  await expect(dialog.getByText(/benefit reset schedules can differ/i)).toBeVisible();
  await dialog.getByLabel('Card Name', { exact: false }).fill('My everyday card');
  await dialog.getByRole('button', { name: 'Save Changes' }).click();
  await expect(dialog.getByText('Could not save changes')).toBeVisible();
  await expect(dialog.getByLabel('Card Name', { exact: false })).toHaveValue('My everyday card');
});
