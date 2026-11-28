// Rebuild step 8.3: the dock's view-model and the checked pick-up (dock buttons and hotkeys share it).
import { describe, expect, it } from 'vitest';
import { createGame, derive, type Game } from '../../core/index';
import { touchLayout, touchMods } from '../../core/ops/_rev';
import { priceOf } from '../../core/queries/prices';
import { pickBuild, pickCable } from '../../app/input/tools';
import { createView } from '../../app/view/state';
import { formatMoney } from '../../app/text/format';
import { BUILD_DEFS } from '../../app/text/labels';
import { blurbOf, dockVM } from '../../app/vm/dock';

const fresh = (): Game => createGame(11);

function unlockAll(g: Game): void {
  g.world.debug.unlockAll = true;
  touchMods(g.world);
}

describe('dock view-model', () => {
  it('offers only the Basement kit in the Basement, with prices and hotkeys', () => {
    const g = fresh();
    const vm = dockVM(g);
    expect(vm?.groups.map((x) => x.label)).toEqual(['Compute', 'Cooling']);
    const shelf = vm?.groups[0]?.tools[0];
    expect(shelf).toMatchObject({ kind: 'shelf', hotkey: 'Q', name: 'Shelf', price: formatMoney(priceOf('shelf', derive(g).mods)), poor: false });
    expect(vm?.groups.flatMap((x) => x.tools.map((t) => t.kind))).not.toContain('rack');
  });

  it('marks an item poor, and says so in its tooltip, when the cash is short', () => {
    const g = fresh();
    g.world.cash = 0;
    const shelf = dockVM(g)?.groups[0]?.tools[0];
    expect(shelf?.poor).toBe(true);
    expect(shelf?.title).toContain('Not enough cash yet.');
  });

  it('drops the Basement kit once the Garage kit is open, unless some is still in the room', () => {
    const g = fresh();
    unlockAll(g);
    const kinds = () => dockVM(g)?.groups.flatMap((x) => x.tools.map((t) => t.kind)) ?? [];
    expect(kinds()).toContain('rack');
    expect(kinds()).not.toContain('shelf');
    expect(kinds()).not.toContain('boxFan');
    g.world.entities[500] = { id: 500, kind: 'shelf', x: 0, y: 0, slots: [null, null, null, null] };
    touchLayout(g.world);
    expect(kinds()).toContain('shelf');
  });

  it('adds the Cable button to the Network group once cables are learned', () => {
    const g = fresh();
    expect(dockVM(g)?.groups.some((x) => x.cable !== null)).toBe(false);
    unlockAll(g);
    const net = dockVM(g)?.groups.find((x) => x.label === 'Network');
    expect(net?.cable?.title).toContain('Cable (K)');
    expect(net?.tools.map((t) => t.kind)).toEqual(['netSwitch']);
  });

  it('shows the closest building breakthrough in the breakthrough slot', () => {
    const idea = dockVM(fresh())?.idea;
    expect(idea).not.toBeNull();
    expect(idea?.label).toMatch(/^\d+%$|^[A-Z]/);
    expect(idea?.title).toMatch(/^Next breakthrough: /);
  });

  it('explains why the room cannot grow yet', () => {
    const vm = dockVM(fresh());
    expect(vm?.expand.poor).toBe(true);
    expect(vm?.expand.title.length).toBeGreaterThan(0);
  });

  it('writes cooling in the tooltip from the upgraded value', () => {
    expect(blurbOf(fresh(), 'boxFan')).toMatch(/cooling to tiles within \d+ · \d+W$/);
    expect(blurbOf(fresh(), 'pdu')).toBe(BUILD_DEFS.pdu.blurb);
  });

  it('is gone once the company stops', () => {
    const g = fresh();
    g.world.status = 'sold';
    expect(dockVM(g)).toBeNull();
  });
});

describe('picking an item up', () => {
  it('puts it in hand, and down again on a second press', () => {
    const g = fresh();
    const v = createView();
    expect(pickBuild(g, v, 'shelf')).toBeNull();
    expect(v.tool.value).toEqual({ kind: 'build', item: 'shelf' });
    expect(pickBuild(g, v, 'shelf')).toBeNull();
    expect(v.tool.value).toEqual({ kind: 'idle' });
  });

  it('says what unlocks a locked item, and does not pick it up', () => {
    const v = createView();
    expect(pickBuild(fresh(), v, 'rack')).toEqual({ level: 'info', text: 'Server Rack: Reach Era 2 · Garage' });
    expect(v.tool.value).toEqual({ kind: 'idle' });
  });

  it('says what an item costs when the cash is short', () => {
    const g = fresh();
    g.world.cash = 1;
    const v = createView();
    const r = pickBuild(g, v, 'shelf');
    expect(r?.level).toBe('warn');
    expect(r?.text).toBe(`Not enough cash (${formatMoney(priceOf('shelf', derive(g).mods))} needed)`);
    expect(v.tool.value).toEqual({ kind: 'idle' });
  });

  it('leaves the cable tool whatever happens next', () => {
    const v = createView();
    v.tool.value = { kind: 'cable', from: null };
    pickBuild(fresh(), v, 'rack');
    expect(v.tool.value).toEqual({ kind: 'idle' });
  });

  it('turns the cable tool on only once cables are learned', () => {
    const g = fresh();
    const v = createView();
    expect(pickCable(g, v)).toEqual({ level: 'info', text: 'Reach Era 2 · Garage' });
    expect(v.tool.value).toEqual({ kind: 'idle' });
    unlockAll(g);
    expect(pickCable(g, v)).toBeNull();
    expect(v.tool.value).toEqual({ kind: 'cable', from: null });
    expect(pickCable(g, v)).toBeNull();
    expect(v.tool.value).toEqual({ kind: 'idle' });
  });
});
