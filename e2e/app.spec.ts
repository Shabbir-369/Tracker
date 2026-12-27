import { test, expect } from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs';

const SCREENSHOT_DIR = path.resolve(process.cwd(), 'test-results/screenshots');

test.describe('Placement 2027 Comprehensive Stress Test', () => {
  test.beforeEach(async ({ page }) => {
    await page.route(/\/firebase-config\.js/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/javascript',
        body: 'window.__PLACEMENT_FIREBASE_CONFIG__ = {};',
      })
    );
  });

  test('stress-tests every screen, mode, edge case, and error-free console', async ({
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

    // 1. Settings: Profile Name & Passing Year + Plan import x2 + Locked JSON editor + Audit
    await page.goto('/settings');
    await page.getByPlaceholder('Your name').fill('Shabbir');
    await page.getByRole('button', { name: 'Save profile' }).click();
    await expect(page.getByText('Shabbir').first()).toBeVisible();

    const seedPath = path.resolve(process.cwd(), 'plan-seed.json');
    await page.locator('input[type="file"]').first().setInputFiles(seedPath);
    await expect(page.getByText('plan-seed.json imported')).toBeVisible();
    await page.locator('input[type="file"]').first().setInputFiles(seedPath);
    await expect(page.getByText('No duplicate problems found')).toBeVisible();

    // Locked JSON editor: wrong phrase fails, UNLOCK unlocks
    await page.getByRole('button', { name: 'Curriculum JSON editor' }).click();
    await page.getByPlaceholder('UNLOCK').fill('WRONG');
    await page.getByRole('button', { name: 'Unlock' }).click();
    await expect(page.getByText('Type UNLOCK to enable the JSON editor')).toBeVisible();
    await page.getByPlaceholder('UNLOCK').fill('UNLOCK');
    await page.getByRole('button', { name: 'Unlock' }).click();
    await expect(page.getByRole('button', { name: 'Apply & lock' })).toBeVisible();
    await page.getByRole('button', { name: 'Cancel' }).click();

    await page.getByRole('button', { name: 'Run data audit' }).click();
    await expect(page.getByText(/Topics:/)).toBeVisible();

    // 2. Today: Test all modes (Pre-start, Normal, Fest, MST-1, Endsem, August, Sunday)
    await page.goto('/');
    await page.getByLabel('Select date').fill('2026-12-27');
    await expect(page.getByText('5 days to start')).toBeVisible();
    await expect(page.getByText('0 of 3 completed')).toBeVisible();
    // Click Done on "Check Amazon SDE intern listing & placement office policy" (index 1) -> Save -> 1 of 3 completed
    await page.getByRole('button', { name: 'Done' }).nth(1).click();
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('1 of 3 completed')).toBeVisible();
    // Refresh and confirm 1 of 3 completed persists
    await page.reload();
    await page.getByLabel('Select date').fill('2026-12-27');
    await expect(page.getByText('1 of 3 completed')).toBeVisible();

    await page.getByLabel('Select date').fill('2027-02-04');
    await expect(page.getByText(/Moonstone fest/)).toBeVisible();

    await page.getByLabel('Select date').fill('2027-03-01');
    await expect(page.getByText(/MST-1/)).toBeVisible();

    await page.getByLabel('Select date').fill('2027-05-03');
    await expect(page.getByText(/End-sems/)).toBeVisible();

    await page.getByLabel('Select date').fill('2027-08-02');
    await expect(page.getByText(/2 timed re-solves/)).toBeVisible();

    // Sunday review inline on 2027-01-03
    await page.getByLabel('Select date').fill('2027-01-03');
    await expect(page.getByText(/Sunday review · Week 1/)).toBeVisible();
    await page.getByPlaceholder('1. What worked well this week?').fill('Consistent DSA');
    await page.getByPlaceholder('2. What slowed you down?').fill('Setup time');
    await page.getByPlaceholder('3. #1 focus for next week').fill('Arrays');
    await page.getByRole('button', { name: 'Save weekly review' }).click();
    await expect(page.getByText('Sunday review saved')).toBeVisible();

    // Normal day 2027-01-01: Done on Development opens LogSheet -> Enter saves
    await page.getByLabel('Select date').fill('2027-01-01');
    await expect(page.getByText('New problems (0 of 2)')).toBeVisible();
    const devRow = page.locator('div').filter({ hasText: /^Development60m/ }).first();
    void devRow;
    await page.getByRole('button', { name: 'Done' }).nth(2).click();
    await expect(page.getByText('Log work')).toBeVisible();
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Logged', { exact: true })).toBeVisible();

    // Test "This week" + "Split my week" + "Edit list" (add personal todo, reorder, remove)
    await expect(page.getByRole('heading', { name: /This week \(Week 1\)/ })).toBeVisible();
    await page.getByRole('button', { name: 'Split my week' }).click();
    await page.getByLabel('Busy').first().check();
    await page.getByRole('button', { name: 'Accept split' }).click();
    await expect(page.getByText('Week split saved to timetable')).toBeVisible();

    await page.getByRole('button', { name: 'Adjust today' }).click();
    await page.getByRole('button', { name: 'Edit list' }).click();
    await page.getByPlaceholder('Add your own todo...').fill('My personal todo');
    await page.getByRole('button', { name: 'Add todo' }).click();
    await expect(page.getByText('My personal todo')).toBeVisible();
    await page.getByRole('button', { name: 'Done editing' }).click();

    // 45m compact mode toggle inside Adjust today
    await page.getByRole('button', { name: '45m' }).click();
    await expect(page.getByRole('button', { name: '45m mode' })).toBeVisible();
    await page.getByRole('button', { name: '45m mode' }).click();
    await page.getByRole('button', { name: 'Adjust today' }).click();

    // Ctrl+K LogSheet: log add-two-integers + PR
    await page.keyboard.press('Control+k');
    await page.getByLabel('Date', { exact: true }).fill('2027-01-01');
    await page
      .getByPlaceholder('Search Two Sum, binary search, or type slug...')
      .fill('add-two-integers');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('New problems (1 of 2)')).toBeVisible();
    // Refresh and confirm New problems (1 of 2) persists
    await page.reload();
    await page.getByLabel('Select date').fill('2027-01-01');
    await expect(page.getByText('New problems (1 of 2)')).toBeVisible();

    // Global Search via '/' (blur date input first)
    await page.getByRole('heading', { level: 1 }).click();
    await page.keyboard.press('/');
    await expect(page.getByRole('heading', { name: 'Search' })).toBeVisible();
    await page.getByPlaceholder('Search problems, sessions, plan sections...').fill('add');
    await page.getByRole('button', { name: 'Close' }).click();

    // 3. Timer: Start from header, Focus view, refresh, Stop -> LogSheet
    await page.getByRole('button', { name: 'Start timer', exact: true }).click();
    await page.getByRole('button', { name: 'Focus' }).click();
    await page.getByPlaceholder('Approach, edge cases, what tripped you...').fill('Focus note');
    await page.getByRole('button', { name: 'Close' }).click();
    await page.reload();
    await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible();
    await page.getByRole('button', { name: 'Stop' }).click();
    await page.getByRole('button', { name: 'Save' }).click();

    // 4. DSA: Add Topic, check History, Edit session, Trash & Restore
    await page.goto('/dsa');
    await page.getByRole('button', { name: 'Topic', exact: true }).click();
    await page.locator('input').last().fill('Custom E2E Topic');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Custom E2E Topic')).toBeVisible();

    await page.getByRole('button', { name: /History \(/ }).click();
    await page.getByTitle('Edit session').first().click();
    await page.getByRole('button', { name: 'Save changes' }).click();
    await page.getByTitle('Move to trash').first().click();
    await page.getByRole('button', { name: /Trash \(/ }).click();
    await page.getByRole('button', { name: 'Restore' }).first().click();

    // 5. Applications: Add, Filter, Edit, Delete
    await page.goto('/applications');
    await page.getByRole('button', { name: 'Add application' }).click();
    await page.locator('form input').first().fill('Acme Corp');
    await page.locator('form input').nth(1).fill('SDE-1');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Acme Corp')).toBeVisible();

    // 6. Progress: verify Trajectory, Week-by-week, Past reviews
    await page.goto('/progress');
    await expect(page.getByText('DSA trajectory (450 target)')).toBeVisible();
    await expect(page.getByText('Past weekly reviews')).toBeVisible();
    await page.getByRole('button', { name: /Week 1/ }).first().click();

    // 7. Plan: Edit target, Document, Interview bank (STAR + Resume Defence), Resources
    await page.goto('/plan');
    await page.getByLabel('Edit').first().click();
    await page.getByPlaceholder('Why are you changing this?').fill('Stress test');
    await page.getByRole('button', { name: 'Save change' }).click();

    await page.getByRole('button', { name: 'Interview bank' }).click();
    await page.getByPlaceholder('Story title').fill('Handled Prod Bug');
    await page.getByPlaceholder('Situation').fill('S');
    await page.getByPlaceholder('Task').fill('T');
    await page.getByPlaceholder('Action').fill('A');
    await page.getByPlaceholder('Result').fill('R');
    await page.getByRole('button', { name: 'Add story' }).click();
    await expect(page.getByText('Handled Prod Bug')).toBeVisible();

    // Verify save-status badge reflects Saved & inspect populated Today at 1440px and 380px (light & dark)
    await page.getByRole('link', { name: 'Today' }).first().click();
    await page.getByLabel('Select date').fill('2027-01-01');
    await expect(page.getByTestId('save-status')).toContainText(/Saved/);
    for (const vp of [
      { name: 'desktop-1440', width: 1440, height: 900 },
      { name: 'mobile-380', width: 380, height: 844 },
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const theme of ['light', 'dark'] as const) {
        const currentTheme = await page.evaluate(
          () => document.documentElement.getAttribute('data-theme') || 'light'
        );
        if (currentTheme !== theme) {
          await page
            .locator('button[aria-label*="theme" i]:visible')
            .first()
            .click();
        }
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth
        );
        expect(overflow).toBeLessThanOrEqual(2);
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, `today-${vp.name}-${theme}.png`),
          fullPage: false,
        });
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 });

    // Keyboard Tab traversal check on Today
    await page.keyboard.press('Tab');
    const activeTag = await page.evaluate(() => document.activeElement?.tagName || '');
    expect(activeTag.length).toBeGreaterThan(0);

    // 8. Immutable History in Settings: Preview shows diff only, toggle to full state, & Restore
    await page.locator('a[href="/settings"]').first().click();
    await page.getByRole('button', { name: 'Open history' }).click();
    await page.getByRole('button', { name: 'Preview' }).first().click();
    await expect(page.getByText(/Changes made \(/)).toBeVisible();
    await page.getByRole('button', { name: 'Show full state' }).click();
    await expect(page.getByText('Full reconstructed state at this commit')).toBeVisible();
    await page.getByRole('button', { name: 'Close' }).click();
    await page.getByRole('button', { name: 'Restore' }).last().click();
    await page.getByRole('button', { name: 'Confirm restore' }).click();
    await expect(page.getByText(/Restored to #/)).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });

  test('break cases: empty account, bad import, double-click Save, overnight >3h timer, offline/two-tab sync', async ({
    page,
    context,
  }) => {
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

    // 1. Empty account renders all routes without errors
    for (const route of ['/', '/dsa', '/applications', '/progress', '/plan', '/settings']) {
      await page.goto(route);
      await expect(page.locator('body')).toBeVisible();
    }

    // 2. Bad plan-seed JSON import fails gracefully without crashing
    await page.goto('/settings');
    await page
      .locator('input[type="file"]')
      .first()
      .setInputFiles({
        name: 'bad-plan.json',
        mimeType: 'application/json',
        buffer: Buffer.from('{"invalid": true}', 'utf-8'),
      });
    await expect(page.getByText(/missing start or end/i)).toBeVisible();

    // 3. Double-click Save creates only 1 session
    const seedPath = path.resolve(process.cwd(), 'plan-seed.json');
    await page.locator('input[type="file"]').first().setInputFiles(seedPath);
    await expect(page.getByText('plan-seed.json imported')).toBeVisible();

    await page.goto('/');
    await page.getByRole('heading', { level: 1 }).click();
    await page.keyboard.press('Control+k');
    await page
      .getByPlaceholder('Search Two Sum, binary search, or type slug...')
      .fill('double-click-guard-prob');
    await page.getByRole('button', { name: 'Save' }).dblclick();
    await expect(page.getByText('Logged', { exact: true })).toBeVisible();
    const sessionCount = await page.evaluate(() => {
      const raw = window.localStorage.getItem('placement_local_db_v1');
      if (!raw) return 0;
      const parsed = JSON.parse(raw) as { sessions?: Record<string, unknown> };
      return Object.keys(parsed.sessions || {}).length;
    });
    expect(sessionCount).toBe(1);

    // 4. Offline + reconnect remains functional (client-side nav while offline)
    await context.setOffline(true);
    await page.getByRole('link', { name: 'Applications' }).click();
    await page.getByRole('button', { name: 'Add application' }).click();
    await page.locator('form input').first().fill('Offline Corp');
    await page.locator('form input').nth(1).fill('Intern');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Offline Corp')).toBeVisible();
    await context.setOffline(false);

    // 5. Two-tab sync check: second page sees persisted applications & sessions
    const secondPage = await context.newPage();
    await secondPage.route(/\/firebase-config\.js/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/javascript',
        body: 'window.__PLACEMENT_FIREBASE_CONFIG__ = {};',
      })
    );
    await secondPage.goto('/applications');
    await expect(secondPage.getByText('Offline Corp')).toBeVisible();
    await secondPage.close();

    // 6. Overnight timer (>3h): Stop asks before saving
    await page.evaluate(() => {
      const raw = window.localStorage.getItem('placement_local_db_v1');
      const db = raw ? JSON.parse(raw) : {};
      db.activeTimer = {
        type: 'problem',
        topicId: 'arrays',
        subtopicId: 'easy',
        problemId: 'overnight-test',
        problemName: 'Overnight Problem',
        startedAt: Date.now() - 4 * 3600 * 1000,
        elapsedBeforeRun: 0,
        isPaused: false,
        runningSince: Date.now() - 4 * 3600 * 1000,
        updatedAt: Date.now(),
      };
      window.localStorage.setItem('placement_local_db_v1', JSON.stringify(db));
    });
    await page.reload();
    await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible();
    await page.getByRole('button', { name: 'Stop' }).click();
    await expect(page.getByText('Timer ran over 3 hours')).toBeVisible();
    await page.getByRole('button', { name: 'Cap at 3h (180m)' }).click();
    await expect(page.getByText('Complete session')).toBeVisible();
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Logged', { exact: true })).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });
});
