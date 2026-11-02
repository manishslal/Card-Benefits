import { test, expect } from '@playwright/test';
import { installFixtures } from '../fixtures';

for (const width of [375, 768, 1440]) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`dashboard navigation fits ${width}px ${colorScheme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await installFixtures(page);
      await page.goto('/dashboard?view=current');
      const nav = page.getByRole('navigation', { name: 'Mobile navigation' });
      const fab = page.getByRole('button', { name: 'Add benefit', exact: true });
      await expect(page.getByRole('tab', { name: 'My Cards' })).toHaveAttribute('aria-selected', 'true');
      if (width < 768) {
        await expect(nav).toBeVisible();
        await expect(nav.getByRole('button', { name: 'Home', exact: true })).toHaveAttribute('aria-current', 'page');
        for (const name of ['Home', 'Lounges', 'Assistant', 'Settings']) {
          const item = nav.getByRole('button', { name, exact: true });
          await expect(item).toBeVisible();
          const bounds = (await item.boundingBox())!;
          expect(bounds.width).toBeGreaterThanOrEqual(44);
          expect(bounds.height).toBeGreaterThanOrEqual(44);
        }
        const navBounds = (await nav.boundingBox())!;
        const fabBounds = (await fab.boundingBox())!;
        expect(fabBounds.y + fabBounds.height).toBeLessThanOrEqual(navBounds.y);
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        const footer = page.getByText(/Track your benefits with confidence/);
        await expect(footer).toBeInViewport();
        expect((await footer.boundingBox())!.y + (await footer.boundingBox())!.height).toBeLessThanOrEqual(navBounds.y);
        const footerBounds = (await footer.boundingBox())!;
        const fabOverlapsFooter = fabBounds.x < footerBounds.x + footerBounds.width && fabBounds.x + fabBounds.width > footerBounds.x && fabBounds.y < footerBounds.y + footerBounds.height && fabBounds.y + fabBounds.height > footerBounds.y;
        expect(fabOverlapsFooter, 'The floating action should not cover footer text').toBe(false);
      } else {
        await expect(nav).toBeHidden();
        await expect(fab).toBeHidden();
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      await page.screenshot({ path: `/tmp/cardtrack-final-qa/navigation-${width}-${colorScheme}.png` });
    });
  }
}

test('opening a Today benefit clears filters that could hide its destination', async ({ page }) => {
  await installFixtures(page);
  await page.goto('/dashboard?view=current');
  const search = page.getByRole('searchbox', { name: 'Search benefits', exact: true });
  await search.fill('no matching benefit');
  await page.getByRole('tab', { name: 'Today', exact: true }).click();
  await page.getByRole('button', { name: 'View Travel credit on Travel Rewards', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Benefits on Travel Rewards', exact: true })).toBeVisible();
  await expect(search).toHaveValue('');
  await expect(page.getByText('Travel credit', { exact: true })).toBeVisible();
});
