import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = path.resolve('test-results/screens');

const DSA_VIEWS = [
  { url: '/dsa?scenario=dsa-demo&view=up-next', file: 'dsa-up-next-390.png', expectText: 'Following' },
  { url: '/dsa?scenario=dsa-demo&view=roadmap', file: 'dsa-roadmap-390.png', expectText: 'January 2027' },
  { url: '/dsa?scenario=dsa-demo&view=revise', file: 'dsa-revise-390.png', expectText: 'Waiting (' },
  { url: '/dsa?scenario=dsa-demo&view=all', file: 'dsa-all-390.png', expectText: 'Showing 40 of 450' },
  { url: '/dsa?scenario=dsa-demo&view=striver', file: 'dsa-striver-390.png', expectText: '474 entries' },
  { url: '/dsa?scenario=dsa-demo&view=history', file: 'dsa-history-390.png', expectText: 'LC 75: Sort Colors' },
  { url: '/dsa?scenario=dsa-demo&view=revise&open=lc-412&resolve=1', file: 'dsa-problem-open-390.png', expectText: 'Show what tripped me' }
] as const;

test.beforeAll(() => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
});

for (const sc of DSA_VIEWS) {
  test(`DSA 390x844 viewport screenshot: ${sc.file}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(sc.url, { waitUntil: 'networkidle' });
    await expect(page.getByText(sc.expectText).first()).toBeVisible();

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow).toBe(false);

    await page.screenshot({ path: path.join(OUT_DIR, sc.file), fullPage: false });
    expect(errors).toEqual([]);
  });
}
