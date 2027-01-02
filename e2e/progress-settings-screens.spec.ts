import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = path.resolve('test-results/screens');

test.beforeAll(() => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
});

async function checkAndShot(page: import('@playwright/test').Page, file: string) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
  await page.screenshot({ path: path.join(OUT_DIR, file), fullPage: false });
}

test('Step 7 — Progress & Settings 390x844 and 1440px screenshots (8 views)', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

  // --- 390 x 844 phone viewport ---
  await page.setViewportSize({ width: 390, height: 844 });

  // 1. Progress top + area table
  await page.goto('/progress?scenario=progress-demo', { waitUntil: 'networkidle' });
  await expect(page.getByText('By area')).toBeVisible();
  await expect(page.getByText(/DSA 3 behind/)).toBeVisible();
  await checkAndShot(page, 'progress-top-390.png');

  // 2. Progress DSA line chart (centered cleanly in viewport above bottom tabs, verify >= 12px labels)
  await page.locator('[aria-label="DSA progress chart"]').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await expect(page.getByRole('img', { name: /DSA line chart/ })).toBeVisible();
  const minChartLabelPx = await page.evaluate(() => {
    const els = Array.from(document.querySelectorAll('[aria-label="DSA progress chart"] [role="img"] span'));
    const sizes = els
      .filter((el) => (el.textContent ?? '').trim().length > 0)
      .map((el) => parseFloat(getComputedStyle(el).fontSize));
    return sizes.length > 0 ? Math.min(...sizes) : 0;
  });
  expect(minChartLabelPx).toBeGreaterThanOrEqual(12);
  await checkAndShot(page, 'progress-chart-390.png');

  // 3. Sunday review
  await page.locator('[aria-label="Sunday review"]').scrollIntoViewIfNeeded();
  await expect(page.getByText('What went well this week?')).toBeVisible();
  await expect(page.getByText('Active days')).toBeVisible();
  await checkAndShot(page, 'progress-sunday-review-390.png');

  // 4. Settings (General)
  await page.goto('/settings?scenario=progress-demo', { waitUntil: 'networkidle' });
  await expect(page.getByLabel('Passing year')).toBeVisible();
  await checkAndShot(page, 'settings-390.png');

  // 5. Settings (History — plain words, Details collapsed)
  await page.goto('/settings?scenario=progress-demo&tab=history', { waitUntil: 'networkidle' });
  await expect(page.getByText('Sort Colors: Attempted to Solved')).toBeVisible();
  await checkAndShot(page, 'settings-history-390.png');

  // 6. Settings (Locked JSON editor for History)
  await page.goto('/settings?scenario=progress-demo&tab=json&section=events', { waitUntil: 'networkidle' });
  await expect(page.getByText('History is locked')).toBeVisible();
  await checkAndShot(page, 'settings-json-locked-390.png');

  // 6b. Today 390px with grouped dev videos
  await page.goto('/today?scenario=on-track', { waitUntil: 'networkidle' });
  await expect(page.getByRole('button', { name: /Dev videos 0 to 5, 2h/ })).toBeVisible();
  await checkAndShot(page, 'today-on-track-grouped-390.png');

  // 6c. Dark theme 390px checks (Progress + Today)
  await page.goto('/progress?scenario=progress-demo', { waitUntil: 'networkidle' });
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  await checkAndShot(page, 'progress-dark-390.png');

  await page.goto('/today?scenario=on-track', { waitUntil: 'networkidle' });
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  await checkAndShot(page, 'today-dark-390.png');

  // --- 1440 x 900 desktop viewport ---
  await page.setViewportSize({ width: 1440, height: 900 });

  // 7. Today 1440px
  await page.goto('/today?scenario=on-track', { waitUntil: 'networkidle' });
  await expect(page.getByText("Today's tasks")).toBeVisible();
  await checkAndShot(page, 'today-1440.png');

  // 8. Progress 1440px
  await page.goto('/progress?scenario=progress-demo', { waitUntil: 'networkidle' });
  await expect(page.getByRole('img', { name: /DSA line chart/ })).toBeVisible();
  await checkAndShot(page, 'progress-1440.png');

  expect(errors).toEqual([]);
});