import { test, expect } from '@playwright/test';
import path from 'node:path';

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

  test('B3: LogSheet resets all fields on open, supports SQL status, and week-picked SQL opens SQL log', async ({
    page,
  }) => {
    await page.goto('/settings');
    await page
      .locator('input[type="file"]')
      .first()
      .setInputFiles(path.resolve(process.cwd(), 'plan-seed.json'));
    await expect(page.getByText('plan-seed.json imported')).toBeVisible();

    // 1. Log a PR, then reopen LogSheet -> PR fields must reset
    await page.keyboard.press('Control+k');
    await expect(page.getByText('Log work')).toBeVisible();
    await page.getByLabel('Category').selectOption('pr');
    await page.getByPlaceholder('owner/repo').fill('shabbir/repo');
    await page.getByPlaceholder('Fix auth race condition').fill('Initial PR');
    await page.getByPlaceholder('https://github.com/...').fill('https://github.com/a/b/pull/1');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Logged')).toBeVisible();

    await page.keyboard.press('Control+k');
    await page.getByLabel('Category').selectOption('pr');
    await expect(page.getByPlaceholder('owner/repo')).toHaveValue('');
    await expect(page.getByPlaceholder('https://github.com/...')).toHaveValue('');
    await page.getByRole('button', { name: 'Cancel' }).click();

    // 2. Navigate to Today (Week 1 date 2027-01-01), pick SQL from week, click Done -> opens SQL LogSheet with Status selector
    await page.getByRole('link', { name: 'Today' }).first().click();
    await page.getByLabel('Select date').fill('2027-01-01');
    await page.getByRole('button', { name: 'Edit list' }).click();
    await page
      .locator('select')
      .filter({ has: page.locator('option[value="sql"]') })
      .first()
      .selectOption('sql');
    await page.getByRole('button', { name: 'Add to today' }).click();
    await expect(page.getByText('Added SQL to today')).toBeVisible();
    await page.getByRole('button', { name: 'Done editing' }).click();

    const sqlRow = page.locator('div', { hasText: /SQL \(from Week 1\)/ }).last();
    await sqlRow.locator('..').getByRole('button', { name: 'Done', exact: true }).click();

    // Must open LogSheet in SQL mode (not mark setup done directly) and expose Status selector
    await expect(page.getByText('Log work')).toBeVisible();
    await expect(page.getByLabel('Category')).toHaveValue('sql');
    await page.getByLabel('Status').selectOption('Solved with Hint');
    await page.getByPlaceholder('Enter title...').fill('Second Highest Salary');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Logged')).toBeVisible();
  });

  test('B4: expanded sub-problem Play keeps taskId and date', async ({ page }) => {
    await page.goto('/settings');
    await page
      .locator('input[type="file"]')
      .first()
      .setInputFiles(path.resolve(process.cwd(), 'plan-seed.json'));
    await expect(page.getByText('plan-seed.json imported')).toBeVisible();

    await page.getByRole('link', { name: 'Today' }).first().click();
    await page.getByLabel('Select date').fill('2027-01-01');
    await page.getByRole('button', { name: 'New problems (0 of 2) 95m' }).click();

    // Expanded sub-row Play button for Add Two Integers
    await page
      .locator('a[href*="add-two-integers"]')
      .locator('../..')
      .getByTitle('Start timer')
      .click();
    await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();

    const activeTimer = await page.evaluate(() => {
      const raw = window.localStorage.getItem('placement_local_db_v1');
      return raw ? JSON.parse(raw).activeTimer : null;
    });
    expect(activeTimer?.taskId).toBe('2027-01-01_dsa_new');
    expect(activeTimer?.date).toBe('2027-01-01');

    // Stopping timer opens Complete session with Date = 2027-01-01
    await page.getByRole('button', { name: 'Stop', exact: true }).click();
    await expect(page.getByText('Complete session')).toBeVisible();
    await expect(page.getByLabel('Date', { exact: true })).toHaveValue('2027-01-01');
  });
});
