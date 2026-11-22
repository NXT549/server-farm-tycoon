// Rebuild step 4.3 (docs/ARCHITECTURE.md Part 3, Phase 4): the cable commands. 'link', 'cut' and
// 'cluster.task' must accept and refuse exactly what the legacy linkNodes, cutCable and
// setClusterTask do, leave the same state, and carry what each legacy refusal string needs.
import { reasonText as appReasonText } from '../../app/text/en';
import { describe, expect, it } from 'vitest';
import type { Command, Reason } from '../../core/index';
import * as actions from '../../src/actions';
import { BALANCE } from '../../src/balance';
import { formatMoney } from '../../src/format';
import { isNode } from '../../src/sim/network';
import { eraName } from '../../src/sim/progression';
import { foundStudio } from '../../src/sim/studio';
import type { Entity, EntityKind, GameState, Task, Tier } from '../../src/state';
import { stateWith } from '../helpers';
import { GOLDEN, checkCommand, reasonOf, replayGolden, sampleDays } from './commands';

const TIMEOUT_MS = 600_000;
const NAMES = new Set(['linkNodes', 'cutCable', 'setClusterTask']);
/** Every sampled day would take too long for the pair sweep; one in this many is plenty. */
const EVERY = 5;
/** Each node is tried against this many next nodes (by id) and one far one. */
const NEIGHBOURS = 3;

type Action = (s: GameState, ...args: unknown[]) => actions.ActionResult;
const TABLE = actions as unknown as Record<string, Action>;

/** The legacy English for a reason of this group (the renderer moves to app/text in Phase 7). */
function text(r: Reason): string {
  switch (r.code) {
    case 'companyBankrupt':
      return 'Game over';
    case 'companySold':
      return 'The company has been sold';
    case 'cablesLocked':
      return `Network cables come with the ${eraName(r.era as Tier)}`;
    case 'notNode':
      return 'Cables connect racks and Network Switches';
    case 'sameNode':
      return 'Pick a second rack or switch';
    case 'alreadyLinked':
      return 'Already linked';
    case 'tooFar':
      return `Too far: cables reach ${r.max} tiles`;
    case 'noPort':
      return `No free port (${r.ports} max${r.kind === 'rack' ? ': use a Network Switch' : ''})`;
    case 'noCash':
      return `Not enough cash (${formatMoney(r.need as number)} needed)`;
    case 'noCable':
      return 'No such cable';
    case 'noRack':
      return 'Select a rack first';
    case 'sameTask':
      return 'The cluster already does that';
    case 'noProject':
      return 'No such project';
    case 'noGame':
      return 'No such game';
    case 'taskTaken':
      return `Cluster #${r.cluster} is already on it: link this rack to it with a cable (K)`;
    default:
      throw new Error(`no text for ${r.code}`);
  }
}

/** The core command for a legacy action of this group and its logged arguments. */
function commandFor(name: string, args: unknown[]): Command {
  if (name === 'linkNodes') return { t: 'link', a: args[0] as number, b: args[1] as number };
  if (name === 'cutCable') return { t: 'cut', cable: args[0] as number };
  if (name === 'setClusterTask') return { t: 'cluster.task', rack: args[0] as number, task: (args[1] ?? null) as Task | null };
  throw new Error(`not a cables action: ${name}`);
}

/** Reason branches seen: the code, and for noPort which end and what kind of node was full. */
const seen = new Map<string, number>();

function branchOf(r: Reason, command: Command): string {
  if (r.code !== 'noPort' || command.t !== 'link') return r.code;
  return `noPort:${r.node === command.a ? 'a' : 'b'}:${String(r.kind)}`;
}

