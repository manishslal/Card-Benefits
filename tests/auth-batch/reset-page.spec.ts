import { test, expect } from '@playwright/test';

test('reset page submits token and completes recovery', async ({ page }) => {
  const resetToken = 'a'.repeat(64);
  let received: { token: string; password: string } | undefined;
  await page.route('**/api/auth/reset-password', async route => {
    received = route.request().postDataJSON();
    await route.fulfill({ status: 200, json: { success: true } });
  });
  await page.goto(`/reset-password?token=${resetToken}`);
  await expect.poll(() => new URL(page.url()).searchParams.has('token')).toBe(false);
  await expect(page.locator('meta[name="referrer"]')).toHaveAttribute('content', 'no-referrer');
  expect(await page.evaluate(() => JSON.stringify({ history: history.state, local: localStorage, session: sessionStorage }))).not.toContain(resetToken);
  await page.getByLabel('New password', { exact: true }).fill('NewPassword123!');
  await page.getByLabel('Confirm new password').fill('NewPassword123!');
  await page.getByRole('button', { name: 'Reset password' }).click();
  await expect(page.getByRole('status')).toContainText('Your password has been reset');
  expect(received).toEqual({ token: resetToken, password: 'NewPassword123!' });
  await page.getByRole('link', { name: 'Go to sign in' }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goBack();
  await expect(page).toHaveURL(/\/reset-password$/);
  await expect.poll(() => new URL(page.url()).searchParams.has('token')).toBe(false);
  await expect.poll(async () => {
    if (await page.getByRole('status').isVisible()) return true;
    return await page.getByRole('button', { name: 'Reset password' }).isDisabled();
  }).toBe(true);
});

test('a reload does not restore the reset token from browser history', async ({ page }) => {
  await page.goto(`/reset-password?token=${'b'.repeat(64)}`);
  await expect.poll(() => new URL(page.url()).searchParams.has('token')).toBe(false);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Reset password' })).toBeDisabled();
});

test('missing token cannot submit and offers a new link', async ({ page }) => {
  await page.goto('/reset-password');
  await expect(page.getByRole('link', { name: 'Request a new link' })).toHaveAttribute('href', '/forgot-password');
  await expect(page.getByRole('button', { name: 'Reset password' })).toBeDisabled();
});
