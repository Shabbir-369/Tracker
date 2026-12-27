import { test, expect } from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs';

const SCREENSHOT_DIR = path.resolve(process.cwd(), 'test-results/screenshots');

test.describe('Placement 2027 Unified E2E', () => {
  test.beforeEach(async ({ page }) => {
    // Run E2E against deterministic local mode without touching live Firebase
    await page.route(/\/firebase-config\.js/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/javascript',
        body: 'window.__PLACEMENT_FIREBASE_CONFIG__ = {};',
      })
    );
  });

  test('full unified workflow, timer, immutable commits restore, and 1440px/380px screenshots', async ({
    page,
  }) => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (
        msg.type() === 'error' &&
        !msg.text().includes('ERR_INTERNET_DISCONNECTED')
      ) {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    // 1. Deep link to /settings & import plan-seed.json twice
    await page.goto('/settings');
    const seedPath = path.resolve(process.cwd(), 'plan-seed.json');
    await page.locator('input[type="file"]').first().setInputFiles(seedPath);
    await expect(page.getByText('plan-seed.json imported')).toBeVisible();

    // Import second time — still 0 duplicate problems
    await page.locator('input[type="file"]').first().setInputFiles(seedPath);
    await expect(page.getByText('No duplicate problems found')).toBeVisible();

    // 2. Today (2027-01-01): skip a task, undo it, log DSA via Ctrl+K
    await page.goto('/');
    await page.getByLabel('Select date').fill('2027-01-01');
    await expect(page.getByText('New problems (0 of 2)')).toBeVisible();

    // Skip last task, then Undo
    await page.getByRole('button', { name: 'Skip' }).last().click();
    await page.getByPlaceholder('Reason for skipping...').fill('Travel');
    await page.getByRole('button', { name: 'Confirm' }).click();
    await expect(page.getByRole('button', { name: 'Undo' }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Undo' }).first().click();

    // Log add-two-integers via Ctrl+K on 2027-01-01 -> New problems becomes (1 of 2)
    await page.keyboard.press('Control+k');
    await page.getByLabel('Date', { exact: true }).fill('2027-01-01');
    await page
      .getByPlaceholder('Search Two Sum, binary search, or type slug...')
      .fill('add-two-integers');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('New problems (1 of 2)')).toBeVisible();

    // 3. Timer: Start from header, open Focus view, refresh, navigate across screens, Stop -> LogSheet
    await page.getByRole('button', { name: 'Start timer', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Focus' })).toBeVisible();
    await page.getByRole('button', { name: 'Focus' }).click();
    await expect(page.getByText('Session notes (saved to timer)')).toBeVisible();
    await page.getByRole('button', { name: 'Close' }).click();

    // Refresh & navigate to /progress -> timer survives
    await page.reload();
    await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible();
    await page.goto('/progress');
    await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible();

    // Stop opens LogSheet -> Save
    await page.getByRole('button', { name: 'Stop' }).click();
    await expect(page.getByText('Complete session')).toBeVisible();
    await page.getByRole('button', { name: 'Save' }).click();

    // 4. Deep link refresh on /dsa, /applications, /plan
    await page.goto('/dsa');
    await page.reload();
    await expect(page.getByRole('heading', { name: 'DSA' })).toBeVisible();

    await page.goto('/applications');
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Applications' })).toBeVisible();

    // 5. Edit target in /plan
    await page.goto('/plan');
    await page.reload();
    await page.getByLabel('Edit').first().click();
    await page.getByPlaceholder('Why are you changing this?').fill('E2E target check');
    await page.getByRole('button', { name: 'Save change' }).click();

    // 6. Immutable History in /settings: Preview & Restore adds a new commit
    await page.goto('/settings');
    const commitsHeading = page.getByRole('heading', { name: /History \(/ });
    await expect(commitsHeading).toBeVisible();
    await page.getByRole('button', { name: 'Preview' }).first().click();
    await expect(page.getByText('Commit state preview')).toBeVisible();
    await page.getByRole('button', { name: 'Close' }).click();
    await page.getByRole('button', { name: 'Restore' }).last().click();
    await expect(page.getByText(/Restored to #/)).toBeVisible();

    // 7. Capture 1440px & 380px screenshots (light & dark)
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const [name, route] of [
      ['today', '/'],
      ['dsa', '/dsa'],
      ['applications', '/applications'],
      ['progress', '/progress'],
      ['plan', '/plan'],
      ['settings', '/settings'],
    ] as const) {
      await page.goto(route);
      if (route === '/') await page.getByLabel('Select date').fill('2027-01-01');
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, `${name}-1440-light.png`) });
    }

    // Dark theme screenshot at 1440px and 380px on Today
    await page.goto('/');
    await page.getByLabel('Select date').fill('2027-01-01');
    await page.getByLabel('Switch to dark theme').click();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'today-1440-dark.png') });

    await page.setViewportSize({ width: 380, height: 800 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'today-380-dark.png') });

    expect(consoleErrors).toEqual([]);
  });
});
