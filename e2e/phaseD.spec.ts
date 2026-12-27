import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const planSeed = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'plan-seed.json'), 'utf-8')
);

async function seedLocalDb(
  page: import('@playwright/test').Page,
  overrides: {
    sessions?: Record<string, unknown>;
    daily?: Record<string, unknown>;
    changes?: Record<string, unknown>;
  } = {}
) {
  await page.addInitScript(
    ({ plan, overrides }) => {
      const baseDb = {
        schemaVersion: 2,
        curriculum: {},
        sessions: overrides.sessions || {},
        activeTimer: null,
        settings: {
          statuses: ['Not Touched', 'Attempted', 'Solved with Hint', 'Solved', 'Revisit Later'],
          statusSemantics: {
            'Not Touched': 'neutral',
            Attempted: 'attempted',
            'Solved with Hint': 'solved_hint',
            Solved: 'solved',
            'Revisit Later': 'revisit',
          },
          links: {
            dsaSheet: 'https://takeuforward.org/strivers-a2z-dsa-course/strivers-a2z-dsa-course-sheet-2',
            devPlaylist: 'https://www.youtube.com/results?search_query=code+thread+mern',
            githubUrl: '',
            resumeUrl: '',
          },
          profile: { name: 'Shabbir', passingYear: 2028 },
          thresholds: { followUpDays: 5, hintFreeTargetPct: 60, adherenceFloorPct: 80 },
        },
        meta: {
          activePlanId: 'placement-2027',
          deviceId: 'e2e-test',
          lastSyncedAt: Date.now(),
        },
        plan: {
          base: plan,
          changes: overrides.changes || {},
        },
        daily: overrides.daily || {},
        logs: {
          development: {},
          study: {},
          recordings: {},
          reviews: {},
          applications: {},
          prs: {},
          mocks: {},
        },
        history: {},
        commits: {},
      };
      window.localStorage.setItem('placement_local_db_v1', JSON.stringify(baseDb));
    },
    { plan: planSeed, overrides }
  );
}

