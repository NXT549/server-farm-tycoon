// Rebuild step 8.2: the HUD view-models read the Game and return plain data. The wording and the thresholds are the
// legacy HUD's (src/render/hud.ts); the numbers come from BALANCE.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../content/index';
import { createGame, type Game } from '../../core/index';
import { touchLayout, touchMods } from '../../core/ops/_rev';
import { alertsVM, loadNow, mmoPlayers, objectiveVM, topBarVM } from '../../app/vm/hud';
import { anchorOf, anchorPlayers } from '../../core/queries/contracts';
import { gigsName, networkVisible, programsVM, shownProgram, trayClock } from '../../app/vm/tabs';

const fresh = (): Game => createGame(11);

/** The game after the first steps: a tower on a shelf, and your friend's MMO hosted on it. */
function quiet(): Game {
  const g = fresh();
  withTower(g, 'online');
  const mmo = anchorOf(g.world);
  if (mmo) mmo.host = 900;
  touchLayout(g.world);
  return g;
}

/** A shelf holding one tower in the given state, as the room would have it. */
function withTower(g: Game, status: 'online' | 'failed'): void {
  g.world.entities[900] = { id: 900, kind: 'shelf', x: 1, y: 1, slots: [{ id: 901, kind: 'tower', status, timer: 0, wear: 0 }] };
  touchLayout(g.world);
}

describe('top bar', () => {
  it('shows the Basement, the starting cash and nothing hosted', () => {
    const g = fresh();
    const vm = topBarVM(g);
    expect(vm.era).toMatchObject({ id: 1, name: 'Basement', of: 6 });
    expect(vm.cash.text).toBe(`$${Math.floor(g.world.cash).toLocaleString('en-US')}`);
    expect(vm.cash.negative).toBe(false);
    expect(vm.load).toMatchObject({ live: false, text: '—', label: 'nothing hosted' });
    expect(vm.speed).toBe(g.world.speed);
  });

  it('turns the power meter amber over 85% and red when overloaded', () => {
    const g = fresh();
    g.world.power = { draw: 90, capacity: 100, overloaded: false, fuseTicks: 0 };
    expect(topBarVM(g).power.level).toBe('warn');
    g.world.power = { draw: 50, capacity: 100, overloaded: false, fuseTicks: 0 };
    expect(topBarVM(g).power.level).toBe('ok');
    g.world.power = { draw: 150, capacity: 100, overloaded: true, fuseTicks: 3 };
    expect(topBarVM(g).power.level).toBe('bad');
  });

  it('grades the hottest tile against the heat thresholds', () => {
    const g = fresh();
    g.world.room.temps.fill(BALANCE.heat.ambient);
    expect(topBarVM(g).heat.level).toBe('ok');
    g.world.room.temps[0] = BALANCE.heat.warn + 1;
    expect(topBarVM(g).heat.level).toBe('warn');
    g.world.room.temps[0] = BALANCE.heat.crit + 1;
    expect(topBarVM(g)).toMatchObject({ heat: { level: 'bad', text: `${Math.round(BALANCE.heat.crit + 1)}°C` } });
  });

  it('reads the load once a client is hosted, and the MMO in players', () => {
    const g = fresh();
    expect(loadNow(g)).toEqual({ load: 0, capacity: 0, hosted: false });
    const mmo = anchorOf(g.world);
    expect(mmo).not.toBeNull();
    if (!mmo) return;
    expect(mmoPlayers(g)).toBe(anchorPlayers(mmo));
    withTower(g, 'online');
    mmo.host = 900;
    touchLayout(g.world);
    const now = loadNow(g);
    expect(now.hosted).toBe(true);
    expect(now.capacity).toBeGreaterThan(0);
    expect(topBarVM(g).load).toMatchObject({ live: true, label: 'compute served' });
    g.world.contracts.active = g.world.contracts.active.filter((c) => c !== mmo);
    expect(mmoPlayers(g)).toBeNull();
  });

  it('writes the clock as day and hour', () => {
    const g = fresh();
    g.world.tick = BALANCE.time.ticksPerDay * 2 + 5;
    expect(topBarVM(g).clock.text).toBe('Day 3 · 05:00');
  });
});

