// The console at its smallest supported desktop size, 1280×720 (V23; the console's since V24, DESIGN §30.2). The
// context rail shows the next era's goals and the move button without scrolling, even with every alert and section
// up (M109, decision UI2), and Company › Overview carries the company's numbers (Statistics retired into it). A room
// too big for its view is fitted (M110). Network's world map takes a click on a place to its card (M113). The build
// toolbar keeps Cancel and Expand in view, a selection shows its sheet, and Automation's list fits (M117). Runs on the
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

test('at 1280×720 the next era and its move button show in the context rail without scrolling', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.waitForFunction(() => '__scenario' in window);
  await page.evaluate(async (pushes) => {
    const w = window as unknown as Dev & { __view: { program: { value: string } } };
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
    w.__view.program.value = 'room'; // the room's page puts The room's overview in the rail too
  }, CASH_PUSHES);
  const rail = page.locator('.rail');
  const top = rail.locator('.rail-top');
  const box = await top.boundingBox();
  const move = await rail.locator('.goal-card .move-btn').boundingBox();
  if (!box || !move) throw new Error('no context rail or no move button');
  expect(await top.evaluate((e) => e.scrollTop)).toBe(0);
  expect(move.y).toBeGreaterThanOrEqual(box.y);
  expect(move.y + move.height).toBeLessThanOrEqual(box.y + box.height);

  // Company › Overview: the numbers the Statistics window held.
  await page.locator('[data-tut="program-company"]').click();
  await expect(page.locator('.sec.glance', { hasText: 'Automation' }).locator('.row')).toHaveCount(3);
  await expect(page.locator('.sec.glance .row', { hasText: 'Founder Points' })).toHaveCount(1);
  expect(errors).toEqual([]);
});

// M110: a room that doesn't fit its view at 100% is zoomed out until it does (walls included), and the status strip's
// zoom button switches between 100% and the fit; key 0 fits.
test('a room too big for its view is fitted, and the zoom button switches between the fit and 100%', async ({ page }) => {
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
  const mapTab = page.locator('.page [role="tab"]', { hasText: 'Map' });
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

// M117: at 1280×720, in the Network era (three goals and their move button, two alerts), a selected rack's property
// sheet shows in the context rail, tabs and all, not only its first line; Automation's script list fits its half of
// the main view, Today column included (a script not yet open reads "From Era 5 · Global"); and in Autonomy, with
// every build tool unlocked and one in hand, Cancel and Expand stay in view (the tools scroll in their own strip).
test('at 1280×720 a selection shows its sheet, Automation fits, and the toolbar keeps Cancel and Expand in view', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.waitForFunction(() => '__scenario' in window);
  type W = Dev & { __view: { program: { value: string }; tool: { value: unknown }; selection: { value: number | null } } };
  type R = W & { __game: { game: { world: { entities: Record<string, { id: number; slots?: unknown }> } } } };
  await page.evaluate(async () => {
    const w = window as unknown as R;
    await w.__scenario('clients', 3); // the Network era
    w.__view.program.value = 'room';
    const rack = Object.values(w.__game.game.world.entities).find((e) => e.slots);
    w.__view.selection.value = rack ? rack.id : null;
  });
  await expect(page.locator('.rail .goal-card .goal-row')).toHaveCount(3);
  const top = await page.locator('.rail .rail-top').boundingBox();
  const tabs = await page.locator('.rail .props [role="tablist"]').boundingBox();
  if (!top || !tabs) throw new Error('no rail or no property tabs');
  expect(tabs.y).toBeGreaterThanOrEqual(top.y);
  expect(tabs.y + tabs.height).toBeLessThanOrEqual(top.y + top.height);

  await page.evaluate(() => {
    const w = window as unknown as W;
    w.__view.selection.value = null;
    w.__view.program.value = 'automation';
  });
  const list = page.locator('.auto-list');
  await expect(list).toContainText('From Era 5');
  expect(await list.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);

  await page.evaluate(async () => {
    const w = window as unknown as W;
    await w.__scenario('clients', 5); // Autonomy
    w.__game.dispatch({ t: 'debug', op: 'unlockAll' });
    w.__view.program.value = 'room';
    w.__view.tool.value = { kind: 'build', item: 'rack' };
  });
  const bar = await page.locator('.toolbar').boundingBox();
  if (!bar) throw new Error('no toolbar');
  for (const name of ['Cancel', 'Expand']) {
    const b = await page.locator('.toolbar > .tool', { hasText: name }).boundingBox();
    if (!b) throw new Error(`no ${name}`);
    expect(b.x + b.width, name).toBeLessThanOrEqual(bar.x + bar.width);
  }
  // More tools than fit: the strip scrolls, and its far end fades.
  await expect(page.locator('.tool-strip')).toHaveClass(/more-end/);
  expect(errors).toEqual([]);
});
