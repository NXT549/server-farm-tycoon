// The room (rebuild steps 9.1–9.2, decision RB-L6; vector art since M119, DESIGN §30.5): screenshot baselines of the
// room canvas and the frame budget. The baselines replace 9.1's pixel diffs against the legacy art, which a new style
// can't pass. Runs on the dev server, whose DEV hooks (`__game`, `__view`, `__frame`) set the scene and freeze the clock
// the art animates with. Update the baselines on purpose only: `npx playwright test --update-snapshots`.
import { expect, test, type Page } from '@playwright/test';

interface Machine {
  id: number;
  kind: string;
  x: number;
  y: number;
  slots?: unknown[];
}

interface Dev {
  __game: {
    dispatch: (c: unknown) => unknown;
    replace: (g: unknown) => void;
    game: { world: { era: number; cash: number; room: { cols: number; rows: number }; entities: Record<string, Machine>; cables: Record<string, unknown> } };
  };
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
    // Cash for a late company's room at any prices (M120): the budget is about drawing, not affording, and a room
    // the cash ran out on had no servers in it. Since M121 each machine and server costs more than the last, so the
    // cash is near the largest number there is.
    const rich = structuredClone(w.__game.game);
    rich.world.cash = 1e300;
    w.__game.replace(rich);
    for (let i = 0; i < 4; i++) d({ t: 'room.expand' });
    const { cols, rows } = w.__game.game.world.room;
    // Every other tile a rack, the rest of each row cooling, power and network.
    const kinds = ['crac', 'pdu', 'ups', 'battery', 'netSwitch', 'firewall', 'fanWall', 'chiller', 'substation'];
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const kind = (x + y) % 2 === 0 ? 'rack' : (kinds[(x + y * 3) % kinds.length] ?? 'pdu');
        d({ t: 'place', kind, x, y });
      }
    }
    const machines = (): Machine[] => Object.values(w.__game.game.world.entities);
    const racks = machines().filter((e) => e.kind === 'rack');
    const switches = machines().filter((e) => e.kind === 'netSwitch');
    const far = (a: Machine, b: Machine): number => Math.hypot(a.x - b.x, a.y - b.y);
    for (const r of racks) {
      // Racks grown and full, as a late company's are, each cabled to the nearest switch with a port free.
      for (let i = 0; i < 4; i++) d({ t: 'rack.expand', rack: r.id });
      d({ t: 'server.fill', scope: { rack: r.id }, kind: 'blade', count: 'max' });
      for (const s of [...switches].sort((a, b) => far(a, r) - far(b, r)).slice(0, 4)) if (d({ t: 'link', a: r.id, b: s.id }) === null) break;
    }
    const world = w.__game.game.world;
    const servers = Object.values(world.entities).reduce((n, e) => n + (e.slots ?? []).filter((s) => s !== null).length, 0);
    return { cols, rows, entities: Object.keys(world.entities).length, servers, cables: Object.keys(world.cables).length };
  });
  expect(shape.cols).toBe(30);
  expect(shape.servers).toBeGreaterThanOrEqual(1000);
  expect(shape.cables).toBeGreaterThanOrEqual(50);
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
  console.log(`room draw, 30×${shape.rows} with ${shape.entities} machines, ${shape.servers} servers, ${shape.cables} cables and ${live} effects: ${ms.toFixed(2)} ms a frame (median of 60)`);
  expect(ms).toBeLessThanOrEqual(4);
});
