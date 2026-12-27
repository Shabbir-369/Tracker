import { test, expect } from '@playwright/test';
import path from 'node:path';

test.describe('Phase A3 & A4 UI safety guarantees', () => {
  test.beforeEach(async ({ page }) => {
    await page.route(/\/firebase-config\.js/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/javascript',
        body: 'window.__PLACEMENT_FIREBASE_CONFIG__ = {};',
      })
    );
  });

  test('A3: undo toast on DSA & Application deletes + confirmation before discarding timer or restoring history', async ({
    page,
  }) => {
    // 1. Seed plan + curriculum topic/problem
    await page.goto('/settings');
    await page
      .locator('input[type="file"]')
      .first()
      .setInputFiles(path.resolve(process.cwd(), 'plan-seed.json'));
    await expect(page.getByText('plan-seed.json imported')).toBeVisible();

    await page.getByRole('link', { name: 'DSA' }).first().click();
    await page.getByRole('button', { name: 'Topic', exact: true }).click();
    await page.locator('input').last().fill('Temp Topic');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Temp Topic')).toBeVisible();

    // Delete topic -> Undo toast restores it
    await page.getByTitle('Delete topic').last().click();
    await expect(page.getByText('Temp Topic', { exact: true })).not.toBeVisible();
    await expect(page.getByText('Deleted "Temp Topic"')).toBeVisible();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByText('Temp Topic', { exact: true })).toBeVisible();

    // 2. Applications delete -> Undo toast restores it
    await page.getByRole('link', { name: 'Applications' }).first().click();
    await page.getByRole('button', { name: 'Add application' }).click();
    await page.locator('form input').first().fill('TempCo');
    await page.locator('form input').nth(1).fill('Intern');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('TempCo')).toBeVisible();

    await page.getByTitle('Delete application').first().click();
    await expect(page.getByText('TempCo', { exact: true })).not.toBeVisible();
    await expect(page.getByText('Deleted "TempCo"')).toBeVisible();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByText('TempCo', { exact: true })).toBeVisible();

    // 3. Discard timer asks confirmation first
    await page.getByRole('button', { name: 'Start timer', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible();
    await page.getByRole('button', { name: 'Discard timer' }).click();
    await expect(page.getByText('Discard running timer?')).toBeVisible();
    await page.getByRole('button', { name: 'Keep running' }).click();
    await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible();
    await page.getByRole('button', { name: 'Discard timer' }).click();
    await page.getByRole('button', { name: 'Discard timer' }).last().click();
    await expect(page.getByRole('button', { name: 'Stop' })).not.toBeVisible();

    // 4. History restore asks confirmation first
    await page.locator('a[href="/settings"]').first().click();
    await page.getByRole('button', { name: 'Open history' }).click();
    await page.getByRole('button', { name: 'Restore' }).last().click();
    await expect(page.getByText(/Restore to Commit #/)).toBeVisible();
    await page.getByRole('button', { name: 'Confirm restore' }).click();
    await expect(page.getByText(/Restored to #/)).toBeVisible();
  });

  test('A4: JSON editor omits snapshots and re-locks when leaving Settings', async ({
    page,
  }) => {
    await page.goto('/settings');
    await page
      .locator('input[type="file"]')
      .first()
      .setInputFiles(path.resolve(process.cwd(), 'plan-seed.json'));
    await expect(page.getByText('plan-seed.json imported')).toBeVisible();

    await page.getByRole('button', { name: 'Curriculum JSON editor' }).click();
    await page.getByPlaceholder('UNLOCK').fill('UNLOCK');
    await page.getByRole('button', { name: 'Unlock' }).click();
    await page.getByRole('button', { name: 'History (commits)' }).click();

    const text = await page.locator('textarea').inputValue();
    expect(text.length).toBeGreaterThan(10);
    expect(text).not.toContain('"snapshot"');

    // Leave Settings -> returning should require UNLOCK again
    await page.getByRole('link', { name: 'Today' }).first().click();
    await page.locator('a[href="/settings"]').first().click();
    await page.getByRole('button', { name: 'Curriculum JSON editor' }).click();
    await expect(page.getByPlaceholder('UNLOCK')).toBeVisible();
  });
});
