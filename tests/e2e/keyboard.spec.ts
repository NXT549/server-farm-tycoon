// Phase 8's keyboard check (docs/ARCHITECTURE.md › Phase 8, DESIGN §27.11; the console's since V24, §30): every button
// on the console is reached with Tab, and a button Tab has reached is pressed with Enter or Space. A click leaves no
// button holding the keyboard, so Space after a click still pauses the game.
import { expect, test, type Page } from '@playwright/test';
import { E2E_PORT } from '../../playwright.config';

test.use({ baseURL: `http://localhost:${E2E_PORT}` });

interface Hooks {
  __game: { game: { world: { speed: number } }; dispatch: (c: unknown) => unknown };
  __view: { program: { value: string } };
}

/** A company on the console, the tutorial skipped and the Basement's briefing read. */
async function desktop(page: Page): Promise<void> {
  await page.goto('/');
  await page.waitForFunction(() => '__game' in window);
  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByRole('button', { name: 'Skip tutorial' }).click();
  await page.getByRole('button', { name: "Let's go >" }).click();
  await page.locator('canvas#room').waitFor();
}

test('Tab reaches every button on the console', async ({ page }) => {
  await desktop(page);
  const total = await page.evaluate(() => {
    let i = 0;
    for (const b of document.querySelectorAll('button')) {
      const r = b.getBoundingClientRect();
      const shown = r.width > 0 && r.height > 0 && getComputedStyle(b).visibility !== 'hidden';
      b.dataset['k'] = shown && !b.disabled ? String(i++) : '';
    }
    return i;
  });
  expect(total).toBeGreaterThan(20);
  const seen = new Set<string>();
  for (let n = 0; n < total * 2 + 10 && seen.size < total; n++) {
    await page.keyboard.press('Tab');
    const k = await page.evaluate(() => (document.activeElement instanceof HTMLElement ? (document.activeElement.dataset['k'] ?? '') : ''));
    if (k) seen.add(k);
  }
  const missed = await page.evaluate((got) => [...document.querySelectorAll<HTMLButtonElement>('button[data-k]')].filter((b) => b.dataset['k'] && !got.includes(b.dataset['k'])).map((b) => b.title || b.textContent?.trim() || b.className), [...seen]);
  expect(missed).toEqual([]);
});

test('Enter and Space press the button Tab is on; after a click, Space is the pause key again', async ({ page }) => {
  await desktop(page);
  const program = (): Promise<string> => page.evaluate(() => (window as unknown as Hooks).__view.program.value);
  const speed = (): Promise<number> => page.evaluate(() => (window as unknown as Hooks).__game.game.world.speed);
  // The Automation program (V22: the Studio it pressed before M104 is retired).
  await page.locator('[data-tut="program-automation"]').focus();
  await page.keyboard.press(' ');
  expect(await program()).toBe('automation');
  // Company opens on its Overview (the Dashboard program; Bank and Reports are its other tabs).
  await page.locator('[data-tut="program-company"]').focus();
  await page.keyboard.press('Enter');
  expect(await program()).toBe('dashboard');
  // A click on a button leaves the keyboard where it was.
  await page.locator('[data-tut="program-room"]').click();
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('BUTTON');
  const was = await speed();
  await page.keyboard.press(' ');
  expect(await speed()).not.toBe(was);
});
