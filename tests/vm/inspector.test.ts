// Rebuild step 8.4: the inspector's view-model. Every button carries the command it sends, so the tests apply them.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../content/index';
import { apply, createGame, derive, type Game } from '../../core/index';
import { touchMods } from '../../core/ops/_rev';
import { anchorOf } from '../../core/queries/contracts';
import { cableRefund } from '../../core/queries/prices';
import { formatMoney } from '../../app/text/format';
import { inspectorVM, trim, wattsText } from '../../app/vm/inspector';

function rich(): Game {
  const g = createGame(5);
  g.world.debug.unlockAll = true;
  g.world.cash = 1_000_000;
  touchMods(g.world);
  return g;
}

function put(g: Game, kind: 'rack' | 'shelf' | 'boxFan' | 'netSwitch', x: number, y: number): number {
  const r = apply(g, { t: 'place', kind, x, y });
  expect(r.ok).toBe(true);
  return Object.values(g.world.entities).filter((e) => e.kind === kind && e.x === x && e.y === y)[0]?.id ?? -1;
}

describe('formatting helpers', () => {
  it('trims to one decimal and shortens watts', () => {
    expect(trim(6.64)).toBe('6.6');
    expect(trim(11)).toBe('11');
    expect(wattsText(750)).toBe('750 W');
    expect(wattsText(1200)).toBe('1.2 kW');
  });
});

