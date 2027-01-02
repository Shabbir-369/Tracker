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

test('Applications + Plan solved 390x844 viewport screenshots (5 views)', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

  await page.setViewportSize({ width: 390, height: 844 });

  // 1. Applications list
  await page.goto('/applications?scenario=apps-demo', { waitUntil: 'networkidle' });
  await expect(page.getByText('Acme Labs')).toBeVisible();
  await checkAndShot(page, 'apps-list-390.png');

  // 2. One open application (with 6 how-to checklist steps)
  await page.goto('/applications?scenario=apps-demo&open=app-1', { waitUntil: 'networkidle' });
  await expect(page.getByText('How to apply checklist')).toBeVisible();
  await checkAndShot(page, 'apps-open-390.png');

  // 3. Empty state
  await page.goto('/applications?scenario=day-one', { waitUntil: 'networkidle' });
  await expect(page.getByText('No applications yet')).toBeVisible();
  await checkAndShot(page, 'apps-empty-390.png');

  // 4. Templates
  await page.goto('/applications?scenario=apps-demo&tab=templates', { waitUntil: 'networkidle' });
  await expect(page.getByText('Referral message')).toBeVisible();
  await checkAndShot(page, 'apps-templates-390.png');

  // 5. Plan January DSA list with some problems solved (derived row progress from shared progress!)
  await page.goto('/plan?scenario=dsa-demo&group=dsa', { waitUntil: 'networkidle' });
  await expect(page.getByText('January: day-by-day DSA list')).toBeVisible();
  await checkAndShot(page, 'plan-jan-solved-390.png');

  expect(errors).toEqual([]);
});
