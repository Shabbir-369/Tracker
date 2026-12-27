import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const EMULATOR_FIREBASE_CFG = {
  apiKey: 'demo-api-key',
  authDomain: 'demo-tracker.firebaseapp.com',
  databaseURL: 'http://127.0.0.1:9000/?ns=demo-tracker-default-rtdb',
  projectId: 'demo-tracker',
  storageBucket: 'demo-tracker.appspot.com',
  messagingSenderId: '123456789',
  appId: '1:123456789:web:demoapp',
};

const DB_BASE = 'http://127.0.0.1:9000';
const AUTH_BASE = 'http://127.0.0.1:9099';
const NS = 'demo-tracker-default-rtdb';

async function clearEmulators() {
  await fetch(`${DB_BASE}/.json?ns=${NS}`, { method: 'DELETE' });
  await fetch(`${AUTH_BASE}/emulator/v1/projects/demo-tracker/accounts`, {
    method: 'DELETE',
  });
}

async function setupEmulatorRoutes(page: Page, opts: { offlineSim?: boolean } = {}) {
  await page.route(/\/firebase-config\.js/, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      body: `window.__PLACEMENT_USE_EMULATOR__ = true;\nwindow.__PLACEMENT_FIREBASE_CONFIG__ = ${JSON.stringify(EMULATOR_FIREBASE_CFG)};`,
    })
  );
  if (opts.offlineSim) {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'onLine', {
        configurable: true,
        get: () => !(window as unknown as { __SIM_OFFLINE__?: boolean }).__SIM_OFFLINE__,
      });
    });
  }
}

async function signInViaEmulatorPopup(page: Page, email?: string) {
  page.on('requestfailed', (r) => console.log('[REQ FAILED]', r.url(), r.failure()?.errorText));
  page.on('console', (m) => console.log('[PAGE CONSOLE]', m.type(), m.text()));
  page.on('pageerror', (e) => console.log('[PAGE ERROR]', e.message));
  const popupPromise = page.waitForEvent('popup', { timeout: 10_000 });
  await page.getByRole('button', { name: 'Sign in with Google' }).first().click();
  const popup = await popupPromise;
  await popup.waitForLoadState('domcontentloaded');

  if (email) {
    const existingAccount = popup.getByText(email).first();
    if (await existingAccount.isVisible({ timeout: 1500 }).catch(() => false)) {
      await existingAccount.click();
      await popup.waitForEvent('close').catch(() => {});
      return email;
    }
  }

  await popup.getByRole('button', { name: 'Add new account' }).click();
  await popup.getByRole('button', { name: 'Auto-generate user information' }).click();
  const emailVal = await popup.locator('#email-input').inputValue();
  await popup.getByRole('button', { name: /Sign in with Google\.com/i }).click();
  await popup.waitForEvent('close').catch(() => {});
  return emailVal;
}

async function readUserFromRtdb(uid: string) {
  const token = makeAdminToken(uid);
  const res = await fetch(`${DB_BASE}/users/${uid}.json?ns=${NS}&auth=${token}`);
  return (await res.json()) as Record<string, unknown> | null;
}

function makeAdminToken(uid: string) {
  const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      iss: 'https://securetoken.google.com/demo-tracker',
      aud: 'demo-tracker',
      auth_time: Math.floor(Date.now() / 1000),
      user_id: uid,
      sub: uid,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600,
      firebase: { sign_in_provider: 'google.com' },
    })
  ).toString('base64url');
  return `${header}.${payload}.`;
}

async function listAuthUsers() {
  const res = await fetch(`${AUTH_BASE}/identitytoolkit.googleapis.com/v1/projects/demo-tracker/accounts:query`, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer owner',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({}),
  });
  const data = (await res.json()) as { userInfo?: { localId: string; email?: string }[] };
  return data.userInfo || [];
}

