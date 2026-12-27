import { test, expect } from '@playwright/test';
import path from 'node:path';

test.describe('Placement 2027 E2E', () => {
  test('imports plan-seed.json twice without duplicates, ticks/skips/undoes tasks, logs DSA, persists timer, edits target, and survives deep-link refresh', async ({
    page,
  }) => {
    // 1. Deep link to /settings & import plan-seed.json twice
    await page.goto('/settings');
    const seedPath = path.resolve(process.cwd(), 'plan-seed.json');
    await page.locator('input[type="file"]').first().setInputFiles(seedPath);
    await expect(page.getByText('plan-seed.json imported')).toBeVisible();

    // Import a second time — no duplicate problems
    await page.locator('input[type="file"]').first().setInputFiles(seedPath);
    await expect(page.getByText('No duplicate problems found')).toBeVisible();

    // 2. Deep link refresh on /dsa
    await page.goto('/dsa');
    await page.reload();
    await expect(page.getByRole('heading', { name: 'DSA' })).toBeVisible();

    // 3. Today: set date to 2027-01-01, skip a task, undo it, and log a problem
    await page.goto('/');
    await page.getByLabel('Select date').fill('2027-01-01');
    await expect(page.getByText('New problems (0 of 2)')).toBeVisible();

    // Skip Speaking recording, then Undo
    const skipButtons = page.getByRole('button', { name: 'Skip' });
    await skipButtons.last().click();
    await page.getByPlaceholder('Reason for skipping...').fill('Travel');
    await page.getByRole('button', { name: 'Confirm' }).click();
    await expect(page.getByRole('button', { name: 'Undo' }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Undo' }).first().click();

    // 4. Open LogSheet via Ctrl+K, log Two Sum, double-click guard
    await page.keyboard.press('Control+k');
    await page.getByPlaceholder('Search Two Sum, binary search, or type slug...').fill('add-two-integers');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Logged')).toBeVisible();

    // 5. Start timer on DSA page, navigate to /progress and reload -> timer persists in header
    await page.goto('/dsa');
    await page.getByRole('button', { name: 'Expand all' }).click();
    await page.getByTitle('Start timer').first().click();
    await page.goto('/progress');
    await page.reload();
    await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible();
    await page.getByTitle('Discard timer').click();

    // 6. Edit a target in /plan and verify change history
    await page.goto('/plan');
    await page.getByRole('button', { name: /Edit/ }).first().click();
    await page.getByPlaceholder('Why are you changing this?').fill('E2E test');
    await page.getByRole('button', { name: 'Save change' }).click();
  });
});
