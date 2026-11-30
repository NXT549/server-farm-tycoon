// The phone layout (M103): on a phone-sized touch screen one window fills the screen, nothing scrolls sideways, the
// taskbar switches between the programs, Statistics and the Log, and the room takes real taps: pick a shelf on the
// toolbar, tap the floor, and it is there. Runs on the e2e build, which keeps the `__game` hooks.
import { expect, test } from '@playwright/test';
import { E2E_PORT } from '../../playwright.config';

test.use({ baseURL: `http://localhost:${E2E_PORT}`, viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

interface Hooks {
  __game: { game: { world: { entities: Record<string, { kind: string }> } }; dispatch: (c: unknown) => unknown };
  __view: { started: { value: boolean }; screen: { value: unknown }; compact: { value: boolean }; pane: { value: string }; camera: { zoom: number } };
}

test('a phone gets one window at a time and the room answers taps', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.waitForFunction(() => (window as unknown as Hooks).__game !== undefined);
  await page.evaluate(() => {
    const h = window as unknown as Hooks;
    h.__view.started.value = true;
    h.__view.screen.value = null;
    h.__game.dispatch({ t: 'tutorial.skip' });
    for (let e = 1; e <= 6; e++) h.__game.dispatch({ t: 'briefing.seen', era: e });
  });
  expect(await page.evaluate(() => (window as unknown as Hooks).__view.compact.value)).toBe(true);
  // Nothing scrolls sideways, and only one window is up.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expect(page.locator('.win.stats')).toHaveCount(0);
  await expect(page.locator('.taskbar')).toBeVisible();

  // Pick a shelf with a finger, tap the floor, and a shelf stands there.
  await page.locator('.toolbar .tool').first().tap();
  const box = await page.locator('canvas#room').boundingBox();
  if (!box) throw new Error('no room canvas');
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  const placed = await page.evaluate(() => Object.values((window as unknown as Hooks).__game.game.world.entities).map((e) => e.kind));
  expect(placed).toEqual(['shelf']);

  // Cash and income stay in view, and a refusal says why as a toast (the Log is a screen of its own on a phone).
  await expect(page.locator('.phone-bar')).toContainText('$');
  await page.locator('.toolbar .tool.locked').tap();
  await expect(page.locator('.toast')).toContainText(/Reach|learned/i);

  // The taskbar brings Statistics and the Log up as their own screens, and a program back.
  await page.getByRole('button', { name: /^Stats/ }).first().tap();
  await expect(page.locator('.win.stats')).toBeVisible();
  await page.getByRole('button', { name: /^Log/ }).first().tap();
  await expect(page.locator('.win.hq')).toBeVisible();
  await page.locator('.tasks button[data-tut="program-room"]').tap();
  await expect(page.locator('canvas#room')).toBeVisible();
  expect(errors).toEqual([]);
});
