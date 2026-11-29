// Phase 8's smoke test (docs/ARCHITECTURE.md › Phase 8, DESIGN §27.11, decision RB-L12), on the e2e build (a
// production build that keeps the `__game` hooks): a new company played through the tutorial with the real
// controls, a second shelf and a tower, 48 ticks, a save, a reload, and the same game back (the state hash). Then
// nothing re-renders while the game is paused.
import { expect, test, type Page } from '@playwright/test';
import { E2E_PORT } from '../../playwright.config';

test.use({ baseURL: `http://localhost:${E2E_PORT}` });

interface Hooks {
  __game: { game: { world: { room: { cols: number; rows: number }; entities: Record<string, { id: number; x: number; y: number; slots?: unknown[] }> }; profile: { onboarding: { tutorialStep: string | null } } }; dispatch: (c: unknown) => unknown; advance: (n: number) => unknown; hash: () => string };
  __view: { camera: { x: number; y: number; zoom: number }; saveList: { value: { gen: string }[] | null }; selection: { value: number | null } };
  __perf: { renders: () => number };
}

const TILE_PX = 48; // BALANCE.room.tilePx: the e2e build's camera works in these world pixels

const step = (page: Page): Promise<string | null> => page.evaluate(() => (window as unknown as Hooks).__game.game.profile.onboarding.tutorialStep);

/** The screen position of the middle of the first free floor tile near the room's middle. */
async function freeTile(page: Page): Promise<{ x: number; y: number }> {
  const box = await page.locator('canvas#room').boundingBox();
  if (!box) throw new Error('no room canvas');
  const at = await page.evaluate((tile) => {
    const h = window as unknown as Hooks;
    const { cols, rows } = h.__game.game.world.room;
    const used = new Set(Object.values(h.__game.game.world.entities).map((e) => e.y * cols + e.x));
    const c = h.__view.camera;
    for (let r = 0; r < cols; r++) {
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          if (Math.max(Math.abs(x - Math.floor(cols / 2)), Math.abs(y - Math.floor(rows / 2))) !== r || used.has(y * cols + x)) continue;
          return { x: (x * tile + tile / 2 - c.x) * c.zoom, y: (y * tile + tile / 2 - c.y) * c.zoom };
        }
      }
    }
    return null;
  }, TILE_PX);
  if (!at) throw new Error('no free tile');
  return { x: box.x + at.x, y: box.y + at.y };
}

test('a new company: the tutorial with the real controls, a shelf, a tower, 48 ticks, save and reload come back the same', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto('/');
  await page.waitForFunction(() => '__game' in window);
  await page.getByRole('button', { name: 'New game' }).click();
  expect(await step(page)).toBe('welcome');
  await page.getByRole('button', { name: "Let's go >" }).click();
  expect(await step(page)).toBe('pickShelf');
  await page.locator('[data-tut="build-shelf"]').click();
  expect(await step(page)).toBe('placeShelf');
  const ring = await page.locator('.tut-ring').boundingBox();
  if (!ring) throw new Error('the placing step marks no tile');
  await page.mouse.click(ring.x + ring.width / 2, ring.y + ring.height / 2);
  await expect.poll(() => step(page)).toBe('addTower');
  await page.locator('[data-tut="server.add:tower"]').first().click();
  await expect.poll(() => step(page)).toBe('buildMmo');
  await page.locator('[data-tut="cluster.task:dev"]').first().click();
  await expect.poll(() => step(page)).toBe('unpause');
  await page.keyboard.press(' ');
  await expect.poll(() => step(page)).toBe('launch');
  for (const next of ['players', 'fuse', 'progress', 'done']) {
    await page.locator('.tut-balloon button.primary').click();
    await expect.poll(() => step(page)).toBe(next);
  }
  await page.getByRole('button', { name: 'Start playing' }).click();
  await expect.poll(() => step(page)).toBeNull();

  // A second shelf and a tower in it, with the mouse.
  await page.evaluate(() => (window as unknown as Hooks).__game.dispatch({ t: 'speed', speed: 0 }));
  await page.locator('[data-tut="build-shelf"]').click();
  const tile = await freeTile(page);
  await page.mouse.click(tile.x, tile.y);
  await page.keyboard.press('Escape');
  const shelves = await page.evaluate(() => Object.values((window as unknown as Hooks).__game.game.world.entities).filter((e) => e.slots).length);
  expect(shelves).toBe(2);
  await page.mouse.click(tile.x, tile.y);
  await page.getByRole('tab', { name: 'Servers' }).click();
  await page.locator('[data-tut="server.add:tower"]').first().click();
  const towers = await page.evaluate(() => Object.values((window as unknown as Hooks).__game.game.world.entities).reduce((n, e) => n + (e.slots?.filter((s) => s !== null).length ?? 0), 0));
  expect(towers).toBe(2);

  // 48 ticks, then Save from the Start menu.
  await page.evaluate(() => (window as unknown as Hooks).__game.advance(48));
  await page.locator('.taskbar .start').click();
  await page.getByRole('menuitem', { name: 'Save', exact: true }).click();
  await page.waitForFunction(() => (window as unknown as Hooks).__view.saveList.value?.some((r) => r.gen === 'manual') ?? false);
  const before = await page.evaluate(() => (window as unknown as Hooks).__game.hash());

  await page.reload();
  await page.waitForFunction(() => '__game' in window);
  await page.locator('#screen .dialog button.primary').first().click();
  const after = await page.evaluate(() => (window as unknown as Hooks).__game.hash());
  expect(after).toBe(before);
  expect(errors).toEqual([]);
});

test('nothing re-renders while the game is paused', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => '__game' in window);
  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByRole('button', { name: 'Skip tutorial' }).click();
  await page.getByRole('button', { name: "Let's go >" }).click(); // the Basement's briefing
  await page.evaluate(() => (window as unknown as Hooks).__game.dispatch({ t: 'speed', speed: 0 }));
  await page.waitForTimeout(500);
  const a = await page.evaluate(() => (window as unknown as Hooks).__perf.renders());
  await page.waitForTimeout(2000);
  const b = await page.evaluate(() => (window as unknown as Hooks).__perf.renders());
  console.log(`component renders over 2 s paused: ${b - a}`);
  expect(b - a).toBeLessThanOrEqual(2);
});
