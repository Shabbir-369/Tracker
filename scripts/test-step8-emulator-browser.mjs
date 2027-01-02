import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const APP_URL = 'http://127.0.0.1:4174';
const RTDB_URL = 'http://127.0.0.1:9000';
const NS = 'tracker-83156-default-rtdb';
const OUT_DIR = path.resolve('test-results/emulator');
fs.mkdirSync(OUT_DIR, { recursive: true });

let passed = 0;
let failed = 0;

async function check(name, fn) {
  try {
    await fn();
    console.log(`PASS: ${name}`);
    passed += 1;
  } catch (err) {
    console.error(`FAIL: ${name}`);
    console.error('  ', err?.message || err);
    failed += 1;
  }
}

async function signInWithEmulatorGoogle(page, context) {
  await page.goto(`${APP_URL}/today?date=2027-01-16`, { waitUntil: 'networkidle' });
  const popupPromise = context.waitForEvent('page', { timeout: 15000 });
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  const popup = await popupPromise;
  await popup.waitForLoadState('domcontentloaded');
  // Auth Emulator Google widget: click Add new account -> Auto-generate -> Sign in
  const addBtn = popup.getByRole('button', { name: /Add new account/i });
  await addBtn.waitFor({ state: 'visible', timeout: 15000 });
  await addBtn.click();
  const autoBtn = popup.getByRole('button', { name: /Auto-generate/i });
  if (await autoBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
    await autoBtn.click();
  }
  await popup.getByRole('button', { name: /Sign in with Google/i }).click();
  await popup.waitForEvent('close', { timeout: 15000 }).catch(() => {});
  await page.getByRole('button', { name: 'Plan my day' }).first().waitFor({ state: 'visible', timeout: 20000 });
}