test.describe('Phase D: Mobile-first Today layout, suggestions, and undo', () => {
  test.beforeEach(async ({ page }) => {
    await page.route(/\/firebase-config\.js/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/javascript',
        body: 'window.__PLACEMENT_FIREBASE_CONFIG__ = {};',
      })
    );
  });

  test('D1: 380px mobile fits status, milestone, and first tasks without scrolling; Adjust today houses controls', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 380, height: 844 });
    await seedLocalDb(page);
    await page.goto('/');
    await page.getByLabel('Select date').fill('2027-01-01');

    // Top-to-bottom visibility inside 844px mobile height
    const statusText = page.getByText('On track. 2 problems today.');
    const milestoneText = page.getByText('January: 0 of 74, 74 to go, 30 days left.');
    const firstTaskText = page.getByText('New problems (0 of 2)');

    await expect(statusText).toBeVisible();
    await expect(milestoneText).toBeVisible();
    await expect(firstTaskText).toBeVisible();

    const firstTaskBox = await firstTaskText.boundingBox();
    expect(firstTaskBox).not.toBeNull();
    expect(firstTaskBox!.y + firstTaskBox!.height).toBeLessThanOrEqual(844);

    // 45m / Available / Edit list tucked inside Adjust today menu
    await expect(page.getByRole('button', { name: 'Edit list' })).not.toBeVisible();
    await page.getByRole('button', { name: 'Adjust today' }).click();
    await expect(page.getByRole('button', { name: 'Edit list' })).toBeVisible();
    await expect(page.getByRole('button', { name: '45m' })).toBeVisible();
    await expect(page.getByLabel('Available minutes today')).toBeVisible();

    // This week shows top 3 areas behind with a Show all toggle
    await expect(page.getByRole('button', { name: 'Show all' })).toBeVisible();
    await expect(page.locator('[data-testid="weekly-area-row"]')).toHaveCount(3);
    await page.getByRole('button', { name: 'Show all' }).click();
    await expect(page.locator('[data-testid="weekly-area-row"]')).toHaveCount(8);
  });

  test('D2: Behind (< 1 week) uses amber and agrees between status sentence and New problems count', async ({
    page,
  }) => {
    const sessions: Record<string, unknown> = {};
    const jan15Ms = Date.UTC(2027, 0, 15, 5, 0, 0);
    for (let i = 1; i <= 36; i++) {
      sessions[`s_${i}`] = {
        type: 'problem',
        mode: 'manual',
        problemId: `p_${i}`,
        topicId: 't',
        subtopicId: 's',
        status: 'Solved',
        startedAt: jan15Ms + i * 1000,
        durationSeconds: 600,
      };
    }

    await seedLocalDb(page, { sessions });
    await page.goto('/');
    await page.getByLabel('Select date').fill('2027-01-20');

    await expect(page.getByText('9 behind. 4 a day reaches the next milestone.')).toBeVisible();
    await expect(page.getByText('New problems (0 of 4)')).toBeVisible();
    await expect(page.getByText('January: 36 of 74, 38 to go, 11 days left.')).toBeVisible();

    const badge = page.locator('[data-testid="pace-badge"]');
    await expect(badge).toHaveAttribute('data-severity', 'amber');
  });

  test('D3: Gap suggestion beats rule suggestion ("Welcome back. Start with these two.") — never two at once', async ({
    page,
  }) => {
    // Active on Jan 10, nothing until Jan 20 -> gapDays = 9 >= 3
    // Also seed failed Sunday re-solves on Jan 17 so rule_sunday_resolves would otherwise fire
    const jan10Ms = Date.UTC(2027, 0, 10, 5, 0, 0);
    const jan17Ms = Date.UTC(2027, 0, 17, 5, 0, 0);
    const sessions: Record<string, unknown> = {
      prev_1: {
        type: 'problem',
        mode: 'manual',
        problemId: 'lc_2235',
        topicId: 't',
        subtopicId: 's',
        status: 'Solved',
        startedAt: jan10Ms,
        durationSeconds: 600,
      },
    };
    for (let i = 1; i <= 5; i++) {
      sessions[`orig_${i}`] = {
        type: 'problem',
        mode: 'manual',
        problemId: `r_${i}`,
        topicId: 't',
        subtopicId: 's',
        status: 'Solved',
        startedAt: jan10Ms + i * 1000,
        durationSeconds: 600,
      };
      sessions[`sun_res_${i}`] = {
        type: 'problem',
        mode: 'manual',
        problemId: `r_${i}`,
        topicId: 't',
        subtopicId: 's',
        isResolve: true,
        status: 'Revisit Later',
        startedAt: jan17Ms + i * 1000,
        durationSeconds: 600,
      };
    }

    await seedLocalDb(page, { sessions });
    await page.goto('/');
    await page.getByLabel('Select date').fill('2027-01-20');

    await expect(page.getByText('Welcome back. Start with these two.')).toBeVisible();
    await expect(page.getByText('Pause new DSA problems for 2 days')).not.toBeVisible();
    await expect(page.locator('[data-testid="today-suggestion"]')).toHaveCount(1);
  });

  test('D4: Click-test rule suggestion banner ("Pause new problems (2 days)") and its Undo button', async ({
    page,
  }) => {
    const jan2Ms = Date.UTC(2027, 0, 2, 5, 0, 0);
    const jan3Ms = Date.UTC(2027, 0, 3, 5, 0, 0);
    const sessions: Record<string, unknown> = {};
    // 5 prior problems solved on Jan 2 so Jan 3 Sunday re-solves qualify
    for (let i = 1; i <= 5; i++) {
      sessions[`prior_${i}`] = {
        type: 'problem',
        mode: 'manual',
        problemId: `r_${i}`,
        topicId: 't',
        subtopicId: 's',
        status: 'Solved',
        startedAt: jan2Ms + i * 1000,
        durationSeconds: 600,
      };
    }
    // On Sunday Jan 3, only 1 of 5 re-solve attempts succeeds (< 3)
    sessions.sun_1 = {
      type: 'problem',
      mode: 'manual',
      problemId: 'r_1',
      topicId: 't',
      subtopicId: 's',
      isResolve: true,
      status: 'Solved',
      startedAt: jan3Ms,
      durationSeconds: 600,
    };
    // 4 failed/revisit Sunday re-solves => 1 of 5 (< 3)
    for (let i = 2; i <= 5; i++) {
      sessions[`sun_${i}`] = {
        type: 'problem',
        mode: 'manual',
        problemId: `r_${i}`,
        topicId: 't',
        subtopicId: 's',
        isResolve: true,
        status: 'Revisit Later',
        startedAt: jan3Ms + i * 1000,
        durationSeconds: 600,
      };
    }

    await seedLocalDb(page, { sessions });
    await page.goto('/');
    await page.getByLabel('Select date').fill('2027-01-04');

    // Suggestion banner appears & New problems is currently shown
    await expect(page.getByText('Pause new DSA problems for 2 days')).toBeVisible();
    await expect(page.getByText(/New problems \(/)).toBeVisible();

    // Click action button on rule suggestion banner
    await page.getByRole('button', { name: 'Pause new problems (2 days)' }).click();
    await expect(page.getByText('Plan updated from suggestion')).toBeVisible();
    await expect(page.getByText(/New problems \(/)).not.toBeVisible();

    // Click Undo on the toast -> restores New problems task immediately
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByText(/New problems \(/)).toBeVisible();
  });

  test('D5: Calm completion card shown when all today tasks are done', async ({ page }) => {
    const jan1Ms = Date.UTC(2027, 0, 1, 5, 0, 0);
    const sessions = {
      p1: {
        type: 'problem',
        mode: 'manual',
        problemId: 'lc_2235',
        topicId: 't',
        subtopicId: 's',
        status: 'Solved',
        startedAt: jan1Ms,
        durationSeconds: 600,
      },
      p2: {
        type: 'problem',
        mode: 'manual',
        problemId: 'lc_412',
        topicId: 't',
        subtopicId: 's',
        status: 'Solved',
        startedAt: jan1Ms + 1000,
        durationSeconds: 600,
      },
    };
    const daily = {
      '2027-01-01': {
        tasks: {
          '2027-01-01_dev': { status: 'done', updatedAt: jan1Ms + 2000 },
          '2027-01-01_recording': { status: 'done', updatedAt: jan1Ms + 3000 },
          '2027-01-01_short': { status: 'done', updatedAt: jan1Ms + 4000 },
        },
      },
    };

    await seedLocalDb(page, { sessions, daily });
    await page.goto('/');
    await page.getByLabel('Select date').fill('2027-01-01');

    await expect(page.locator('[data-testid="all-done-card"]')).toBeVisible();
    await expect(page.locator('[data-testid="all-done-card"]')).toContainText('January');
  });
});
