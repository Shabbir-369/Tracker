import { test, expect } from '@playwright/test';
import fs from 'node:fs';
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
    await page.getByRole('button', { name: 'Adjust today' }).click();
    await page.getByRole('button', { name: 'Edit list' }).click();
    await page
      .locator('select')
      .filter({ has: page.locator('option[value="sql"]') })
      .first()
      .selectOption('sql');
    await page.getByRole('button', { name: 'Add to today' }).click();
    await expect(page.getByText('Added SQL to today')).toBeVisible();
    await page.getByRole('button', { name: 'Done editing' }).click();
    await page.getByRole('button', { name: 'Adjust today' }).click();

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

  test('B5: Settings syncs inputs after load, accepts 0, and Today available minutes does not save per keystroke', async ({
    page,
  }) => {
    await page.goto('/settings');
    await expect(page.getByLabel('Name')).toHaveValue('');

    // Simulate async data load via Restore JSON updating profile & thresholds
    const backupPayload = {
      schemaVersion: 1,
      settings: {
        profile: { name: 'Shabbir Synced', passingYear: 2029 },
        links: {
          devPlaylist: 'https://example.com/dev',
          dsaSheet: 'https://example.com/dsa',
          githubUrl: '',
          resumeUrl: '',
        },
        thresholds: {
          hintFreeTargetPct: 0,
          followUpDays: 0,
          adherenceFloorPct: 80,
        },
      },
      plan: { base: JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'plan-seed.json'), 'utf8')), changes: {} },
    };

    await page
      .locator('label', { hasText: 'Restore JSON' })
      .locator('input[type="file"]')
      .setInputFiles({
        name: 'sync.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(backupPayload)),
      });
    await expect(page.getByText('Backup restored')).toBeVisible();

    // Inputs must reflect loaded settings (including 0 thresholds)
    await expect(page.getByLabel('Name')).toHaveValue('Shabbir Synced');
    await expect(page.getByLabel('Passing year')).toHaveValue('2029');
    await expect(page.getByLabel('Hint-free target (%)')).toHaveValue('0');
    await expect(page.getByLabel('Follow-up alert (days)')).toHaveValue('0');

    // Editing to 0 and clicking Save preferences must persist 0 (not fall back to 60/5)
    await page.getByLabel('Hint-free target (%)').fill('0');
    await page.getByLabel('Follow-up alert (days)').fill('0');
    await page.getByRole('button', { name: 'Save preferences' }).click();
    await expect(page.getByText('Preferences saved')).toBeVisible();

    await page.reload();
    await expect(page.getByLabel('Hint-free target (%)')).toHaveValue('0');
    await expect(page.getByLabel('Follow-up alert (days)')).toHaveValue('0');

    // Today's Available minutes (inside Adjust today) must not save on every keystroke
    await page.getByRole('link', { name: 'Today' }).first().click();
    await page.getByLabel('Select date').fill('2027-01-01');
    await page.getByRole('button', { name: 'Adjust today' }).click();
    const budgetInput = page.getByLabel('Available minutes today');
    await budgetInput.fill('');
    await budgetInput.pressSequentially('180');
    const savedWhileTyping = await page.evaluate(() => {
      const raw = window.localStorage.getItem('placement_local_db_v1');
      return raw ? JSON.parse(raw).daily?.['2027-01-01']?.availableMinutes : undefined;
    });
    expect(savedWhileTyping).toBeUndefined();

    await budgetInput.blur();
    await expect(page.getByText(/exceeds your/i)).toBeVisible();
    const savedAfterBlur = await page.evaluate(() => {
      const raw = window.localStorage.getItem('placement_local_db_v1');
      return raw ? JSON.parse(raw).daily?.['2027-01-01']?.availableMinutes : undefined;
    });
    expect(savedAfterBlur).toBe(180);
  });

  test('B6: Sunday review loads the saved review across reloads and date changes', async ({
    page,
  }) => {
    await page.goto('/settings');
    await page
      .locator('input[type="file"]')
      .first()
      .setInputFiles(path.resolve(process.cwd(), 'plan-seed.json'));
    await expect(page.getByText('plan-seed.json imported')).toBeVisible();

    await page.getByRole('link', { name: 'Today' }).first().click();
    // 2027-01-03 is a Sunday in Week 1
    await page.getByLabel('Select date').fill('2027-01-03');
    await expect(page.getByText('Sunday review · Week 1')).toBeVisible();

    await page.getByPlaceholder('1. What worked well this week?').fill('Solved daily sets');
    await page.getByPlaceholder('2. What slowed you down?').fill('DP transitions');
    await page.getByPlaceholder('3. #1 focus for next week').fill('Timed re-solves');
    await page.getByRole('button', { name: 'Save weekly review' }).click();
    await expect(page.getByText('Sunday review saved')).toBeVisible();

    // Saved text must remain visible and reload on navigation/date re-select
    await page.reload();
    await page.getByLabel('Select date').fill('2027-01-03');
    await expect(page.getByPlaceholder('1. What worked well this week?')).toHaveValue(
      'Solved daily sets'
    );
    await expect(page.getByPlaceholder('2. What slowed you down?')).toHaveValue(
      'DP transitions'
    );
    await expect(page.getByPlaceholder('3. #1 focus for next week')).toHaveValue(
      'Timed re-solves'
    );
  });

  test('B7: at 380px DSA rows show full titles with action menu and Applications stack without overflow', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 380, height: 844 });

    // 1. Seed a DSA problem and check full title + action menu at 380px
    await page.goto('/dsa');
    await page.getByRole('button', { name: 'Topic', exact: true }).click();
    await page.locator('form input').first().fill('Arrays');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Arrays')).toBeVisible();

    await page.getByTitle('Add sub-topic').first().click();
    await page.locator('form input').first().fill('Easy');
    await page.getByRole('button', { name: 'Save' }).click();
    await page.getByRole('button', { name: 'Expand all' }).click();

    await page.getByTitle('Add problem').first().click();
    await page.locator('form input').first().fill('Longest Substring Without Repeating Characters');
    await page.getByRole('button', { name: 'Save' }).click();

    const titleEl = page.getByText('Longest Substring Without Repeating Characters', { exact: true });
    await expect(titleEl).toBeVisible();
    const titleMetrics = await titleEl.evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      scrollWidthPage: document.documentElement.scrollWidth,
    }));
    expect(titleMetrics.scrollWidth).toBeLessThanOrEqual(titleMetrics.clientWidth + 1);
    expect(titleMetrics.scrollWidthPage).toBeLessThanOrEqual(380);

    // Action menu button should open actions cleanly
    const menuBtn = page.getByRole('button', {
      name: 'Actions for Longest Substring Without Repeating Characters',
    });
    await expect(menuBtn).toBeVisible();
    await menuBtn.click();
    await expect(page.getByRole('button', { name: 'Edit problem' })).toBeVisible();

    // 2. Applications stacked rows fit inside 380px without table overflow
    await page.goto('/applications');
    await page.getByRole('button', { name: 'Add application' }).click();
    await page.locator('form input').first().fill('Razorpay');
    await page.locator('form input').nth(1).fill('Backend Intern');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Razorpay').first()).toBeVisible();

    const appLayout = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
    }));
    expect(appLayout.scrollWidth).toBeLessThanOrEqual(380);

    const editBtn = page.getByRole('button', { name: 'Edit application' }).first();
    await expect(editBtn).toBeVisible();
    const box = await editBtn.boundingBox();
    expect(box).not.toBeNull();
    expect((box?.x || 0) + (box?.width || 0)).toBeLessThanOrEqual(380);
  });
});
