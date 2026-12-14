// The living Log (M97, DESIGN §27.8.5; where V17's floor feed lands): now and then someone speaks. Players of your
// friend's MMO when it lags or when they love it, clients by how well they are served, your research staff, your
// sites' weather, a running script with nothing to do (V22), and once in a while your friend. Nothing here is sim state or an event: it is a view of the state. Who speaks and what they say come from a hash of the company seed and the hour (hash2),
// never Math.random, and at most one line every BALANCE.ui.chatterEvery hours, one time in chatterOdds.
import { BALANCE, SCRIPT_IDS } from '../../content/index';
import type { Game } from '../../core/index';
import { scriptOn } from '../../core/queries/automation';
import { allocate, anchorOf } from '../../core/queries/contracts';
import { targetOf } from '../../core/queries/research';
import { hash2 } from '../canvas/noise';
import type { IconId } from '../icons/index';
import { SCRIPT_ICON } from '../icons/maps';
import { CHATTER, HANDLES, WEATHER, type ChatterKind } from '../text/chatter';
import { LOCATION_LABEL, SCRIPT_TEXT, studyLabel } from '../text/labels';
import { lineFor, type LogLine, type LogSource } from './log';

const U = BALANCE.ui;
/** From this era the lines are a company's, not a basement's. */
const GROWN_UP_ERA = 3;
/** Salts, so the hash's parts (whether, which, which words) are unrelated. */
const SALT = { kind: 0x3c6f, who: 0x51ed, words: 0x7a11, handle: 0x2b9d };

interface Option {
  kind: ChatterKind;
  who: string;
  icon: IconId;
  level: 'info' | 'warn';
  fill: Record<string, string>;
  /** A script speaks as a script, so the Log's Scripts box hides it with the others. */
  source?: LogSource;
}

const handleFor = (seed: number, n: number): string => HANDLES[hash2(seed ^ SALT.handle, n) % HANDLES.length] ?? 'player';

/** Everyone who could speak this hour, in a fixed order. */
function options(g: Game, tick: number): Option[] {
  const w = g.world;
  const out: Option[] = [];
  // Your friend's MMO: its players, and your friend, once it has somewhere to run.
  const found = anchorOf(w);
  const mmo = found && found.host !== null ? found : null;
  if (mmo) {
    const who = handleFor(w.seed, mmo.id + tick);
    const fill = { game: mmo.client };
    if ((allocate(g).fraction[mmo.id] ?? 0) < U.lagServed) out.push({ kind: 'lag', who, icon: 'snail', level: 'warn', fill });
    else if (mmo.satisfaction >= U.praiseFrom) out.push({ kind: 'praise', who, icon: 'heart', level: 'info', fill });
    else out.push({ kind: 'chat', who, icon: 'people', level: 'info', fill });
  }
  for (const k of w.contracts.active) {
    if (k.anchor) continue;
    if (k.satisfaction >= U.happyFrom) out.push({ kind: 'happy', who: k.client, icon: 'briefcase', level: 'info', fill: {} });
    else if (k.satisfaction < U.unhappyBelow) out.push({ kind: 'unhappy', who: k.client, icon: 'briefcase', level: 'warn', fill: {} });
  }
  const r = w.research;
  if (r.boostTicks > 0 && r.staff[0]) out.push({ kind: 'allnighter', who: r.staff[0].name, icon: 'flask', level: 'info', fill: {} });
  for (const s of r.staff) {
    const item = targetOf(w, s.queue);
    if (item) out.push({ kind: 'staff', who: s.name, icon: 'flask', level: 'info', fill: { item: studyLabel(item) } });
  }
  for (const site of w.sites) {
    const words = WEATHER[site.location];
    out.push({ kind: 'weather', who: LOCATION_LABEL[site.location], icon: 'globe', level: 'info', fill: { weather: words[hash2(site.id, tick) % words.length] ?? '' } });
  }
  for (const id of SCRIPT_IDS) {
    if (scriptOn(w, id)) out.push({ kind: 'script', who: SCRIPT_TEXT[id].name, icon: SCRIPT_ICON[id], level: 'info', fill: {}, source: 'script' });
  }
  if (mmo && w.company.firstPlayer && hash2(w.seed, tick) % U.firstOdds === 0) out.push({ kind: 'first', who: w.company.firstPlayer, icon: 'star', level: 'info', fill: { game: mmo.client } });
  return out;
}

const fillIn = (text: string, fill: Record<string, string>): string => text.replace(/\{(\w+)\}/g, (_, k: string) => fill[k] ?? '');

/** The line someone says in this hour, or null (most hours nobody does). */
export function chatterAt(g: Game, tick: number): LogLine | null {
  if (tick <= 0 || tick % U.chatterEvery !== 0) return null;
  const h = hash2(g.world.seed, tick);
  if (h % U.chatterOdds !== 0) return null;
  const all = options(g, tick);
  // The kind of speaker first, then one of them: five happy clients don't drown out the players and the staff.
  const kinds = [...new Set(all.map((o) => o.kind))];
  const kind = kinds[hash2(h, SALT.kind) % Math.max(1, kinds.length)];
  const ofKind = all.filter((o) => o.kind === kind);
  const pick = ofKind[hash2(h, SALT.who) % Math.max(1, ofKind.length)];
  if (!pick) return null;
  const voice = CHATTER[pick.kind][g.world.era >= GROWN_UP_ERA ? 1 : 0];
  const text = fillIn(voice[hash2(h, SALT.words) % voice.length] ?? '', pick.fill);
  return { ...lineFor(pick.level, text, tick, pick.source ?? 'people', pick.icon), who: pick.who };
}
