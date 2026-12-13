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

test('the pause, play and speed buttons follow the running game', async ({ page, context }) => {
  await page.goto('/');
  await page.waitForFunction(() => (window as unknown as Hooks).__game !== undefined);
  await page.evaluate(() => {
    const h = window as unknown as Hooks;
    h.__view.started.value = true;
    h.__view.screen.value = null;
    h.__game.dispatch({ t: 'tutorial.skip' });
    for (let e = 1; e <= 6; e++) h.__game.dispatch({ t: 'briefing.seen', era: e });
  });
  const speed = (): Promise<number> => page.evaluate(() => (window as unknown as { __game: { game: { world: { speed: number } } } }).__game.game.world.speed);
  const tick = (): Promise<number> => page.evaluate(() => (window as unknown as { __game: { game: { world: { tick: number } } } }).__game.game.world.tick);
  const tray = page.locator('.rail-tray button');
  // A finger stays down for a moment; the game is running and re-rendering all the while.
  const cdp = await context.newCDPSession(page);
  const press = async (i: number): Promise<void> => {
    const box = await tray.nth(i).boundingBox();
    if (!box) throw new Error('no button');
    const p = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [p] });
    await page.waitForTimeout(100);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(150);
  };

  expect(await speed()).toBe(0);
  for (let round = 0; round < 3; round++) {
    await press(0); // play: the first time at 1×, after a pause at the speed it had
    expect(await speed()).toBe(round === 0 ? 1 : 2);
    await expect(tray.nth(0)).toHaveAttribute('aria-label', 'Pause');
    const t0 = await tick();
    await page.waitForFunction((t) => (window as unknown as { __game: { game: { world: { tick: number } } } }).__game.game.world.tick > t, t0);
    if (round === 0) await press(1); // faster: 2×, label follows
    expect(await speed()).toBe(2);
    await expect(tray.nth(1)).toContainText('2×'); // the speed now; its title says what the next tap gives
    await expect(tray.nth(1)).toHaveAttribute('title', /tap for 4×/);
    await press(0); // pause, while it is running
    expect(await speed()).toBe(0);
    await expect(tray.nth(0)).toHaveAttribute('aria-label', 'Play');
  }
});

// M109: the Era Setup fits a phone in one column with its buttons on screen, and a toast sits over the phone bar,
// clear of the Stats pane's move button and the first alert (at the bottom it hid Go global and Let's go).
test('the Era Setup and a toast leave the buttons that move you on in reach', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => (window as unknown as Hooks).__game !== undefined);
  await page.evaluate(() => {
    const h = window as unknown as Hooks & { __game: { game: { world: { era: number } } } };
    h.__view.started.value = true;
    h.__view.screen.value = null;
    h.__game.dispatch({ t: 'tutorial.skip' });
    for (let e = 1; e <= 3; e++) h.__game.dispatch({ t: 'briefing.seen', era: e });
    while (h.__game.game.world.era < 4) h.__game.dispatch({ t: 'debug', op: 'eraUp' });
  });
  const go = page.getByRole('button', { name: "Let's go >" });
  await expect(go).toBeInViewport({ ratio: 1 });
  await go.tap();
  await expect(go).toHaveCount(0);

  await page.locator('.toolbar .tool.locked').first().tap();
  const toast = page.locator('.toast');
  await expect(toast).toBeVisible();
  await page.getByRole('button', { name: /^Stats/ }).first().tap();
  const move = await page.locator('.win.stats .move-btn').boundingBox();
  const over = await toast.boundingBox();
  if (!move || !over) throw new Error('no move button or no toast');
  expect(over.y + over.height).toBeLessThanOrEqual(move.y);
  // It covers the phone bar, not the window under it.
  const title = await page.locator('.win.stats .win-title').boundingBox();
  if (!title) throw new Error('the Stats pane has no title bar');
  expect(over.y + over.height).toBeLessThan(title.y + title.height);
});
