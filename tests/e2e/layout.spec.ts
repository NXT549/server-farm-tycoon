// The desktop at its smallest supported size, 1280×720 (V23). Statistics shows the next era's goals and the move
// button without scrolling, even with every section it can show up (M109, decision UI2): below the rest they fell
// out of sight once V22 added Clients and Automation. A room too big for the window is fitted (M110). Runs on the
// dev server, whose DEV hooks (`__scenario`, `__game`, `__view`) set the scene.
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
