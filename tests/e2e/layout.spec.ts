// The desktop at its smallest supported size, 1280×720 (V23). Statistics shows the next era's goals and the move
// button without scrolling, even with every section it can show up (M109, decision UI2): below the rest they fell
// out of sight once V22 added Clients and Automation. A room too big for the window is fitted (M110). Network's
// world map takes a click on a place to its card (M113). Runs on the dev server, whose DEV hooks (`__scenario`,
// `__game`, `__view`) set the scene.
import { expect, test } from '@playwright/test';

interface Dev {
  __scenario: (name: 'clients', eras: number) => Promise<string>;
  __game: { game: { world: { automation: { scripts: Record<string, { level: number }> } } }; dispatch: (c: unknown) => unknown; replace: (g: unknown) => void };
}

/** debug › addCash pushes: enough for a remote site on top of the scenario's own cash. */
const CASH_PUSHES = 6;
const TILE_PX = 48; // BALANCE.room.tilePx: the camera works in these world pixels
const PERCENT = 100;

test('at 1280×720 the next era and its move button are in the Statistics window without scrolling', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.waitForFunction(() => '__scenario' in window);
  await page.evaluate(async (pushes) => {
    const w = window as unknown as Dev;
    await w.__scenario('clients', 3); // the Network era, the MMO and clients hosted
    const d = w.__game.dispatch;
    for (let i = 0; i < pushes; i++) d({ t: 'debug', op: 'addCash' });
    d({ t: 'site.open', location: 'nordic' });
    d({ t: 'debug', op: 'addPoints' });
    // A learned script, so Automation shows all its rows (learning one takes hours of chores).
    const g = JSON.parse(JSON.stringify(w.__game.game)) as Dev['__game']['game'];
    const first = Object.values(g.world.automation.scripts)[0];
    if (!first) throw new Error('no scripts');
    first.level = 1;
    w.__game.replace(g);
  }, CASH_PUSHES);
  const stats = page.locator('.win.stats');
  await expect(stats.locator('[data-tut="stat-network"]')).toHaveCount(1);
  await expect(stats.locator('[data-tut="stat-automation"] .stats-row')).toHaveCount(3);
  await expect(stats.locator('.stats-row', { hasText: 'Founder Points' })).toHaveCount(1);
  const body = stats.locator('.win-body');
  const box = await body.boundingBox();
  const move = await stats.locator('.move-btn').boundingBox();
  if (!box || !move) throw new Error('no Statistics window or no move button');
  expect(await body.evaluate((e) => e.scrollTop)).toBe(0);
  expect(move.y).toBeGreaterThanOrEqual(box.y);
  expect(move.y + move.height).toBeLessThanOrEqual(box.y + box.height);
  expect(errors).toEqual([]);
});

// M110: a room that doesn't fit the window at 100% is zoomed out until it does (walls included), and the status bar's
// zoom field switches between 100% and the fit; key 0 fits.
test('a room too big for the window is fitted, and the zoom field switches between the fit and 100%', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => '__scenario' in window);
  await page.evaluate(async () => {
    const w = window as unknown as Dev & { __view: { program: { value: string } } };
    await w.__scenario('clients', 3); // the Network's 18×9 room: 20 tiles across with its walls
    w.__view.program.value = 'room';
  });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const cam = (): Promise<{ zoom: number; fits: boolean }> =>
    page.evaluate((tile) => {
      const w = window as unknown as { __view: { camera: { zoom: number }; viewport: { w: number; h: number } }; __game: { game: { world: { room: { cols: number; rows: number } } } } };
      const { cols, rows } = w.__game.game.world.room;
      const z = w.__view.camera.zoom;
      return { zoom: z, fits: (cols + 2) * tile * z <= w.__view.viewport.w && (rows + 2) * tile * z <= w.__view.viewport.h };
    }, TILE_PX);
  const fitted = await cam();
  expect(fitted.fits).toBe(true);
  expect(fitted.zoom).toBeLessThan(1);
  const field = page.locator('.zoom-cell');
  await expect(field).toHaveText(`${Math.round(fitted.zoom * PERCENT)}%`);
  await field.click();
  expect((await cam()).zoom).toBe(1);
  await expect(field).toHaveText('100%');
  await page.keyboard.press('0');
  expect(await cam()).toEqual(fitted);
  await expect(field).toHaveText(`${Math.round(fitted.zoom * PERCENT)}%`);
});

// M113 (decision UI8): Network opens on a map of the world. A site's pin opens its card on the Sites tab, scrolled to
// and outlined; a hollow marker opens its location's card on Open a site; HQ's pin opens the Server Room.
test('the world map: a place opens its card, and HQ opens the Server Room', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.waitForFunction(() => '__scenario' in window);
  await page.evaluate(async (pushes) => {
    const w = window as unknown as Dev & { __view: { program: { value: string } } };
    await w.__scenario('clients', 3); // the Network era, HQ in Hometown
    for (let i = 0; i < pushes; i++) w.__game.dispatch({ t: 'debug', op: 'addCash' });
    w.__game.dispatch({ t: 'site.open', location: 'nordic' });
    w.__view.program.value = 'network';
  }, CASH_PUSHES);
  const view = (): Promise<{ program: string; tab: string | null }> =>
    page.evaluate(() => {
      const v = (window as unknown as { __view: { program: { value: string }; networkTab: { value: string | null } } }).__view;
      return { program: v.program.value, tab: v.networkTab.value };
    });
  const mapTab = page.locator('.win.main [role="tab"]', { hasText: 'Map' });
  await expect(page.locator('.world-map')).toBeVisible();
  await expect(mapTab).toHaveAttribute('aria-selected', 'true');

  const site = page.locator('[data-pin^="site:"]');
  await expect(site).toHaveCount(1);
  const siteKey = (await site.getAttribute('data-pin')) ?? 'no key';
  await site.click();
  expect((await view()).tab).toBe('sites');
  const card = page.locator('.net-card.focus');
  await expect(card).toHaveCount(1);
  await expect(card).toHaveAttribute('data-card', siteKey);
  await expect(card).toBeInViewport();

  await mapTab.click();
  const open = page.locator('.map-pin.open').first();
  const openKey = (await open.getAttribute('data-pin')) ?? 'no key';
  await open.click();
  expect((await view()).tab).toBe('open');
  await expect(page.locator('.net-card.focus')).toHaveAttribute('data-card', openKey);

  await mapTab.click();
  await page.locator('[data-pin="hq"]').click();
  expect((await view()).program).toBe('room');
  expect(errors).toEqual([]);
});