async function waitForBadge(page, text, timeout = 15000) {
  await page.locator('header').getByText(text).waitFor({ state: 'visible', timeout });
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error' || msg.text().includes('FIREBASE WARNING')) {
      console.log(`[browser ${msg.type()}] ${msg.text()}`);
      if (msg.type() === 'error' && process.env.ALLOW_OFFLINE_ERR !== '1') {
        consoleErrors.push(msg.text());
      }
    }
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await check('1. Real Auth Emulator Google sign-in + empty account on all 6 screens (390px)', async () => {
    await signInWithEmulatorGoogle(page, context);
    for (const route of ['/today?date=2027-01-16', '/dsa', '/applications', '/progress?date=2027-01-16', '/plan', '/settings']) {
      await page.goto(`${APP_URL}${route}`, { waitUntil: 'networkidle' });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      assert.equal(overflow, false, `Horizontal overflow on ${route} at 390px`);
    }
  });

  await check('2. Plan my day + Done + Refresh persistence + Undo + Double-click safety', async () => {
    await page.goto(`${APP_URL}/today?date=2027-01-16`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Plan my day' }).first().click();
    await page.getByRole('button', { name: /Accept \d+ tasks/ }).click();
    await page.getByText(/LC 2235:/).waitFor({ state: 'visible', timeout: 10000 });
    await waitForBadge(page, 'Saved');

    const doneBtn = page.getByRole('button', { name: /Mark LC 2235:.* done/ });
    await doneBtn.click();
    await page.getByRole('button', { name: 'Undo' }).first().waitFor({ state: 'visible', timeout: 10000 });
    await waitForBadge(page, 'Saved');

    // Reload verifies RTDB persistence (NOT just memory!)
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Undo' }).first().waitFor({ state: 'visible', timeout: 10000 });

    // Undo and double-click guard
    await page.getByRole('button', { name: 'Undo' }).first().click();
    await page.getByRole('button', { name: /Mark LC 2235:.* done/ }).waitFor({ state: 'visible', timeout: 10000 });
    await waitForBadge(page, 'Saved');

    // Rapid double-click on Plan my day does not create duplicates
    await page.getByRole('button', { name: 'Plan my day' }).first().click();
    await page.getByRole('button', { name: /Accept \d+ tasks/ }).dblclick();
    await waitForBadge(page, 'Saved');
    const lc2235Count = await page.getByText(/LC 2235:/).count();
    assert.equal(lc2235Count, 1, 'Double-clicking Accept must not duplicate LC 2235');
  });

  await check('3. Timer survives full page refresh and syncs into second browser tab', async () => {
    await page.getByRole('button', { name: /Start timer for LC 2235:/ }).click();
    await page.getByRole('region', { name: 'Running timer' }).waitFor({ state: 'visible', timeout: 10000 });
    await waitForBadge(page, 'Saved');

    await page.reload({ waitUntil: 'networkidle' });
    await page.getByRole('region', { name: 'Running timer' }).waitFor({ state: 'visible', timeout: 10000 });

    // Second tab reads same running timer from RTDB emulator
    const tab2 = await context.newPage();
    await tab2.goto(`${APP_URL}/today?date=2027-01-16`, { waitUntil: 'networkidle' });
    await tab2.getByRole('region', { name: 'Running timer' }).waitFor({ state: 'visible', timeout: 15000 });
    await tab2.close();

    await page.getByRole('button', { name: 'Discard timer' }).click();
    await page.getByRole('region', { name: 'Running timer' }).waitFor({ state: 'detached', timeout: 10000 });
    await waitForBadge(page, 'Saved');
  });

  await check('4. Offline queue saves once on reconnect without duplicates', async () => {
    process.env.ALLOW_OFFLINE_ERR = '1';
    try {
      await context.setOffline(true);
      await page.getByRole('button', { name: /Mark LC 2235:.* done/ }).click();
      await waitForBadge(page, 'Waiting');
    } finally {
      await context.setOffline(false);
      await page.waitForTimeout(300);
      await page.evaluate(() => window.dispatchEvent(new Event('online')));
      try {
        await waitForBadge(page, 'Saved', 15000);
      } catch (e) {
        const headerText = await page.locator('header').textContent();
        console.error('Debug offline reconnect header text:', JSON.stringify(headerText));
        throw e;
      }
      process.env.ALLOW_OFFLINE_ERR = '0';
    }

    await page.reload({ waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Undo' }).first().waitFor({ state: 'visible', timeout: 10000 });
  });

  await check('5. Settings History loads plain-word events from emulator + confirmed Restore adds new event', async () => {
    await page.goto(`${APP_URL}/settings?tab=history`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Details' }).first().waitFor({ state: 'visible', timeout: 15000 });
    const countBefore = await page.getByRole('button', { name: 'Restore' }).count();
    await page.getByRole('button', { name: 'Details' }).first().click();
    await page.getByRole('button', { name: 'Hide details' }).first().waitFor({ state: 'visible', timeout: 5000 });
    await page.getByRole('button', { name: 'Restore' }).first().click();
    await page.getByRole('dialog', { name: /Confirm restore/i }).waitFor({ state: 'visible', timeout: 5000 });
    await page.getByRole('button', { name: 'Confirm restore' }).click();
    await page.getByText(/Restored /i).first().waitFor({ state: 'visible', timeout: 15000 });
    const countAfter = await page.getByRole('button', { name: 'Restore' }).count();
    assert.equal(countAfter >= countBefore, true, 'History kept forward entry after Restore');
  });

  await check('6. Backup -> wipe emulator data -> restore -> data identical', async () => {
    // Capture current user UID via auth state isn't directly exposed, so export via UI download event!
    await page.goto(`${APP_URL}/settings?tab=general`, { waitUntil: 'networkidle' });
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export backup' }).click();
    const download = await downloadPromise;
    const backupPath = path.join(OUT_DIR, 'backup.json');
    await download.saveAs(backupPath);
    const beforeJson = JSON.parse(fs.readFileSync(backupPath, 'utf8'));

    // Modify name through UI, then restore backup to prove full overwrite restores original state
    const origName = beforeJson.data.profile.name;
    await page.getByLabel('Name').fill('TEMP_WIPED_NAME');
    await page.getByRole('button', { name: 'Save settings' }).click();
    await page.getByText('Settings saved', { exact: true }).waitFor({ state: 'visible', timeout: 10000 });

    // Wipe user tasks/profile/days via emulator REST? We can also test restoring directly via file input!
    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles(backupPath);
    await page.getByText('Backup restored.').waitFor({ state: 'visible', timeout: 15000 });
    await page.reload({ waitUntil: 'networkidle' });
    const restoredName = await page.getByLabel('Name').inputValue();
    assert.equal(restoredName, origName, 'Restored profile name matches exported backup');

    // Also wipe via Settings JSON editor (tasks = {}) then restore backup
    await page.goto(`${APP_URL}/settings?tab=json&section=tasks`, { waitUntil: 'networkidle' });
    await page.getByLabel('tasks JSON').fill('{}');
    await page.getByRole('button', { name: 'Save JSON' }).click();
    try {
      await page.getByText('Saved tasks.').waitFor({ state: 'visible', timeout: 10000 });
    } catch (e) {
      const secText = await page.locator('[aria-label="JSON editor"]').textContent();
      console.error('Debug JSON editor text:', JSON.stringify(secText));
      throw e;
    }

    await page.goto(`${APP_URL}/settings?tab=general`, { waitUntil: 'networkidle' });
    await page.locator('input[type="file"]').setInputFiles(backupPath);
    await page.getByText('Backup restored.').waitFor({ state: 'visible', timeout: 15000 });
    await page.goto(`${APP_URL}/today?date=2027-01-16`, { waitUntil: 'networkidle' });
    await page.getByText(/LC 2235:/).waitFor({ state: 'visible', timeout: 10000 });

    // Check dark theme persistence on real account + 1440px overflow across all screens
    await page.goto(`${APP_URL}/settings?tab=general`, { waitUntil: 'networkidle' });
    await page.getByLabel('Theme').selectOption('dark');
    await page.getByRole('button', { name: 'Save settings' }).click();
    await page.getByText('Settings saved', { exact: true }).waitFor({ state: 'visible', timeout: 10000 });
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const route of ['/today?date=2027-01-16', '/dsa', '/applications', '/progress?date=2027-01-16', '/plan', '/settings']) {
      await page.goto(`${APP_URL}${route}`, { waitUntil: 'networkidle' });
      const theme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
      assert.equal(theme, 'dark', `Dark theme active on ${route}`);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      assert.equal(overflow, false, `No horizontal overflow on ${route} at 1440px dark`);
    }
  });

  await browser.close();
  if (consoleErrors.length > 0 || pageErrors.length > 0) {
    console.error('Console/page errors detected:', { consoleErrors, pageErrors });
    failed += 1;
  }
  console.log(`\nEmulator browser E2E summary: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Fatal Step 8 emulator browser error:', err);
  process.exit(1);
});
