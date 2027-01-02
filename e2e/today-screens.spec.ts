import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = path.resolve('test-results/screens');

const SCENARIOS = [
  { id: 'day-one', file: 'today-day-one-390.png', expectText: 'Nothing scheduled yet.' },
  { id: 'on-track', file: 'today-on-track-390.png', expectText: 'LC 75: Sort Colors' },
  { id: 'behind', file: 'today-behind-390.png', expectText: 'behind.' },
  { id: 'gap', file: 'today-gap-390.png', expectText: 'Welcome back' },
  { id: 'all-done', file: 'today-all-done-390.png', expectText: 'Done for today' }
] as const;

test.beforeAll(() => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
});

for (const sc of SCENARIOS) {
  test(`Today 390x844 viewport screenshot: ${sc.id}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/today?scenario=${sc.id}`, { waitUntil: 'networkidle' });
    await expect(page.getByText(sc.expectText).first()).toBeVisible();

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow).toBe(false);

    // Viewport-only screenshot (fullPage: false) per BUILD_PROMPT.md Section 7
    await page.screenshot({ path: path.join(OUT_DIR, sc.file), fullPage: false });
    expect(errors).toEqual([]);
  });
}

test('Today 1440px desktop layout check + timer + Plan my day + Done/Undo', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/today?scenario=day-one', { waitUntil: 'networkidle' });

  // Open Plan my day preview and accept tasks (day one has no re-solve since nothing is solved yet)
  await page.getByRole('button', { name: 'Plan my day' }).first().click();
  await expect(page.getByRole('dialog', { name: 'Plan my day preview' })).toBeVisible();
  await page.getByRole('button', { name: /Accept \d+ tasks/ }).click();
  await expect(page.getByText(/LC 2235:/)).toBeVisible();

  // Mark done then undo
  await page.getByRole('button', { name: /Mark LC 2235:.* done/ }).click();
  await expect(page.getByRole('button', { name: 'Undo' }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).first().click();

  // Start timer, verify persistent running bar, discard
  await page.getByRole('button', { name: /Start timer for LC 2235:/ }).click();
  await expect(page.getByRole('region', { name: 'Running timer' })).toBeVisible();
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByText('Paused')).toBeVisible();
  await page.getByRole('button', { name: 'Discard timer' }).click();
  await expect(page.getByRole('region', { name: 'Running timer' })).toHaveCount(0);

  // Ctrl+K search modal
  await page.keyboard.press('Control+k');
  await expect(page.getByRole('dialog', { name: 'Search' })).toBeVisible();
  await page.keyboard.press('Escape');

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
  expect(errors).toEqual([]);
});