/** Runs the legacy action and the core command on `s` and holds them to each other, text included. */
function both(s: GameState, name: string, args: unknown[], at: string, legacy?: actions.ActionResult): actions.ActionResult {
  const fn = TABLE[name];
  if (!fn) throw new Error(`unknown action ${name}`);
  const result = legacy ?? fn(s, ...args);
  const command = commandFor(name, args);
  const checked = checkCommand(s, result, command, at);
  if (!result.ok) {
    const r = reasonOf(checked.result);
    expect(text(r), `${at}: text of ${r.code}`).toBe(result.reason);
    expect(appReasonText(r, command.t), `${at}: app text of ${r.code}`).toBe(result.reason);
    const key = branchOf(r, command);
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  return result;
}

function nodesOf(s: GameState): Entity[] {
  return s.entities.filter((e) => isNode(e.kind)).sort((a, b) => a.id - b.id);
}

/** Link, cut and cluster-task arguments worth trying on a day: every node, cable and task, valid and not. */
function sweep(s: GameState, at: string): void {
  const nodes = nodesOf(s);
  const other = s.entities.find((e) => !isNode(e.kind));
  const missing = s.nextId + NEIGHBOURS;
  const pairs: [number, number][] = [];
  nodes.forEach((a, i) => {
    for (let k = 1; k <= NEIGHBOURS; k++) {
      const b = nodes[i + k];
      if (b) pairs.push([a.id, b.id], [b.id, a.id]);
    }
    const far = nodes[nodes.length - 1 - i];
    if (far) pairs.push([a.id, far.id]);
  });
  const first = nodes[0];
  if (first) {
    pairs.push([first.id, first.id], [first.id, missing], [missing, first.id]);
    if (other) pairs.push([first.id, other.id], [other.id, first.id]);
  }
  for (const [a, b] of pairs) both(s, 'linkNodes', [a, b], `${at} link ${a}-${b}`);

  for (const c of s.cables) both(s, 'cutCable', [c.id], `${at} cut ${c.id}`);
  both(s, 'cutCable', [missing], `${at} cut missing`);

  const tasks: (Task | null)[] = [
    null,
    ...s.studio.projects.map((p): Task => ({ kind: 'dev', id: p.id })),
    ...s.studio.games.map((g): Task => ({ kind: 'live', id: g.id })),
    { kind: 'dev', id: missing },
    { kind: 'live', id: missing },
  ];
  const holders = s.entities.filter((e) => e.slots);
  const targets = [...holders.map((e) => e.id), ...nodes.filter((e) => e.kind === 'netSwitch').slice(0, 1).map((e) => e.id), ...(other ? [other.id] : []), missing];
  for (const rack of targets) for (const task of tasks) both(s, 'setClusterTask', [rack, task], `${at} task ${rack} ${task ? `${task.kind}:${task.id}` : 'null'}`);
}

// ---- targeted states (legacy form, so the legacy action runs on them too) ----

function add(s: GameState, kind: EntityKind, x: number, y: number): number {
  const id = s.nextId++;
  const slots = kind === 'rack' ? 4 : kind === 'shelf' ? 3 : 0;
  s.entities.push({ id, kind, x, y, ...(slots ? { slots: new Array<null>(slots).fill(null) } : {}) });
  return id;
}

function online(s: GameState, rackId: number, count: number): void {
  const rack = s.entities.find((e) => e.id === rackId);
  for (let i = 0; i < count; i++) if (rack?.slots) rack.slots[i] = { id: s.nextId++, kind: rack.kind === 'shelf' ? 'tower' : 'basic', status: 'online', timer: 0, wear: 0 };
}

/** Applies a legacy action that must succeed (building a targeted state). */
function must(s: GameState, name: string, args: unknown[]): GameState {
  const r = TABLE[name]?.(s, ...args);
  if (!r?.ok) throw new Error(`${name} refused: ${r ? (r as { reason: string }).reason : 'unknown'}`);
  return r.state;
}

function garage(cash = BALANCE.network.cable.base * 1000): GameState {
  return foundStudio(stateWith({ cash, tier: 2 }));
}

describe('cables: the golden games', () => {
  for (const [key, sc] of Object.entries(GOLDEN)) {
    it(
      `${key}: every link, cut and cluster task the bot played`,
      () => {
        let count = 0;
        replayGolden(
          sc,
          (name, args, before, result) => {
            count++;
            both(before, name, args, `${key} #${count} ${name}(${JSON.stringify(args)})`, result);
          },
          NAMES,
        );
        if (sc.kind === 'bot') expect(count).toBeGreaterThan(0);
      },
      TIMEOUT_MS,
    );
  }
});

describe('cables: synthetic coverage', () => {
  it(
    'every node pair, cable and task on sampled bot days',
    () => {
      const days = sampleDays(EVERY);
      days.forEach((s, i) => sweep(s, `day ${i}`));
      expect(days.length).toBeGreaterThan(0);
    },
    TIMEOUT_MS,
  );

  it('the targeted states reach every refusal branch', () => {
    // Bankrupt and sold companies refuse all three before anything else.
    for (const flag of ['gameOver', 'betweenRuns'] as const) {
      const s = garage();
      const a = add(s, 'rack', 0, 0);
      const b = add(s, 'rack', 1, 0);
      s.flags[flag] = true;
      both(s, 'linkNodes', [a, b], `${flag} link`);
      both(s, 'cutCable', [a], `${flag} cut`);
      both(s, 'setClusterTask', [a, null], `${flag} task`);
    }

    // The Basement has no cables yet (a fresh company there, not the test kit).
    {
      const s = foundStudio(stateWith({ cash: 1e6 }));
      s.tech = s.tech.filter((t) => t !== 'cables');
      const a = add(s, 'shelf', 0, 0);
      const b = add(s, 'shelf', 1, 0);
      both(s, 'linkNodes', [a, b], 'basement link');
    }

    // Ends that aren't nodes, the same node, an existing cable, too far.
    {
      let s = garage();
      const a = add(s, 'rack', 0, 0);
      const b = add(s, 'rack', 1, 0);
      const fan = add(s, 'fanWall', 2, 0);
      const far = add(s, 'rack', BALANCE.network.cable.maxTiles + 1, 0);
      const reach = add(s, 'netSwitch', BALANCE.network.cable.maxTiles, 1);
      both(s, 'linkNodes', [a, fan], 'fan end');
      both(s, 'linkNodes', [fan, a], 'fan start');
      both(s, 'linkNodes', [a, s.nextId + 1], 'missing end');
      both(s, 'linkNodes', [a, a], 'same node');
      both(s, 'linkNodes', [a, far], 'too far');
      both(s, 'linkNodes', [a, reach], 'just reaches');
      s = both(s, 'linkNodes', [a, b], 'first cable').ok ? must(s, 'linkNodes', [a, b]) : s;
      both(s, 'linkNodes', [a, b], 'already linked');
      both(s, 'linkNodes', [b, a], 'already linked, reversed');
    }

    // Full ports: a rack (start, then end), a shelf, a switch.
    {
      let s = garage();
      const rack = add(s, 'rack', 2, 2);
      const shelf = add(s, 'shelf', 3, 2);
      const sw = add(s, 'netSwitch', 2, 3);
      const spare = add(s, 'netSwitch', 4, 4);
      const ring: number[] = [];
      for (let i = 0; i < BALANCE.network.ports.netSwitch; i++) ring.push(add(s, 'netSwitch', i % 5, 5));
      for (let i = 0; i < BALANCE.network.ports.rack; i++) s = must(s, 'linkNodes', [rack, ring[i]]);
      for (let i = 0; i < BALANCE.network.ports.shelf; i++) s = must(s, 'linkNodes', [shelf, ring[i + BALANCE.network.ports.rack]]);
      both(s, 'linkNodes', [rack, spare], 'rack full (start)');
      both(s, 'linkNodes', [spare, rack], 'rack full (end)');
      both(s, 'linkNodes', [shelf, spare], 'shelf full (start)');
      both(s, 'linkNodes', [spare, shelf], 'shelf full (end)');
      let t = s;
      const extra: number[] = [];
      for (let i = 0; i < BALANCE.network.ports.netSwitch; i++) extra.push(add(t, 'netSwitch', i % 5, 4));
      for (const e of extra) t = must(t, 'linkNodes', [sw, e]);
      both(t, 'linkNodes', [sw, spare], 'switch full (start)');
      both(t, 'linkNodes', [spare, sw], 'switch full (end)');
    }

    // Not enough cash: one short of the cable, then exactly enough.
    {
      const s = garage();
      const a = add(s, 'rack', 0, 0);
      const b = add(s, 'rack', 3, 0);
      const price = Math.round(BALANCE.network.cable.base + BALANCE.network.cable.perTile * 3);
      s.cash = price - 1;
      both(s, 'linkNodes', [a, b], 'one short');
      s.cash = price;
      both(s, 'linkNodes', [a, b], 'exactly enough');
    }

    // No such cable.
    {
      const s = garage();
      both(s, 'cutCable', [s.nextId], 'no cable');
    }

    // Cluster tasks: not a rack, the same task, no such project or game, another cluster on it.
    {
      let s = garage();
      const a = add(s, 'rack', 0, 0);
      const b = add(s, 'rack', 2, 0);
      const sw = add(s, 'netSwitch', 1, 1);
      const fan = add(s, 'fanWall', 3, 3);
      online(s, a, 2);
      online(s, b, 1);
      const project = s.studio.projects[0];
      if (!project) throw new Error('foundStudio made no project');
      const dev: Task = { kind: 'dev', id: project.id };
      both(s, 'setClusterTask', [fan, dev], 'fan');
      both(s, 'setClusterTask', [sw, dev], 'lone switch');
      both(s, 'setClusterTask', [s.nextId + 3, dev], 'missing rack');
      both(s, 'setClusterTask', [a, null], 'already on contracts');
      both(s, 'setClusterTask', [a, { kind: 'dev', id: s.nextId + 3 }], 'no project');
      both(s, 'setClusterTask', [a, { kind: 'live', id: project.id }], 'no game');
      both(s, 'setClusterTask', [a, dev], 'on the project');
      s = must(s, 'setClusterTask', [a, dev]);
      both(s, 'setClusterTask', [a, dev], 'already on it');
      both(s, 'setClusterTask', [b, dev], 'taken by a');
      both(s, 'setClusterTask', [a, null], 'back to contracts');
      // Linking b into a's cluster: the bigger cluster (a, by racks; a tie goes to the start) wins.
      both(s, 'linkNodes', [b, a], 'merge from the contracts rack');
      both(s, 'linkNodes', [a, b], 'merge from the project rack');
      // A switch alone at the start: the rack's cluster keeps its task.
      both(s, 'linkNodes', [sw, a], 'switch into the project cluster');
      s = must(s, 'linkNodes', [sw, b]);
      both(s, 'linkNodes', [a, sw], 'two clusters through a switch');
      both(s, 'setClusterTask', [sw, dev], 'task through a switch');
    }

    // A bigger cluster on contracts swallows a smaller one on a project when linked.
    {
      let s = garage();
      const a = add(s, 'rack', 0, 0);
      const b = add(s, 'rack', 1, 0);
      const c = add(s, 'rack', 3, 0);
      online(s, c, 3);
      s = must(s, 'linkNodes', [a, b]);
      const project = s.studio.projects[0];
      if (!project) throw new Error('foundStudio made no project');
      s = must(s, 'setClusterTask', [c, { kind: 'dev', id: project.id }]);
      both(s, 'linkNodes', [c, b], 'small project cluster into a big contracts one');
      both(s, 'linkNodes', [b, c], 'big contracts cluster from its side');
    }

    // A live game: on it, then refused again.
    {
      const live = sampleDays(EVERY).find((d) => d.studio.games.length > 0 && d.tech.includes('cables') && d.entities.some((e) => e.slots && !e.task));
      if (!live) throw new Error('no sampled day with a live game');
      const game = live.studio.games[0];
      const rack = live.entities.find((e) => e.slots && !e.task);
      if (!game || !rack) throw new Error('unreachable');
      const task: Task = { kind: 'live', id: game.id };
      const r = both(live, 'setClusterTask', [rack.id, task], 'live game');
      if (r.ok) both(r.state, 'setClusterTask', [rack.id, task], 'live game again');
    }
  });

  it('every refusal branch was reached (golden, sampled and targeted)', () => {
    // 'noRack' covers both legacy "Select a rack first" guards: a rack or shelf is always in a cluster
    // (a lone holder is one), so the second one cannot fire.
    const branches = [
      'companyBankrupt',
      'companySold',
      'cablesLocked',
      'notNode',
      'sameNode',
      'alreadyLinked',
      'tooFar',
      'noPort:a:rack',
      'noPort:b:rack',
      'noPort:a:shelf',
      'noPort:b:shelf',
      'noPort:a:netSwitch',
      'noPort:b:netSwitch',
      'noCash',
      'noCable',
      'noRack',
      'sameTask',
      'noProject',
      'noGame',
      'taskTaken',
    ];
    expect(branches.filter((b) => !seen.get(b))).toEqual([]);
  });
});
