// Rebuild step 2.3 (docs/ARCHITECTURE.md): the Derived cache gives what the legacy helpers compute
// on every call (clusters, mods, entityAt, allServers, mainClusterFor), and holds between changes.
import { describe, expect, it } from 'vitest';
import { fromLegacy } from '../../app/persist/legacy/adapter';
import { createGame } from '../../core/create';
import { clusterOf, derive, derivedStats, entityAt, mainClusterFor, verifyDerived } from '../../core/derived/index';
import { touchLayout, touchMods, touchTopology } from '../../core/ops/_rev';
import { mods } from '../../src/sim/modifiers';
import { cablesOf, clusterOf as legacyClusterOf, clusters, mainClusterFor as legacyMain } from '../../src/sim/network';
import { allServers, entityAt as legacyEntityAt } from '../../src/state';
import { botDays } from './helpers';

const BOT_TIMEOUT_MS = 120_000;
const CALLS = 1000;

describe('Derived parity with the legacy helpers', () => {
  it(
    'matches on every day of two bot runs',
    () => {
      const states = [...botDays(1, { days: 200 }), ...botDays(3, { days: 320, location: 'desert' })];
      let cabled = 0;
      for (const s of states) {
        const g = fromLegacy(s);
        const d = derive(g);
        const at = `seed ${s.seed} tick ${s.tick}`;
        const legacyClusters = clusters(s);
        expect(d.clusters, at).toEqual(legacyClusters);
        expect(d.mods, at).toEqual(mods(s));
        expect(d.entities.map((e) => e.id), at).toEqual(s.entities.map((e) => e.id));
        expect(d.servers.map((p) => [p.rack.id, p.slot, p.server.id]), at).toEqual(allServers(s).map((p) => [p.rack.id, p.slot, p.server.id]));
        for (const e of s.entities) {
          expect(entityAt(g, e.x, e.y)?.id).toBe(legacyEntityAt(s, e.x, e.y)?.id);
          expect(clusterOf(d, e.id)?.id).toBe(legacyClusterOf(s, e.id, legacyClusters)?.id);
          expect(d.cablesOf.get(e.id) ?? []).toEqual(cablesOf(s, e.id).map((c) => c.id));
          if (e.task) expect(mainClusterFor(d, e.task)?.id).toBe(legacyMain(s, e.task, legacyClusters)?.id);
        }
        expect(entityAt(g, -1, 0)).toBeUndefined();
        expect(entityAt(g, s.roomCols, 0)).toBeUndefined();
        if (s.cables.length) cabled += 1;
        expect(verifyDerived(g)).toEqual([]);
      }
      expect(cabled).toBeGreaterThan(50);
    },
    BOT_TIMEOUT_MS,
  );
});

describe('Derived cache', () => {
  it('rebuilds nothing until a counter moves, then only what moved', () => {
    const g = createGame(1);
    const first = derive(g);
    const before = { ...derivedStats };
    for (let i = 0; i < CALLS; i++) expect(derive(g)).toBe(first);
    expect(derivedStats).toEqual(before);

    touchMods(g.world);
    const second = derive(g);
    expect(second).not.toBe(first);
    expect(derivedStats).toEqual({ ...before, mods: before.mods + 1 });
    expect(second.clusters).toBe(first.clusters);

    touchTopology(g.world);
    derive(g);
    expect(derivedStats).toEqual({ layout: before.layout, topology: before.topology + 1, mods: before.mods + 1 });

    touchLayout(g.world);
    derive(g);
    // A layout change can remove a node, so topology follows it.
    expect(derivedStats).toEqual({ layout: before.layout + 1, topology: before.topology + 2, mods: before.mods + 1 });
  });

  it('verifyDerived names what a missed bump left stale', () => {
    const g = createGame(2);
    derive(g);
    g.world.entities[50] = { id: 50, kind: 'shelf', x: 0, y: 0, slots: [null, null, null] };
    expect(verifyDerived(g)).toEqual(expect.arrayContaining(['entities', 'byTile', 'holders', 'clusters']));
    touchLayout(g.world);
    expect(verifyDerived(g)).toEqual([]);
    expect(entityAt(g, 0, 0)?.id).toBe(50);
  });

  it('keeps a cache per world', () => {
    const a = createGame(1);
    const b = createGame(1);
    expect(derive(a)).not.toBe(derive(b));
    expect(derive(a).mods).toEqual(derive(b).mods);
  });
});
