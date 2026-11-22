// Rebuild step 4.2 (docs/ARCHITECTURE.md Part 3, Phase 4): the servers group (server.add / sell / repair,
// rack.fill / expand / build / service, repairAll, serviceAll) against the legacy addServer, sellServer,
// repairServer, fillRack, expandRack, setRackBuild, serviceRack, repairAll and serviceAll. Cases: every
// such action in the golden games, then every action on sampled bot days and on states built to reach each
// refusal and each warning. Refusals are rendered back into the legacy English from the codes and must match
// it; so must the warnings.
import { reasonText as appReasonText } from '../../app/text/en';
import { describe, expect, it } from 'vitest';
import { PART_SLOTS, SERVER_KINDS, type ServerBuild, type ServerKind } from '../../content/index';
import type { ApplyResult, Command, GameEvent, Reason } from '../../core/index';
import * as actions from '../../src/actions';
import { BALANCE } from '../../src/balance';
import { BUILD_DEFS, SERVER_LABEL } from '../../src/entities';
import { formatMoney } from '../../src/format';
import { eraLabel, lockText } from '../../src/sim/progression';
import { rackBuild, type GameState, type TechId, type Tier } from '../../src/state';
import { GOLDEN, checkCommand, reasonOf, replayGolden, sampleDays } from './commands';

const TIMEOUT_MS = 1_500_000;
const NAMES = new Set(['addServer', 'sellServer', 'repairServer', 'fillRack', 'expandRack', 'setRackBuild', 'serviceRack', 'repairAll', 'serviceAll']);
/** Days of the bot runs to sample: every 5th keeps the file inside its timeout. */
const EVERY = 14;
const RICH = 1e12;

// ---- the legacy English, from the codes ----

function reasonText(r: Reason): string {
  switch (r.code) {
    case 'companyBankrupt':
      return 'Game over';
    case 'companySold':
      return 'The company has been sold';
    case 'noRack':
      return 'Select a rack first';
    case 'serverEraLocked':
      return `${SERVER_LABEL[r.kind as ServerKind]}: ${lockText({ ok: false, reason: 'era', tier: r.era as Tier })}`;
    case 'serverNotLearned':
      return `${SERVER_LABEL[r.kind as ServerKind]}: ${lockText({ ok: false, reason: 'tech', tech: r.tech as TechId })}`;
    case 'wrongHolder':
      return r.holder === 'shelf' ? `A ${SERVER_LABEL[r.kind as ServerKind]} goes on a Wire Shelf` : `A ${SERVER_LABEL[r.kind as ServerKind]} goes in a Server Rack`;
    case 'holderFull':
      return `This ${BUILD_DEFS[r.holder as 'rack' | 'shelf'].label.toLowerCase()} is full`;
    case 'noCash':
      return `Not enough cash (${formatMoney(r.need as number)} needed)`;
    case 'slotTaken':
      return 'That slot is taken';
    case 'slotEmpty':
      return 'That slot is empty';
    case 'rackMaxSize':
      return 'This rack is at its largest size';
    case 'rackSizeLocked':
      return `Reach ${eraLabel(r.era as Tier)} for ${String(r.slots)}-slot racks`;
    case 'partsRackOnly':
      return 'Parts fit rack servers only';
    case 'sameBuild':
      return 'The rack already has that build';
    case 'partLocked':
      return `Reach ${eraLabel(r.era as Tier)} first`;
    case 'notFailed':
      return 'Only failed servers can be repaired';
    case 'noFailed':
      return 'No failed servers';
    case 'nothingToService':
      return 'Nothing to service: no worn servers';
    case 'noWornRacks':
      return 'No worn racks';
    default:
      return `unrendered reason ${r.code}`;
  }
}

/** The legacy warning text for this group's events (undefined when there is none). */
function warningText(events: GameEvent[]): string | undefined {
  const texts = events.flatMap((e) => {
    switch (e.t) {
      case 'server.waitingPower':
        return ['Not enough power: the server is waiting for capacity (add a PDU)'];
      case 'rack.waitingPower':
        return [`${e.count} server${e.count > 1 ? 's are' : ' is'} waiting for power (add a PDU)`];
      case 'rack.refitOverload':
        return ['The new parts push power draw over capacity: servers will trip'];
      case 'repairAll.partial':
        return [`Repaired ${e.repaired} of ${e.failed}: not enough cash for the rest`];
      case 'serviceAll.partial':
        return [`Serviced ${e.serviced} of ${e.racks} racks: not enough cash for the rest`];
      default:
        return [];
    }
  });
  return texts.length ? texts.join(' ') : undefined;
}

