import { test, expect } from '@playwright/test';
import { installFixtures } from './fixtures';

test('search finds an issuer on the second catalog page', async ({ page }) => {
  await installFixtures(page);
  const pages: number[] = [];
  await page.route('**/api/cards/available?*', route => {
    const number = Number(new URL(route.request().url()).searchParams.get('page') || 1);
    pages.push(number);
    const cards = number === 1
      ? Array.from({ length: 50 }, (_, i) => ({ id: `card-${i}`, issuer: 'Other Bank', cardName: `Card ${i}`, defaultAnnualFee: 0 }))
      : [{ id: 'target', issuer: 'Unusual Bank', cardName: 'Hidden Card', defaultAnnualFee: 0 }];
    return route.fulfill({ json: { success: true, cards, pagination: { page: number, limit: 50, total: 51, totalPages: 2, hasMore: number === 1 } } });
  });
  await page.goto('/?view=current');
  await page.getByRole('button', { name: 'Add Card', exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  const search = dialog.getByRole('searchbox', { name: 'Search available cards' });
  await expect(search).toBeEnabled();
  await search.fill('unusual bank');
  await dialog.getByRole('combobox', { name: /Select Card/ }).click();
  await expect(page.getByRole('option', { name: /Hidden Card/ })).toBeVisible();
  expect(pages).toEqual([1, 2]);
});

test('a failed later page reports a load error instead of incomplete search results', async ({ page }) => {
  await installFixtures(page);
  await page.route('**/api/cards/available?*', route => {
    const number = Number(new URL(route.request().url()).searchParams.get('page') || 1);
    if (number === 2) return route.fulfill({ status: 500, json: { success: false } });
    const cards = Array.from({ length: 50 }, (_, i) => ({ id: `card-${i}`, issuer: 'Other Bank', cardName: `Card ${i}`, defaultAnnualFee: 0 }));
    return route.fulfill({ json: { success: true, cards, pagination: { page: 1, limit: 50, total: 51, totalPages: 2, hasMore: true } } });
  });
  await page.goto('/?view=current');
  await page.getByRole('button', { name: 'Add Card', exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Failed to load available cards. Please try again.')).toBeVisible();
  await expect(dialog.getByRole('searchbox', { name: 'Search available cards' })).toBeDisabled();
  await expect(dialog.getByText(/no matching cards/i)).toHaveCount(0);
});