describe('the inspector', () => {
  it('is null with nothing selected, or when the selected thing is gone', () => {
    const g = rich();
    expect(inspectorVM(g, null, null)).toBeNull();
    expect(inspectorVM(g, 9999, null)).toBeNull();
  });

  it('heads a rack with its slots and four tiles (who it hosts is in the cluster card)', () => {
    const g = rich();
    const id = put(g, 'rack', 2, 2);
    expect(apply(g, { t: 'server.add', rack: id, kind: 'basic' }).ok).toBe(true);
    const vm = inspectorVM(g, id, null);
    expect(vm?.title).toBe('Server Rack');
    expect(vm?.lead).toBe(`1 of ${BALANCE.entities.rack.slots} slots filled`);
    expect(vm?.tiles.map((t) => t.label)).toEqual(['Compute', 'Power', 'Temp', 'Health']);
    expect(vm?.tiles[3]?.value).toBe('100%');
  });

  it('offers an add button per usable kind on an empty slot, and sells and repairs the occupied ones', () => {
    const g = rich();
    const id = put(g, 'rack', 2, 2);
    apply(g, { t: 'server.add', rack: id, kind: 'basic' });
    const slots = inspectorVM(g, id, null)?.servers?.slots ?? [];
    expect(slots[0]).toMatchObject({ name: 'Rack server', status: 'online', pip: 'online', repair: null });
    expect(slots[0]?.sell?.cmd).toEqual({ t: 'server.sell', rack: id, slot: 0 });
    expect(slots[1]).toMatchObject({ name: null, pip: 'empty', status: 'Empty' });
    // A rack takes rack servers, not towers.
    expect(slots[1]?.add.map((b) => b.cmd)).toEqual(expect.arrayContaining([{ t: 'server.add', rack: id, kind: 'basic', slot: 1 }]));
    expect(slots[1]?.add.some((b) => b.cmd.t === 'server.add' && b.cmd.kind === 'tower')).toBe(false);
    const server = g.world.entities[id]?.slots?.[0];
    if (server) server.status = 'failed';
    const failed = inspectorVM(g, id, null)?.servers?.slots[0];
    expect(failed?.repair?.cmd).toEqual({ t: 'server.repair', rack: id, slot: 0 });
    expect(failed?.repair?.off).toBe(false);
  });

  it('turns a refusal into the tooltip and marks the button off', () => {
    const g = rich();
    const id = put(g, 'rack', 2, 2);
    g.world.cash = 0;
    const add = inspectorVM(g, id, null)?.servers?.slots[0]?.add[0];
    expect(add?.off).toBe(true);
    expect(add?.title).toMatch(/^Not enough cash/);
  });

  it('offers fill and grow once there is room, and a Quick tune once something is worn', () => {
    const g = rich();
    const id = put(g, 'rack', 2, 2);
    const vm = inspectorVM(g, id, null);
    expect(vm?.servers?.service).toBeNull();
    expect(vm?.servers?.controls.map((b) => b.cmd.t)).toContain('server.fill');
    expect(vm?.servers?.controls.map((b) => b.cmd.t)).toContain('rack.expand');
    apply(g, { t: 'server.add', rack: id, kind: 'basic' });
    const server = g.world.entities[id]?.slots?.[0];
    if (server) server.wear = 0.5;
    const worn = inspectorVM(g, id, null)?.servers?.service;
    expect(worn?.cmd).toEqual({ t: 'rack.tune', rack: id, score: 0 });
    expect(worn?.label).toMatch(/^Quick tune \$/);
    expect(worn?.icon).toBe('drive');
  });

  it('buys the picked amount with Fill rack, and Fill cluster only where it reaches past the rack (M121)', () => {
    const g = rich();
    const a = put(g, 'rack', 2, 2);
    const fills = (amount: 1 | 10 | 'max') => (inspectorVM(g, a, null, amount)?.servers?.controls ?? []).filter((b) => b.cmd.t === 'server.fill');
    const basic = (amount: 1 | 10 | 'max') => fills(amount).find((b) => b.cmd.t === 'server.fill' && b.cmd.kind === 'basic');
    expect(basic(1)?.cmd).toEqual({ t: 'server.fill', scope: { rack: a }, kind: 'basic', count: 1 });
    expect(basic(1)?.label).toMatch(/^Fill rack: 1× Rack server · \$/);
    expect(basic('max')?.label).toMatch(new RegExp(`^Fill rack: ${BALANCE.entities.rack.slots}× Rack server`));
    // A lone rack has no Fill cluster; a cabled one with room elsewhere does.
    expect(fills(1).some((b) => b.cmd.t === 'server.fill' && typeof b.cmd.scope === 'object' && 'cluster' in b.cmd.scope)).toBe(false);
    const b = put(g, 'rack', 4, 2);
    expect(apply(g, { t: 'link', a, b }).ok).toBe(true);
    expect(fills(10).some((x) => x.cmd.t === 'server.fill' && typeof x.cmd.scope === 'object' && 'cluster' in x.cmd.scope && x.cmd.count === 10)).toBe(true);
  });

  it('offers Upgrade all from an older kind in the cluster, and shows a milestone meter for each open kind (M121)', () => {
    const g = rich();
    const id = put(g, 'rack', 2, 2);
    expect(apply(g, { t: 'server.fill', scope: { rack: id }, kind: 'basic', count: 2 }).ok).toBe(true);
    const vm = inspectorVM(g, id, null);
    const swap = vm?.servers?.controls.find((b) => b.cmd.t === 'server.swap');
    expect(swap?.cmd).toEqual({ t: 'server.swap', scope: { cluster: id }, from: 'basic', to: 'blade' });
    expect(swap?.label).toMatch(/^Upgrade 2 Rack server to Blade · \$/);
    const meters = vm?.servers?.milestones ?? [];
    expect(meters.map((m) => m.kind)).toEqual(['basic', 'pro', 'blade']);
    const first = BALANCE.milestones.kinds.basic.at[0];
    expect(meters[0]).toMatchObject({ label: `Rack server 2 / ${first}`, mult: '×1', pct: (100 * 2) / first });
  });

  it('lists the rack parts with the current one active, and a part change is a rack.build command', () => {
    const g = rich();
    const id = put(g, 'rack', 2, 2);
    const parts = inspectorVM(g, id, null)?.parts;
    expect(parts?.rows.map((r) => r.label)).toEqual(['CPU', 'Memory', 'Accelerator', 'PSU']);
    const cpu = parts?.rows[0]?.chips ?? [];
    expect(cpu.filter((c) => c.active).map((c) => c.label)).toEqual(['Standard']);
    const other = cpu.find((c) => !c.active);
    expect(other?.cmd.t).toBe('rack.build');
    if (other) expect(apply(g, other.cmd).ok).toBe(true);
  });

  it('shows the cooling a fan gives and no servers card', () => {
    const g = rich();
    const id = put(g, 'boxFan', 4, 4);
    const vm = inspectorVM(g, id, null);
    expect(vm?.tiles.map((t) => t.label)).toEqual(['Cooling', 'Reach', 'Power']);
    const reach = 2 * BALANCE.entities.boxFan.radius + 1;
    expect(vm?.tiles[1]?.value).toBe(`${reach}×${reach}`);
    expect(vm?.servers).toBeNull();
    expect(vm?.cluster).toBeNull();
    expect(vm?.parts).toBeNull();
  });
});