// ---- running one case ----

const seen = new Map<string, number>();
const note = (key: string) => seen.set(key, (seen.get(key) ?? 0) + 1);

/** The core command for a logged legacy action. */
function commandFor(name: string, args: unknown[]): Command {
  switch (name) {
    case 'addServer':
      return args[2] === undefined ? { t: 'server.add', rack: args[0] as number, kind: args[1] as ServerKind } : { t: 'server.add', rack: args[0] as number, kind: args[1] as ServerKind, slot: args[2] as number };
    case 'sellServer':
      return { t: 'server.sell', rack: args[0] as number, slot: args[1] as number };
    case 'repairServer':
      return { t: 'server.repair', rack: args[0] as number, slot: args[1] as number };
    case 'fillRack':
      return { t: 'rack.fill', rack: args[0] as number, kind: args[1] as ServerKind };
    case 'expandRack':
      return { t: 'rack.expand', rack: args[0] as number };
    case 'setRackBuild':
      return { t: 'rack.build', rack: args[0] as number, build: args[1] as ServerBuild };
    case 'serviceRack':
      return { t: 'rack.service', rack: args[0] as number };
    case 'repairAll':
      return { t: 'repairAll' };
    case 'serviceAll':
      return { t: 'serviceAll' };
  }
  throw new Error(`not a servers action: ${name}`);
}

function legacyRun(s: GameState, c: Command): actions.ActionResult {
  switch (c.t) {
    case 'server.add':
      return actions.addServer(s, c.rack, c.kind, c.slot);
    case 'server.sell':
      return actions.sellServer(s, c.rack, c.slot);
    case 'server.repair':
      return actions.repairServer(s, c.rack, c.slot);
    case 'rack.fill':
      return actions.fillRack(s, c.rack, c.kind);
    case 'rack.expand':
      return actions.expandRack(s, c.rack);
    case 'rack.build':
      return actions.setRackBuild(s, c.rack, c.build);
    case 'rack.service':
      return actions.serviceRack(s, c.rack);
    case 'repairAll':
      return actions.repairAll(s);
    case 'serviceAll':
      return actions.serviceAll(s);
  }
  throw new Error(`not a servers command: ${c.t}`);
}

/** Holds the core to the legacy on `before`, checks the text, and counts what was reached. */
function compare(before: GameState, legacy: actions.ActionResult, c: Command, at: string): ApplyResult {
  const { result } = checkCommand(before, legacy, c, at);
  if (legacy.ok) {
    if (!result.ok) throw new Error(`${at}: refused`);
    expect(warningText(result.events), `${at}: warning`).toBe(legacy.warning);
    expect(legacy.notice, `${at}: notice`).toBeUndefined();
    note(`${c.t}:ok`);
    for (const e of result.events) note(`event:${e.t}`);
  } else {
    const r = reasonOf(result);
    expect(reasonText(r), `${at}: reason text`).toBe(legacy.reason);
    expect(appReasonText(r, c.t), `${at}: app text`).toBe(legacy.reason);
    note(`${c.t}:${r.code}`);
  }
  return result;
}

function check(s: GameState, c: Command, at: string): void {
  compare(s, legacyRun(s, c), c, at);
}

// ---- building cases ----

function edit(s: GameState, f: (d: GameState) => void): GameState {
  const d = structuredClone(s);
  f(d);
  return d;
}

/** Every worn or failed server's setup: some failed, some worn, so repair and service have work. */
function wornAndBroken(s: GameState): GameState {
  return edit(s, (d) => {
    let n = 0;
    for (const e of d.entities)
      for (const sv of e.slots ?? []) {
        if (!sv) continue;
        n += 1;
        if (n % 3 === 0 && sv.status === 'online') Object.assign(sv, { status: 'failed', timer: 0 });
        else if (sv.status === 'online') sv.wear = 0.2 + (n % 5) * 0.15;
      }
  });
}

/** Builds that differ from the rack's: each slot's every part, plus all parts changed at once. */
function buildsFor(rackBuildNow: ServerBuild): ServerBuild[] {
  const out: ServerBuild[] = [{ ...rackBuildNow }];
  for (const slot of PART_SLOTS) {
    for (const id of Object.keys(BALANCE.parts[slot])) out.push({ ...rackBuildNow, [slot]: id });
  }
  const last: Record<string, string> = {};
  for (const slot of PART_SLOTS) last[slot] = Object.keys(BALANCE.parts[slot]).at(-1) ?? '';
  out.push(last as unknown as ServerBuild);
  return out;
}

