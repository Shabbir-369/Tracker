import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';

const VIEWPORTS = [
  { name: 'mobile-380', width: 380, height: 844, mobile: true },
  { name: 'mobile-390', width: 390, height: 844, mobile: true },
  { name: 'desktop-1440', width: 1440, height: 900, mobile: false }
] as const;

const SHOT_DIR = resolve(process.cwd(), 'test-results/screens');
mkdirSync(SHOT_DIR, { recursive: true });

test.describe('Phase B1–B3 Real Browser Verification, Plan Coverage & Non-Destructive Recovery', () => {
  for (const vp of VIEWPORTS) {
    test(`navigates all routes cleanly with zero overflow & console errors at ${vp.name}`, async ({
      page
    }) => {
      const consoleErrors: string[] = [];
      const pageErrors: string[] = [];
      const failedRequests: string[] = [];

      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
      });
      page.on('pageerror', (err) => pageErrors.push(err.message));
      page.on('response', (res) => {
        if (res.status() >= 400) failedRequests.push(`${res.status()} ${res.url()}`);
      });

      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/today');

      await expect(page.getByRole('heading', { level: 1 })).toContainText('Hello,');

      if (vp.name === 'mobile-380') {
        await page.screenshot({ path: `${SHOT_DIR}/b3-mobile-380-today-light.png` });
      } else if (vp.name === 'desktop-1440') {
        await page.screenshot({ path: `${SHOT_DIR}/b3-desktop-1440-today-light.png` });
      }

      const checkOverflow = async (label: string) => {
        const overflow = await page.evaluate(() => {
          return document.documentElement.scrollWidth > window.innerWidth;
        });
        expect(overflow, `Horizontal overflow detected on ${vp.name} (${label})`).toBe(false);
      };

      await checkOverflow('today');

      // Visit DSA, verify all 500 items reachable without search, and search canonical 493
      if (vp.mobile) {
        await page.getByRole('navigation', { name: 'Mobile navigation' }).getByText('DSA').click();
      } else {
        await page.getByRole('navigation', { name: 'Primary navigation' }).getByText('DSA').click();
      }
      await expect(page.getByRole('heading', { name: 'DSA Roadmap Catalog' })).toBeVisible();
      await page.getByRole('button', { name: 'Show all 500' }).click();
      await expect(page.getByText('Showing 500 of 500 scheduled items in canonical order.')).toBeVisible();
      if (vp.name === 'desktop-1440') {
        await page.screenshot({ path: `${SHOT_DIR}/b3-desktop-1440-dsa-500-light.png` });
      }
      await page.getByPlaceholder('Search by LC #, title, topic, or date...').fill('493');
      await expect(page.getByText('LC 493')).toBeVisible();
      await checkOverflow('dsa');

      // Visit Apps & Progress
      if (vp.mobile) {
        await page.getByRole('navigation', { name: 'Mobile navigation' }).getByText('Apps').click();
      } else {
        await page
          .getByRole('navigation', { name: 'Primary navigation' })
          .getByText('Applications')
          .click();
      }
      await expect(page.getByRole('heading', { name: 'Applications & Outreach' })).toBeVisible();
      await checkOverflow('applications');

      if (vp.mobile) {
        await page
          .getByRole('navigation', { name: 'Mobile navigation' })
          .getByText('Progress')
          .click();
      } else {
        await page
          .getByRole('navigation', { name: 'Primary navigation' })
          .getByText('Progress')
          .click();
      }
      await expect(page.getByRole('heading', { name: 'Progress' })).toBeVisible();
      await checkOverflow('progress');

      // Visit Plan & Settings (via More sheet on mobile, rail on desktop)
      if (vp.mobile) {
        await page.getByRole('button', { name: 'More' }).click();
        await expect(page.getByRole('dialog', { name: 'More' })).toBeVisible();
        await page.getByRole('button', { name: /Plan \(Jan/ }).click();
      } else {
        await page.getByRole('navigation', { name: 'Primary navigation' }).getByText('Plan').click();
      }
      await expect(page.getByRole('heading', { name: 'Plan, 2027' })).toBeVisible();
      await expect(page.getByText('Also part of the plan')).toBeVisible();
      await page.getByRole('tab', { name: 'Prep, Outreach & Skills' }).click();
      await expect(page.getByText('10 STAR stories:', { exact: false })).toBeVisible();
      if (vp.name === 'desktop-1440') {
        await page.screenshot({ path: `${SHOT_DIR}/b3-desktop-1440-plan-prep-light.png` });
      }
      await page.getByRole('tab', { name: 'Weekly & Monthly' }).click();
      await expect(page.getByText('Week by week: January to April (Wk 1–17)')).toBeVisible();
      await page.getByRole('tab', { name: 'Source Discrepancies' }).click();
      await expect(page.getByText('DSA Total (495 vs 450 + 50)')).toBeVisible();
      await checkOverflow('plan');

      if (vp.mobile) {
        await page.getByRole('button', { name: 'More' }).click();
        await page.getByRole('button', { name: /Settings/ }).click();
      } else {
        await page
          .getByRole('navigation', { name: 'Primary navigation' })
          .getByText('Settings')
          .click();
      }
      await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
      await checkOverflow('settings');

      // Persist profile name + theme switch across page reload
      await page.getByPlaceholder('Enter display name').fill('Shabbir');
      await page.getByRole('button', { name: 'Save profile' }).click();
      await expect(page.getByText(/#2 · Update profile settings/)).toBeVisible();

      await page.getByRole('main').getByRole('button', { name: 'Dark theme', exact: true }).click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      if (vp.name === 'desktop-1440') {
        await page.screenshot({ path: `${SHOT_DIR}/b3-desktop-1440-settings-dark.png` });
      } else if (vp.name === 'mobile-380') {
        await page.screenshot({ path: `${SHOT_DIR}/b3-mobile-380-settings-dark.png` });
      }

      await page.reload();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      await expect(page.getByPlaceholder('Enter display name')).toHaveValue('Shabbir');
      await expect(page.getByText('id: c-000001-boot0000 · base: GENESIS')).toBeVisible();

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
      expect(failedRequests).toEqual([]);
    });
  }

  test('displays non-destructive RecoveryScreen on corrupted storage, previews backup, restores with archive preserved', async ({
    page
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/settings');

    // First save a valid backup JSON via Settings UI export / localStorage
    await page.getByPlaceholder('Enter display name').fill('Backup Shabbir');
    await page.getByRole('button', { name: 'Save profile' }).click();
    await expect(page.getByText(/#2 · Update profile settings/)).toBeVisible();

    const validBackupRaw = await page.evaluate(() => {
      return window.localStorage.getItem('tracker_2027_account_v1_local-user')!;
    });

    // Inject broken JSON into localStorage and reload
    await page.evaluate(() => {
      window.localStorage.setItem('tracker_2027_account_v1_local-user', '{ "broken": true');
    });
    await page.reload();

    await expect(page.getByRole('heading', { name: 'Local Data Recovery Needed' })).toBeVisible();
    await page.getByLabel('Paste backup JSON').fill(validBackupRaw);
    await page.getByRole('button', { name: 'Verify & preview backup' }).click();
    await expect(page.getByText('Backup Verified — Confirm Replacement')).toBeVisible();
    await expect(page.getByText('Backup Shabbir', { exact: true })).toBeVisible();
    await page.screenshot({ path: `${SHOT_DIR}/b3-desktop-1440-recovery-preview.png` });

    // Confirm replacement checkbox & restore
    await page.getByLabel('I understand and confirm restoring this verified backup').check();
    await page.getByRole('button', { name: 'Confirm & restore verified backup' }).click();

    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
    await expect(page.getByPlaceholder('Enter display name')).toHaveValue('Backup Shabbir');

    // Verify original corrupted bytes remain safely archived in recovery record
    const archivedJson = await page.evaluate(() => {
      return window.localStorage.getItem('tracker_2027_recovery_archive_v1_local-user');
    });
    expect(archivedJson).toContain('{ \\"broken\\": true');
  });
});
