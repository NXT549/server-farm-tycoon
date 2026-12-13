// The desktop at its smallest supported size (M109, decision UI1): at 1280×720 the Statistics window shows the next
// era's goals and the move button without scrolling, even with every section it can show up (a remote site, a
// script, Founder Points, alerts). Below the rest they fell out of sight once V22 added Clients and Automation. Runs
// on the dev server, whose DEV hooks (`__scenario`, `__game`) set the scene.
import { expect, test } from '@playwright/test';

interface Dev {
  __scenario: (name: 'clients', eras: number) => Promise<string>;
  __game: { game: { world: { automation: { scripts: Record<string, { level: number }> } } }; dispatch: (c: unknown) => unknown; replace: (g: unknown) => void };
}

/** debug › addCash pushes: enough for a remote site on top of the scenario's own cash. */
const CASH_PUSHES = 6;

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
