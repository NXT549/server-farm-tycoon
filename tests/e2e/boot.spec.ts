// Phase 8's boot check (DESIGN §27.11, decision RB-L12): the real one-file build, the one players download, opens
// from a file:// URL with no console errors and shows its Welcome dialog. Built here, to a folder of its own.
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';

const OUT = 'node_modules/.cache/file-dist';

test.beforeAll(() => {
  execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', OUT, '--emptyOutDir', '--logLevel', 'error'], { stdio: 'pipe' });
});

test('the one-file build opens from file:// with no console errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto(pathToFileURL(resolve(OUT, 'index.html')).href);
  await expect(page.getByRole('dialog', { name: 'Welcome' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'New game' })).toBeVisible();
  // A production build carries no test hooks.
  expect(await page.evaluate(() => '__game' in window)).toBe(false);
  await page.getByRole('button', { name: 'New game' }).click();
  await expect(page.locator('canvas#room')).toBeVisible();
  expect(errors).toEqual([]);
});