/** Every action of the group, against every holder, on `s`. */
function everything(s: GameState, at: string): void {
  const ids = [...s.entities.filter((e) => e.slots).map((e) => e.id), -1, s.nextId, 0.5];
  for (const id of ids) {
    const holder = s.entities.find((e) => e.id === id);
    for (const kind of SERVER_KINDS) {
      check(s, { t: 'server.add', rack: id, kind }, `${at} add ${id} ${kind}`);
      check(s, { t: 'rack.fill', rack: id, kind }, `${at} fill ${id} ${kind}`);
    }
    // A chosen slot: the first, the last, out of range, fractional.
    const n = holder?.slots?.length ?? 0;
    for (const slot of [0, n - 1, n, -1, 0.5]) {
      check(s, { t: 'server.add', rack: id, kind: 'basic', slot }, `${at} add@${slot} ${id}`);
      check(s, { t: 'server.sell', rack: id, slot }, `${at} sell ${id}@${slot}`);
      check(s, { t: 'server.repair', rack: id, slot }, `${at} repair ${id}@${slot}`);
    }
    check(s, { t: 'rack.expand', rack: id }, `${at} expand ${id}`);
    check(s, { t: 'rack.service', rack: id }, `${at} service ${id}`);
    for (const build of buildsFor(holder ? rackBuild(holder) : rackBuild({}))) check(s, { t: 'rack.build', rack: id, build }, `${at} build ${id} ${JSON.stringify(build)}`);
  }
  check(s, { t: 'repairAll' }, `${at} repairAll`);
  check(s, { t: 'serviceAll' }, `${at} serviceAll`);
}

/** The state three ways: as played, broke, and with unlimited cash. */
function cashVariants(s: GameState): [string, GameState][] {
  return [
    ['as played', s],
    ['broke', edit(s, (d) => (d.cash = 0))],
    ['rich', edit(s, (d) => (d.cash = RICH))],
    ['rich, first era', edit(s, (d) => ((d.cash = RICH), (d.tier = 1), (d.flags.unlockAll = false)))],
  ];
}

describe('servers commands: golden replay', () => {
  for (const [key, sc] of Object.entries(GOLDEN)) {
    it(
      `${key}: every logged server and rack action`,
      () => {
        let calls = 0;
        replayGolden(
          sc,
          (name, args, before, result) => {
            calls += 1;
            const c = commandFor(name, args);
            compare(before, result, c, `${key} #${calls} ${name}(${args.map((a) => JSON.stringify(a)).join(', ')})`);
          },
          NAMES,
        );
        if (sc.kind === 'bot') expect(calls).toBeGreaterThan(0);
      },
      TIMEOUT_MS,
    );
  }
});

describe('servers commands: sampled states', () => {
  it(
    'every action, every holder and kind, on bot days and their variants; every refusal and warning is reached',
    () => {
      sampleDays(EVERY).forEach((day, i) => {
        for (const [label, v] of cashVariants(day)) {
          everything(v, `day ${i} ${label}`);
          if (i % 2 === 0 || label === 'rich') everything(wornAndBroken(v), `day ${i} ${label} worn`);
        }
        everything(edit(day, (d) => (d.flags.gameOver = true)), `day ${i} bankrupt`);
        everything(edit(day, (d) => (d.flags.betweenRuns = true)), `day ${i} sold`);
      });
      const codes = [
        'noRack', 'serverEraLocked', 'serverNotLearned', 'wrongHolder', 'holderFull', 'noCash', 'slotTaken', 'slotEmpty', 'rackMaxSize', 'rackSizeLocked', 'partsRackOnly', 'sameBuild',
        'partLocked', 'notFailed', 'noFailed', 'nothingToService', 'noWornRacks', 'companyBankrupt', 'companySold',
      ];
      const commands = ['server.add', 'server.sell', 'server.repair', 'rack.fill', 'rack.expand', 'rack.build', 'rack.service', 'repairAll', 'serviceAll'];
      for (const c of commands) expect(seen.get(`${c}:ok`) ?? 0, `${c} never accepted`).toBeGreaterThan(0);
      for (const code of codes) expect([...seen.keys()].some((k) => k.endsWith(`:${code}`)), `refusal ${code} never reached`).toBe(true);
      for (const e of ['server.waitingPower', 'rack.waitingPower', 'rack.refitOverload', 'repairAll.partial', 'serviceAll.partial']) expect(seen.get(`event:${e}`) ?? 0, `event ${e} never reported`).toBeGreaterThan(0);
    },
    TIMEOUT_MS,
  );
});