test.describe('Phase E: Live Firebase Auth & RTDB Emulator verification', () => {
  test.beforeEach(async () => {
    await clearEmulators();
  });

  test('E1: Sign in, all screens survive stripped fields, Today + Done/Skip/Undo + Logging + Timer + Restore', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await setupEmulatorRoutes(page);
    await page.goto('/settings');

    // Confirm real Firebase mode (not local mode)
    await expect(page.getByText('Firebase synced').or(page.getByText('Offline queue'))).not.toBeVisible();
    const email = await signInViaEmulatorPopup(page);
    expect(email).toContain('@');
    await expect(page.getByText('Sign out')).toBeVisible({ timeout: 10_000 });

    const users = await listAuthUsers();
    const uid = users.find((u) => u.email === email)?.localId;
    expect(uid).toBeTruthy();

    // Import plan-seed.json via UI -> persists to RTDB
    await page
      .locator('input[type="file"]')
      .first()
      .setInputFiles(path.resolve(process.cwd(), 'plan-seed.json'));
    await expect(page.getByText('plan-seed.json imported')).toBeVisible();

    // Seed stripped empty objects/arrays edge cases in RTDB using user token
    const token = makeAdminToken(uid!);
    await fetch(`${DB_BASE}/users/${uid}/daily/2027-01-01.json?ns=${NS}&auth=${token}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date: '2027-01-01', availableMinutes: 220 }),
    });
    await fetch(`${DB_BASE}/users/${uid}/curriculum/t_stripped.json?ns=${NS}&auth=${token}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Stripped Topic', order: 99, createdAt: 1000, updatedAt: 1000 }),
    });

    // Reload to hydrate stripped RTDB state
    await page.reload();
    await expect(page.getByText('Sign out')).toBeVisible();

    // Visit every screen cleanly without crashing on stripped fields
    for (const route of ['/', '/dsa', '/applications', '/progress', '/plan', '/settings']) {
      await page.goto(route);
      await expect(page.locator('main')).toBeVisible();
    }

    // Today (2027-01-01): Done, Skip + Undo, Ctrl+K log, reload persistence
    await page.goto('/');
    await page.getByLabel('Select date').fill('2027-01-01');
    await expect(page.getByText('On track. 2 problems today.')).toBeVisible();

    // Done on Development -> LogSheet Save
    await page.getByRole('button', { name: 'Done' }).nth(1).click();
    await expect(page.getByText('Log work')).toBeVisible();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Logged', { exact: true })).toBeVisible();
    await expect(page.getByText(/1 of 4 completed/)).toBeVisible();

    // Skip Applications & referrals -> Confirm -> Undo (via toast) restores Skip button
    await page.getByRole('button', { name: 'Skip' }).nth(2).click();
    await page.getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(page.getByText('Task skipped')).toBeVisible();
    await page.getByRole('button', { name: 'Undo' }).last().click();
    await expect(page.getByRole('button', { name: 'Skip' }).nth(2)).toBeVisible();

    // Ctrl+K log add-two-integers -> New problems (1 of 2)
    await page.keyboard.press('Control+k');
    await page.getByLabel('Date', { exact: true }).fill('2027-01-01');
    await page
      .getByPlaceholder('Search Two Sum, binary search, or type slug...')
      .fill('add-two-integers');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('New problems (1 of 2)')).toBeVisible();

    // Reload from RTDB (wipe localStorage working copy to prove RTDB persistence!)
    await page.evaluate(() => window.localStorage.removeItem('placement_local_db_v1'));
    await page.reload();
    await page.getByLabel('Select date').fill('2027-01-01');
    await expect(page.getByText('New problems (1 of 2)')).toBeVisible();
    await expect(page.getByText(/1 of 4 completed/)).toBeVisible();

    // Timer start -> pause -> resume -> stop -> Save against emulator
    await page.getByRole('button', { name: 'Start timer for Speaking recording' }).click();
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
    await page.getByRole('button', { name: 'Pause' }).click();
    await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
    await page.getByRole('button', { name: 'Resume' }).click();
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
    await page.waitForTimeout(200);
    await page.getByRole('button', { name: 'Stop', exact: true }).click();
    await expect(page.getByText('Complete session')).toBeVisible();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Logged', { exact: true })).toBeVisible();
    await expect(page.getByText(/2 of 4 completed/)).toBeVisible();

    // Restore in Settings -> History -> roll back to Import plan-seed commit (before add-two-integers)
    await page.goto('/settings');
    await page.getByRole('button', { name: 'Open history' }).click();
    await expect(page.getByText(/Import plan-seed\.json/)).toBeVisible({ timeout: 10_000 });
    const importRow = page.locator('div', { hasText: /Import plan-seed\.json/ }).filter({
      has: page.getByRole('button', { name: 'Restore', exact: true }),
    }).last();
    await importRow.getByRole('button', { name: 'Restore', exact: true }).click();
    await page.getByRole('button', { name: 'Confirm restore' }).click();
    await expect(page.getByText(/Restored to #/)).toBeVisible();

    await page.goto('/');
    await page.getByLabel('Select date').fill('2027-01-01');
    await expect(page.getByText('New problems (0 of 2)')).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('E2: Two browser windows signed into same user sync a log once without duplicate external-edit commits', async ({
    browser,
  }) => {
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();

    try {
      await setupEmulatorRoutes(pageA);
      await setupEmulatorRoutes(pageB);

      await pageA.goto('/settings');
      const email = await signInViaEmulatorPopup(pageA);
      await expect(pageA.getByText('Sign out')).toBeVisible({ timeout: 10_000 });

      await pageA
        .locator('input[type="file"]')
        .first()
        .setInputFiles(path.resolve(process.cwd(), 'plan-seed.json'));
      await expect(pageA.getByText('plan-seed.json imported')).toBeVisible();

      // Sign window B into the same account
      await pageB.goto('/settings');
      await signInViaEmulatorPopup(pageB, email);
      await expect(pageB.getByText('Sign out')).toBeVisible({ timeout: 10_000 });

      await pageA.goto('/');
      await pageB.goto('/');
      await pageA.getByLabel('Select date').fill('2027-01-01');
      await pageB.getByLabel('Select date').fill('2027-01-01');
      await expect(pageB.getByText('New problems (0 of 2)')).toBeVisible();

      // Log ONE problem in Window A
      await pageA.keyboard.press('Control+k');
      await pageA.getByLabel('Date', { exact: true }).fill('2027-01-01');
      await pageA
        .getByPlaceholder('Search Two Sum, binary search, or type slug...')
        .fill('add-two-integers');
      await pageA.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(pageA.getByText('New problems (1 of 2)')).toBeVisible();

      // Window B sees it live cleanly
      await expect(pageB.getByText('New problems (1 of 2)')).toBeVisible({ timeout: 10_000 });
      await pageB.waitForTimeout(1500);

      // Verify in RTDB: exactly 1 session logged AND no spurious "External edit" commit created by Window B
      const users = await listAuthUsers();
      const uid = users.find((u) => u.email === email)!.localId;
      const rtdbUser = await readUserFromRtdb(uid);
      const sessions = Object.values((rtdbUser?.sessions as Record<string, unknown>) || {});
      const commits = Object.values(
        (rtdbUser?.commits as Record<string, { message?: string }>) || {}
      );
      expect(sessions).toHaveLength(1);
      expect(commits.some((c) => c.message?.includes('External edit'))).toBe(false);
    } finally {
      await ctxA.close();
      await ctxB.close();
    }
  });

  test('E3: Refresh and go offline during saves — nothing lost, nothing doubled', async ({
    page,
  }) => {
    await setupEmulatorRoutes(page, { offlineSim: true });
    await page.goto('/settings');
    const email = await signInViaEmulatorPopup(page);
    await expect(page.getByText('Sign out')).toBeVisible({ timeout: 10_000 });

    await page
      .locator('input[type="file"]')
      .first()
      .setInputFiles(path.resolve(process.cwd(), 'plan-seed.json'));
    await expect(page.getByText('plan-seed.json imported')).toBeVisible();

    await page.goto('/');
    await page.getByLabel('Select date').fill('2027-01-01');

    // Simulate browser offline right before saving
    await page.evaluate(() => {
      (window as unknown as { __SIM_OFFLINE__?: boolean }).__SIM_OFFLINE__ = true;
      window.dispatchEvent(new Event('offline'));
    });

    // Save a DSA problem AND start timer while offline
    await page.keyboard.press('Control+k');
    await page.getByLabel('Date', { exact: true }).fill('2027-01-01');
    await page
      .getByPlaceholder('Search Two Sum, binary search, or type slug...')
      .fill('add-two-integers');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Waiting (1 queued)')).toBeVisible();
    await expect(page.getByText('New problems (1 of 2)')).toBeVisible();

    // Refresh while queued (stays in offlineQueue), then restore online
    await page.reload();
    await page.evaluate(() => {
      (window as unknown as { __SIM_OFFLINE__?: boolean }).__SIM_OFFLINE__ = false;
      window.dispatchEvent(new Event('online'));
    });
    await page.getByLabel('Select date').fill('2027-01-01');
    await expect(page.getByText('New problems (1 of 2)')).toBeVisible({ timeout: 10_000 });

    const users = await listAuthUsers();
    const uid = users.find((u) => u.email === email)!.localId;
    const rtdbUser = await readUserFromRtdb(uid);
    const sessions = Object.values((rtdbUser?.sessions as Record<string, unknown>) || {});
    expect(sessions).toHaveLength(1);
  });
});
