// The phone layout (M103; the console's since V24, DESIGN §30.2): on a phone-sized touch screen one page fills the
// screen, nothing scrolls sideways, the bottom tabs switch between the programs, the phone bar opens the context sheet
// (the next goal, alerts, the Log), More holds the rest, and the room takes real taps: pick a shelf on the toolbar, tap
// the floor, and it is there. Runs on the e2e build, which keeps the `__game` hooks.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { E2E_PORT } from '../../playwright.config';

test.use({ baseURL: `http://localhost:${E2E_PORT}`, viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

interface Hooks {
  __game: { game: { world: { entities: Record<string, { kind: string }> } }; dispatch: (c: unknown) => unknown };
  __view: { started: { value: boolean }; screen: { value: unknown }; compact: { value: boolean }; program: { value: string }; camera: { zoom: number } };
}

/** Whether a finger on the middle of `el` lands on it, not on something drawn over it. */
async function inReach(page: Page, el: Locator): Promise<boolean> {
  const box = await el.boundingBox();
  if (!box) return false;
  const handle = await el.elementHandle();
  return page.evaluate(([x, y, target]) => {
    const hit = document.elementFromPoint(x, y);
    return hit !== null && target instanceof Element && (hit === target || target.contains(hit));
  }, [box.x + box.width / 2, box.y + box.height / 2, handle] as const);
}

test('a phone gets one page at a time and the room answers taps', async ({ page }) => {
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
  // Nothing scrolls sideways; the bottom tabs stand in for the nav rail, and the context rail is a sheet.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expect(page.locator('.bottom-tabs')).toBeVisible();
  await expect(page.locator('.navrail')).toHaveCount(0);
  await expect(page.locator('.rail')).toHaveCount(0);

  // Pick a shelf with a finger, tap the floor, and a shelf stands there.
  await page.locator('.toolbar .tool').first().tap();
  const box = await page.locator('canvas#room').boundingBox();
  if (!box) throw new Error('no room canvas');
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  const placed = await page.evaluate(() => Object.values((window as unknown as Hooks).__game.game.world.entities).map((e) => e.kind));
  expect(placed).toEqual(['shelf']);

  // Cash and income stay in view, and a refusal says why as a toast.
  await expect(page.locator('.phone-bar')).toContainText('$');
  await page.locator('.toolbar .tool.locked').tap();
  await expect(page.locator('.toast')).toContainText(/Reach|learned/i);
  await page.locator('.toast').tap();
  await expect(page.locator('.toast')).toHaveCount(0);

  // The phone bar brings up the next goal, the alerts and the Log; the scrim puts them away.
  await page.locator('.phone-bar').tap();
  const sheet = page.getByRole('dialog', { name: 'What needs you' });
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('.goal-card')).toBeVisible();
  await expect(sheet.locator('.log')).toBeVisible();
  await sheet.getByRole('button', { name: 'Close' }).tap();
  await expect(sheet).toHaveCount(0);

  // A bottom tab opens its program; More holds the rest; Room brings the room back.
  await page.locator('.bottom-tabs [data-tut="program-clients"]').tap();
  await expect(page.locator('.page-clients')).toBeVisible();
  await page.locator('.bottom-tabs .tab', { hasText: 'More' }).tap();
  await page.locator('.more-item[data-tut="program-company"]').tap();
  await expect(page.locator('.page-dashboard')).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'More' })).toHaveCount(0);
  await page.locator('.bottom-tabs [data-tut="program-room"]').tap();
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

// M109: the Era Setup fits a phone in one column with its buttons on screen, and a toast leaves the move button and the
// first alert in reach (at the bottom of the screen it hid Go global and Let's go).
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
  // The phone bar is still in reach under the toast, and its sheet's move button over it.
  expect(await inReach(page, page.locator('.phone-bar'))).toBe(true);
  await page.locator('.phone-bar').tap();
  const move = page.locator('.sheet .goal-card .move-btn');
  await expect(move).toBeInViewport({ ratio: 1 });
  expect(await inReach(page, move)).toBe(true);
});
