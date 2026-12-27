import { test, expect } from '@playwright/test';

test.describe('Phase B broken controls', () => {
  test.beforeEach(async ({ page }) => {
    await page.route(/\/firebase-config\.js/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/javascript',
        body: 'window.__PLACEMENT_FIREBASE_CONFIG__ = {};',
      })
    );
  });

  test('B2: validation error in LogSheet does not lock Save', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Open Settings' })).toBeVisible();
    await page.keyboard.press('Control+k');
    await expect(page.getByText('Log work')).toBeVisible();

    // Submit empty DSA form -> triggers validation error
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Enter or select a DSA problem.')).toBeVisible();

    // Fix validation error and submit again -> must save cleanly
    await page
      .getByPlaceholder('Search Two Sum, binary search, or type slug...')
      .fill('Two Sum');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Logged')).toBeVisible();
    await expect(page.getByText('Log work')).not.toBeVisible();
  });
});
