// Rebuild step 3.10 (docs/ARCHITECTURE.md): the whole pipeline equals the legacy tick(). The recorded
// golden games are replayed through the legacy actions; at every tick of them, the same state is
// advanced by the legacy tick() and by the core's tick(), and the two must agree on the whole state
// and on what happened, autopilots included (step 4.9: they act through the commands, so what a command
// reports comes out as the tick's events).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fromLegacy, toLegacy } from '../../app/persist/legacy/adapter';
import { eventText } from '../../app/text/en';
import { tick as coreTick } from '../../core/pipeline';
import type { GameEvent } from '../../core/types/index';
import * as actions from '../../src/actions';
import { foundStudio } from '../../src/sim/studio';
import { automationFee } from '../../src/sim/automation';
import { tick } from '../../src/sim/tick';
import { createInitialState, type GameState, type SimEvent, type Speed } from '../../src/state';
import { SCENARIOS, logFile, type LogEntry, type Scenario } from '../../tools/golden-record';
import { withoutDropped } from './helpers';

const TIMEOUT_MS = 600_000;

// Legacy toasts by a piece of their text, most specific first; '' drops one the core folds into another event.
const TOASTS: readonly (readonly [string, string])[] = [
  ['💥 The fuse blew', 'power.fuse'],
  ['Power overload: servers tripped', 'power.overload'],
  ['A rack is overheating', 'heat.critical'],
  ['A server overheated and failed at', 'server.failed'],
  ['A worn-out server failed at', 'server.failed'],
  ['worn and may fail', 'wear.warning'],
  ['is unhappy', 'contract.unhappy'],
  [' cancelled: −', 'contract.cancelled'],
  ['contract complete', 'contract.completed'],
  ['Threat intel', 'ddos.warned'],
  ['DDoS attack repelled', 'ddos.ended'],
  ['it hit nothing', 'ddos.ended'],
  ['At its worst', 'ddos.ended'],
  ['underway', 'ddos.started'],
  ['DDoS attack!', 'ddos.started'],
  ['🏆 Achievement', 'achievement'],
  ['📈 Trending now', 'trend'],
  ['is ready to release', 'project.ready'],
  ['): out in ', 'rival.announced'],
  ['📰', 'rival.launched'],
  ['Game of the Year', 'award'],
  ['🥈', 'award'],
  ['🚀', 'game.released'],
  ['📉 Reviews call', 'game.overhyped'],
  ['📣', 'game.hypeDelivered'],
  ['🎁', 'dlc.released'],
  ['🛠', 'update.released'],
  [' days. Make room on its cluster', 'liveEvent.started'],
  ['🎉', 'liveEvent.ended'],
  ['🔥', 'game.viral'],
  [' begin: players flood in', 'holiday.started'],
  [' days: ×', 'holiday.soon'],
  ['Loan repaid', 'loan.repaid'],
  ['Perfect uptime today', 'uptime.perfect'],
  ['💡 Breakthrough', ''],
  ['Another ', 'won'],
  ['Heatwave!', 'event.heatwave'],
  ['UPS absorbed', 'event.flicker'],
  ['Power flicker!', 'event.flicker'],
  ['Traffic spike:', 'event.spike'],
  ['📜 A decision for you', 'call.opened'],
  ['📜 You never answered', 'call.defaulted'],
  ['📜 The board decided', 'call.defaulted'],
];
const TYPED: Record<string, string> = { income: 'income', serverFailed: '', serverWorn: 'server.worn', breakthrough: 'breakthrough', gameOver: 'bankrupt', won: 'won', moment: 'moment' };

/** A launch's notice joins its toasts with ' · ' (an action's notice); the core reports each. */
function legacyName(e: SimEvent): string[] {
  if (e.type !== 'toast') return [TYPED[e.type] ?? `legacy:${e.type}`];
  if (e.text.startsWith('🚀') && e.text.includes(' · 📣')) return ['game.released', 'game.hypeDelivered'];
  return [TOASTS.find(([p]) => e.text.includes(p))?.[1] ?? `unmapped: ${e.text}`];
}
function legacyNames(events: SimEvent[]): string[] {
  return events.flatMap(legacyName).filter((n) => n !== '');
}
const coreNames = (events: GameEvent[]): string[] => events.map((e) => e.t);

