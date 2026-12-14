// The room (rebuild steps 9.1–9.2, decision RB-L6; vector art since M119, DESIGN §30.5): screenshot baselines of the
// room canvas and the frame budget. The baselines replace 9.1's pixel diffs against the legacy art, which a new style
// can't pass. Runs on the dev server, whose DEV hooks (`__game`, `__view`, `__frame`) set the scene and freeze the clock
// the art animates with. Update the baselines on purpose only: `npx playwright test --update-snapshots`.
import { expect, test, type Page } from '@playwright/test';

interface Dev {
  __game: { dispatch: (c: unknown) => unknown; game: { world: { era: number; room: { cols: number; rows: number }; entities: Record<string, { id: number; kind: string }> } } };
  __view: { screen: { value: unknown }; started: { value: boolean }; program: { value: string }; selection: { value: number | null }; settings: { value: unknown } };
  __frame: { freeze: (now: number | null) => void; bench: (frames: number) => number; fxFill: () => void; fxLive: () => number };
}

/** A fresh company in the given era, past the menu and the tutorial, paused, with the art's clock frozen. */
async function boot(page: Page, era: number): Promise<void> {
  await page.goto('/');
  await page.waitForFunction(() => '__game' in window && '__frame' in window);
  await page.evaluate((target) => {
    const w = window as unknown as Dev;
    w.__view.started.value = true;
    w.__view.screen.value = null;
    w.__game.dispatch({ t: 'tutorial.skip' });
    for (let e = 1; e <= 6; e++) w.__game.dispatch({ t: 'briefing.seen', era: e });
    w.__game.dispatch({ t: 'speed', speed: 0 });
    while (w.__game.game.world.era < target) w.__game.dispatch({ t: 'debug', op: 'eraUp' });
    w.__view.program.value = 'room';
    w.__frame.freeze(1000);
  }, era);
  await page.mouse.move(0, 0);
  // Two frames: the camera centres the new room on the first.
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

for (const era of [1, 2, 3, 4]) {
  test(`the empty room looks like its era (${era})`, async ({ page }) => {
    await boot(page, era);
    await expect(page.locator('canvas#room')).toHaveScreenshot(`room-era${era}.png`);
  });
}

test('the static layer is painted once, not every frame', async ({ page }) => {
  await boot(page, 1);
  const paints = await page.evaluate(() => {
    const w = window as unknown as Dev & { __frame: { staticPaints?: () => number } };
    return w.__frame.staticPaints?.() ?? -1;
  });
  expect(paints).toBe(1);
});

test('a full 30-column room draws inside the frame budget, with every effect playing', async ({ page }) => {
  await boot(page, 6);
  const shape = await page.evaluate(() => {
    const w = window as unknown as Dev;
    const d = w.__game.dispatch;
    d({ t: 'debug', op: 'unlockAll' });
    for (let i = 0; i < 40; i++) d({ t: 'debug', op: 'addCash' });
    for (let i = 0; i < 4; i++) d({ t: 'room.expand' });
    const { cols, rows } = w.__game.game.world.room;
    // Fill every other tile with a rack of servers, and the rest of each row with cooling and power.
    const kinds = ['crac', 'pdu', 'ups', 'battery', 'netSwitch', 'firewall', 'fanWall', 'chiller', 'substation'];
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const kind = (x + y) % 2 === 0 ? 'rack' : (kinds[(x + y * 3) % kinds.length] ?? 'pdu');
        d({ t: 'place', kind, x, y });
      }
    }
    for (const e of Object.values(w.__game.game.world.entities)) if (e.kind === 'rack') for (let i = 0; i < 4; i++) d({ t: 'server.add', rack: e.id, kind: 'blade' });
    return { cols, rows, entities: Object.keys(w.__game.game.world.entities).length };
  });
  expect(shape.cols).toBe(30);
  // The effects play (M112): the clock runs again, and both of their pools are full.
  const live = await page.evaluate(async () => {
    const w = window as unknown as Dev;
    w.__frame.freeze(null);
    w.__frame.fxFill();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return w.__frame.fxLive();
  });
  expect(live).toBeGreaterThan(0);
  const ms = await page.evaluate(() => (window as unknown as Dev).__frame.bench(60));
  console.log(`room draw, 30×${shape.rows} with ${shape.entities} machines and ${live} effects: ${ms.toFixed(2)} ms a frame (median of 60)`);
  expect(ms).toBeLessThanOrEqual(4);
});
