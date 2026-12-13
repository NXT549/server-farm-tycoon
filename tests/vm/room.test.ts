// The room at a glance (M110, V23): what the Server Room's side column shows while nothing is selected. A row for
// each cluster, then what needs a hand, each list stepped through a click at a time. Numbers from BALANCE.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../content/index';
import { createGame, type Game } from '../../core/index';
import { touchLayout } from '../../core/ops/_rev';
import { anchorOf } from '../../core/queries/contracts';
import { nextRack, roomVM } from '../../app/vm/room';
import { clusterColor } from '../../app/view/palette';

const fresh = (): Game => createGame(11);

/** A shelf at (x, 1) holding one tower, as the room would have it. */
function shelf(g: Game, id: number, x: number, server: { status?: 'online' | 'failed'; wear?: number } = {}): void {
  g.world.entities[id] = { id, kind: 'shelf', x, y: 1, slots: [{ id: id + 1, kind: 'tower', status: server.status ?? 'online', timer: 0, wear: server.wear ?? 0 }] };
  touchLayout(g.world);
}

describe('the room at a glance', () => {
  it('calls an empty room empty, with no clusters and nothing to do', () => {
    const vm = roomVM(fresh());
    expect(vm.lead).toMatch(/^An empty \d+×\d+ room\.$/);
    expect(vm.clusters).toEqual([]);
    expect(vm.trouble).toEqual([]);
  });

  it('lists each cluster with its colour, who it hosts, its kit, its load and how its clients do', () => {
    const g = fresh();
    shelf(g, 900, 1);
    shelf(g, 910, 3);
    const mmo = anchorOf(g.world);
    if (!mmo) throw new Error('a new company hosts no MMO');
    mmo.host = 900;
    touchLayout(g.world);
    const vm = roomVM(g);
    expect(vm.lead).toMatch(/ room · 2 shelves in 2 clusters$/);
    expect(vm.clusters.map((k) => k.id)).toEqual([900, 910]);
    const [hosting, spare] = vm.clusters;
    expect(hosting).toMatchObject({ rack: 900, color: clusterColor(900), icon: 'gamepad', work: `Hosts ${mmo.client}`, kit: '1 shelf · 1 server' });
    expect(hosting?.status?.text).toMatch(/served$/);
    expect(hosting?.load.pct).toBeGreaterThan(0);
    expect(hosting?.load.text).toMatch(/^\d[\d,]* \/ \d[\d,]*$/);
    expect(spare).toMatchObject({ rack: 910, icon: 'computer', work: 'Hosts nobody yet: spare compute', status: null });
    expect(spare?.load).toMatchObject({ pct: 0, tone: '' });
  });

  it('turns a cluster red while a client it hosts is short', () => {
    const g = fresh();
    shelf(g, 900, 1, { status: 'failed' });
    const mmo = anchorOf(g.world);
    if (!mmo) throw new Error('a new company hosts no MMO');
    mmo.host = 900;
    touchLayout(g.world);
    const [k] = roomVM(g).clusters;
    expect(k?.load.tone).toBe('bad');
    expect(k?.status).toMatchObject({ text: '● not served', tone: 'neg' });
  });

  it('lists failed servers, worn racks and racks over the warn line, the worst first', () => {
    const g = fresh();
    shelf(g, 900, 1, { status: 'failed' });
    shelf(g, 910, 3, { wear: BALANCE.wear.failFrom });
    shelf(g, 920, 5);
    shelf(g, 930, 7);
    const { cols, temps } = g.world.room;
    temps[cols + 5] = BALANCE.heat.warn + 1;
    temps[cols + 7] = BALANCE.heat.warn + 5;
    const t = roomVM(g).trouble;
    expect(t.map((x) => x.id)).toEqual(['failed', 'worn', 'hot']);
    expect(t[0]).toMatchObject({ icon: 'wrench', text: '1 server failed', racks: [900] });
    expect(t[1]).toMatchObject({ icon: 'toolbox', text: '1 rack worn out', racks: [910] });
    expect(t[2]).toMatchObject({ icon: 'thermo', text: `2 racks over ${BALANCE.heat.warn}°C`, racks: [930, 920] });
  });

  it('leaves an empty holder on a hot tile out: nothing on it can overheat', () => {
    const g = fresh();
    g.world.entities[900] = { id: 900, kind: 'shelf', x: 1, y: 1, slots: [null] };
    touchLayout(g.world);
    g.world.room.temps[g.world.room.cols + 1] = BALANCE.heat.crit;
    expect(roomVM(g).trouble).toEqual([]);
  });
});

describe('stepping through a list', () => {
  it('goes to the next holder a click at a time and wraps round', () => {
    expect(nextRack([5, 7, 9], undefined)).toBe(5);
    expect(nextRack([5, 7, 9], 5)).toBe(7);
    expect(nextRack([5, 7, 9], 9)).toBe(5);
    expect(nextRack([5, 7, 9], 6)).toBe(5); // the last one shown has left the list: start again
    expect(nextRack([], undefined)).toBeUndefined();
  });
});