describe('the cluster card', () => {
  it('tells a lone rack how to link, and offers to host your friend\'s MMO there', () => {
    const g = rich();
    const id = put(g, 'rack', 2, 2);
    const mmo = anchorOf(g.world);
    if (!mmo) throw new Error('no MMO');
    const card = inspectorVM(g, id, null)?.cluster;
    expect(card?.cluster).toMatchObject({ id, work: 'Hosts nobody yet: spare compute', workIcon: 'computer', lone: true, overhead: null });
    expect(card?.hosting?.clients).toEqual([]);
    expect(card?.hosting?.hostHere.map((b) => b.label)).toEqual([`Host ${mmo.client} here`]);
  });

  it('pools cabled racks and lists each cable with its refund', () => {
    const g = rich();
    const a = put(g, 'rack', 2, 2);
    const b = put(g, 'rack', 5, 2);
    expect(apply(g, { t: 'link', a, b }).ok).toBe(true);
    const card = inspectorVM(g, a, null)?.cluster;
    expect(card?.cluster?.summary).toMatch(/^2 racks · /);
    expect(card?.cluster?.lone).toBe(false);
    expect(card?.cables).toHaveLength(1);
    const cable = Object.values(g.world.cables)[0];
    if (!cable) throw new Error('no cable');
    expect(card?.cables[0]?.cut.cmd).toEqual({ t: 'cut', cable: cable.id });
    expect(card?.cables[0]?.cut.title).toBe(`Cut this cable: +${formatMoney(cableRefund(g.world, cable, derive(g).mods))}`);
    expect(card?.cables[0]?.name).toBe('Server Rack (5, 2)');
  });

  it('hosts a client through Host here, then lists it with how well it is served', () => {
    const g = rich();
    const id = put(g, 'rack', 2, 2);
    const mmo = anchorOf(g.world);
    if (!mmo) throw new Error('no MMO');
    const host = inspectorVM(g, id, null)?.cluster?.hosting?.hostHere[0];
    expect(host).toBeDefined();
    if (host) expect(apply(g, host.cmd).ok).toBe(true);
    const after = inspectorVM(g, id, null)?.cluster;
    expect(after?.cluster?.work).toBe(`Hosts ${mmo.client}`);
    expect(after?.cluster?.workIcon).toBe('gamepad');
    expect(after?.hosting?.hostHere).toEqual([]);
    // An empty rack has no compute yet: the MMO is hosted but not served.
    expect(after?.hosting?.clients).toEqual([expect.objectContaining({ id: mmo.id, client: mmo.client, status: { text: '● not served', tone: 'neg' } })]);
  });

  it('says a switch with no rack is not in a cluster yet', () => {
    const g = rich();
    const id = put(g, 'netSwitch', 3, 3);
    const vm = inspectorVM(g, id, null);
    expect(vm?.cluster?.cluster).toBeNull();
    expect(vm?.cluster?.hosting).toBeNull();
    expect(vm?.tiles[0]).toMatchObject({ label: 'Ports', value: `0 / ${BALANCE.network.ports.netSwitch}` });
  });
});

describe('selling', () => {
  it('takes one press for an empty rack and two for one with servers', () => {
    const g = rich();
    const empty = put(g, 'rack', 2, 2);
    expect(inspectorVM(g, empty, null)?.sell.twoStep).toBe(false);
    apply(g, { t: 'server.add', rack: empty, kind: 'basic' });
    const full = inspectorVM(g, empty, null)?.sell;
    expect(full).toMatchObject({ twoStep: true, armed: false, key: `sell:${empty}`, cmd: { t: 'sell', id: empty } });
    expect(inspectorVM(g, empty, `sell:${empty}`)?.sell.armed).toBe(true);
    expect(inspectorVM(g, empty, 'sell:999')?.sell.armed).toBe(false);
  });

  it('shows what the sale pays, rack steps and servers included', () => {
    const g = rich();
    const id = put(g, 'rack', 2, 2);
    const before = inspectorVM(g, id, null)?.sell.value;
    apply(g, { t: 'server.add', rack: id, kind: 'basic' });
    const after = inspectorVM(g, id, null)?.sell.value;
    expect(after).not.toBe(before);
  });
});