/** The app's sentence for each core event is the sentence the legacy tick toasted (level included). */
function sameWording(legacy: SimEvent[], core: GameEvent[], at: string): void {
  const pairs = legacy.flatMap((e) => legacyName(e).map((n) => ({ n, e }))).filter((x) => x.n !== '');
  pairs.forEach(({ e }, i) => {
    const line = eventText(core[i] as GameEvent);
    if (e.type === 'toast') {
      if (e.text.startsWith('🚀') && e.text.includes(' · 📣')) return; // a launch notice joins two lines
      expect(line, `${at}: ${e.text}`).not.toBeNull();
      expect(line && 'level' in line ? line.level : null, `${at}: level of ${e.text}`).toBe(e.level);
      expect(line?.text, at).toBe(e.text);
    } else if (e.type === 'moment') {
      expect(line && line.level === 'card' ? { title: line.title, text: line.text } : null, at).toEqual({ title: e.title, text: e.text });
    }
  });
}

type Action = (s: GameState, ...args: unknown[]) => actions.ActionResult;

interface Tally {
  ticks: number;
  /** Ticks with an autopilot running: the ones step 4.9 covers. */
  autopilot: number;
  events: Record<string, number>;
}

/** Replays a recorded game; at each tick, checks the core against the legacy tick. */
function check(sc: Scenario): Tally {
  const table = actions as unknown as Record<string, Action>;
  const log = JSON.parse(readFileSync(logFile(sc), 'utf8')) as LogEntry[];
  let s = foundStudio(createInitialState(sc.seed, undefined, [], sc.location ?? 'hometown'));
  const tally: Tally = { ticks: 0, autopilot: 0, events: {} };
  for (const entry of log) {
    if (typeof entry === 'number') {
      for (let i = 0; i < entry; i++) {
        const r = tick(s);
        {
          const g = fromLegacy(s);
          const events = coreTick(g);
          const at = `${sc.name}-s${sc.seed} tick ${s.tick}`;
          expect(toLegacy(g), at).toEqual(withoutDropped(r.state));
          const names = coreNames(events);
          expect(names, at).toEqual(legacyNames(r.events));
          sameWording(r.events, events, at);
          for (const n of names) tally.events[n] = (tally.events[n] ?? 0) + 1;
          tally.ticks += 1;
          if (automationFee(s) > 0) tally.autopilot += 1;
        }
        s = r.state;
      }
      continue;
    }
    const [name, args, reason] = entry;
    if (name === '~') {
      const patch = args as { speed: Speed; keepPlaying: boolean };
      s = { ...s, speed: patch.speed, flags: { ...s.flags, keepPlaying: patch.keepPlaying } };
      continue;
    }
    if (reason !== undefined) continue; // refused: the state did not change
    const fn = table[name];
    if (!fn) throw new Error(`unknown action ${name}`);
    const r = fn(s, ...(args as unknown[]));
    if (!r.ok) throw new Error(`${name} refused at tick ${s.tick}: ${r.reason}`);
    s = r.state;
  }
  return tally;
}

const scenario = (name: string, seed: number): Scenario => {
  const sc = SCENARIOS.find((x) => x.name === name && x.seed === seed);
  if (!sc) throw new Error(`no scenario ${name}-s${seed}`);
  return sc;
};

describe('whole-tick parity with the legacy tick()', () => {
  it.each([
    ['idle-30d', 1],
    ['bot-400d', 1],
    ['bot-400d', 2],
    ['bot-location-desert', 1],
    ['bot-noEnergy', 1],
  ] as const)(
    'every tick of %s-s%i, autopilots included, matches',
    (name, seed) => {
      const tally = check(scenario(name, seed));
      expect(tally.ticks).toBeGreaterThan(name === 'idle-30d' ? 700 : 4000);
      // The bot runs autopilots in the later part of every long game.
      if (name === 'bot-400d') expect(tally.autopilot, 'ticks with an autopilot running').toBeGreaterThan(1000);
      if (name !== 'idle-30d') for (const t of ['income', 'contract.completed', 'project.ready', 'breakthrough', 'achievement', 'ddos.started', 'moment', 'call.opened']) expect(tally.events[t] ?? 0, t).toBeGreaterThan(0);
    },
    TIMEOUT_MS,
  );
});