describe('objective card', () => {
  it('asks for the Garage move, with goals and a reason it cannot happen yet', () => {
    const vm = objectiveVM(fresh());
    expect(vm).not.toBeNull();
    expect(vm?.name).toBe('Basement');
    expect(vm?.next).toContain('Garage');
    const body = vm?.body;
    expect(body?.kind).toBe('move');
    if (body?.kind !== 'move') return;
    expect(body.goals.map((x) => x.kind)).toEqual(['peakLoad', 'clients', 'automation']);
    expect(body.blocked).not.toBeNull();
    expect(body.label).toContain('Move into the Garage');
    expect(body.toNetwork).toBe(false);
  });

  it('unblocks when the goals are met and the cash is there', () => {
    const g = fresh();
    g.world.progress.exp.contracts = 99;
    g.world.progress.exp.peakLoad = 99_999;
    g.world.automation.scripts.autoRepair = { level: 1, on: false, nextAt: 0, jobs: 0 }; // the Garage asks for one (V22)
    g.world.cash = 1_000_000;
    const body = objectiveVM(g)?.body;
    expect(body?.kind === 'move' && body.blocked).toBeNull();
  });

  it('says to save up when the goals are met but the cash is not', () => {
    const g = fresh();
    g.world.progress.exp.contracts = 99;
    g.world.progress.exp.peakLoad = 99_999;
    g.world.automation.scripts.autoRepair = { level: 1, on: false, nextAt: 0, jobs: 0 };
    g.world.cash = 10;
    const body = objectiveVM(g)?.body;
    expect(body?.kind === 'move' && body.label).toMatch(/^Save up: \$10 \/ \$4,000$/);
  });

  it('sends the Network era act to the Network tab', () => {
    const g = fresh();
    g.world.era = 3;
    touchMods(g.world);
    const body = objectiveVM(g)?.body;
    expect(body?.kind === 'move' && body.toNetwork).toBe(true);
  });

  it('shows the finish line in the last era, and the win after it', () => {
    const g = fresh();
    g.world.era = 6;
    touchMods(g.world);
    expect(objectiveVM(g)?.body.kind).toBe('finish');
    g.world.win.reached = true;
    expect(objectiveVM(g)?.body.kind).toBe('won');
  });

  it('is gone once the company stops', () => {
    const g = fresh();
    g.world.status = 'bankrupt';
    expect(objectiveVM(g)).toBeNull();
    expect(alertsVM(g)).toEqual([]);
  });
});

