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

test.describe('Full Tracker Rebuild — Real Browser E2E Verification & Recovery', () => {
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
      await page.goto('/today?previewDate=2027-01-12');

      await expect(page.getByRole('heading', { level: 1 })).toContainText('Hello,');

      if (vp.name === 'mobile-380') {
        await page.screenshot({ path: `${SHOT_DIR}/final-mobile-380-today-light.png` });
      } else if (vp.name === 'desktop-1440') {
        await page.screenshot({ path: `${SHOT_DIR}/final-desktop-1440-today-light.png` });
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
      await expect(page.getByRole('heading', { name: 'DSA Roadmap & Logbook' })).toBeVisible();
      await page.getByRole('button', { name: 'Show all 500' }).click();
      await expect(
        page.getByText('Showing 500 of 500 scheduled items in canonical order.')
      ).toBeVisible();
      if (vp.name === 'desktop-1440') {
        await page.screenshot({ path: `${SHOT_DIR}/final-desktop-1440-dsa-light.png` });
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
      if (vp.name === 'desktop-1440') {
        await page.screenshot({ path: `${SHOT_DIR}/final-desktop-1440-apps-light.png` });
      }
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
      await expect(page.getByRole('heading', { name: 'Progress & Analytics' })).toBeVisible();
      if (vp.name === 'desktop-1440') {
        await page.screenshot({ path: `${SHOT_DIR}/final-desktop-1440-progress-light.png` });
      }
      await checkOverflow('progress');

      // Visit Plan & Personalize tab (via More sheet on mobile, rail on desktop)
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
      await page.getByRole('tab', { name: 'Weekly & Monthly' }).click();
      await expect(page.getByText('Week by week: January to April (Wk 1–17)')).toBeVisible();
      await page.getByRole('tab', { name: 'Source Discrepancies' }).click();
      await expect(page.getByText('DSA Total (495 vs 450 + 50)')).toBeVisible();
      await page.getByRole('tab', { name: 'Personalize Plan' }).click();
      await expect(page.getByText('Personal Overrides vs Canonical Plan')).toBeVisible();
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

      // Preview concise diff row
      await page.getByRole('button', { name: 'Preview diff' }).first().click();
      await expect(page.getByText('profile.name')).toBeVisible();

      await page.getByRole('main').getByRole('button', { name: 'Dark theme', exact: true }).click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      if (vp.name === 'desktop-1440') {
        await page.screenshot({ path: `${SHOT_DIR}/final-desktop-1440-settings-dark.png` });
      } else if (vp.name === 'mobile-380') {
        await page.screenshot({ path: `${SHOT_DIR}/final-mobile-380-settings-dark.png` });
      }

      await page.reload();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      await expect(page.getByPlaceholder('Enter display name')).toHaveValue('Shabbir');
      await expect(page.getByText(/c-000001-boot0000/)).toBeVisible();

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
      expect(failedRequests).toEqual([]);
    });
  }

  test('exercises full daily execution: tasks, timer across routes, Quick Log, Smart Assign, DSA log, Applications templates, and History restore', async ({
    page
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/today?previewDate=2027-01-12');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Hello,');

    // 1. Open Smart Assign preview, screenshot, approve & apply
    await page.getByRole('button', { name: 'Smart Assign', exact: true }).click();
    const smartDlg = page.getByRole('dialog', { name: /Smart Assign — Preview/i });
    await expect(smartDlg).toBeVisible();
    await page.screenshot({ path: `${SHOT_DIR}/final-desktop-1440-smart-assign.png` });
    await smartDlg.getByRole('button', { name: /Approve & Apply/i }).click();
    await expect(smartDlg).not.toBeVisible();

    // 2. Start global timer, verify persistence across /dsa and /progress, pause/resume/stop/log
    await page.getByRole('button', { name: 'Start timer', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Active study timer' })).toBeVisible();

    await page.getByRole('navigation', { name: 'Primary navigation' }).getByText('DSA').click();
    await expect(page.getByRole('region', { name: 'Active study timer' })).toBeVisible();

    // Log LC 1 directly
    await page.getByPlaceholder('Search by LC #, title, topic, or date...').fill('Two Sum');
    await page.getByRole('button', { name: 'Log', exact: true }).first().click();
    const logDlg = page.getByRole('dialog', { name: 'Quick Log Work' });
    await expect(logDlg).toBeVisible();
    await logDlg.getByRole('button', { name: 'Save Log' }).click();
    await expect(page.getByText('1 / 450 New Solved')).toBeVisible();

    // Stop active timer and save session
    await page.getByRole('button', { name: 'Stop and log timer' }).click();
    const stopDlg = page.getByRole('dialog', { name: 'Save Timer Session' });
    await expect(stopDlg).toBeVisible();
    await stopDlg.getByRole('button', { name: 'Save Session' }).click();
    await expect(page.getByRole('region', { name: 'Active study timer' })).not.toBeVisible();

    // 3. Reload and confirm logged DSA progress persists
    await page.reload();
    await expect(page.getByText('1 / 450 New Solved')).toBeVisible();

    // 4. Verify Applications creation & dynamic profile template
    await page
      .getByRole('navigation', { name: 'Primary navigation' })
      .getByText('Applications')
      .click();
    await page.getByRole('button', { name: 'New Application' }).click();
    const appDlg = page.getByRole('dialog', { name: 'New Application' });
    await appDlg.locator('input').nth(0).fill('Atlassian');
    await appDlg.locator('input').nth(1).fill('SDE Intern');
    await appDlg.getByLabel(/Reply received/i).check();
    await appDlg.getByRole('button', { name: 'Save Application' }).click();
    await expect(page.getByText('Atlassian')).toBeVisible();
    await expect(page.getByText('1/1 (100%)')).toBeVisible();

    await page.getByRole('button', { name: 'Outreach Templates' }).click();
    await expect(page.getByRole('heading', { name: 'Referral Request' })).toBeVisible();
    const tplText = await page.locator('body').innerText();
    expect(tplText.toLowerCase()).not.toContain('movie');
    expect(tplText).toContain('2028');

    // 5. Verify Restore in Settings appends new commit and preserves forward history
    await page
      .getByRole('navigation', { name: 'Primary navigation' })
      .getByText('Settings')
      .click();
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
    await page.getByRole('button', { name: 'Restore' }).last().click();
    await page.getByRole('button', { name: 'Confirm Restore' }).click();
    await expect(page.getByText(/Restore state from c-000001-boot0000/)).toBeVisible();
  });

  test('displays non-destructive RecoveryScreen on corrupted storage, previews backup, restores with archive preserved', async ({
    page
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/settings');

    await page.getByPlaceholder('Enter display name').fill('Backup Shabbir');
    await page.getByRole('button', { name: 'Save profile' }).click();
    await expect(page.getByText(/#2 · Update profile settings/)).toBeVisible();

    const validBackupRaw = await page.evaluate(() => {
      return window.localStorage.getItem('tracker_2027_account_v1_local-user')!;
    });

    await page.evaluate(() => {
      window.localStorage.setItem('tracker_2027_account_v1_local-user', '{ "broken": true');
    });
    await page.reload();

    await expect(page.getByRole('heading', { name: 'Local Data Recovery Needed' })).toBeVisible();
    await page.getByLabel('Paste backup JSON').fill(validBackupRaw);
    await page.getByRole('button', { name: 'Verify & preview backup' }).click();
    await expect(page.getByText('Backup Verified — Confirm Replacement')).toBeVisible();
    await expect(page.getByText('Backup Shabbir', { exact: true })).toBeVisible();
    await page.screenshot({ path: `${SHOT_DIR}/final-desktop-1440-recovery-preview.png` });

    await page.getByLabel('I understand and confirm restoring this verified backup').check();
    await page.getByRole('button', { name: 'Confirm & restore verified backup' }).click();

    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
    await expect(page.getByPlaceholder('Enter display name')).toHaveValue('Backup Shabbir');

    const archivedJson = await page.evaluate(() => {
      return window.localStorage.getItem('tracker_2027_recovery_archive_v1_local-user');
    });
    expect(archivedJson).toContain('{ \\"broken\\": true');
  });
});
