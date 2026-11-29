// DEV scenarios (the legacy window.__scenario, src/debug.ts): a game set up for checking the UI in the browser,
// built through the real commands so it stays a legal state. __scenario('live', 2) = one live game, two eras on.
import { createGame, type Command } from '../../core/index';
import type { Store } from '../store';
import type { View } from '../view/state';

export type ScenarioName = 'empty' | 'racks' | 'dev' | 'live';

const SEED = 7;
const CASH_PUSHES = 6;
const DEV_TICKS = 60;
const LIVE_TICKS = 40;

export function scenario(store: Store, view: View, name: ScenarioName, eras = 0): string {
  store.replace(createGame(SEED));
  const d = (c: Command): boolean => store.dispatch(c) === null;
  d({ t: 'tutorial.skip' });
  for (let i = 0; i < eras; i++) d({ t: 'debug', op: 'eraUp' });
  for (let e = 1; e <= store.game.world.era; e++) d({ t: 'briefing.seen', era: e as 1 });
  for (let i = 0; i < CASH_PUSHES; i++) d({ t: 'debug', op: 'addCash' });
  if (name !== 'empty') {
    const kinds = store.game.world.era === 1 ? (['shelf', 'shelf', 'boxFan'] as const) : (['rack', 'rack', 'fanWall', 'pdu'] as const);
    kinds.forEach((kind, i) => d({ t: 'place', kind, x: 1 + i * 2, y: 1 }));
    for (const e of Object.values(store.game.world.entities)) {
      if (!e.slots) continue;
      e.slots.forEach((_, slot) => d({ t: 'server.add', rack: e.id, kind: e.kind === 'shelf' ? 'tower' : 'basic', slot }));
    }
  }
  if (name === 'dev' || name === 'live') {
    const holder = Object.values(store.game.world.entities).find((e) => e.slots);
    const project = store.game.world.studio.projects[0];
    if (holder && project) d({ t: 'cluster.task', rack: holder.id, task: { kind: 'dev', id: project.id } });
    d({ t: 'speed', speed: 1 });
    store.advance(DEV_TICKS);
    const ready = store.game.world.studio.projects[0];
    if (name === 'live' && ready) d({ t: 'project.release', project: ready.id });
    if (name === 'live') store.advance(LIVE_TICKS);
    d({ t: 'speed', speed: 0 });
  }
  view.started.value = true;
  view.screen.value = null;
  return `${name}: era ${store.game.world.era}, tick ${store.game.world.tick}`;
}