describe('alert pills', () => {
  it('has none in a quiet room', () => {
    expect(alertsVM(quiet())).toEqual([]);
  });

  // M109 (V23): before the first server a waiting MMO is how every company starts, so the alert is amber and builds the
  // first shelf; once a server can take it, Host all; once servers exist but none can, it is bad news.
  it('says the MMO is waiting for a server, with a shelf to build, then Host all once a server can take it', () => {
    const g = fresh();
    const first = alertsVM(g)[0];
    expect(first).toMatchObject({ level: 'warn', icon: 'snail' });
    expect(first?.text).toMatch(/is waiting for a server$/);
    expect(first?.button).toEqual({ label: 'Build a Wire Shelf', action: { k: 'build', item: 'shelf' } });
    g.world.entities[900] = { id: 900, kind: 'shelf', x: 1, y: 1, slots: [null] };
    touchLayout(g.world);
    expect(alertsVM(g)[0]).toMatchObject({ level: 'warn', text: expect.stringMatching(/is waiting for a server$/) });
    expect(alertsVM(g)[0]?.button).toBeUndefined();
    withTower(g, 'online');
    expect(alertsVM(g)[0]).toMatchObject({ level: 'bad', text: expect.stringMatching(/has nowhere to run$/) });
    expect(alertsVM(g)[0]?.button).toEqual({ label: 'Host all', action: { k: 'hostAll' } });
  });

  it('puts the PDU fix on a power overload once PDUs are open', () => {
    const g = quiet();
    g.world.power.overloaded = true;
    expect(alertsVM(g)[0]).toMatchObject({ level: 'bad', text: 'Power overload: servers are tripping' });
    expect(alertsVM(g)[0]?.button).toBeUndefined();
    g.world.debug.unlockAll = true;
    touchMods(g.world);
    expect(alertsVM(g)[0]?.button).toEqual({ label: 'Add a PDU', action: { k: 'build', item: 'pdu' } });
  });

  it('offers to repair failed servers, with the price', () => {
    const g = quiet();
    withTower(g, 'failed');
    const a = alertsVM(g)[0];
    expect(a).toMatchObject({ level: 'bad', text: '1 server failed' });
    expect(a?.button?.action).toEqual({ k: 'repairAll' });
    expect(a?.button?.label).toMatch(/^Repair · \$/);
    expect(a?.automate).toBeUndefined();
  });

  // V22 (M106, DESIGN §28.6): the script that does an alert's chore, learned but switched off, is a press away.
  it('offers to automate a chore whose script is learned but off, and stops once it runs', () => {
    const g = quiet();
    withTower(g, 'failed');
    g.world.automation.scripts.autoRepair = { level: 1, on: false, nextAt: 0, jobs: 0 };
    touchMods(g.world);
    const a = alertsVM(g)[0];
    expect(a?.automate).toMatchObject({ label: 'Automate it', action: { k: 'script', script: 'autoRepair' } });
    expect(a?.automate?.title).toMatch(/^Switch Auto-repair on: it does this for you, for \$[\d.]+\/h$/);
    g.world.automation.scripts.autoRepair.on = true;
    touchMods(g.world);
    expect(alertsVM(g)[0]?.automate).toBeUndefined();
  });

  it('has no Automate it in Autonomy, where every learned script runs', () => {
    const g = quiet();
    withTower(g, 'failed');
    g.world.era = BALANCE.automation.alwaysOnEra as Game['world']['era'];
    g.world.automation.scripts.autoRepair = { level: 1, on: false, nextAt: 0, jobs: 0 };
    touchMods(g.world);
    expect(alertsVM(g).find((x) => x.icon === 'wrench')?.automate).toBeUndefined();
  });

  it('warns of a heatwave', () => {
    const g = quiet();
    g.world.events.active.push({ kind: 'heatwave', ticksLeft: 5 });
    expect(alertsVM(g)[0]).toMatchObject({ level: 'warn', text: `Heatwave: server heat ×${BALANCE.events.heatwave.mult}, 5h left` });
  });

  it('shows the worst three, bad before the rest of the list', () => {
    const g = quiet();
    g.world.power.overloaded = true;
    withTower(g, 'failed');
    g.world.events.active.push({ kind: 'heatwave', ticksLeft: 5 });
    g.world.story.call = { id: 'guild', until: g.world.tick + 24 };
    const out = alertsVM(g);
    expect(out).toHaveLength(3);
    expect(out[0]?.icon).toBe('scroll');
  });
});

describe('programs', () => {
  it('lists every program, and the Network one from the era before its act', () => {
    const g = fresh();
    expect(programsVM(g).map((t) => t.id)).toEqual(['dashboard', 'room', 'clients', 'automation', 'research', 'tuneup', 'upgrades', 'bank', 'reports']);
    expect(networkVisible(g)).toBe(false);
    g.world.era = 3;
    touchMods(g.world);
    expect(programsVM(g).map((t) => t.id)).toEqual(['dashboard', 'room', 'clients', 'automation', 'research', 'tuneup', 'network', 'upgrades', 'bank', 'reports']);
  });

  it('shows the Server Room when the program asked for is not offered yet', () => {
    const g = fresh();
    expect(shownProgram(g, 'clients')).toBe('clients');
    expect(shownProgram(g, 'network')).toBe('room');
  });

  it('gives every program an icon and no emoji in its name', () => {
    for (const p of programsVM(fresh())) {
      expect(p.icon).toBeTruthy();
      expect(p.label).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });

  it('reads the tray clock like a desk clock', () => {
    const g = fresh();
    g.world.tick = BALANCE.time.ticksPerDay * 2 + 14;
    expect(trayClock(g).text).toBe('Day 3  2:00 PM');
    g.world.tick = 0;
    expect(trayClock(g).text).toBe('Day 1  12:00 AM');
  });

  it('calls the clients program Clients in every era (V22)', () => {
    const g = fresh();
    expect(gigsName(g)).toBe('Clients');
    g.world.era = 3;
    touchMods(g.world);
    expect(gigsName(g)).toBe('Clients');
  });
});
