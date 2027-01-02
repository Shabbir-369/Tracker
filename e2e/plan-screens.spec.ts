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

test('Plan 390x844 viewport screenshots (5 views)', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

  await page.setViewportSize({ width: 390, height: 844 });

  // 1. Plan index (Overview)
  await page.goto('/plan?scenario=day-one&group=overview', { waitUntil: 'networkidle' });
  await expect(page.getByText('College calendar 2027')).toBeVisible();
  await checkAndShot(page, 'plan-index-390.png');

  // 2. Week by week
  await page.goto('/plan?scenario=day-one&group=schedule', { waitUntil: 'networkidle' });
  const wkHeading = page.getByRole('heading', { name: 'Week by week: January to April' });
  await wkHeading.evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await expect(wkHeading).toBeVisible();
  await checkAndShot(page, 'plan-week-by-week-390.png');

  // 3. January DSA list
  await page.goto('/plan?scenario=day-one&group=dsa', { waitUntil: 'networkidle' });
  await expect(page.getByText('January: day-by-day DSA list')).toBeVisible();
  await checkAndShot(page, 'plan-january-dsa-390.png');

  // 4. Applications and outreach
  await page.goto('/plan?scenario=day-one&group=career', { waitUntil: 'networkidle' });
  const appHeading = page.getByRole('heading', { name: 'Applications and outreach' });
  await appHeading.evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await expect(appHeading).toBeVisible();
  await checkAndShot(page, 'plan-applications-390.png');

  // 5. Edit mode (with one edited target showing Changed + original + Reset to original)
  await page.goto('/plan?scenario=day-one&group=overview&edit=1', { waitUntil: 'networkidle' });
  const mtHeading = page.getByRole('heading', { name: 'Monthly targets (running totals)' });
  await mtHeading.evaluate((el) => el.scrollIntoView({ block: 'start' }));
  // Click the visible Edit button inside the first phone card of monthlyTargets
  await page.locator('[data-table-key="monthlyTargets"] .md\\:hidden button:has-text("Edit")').first().click();
  await page.getByLabel('Target').fill('80');
  await page.getByRole('button', { name: 'Save change' }).click();
  await mtHeading.evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await expect(page.locator('[data-table-key="monthlyTargets"] .md\\:hidden').getByText('Changed').first()).toBeVisible();
  await checkAndShot(page, 'plan-edit-mode-390.png');

  expect(errors).toEqual([]);
});
