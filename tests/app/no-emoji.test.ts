// No emoji anywhere (DESIGN §27.3, decisions RB-L8 and, since M93, Decision 1): the strings themselves are clean,
// and a label or a Log line that wants a picture carries an `icon: IconId` of its own. Two guards:
//   1. the source of app/, content/ and core/ holds no emoji;
//   2. what the view-models hand the UI, across a whole bot game from the Basement to Autonomy, holds none.
// ★ ☆ stay as typographic rating stars (RB-L8); ◆ and ✕ are not pictographic.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { snapshot, type Game } from '../../core/index';
import { improveVM, progressVM } from '../../app/vm/company';
import { dockVM } from '../../app/vm/dock';
import { gigsVM } from '../../app/vm/gigs';
import { alertsVM, objectiveVM, topBarVM } from '../../app/vm/hud';
import { inspectorVM } from '../../app/vm/inspector';
import { networkVM } from '../../app/vm/network';
import { briefingVM, menuVM, rebirthVM, runStats, wonVM } from '../../app/vm/screens';
import { statisticsVM } from '../../app/vm/statistics';
import { statsVM } from '../../app/vm/stats';
import { studioVM } from '../../app/vm/studio';
import { programsVM, trayClock } from '../../app/vm/tabs';
import { treeVM } from '../../app/vm/tree';
import { emptyHistory } from '../../app/view/history';
import { HANDBOOK } from '../../app/text/handbook';
import { runProfile } from '../../tools/bot/play';

const ROOT = join(__dirname, '..', '..');
/** Rating stars stay as text (RB-L8). */
const KEEP = new Set(['★', '☆']);

/** Every pictograph in `text` (a keycap counts), but the kept stars. */
function emojiIn(text: string): string[] {
  return [...text.matchAll(/\p{Extended_Pictographic}|[0-9#*]\uFE0F?\u20E3/gu)].map((m) => m[0]).filter((e) => !KEEP.has(e));
}

function filesUnder(dir: string, ext: RegExp): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...filesUnder(p, ext));
    else if (ext.test(name)) out.push(p);
  }
  return out;
}

describe('no emoji in the UI', () => {
  it('the source holds none: not the UI, not the text, not the content, not the core', () => {
    for (const dir of ['app', 'content', 'core']) {
      for (const f of filesUnder(join(ROOT, dir), /\.(ts|tsx)$/)) {
        expect(emojiIn(readFileSync(f, 'utf8')), f.slice(ROOT.length + 1)).toEqual([]);
      }
    }
  });

  it('finds an emoji, a keycap and nothing in a typographic star', () => {
    expect(emojiIn('Release 🚀 now')).toEqual(['🚀']);
    expect(emojiIn('2️⃣ Sequel')).toHaveLength(1);
    expect(emojiIn('★★★☆☆ · ◆ 3 · ✕')).toEqual([]);
  });

  it('gives every Help chapter a pixel icon, not an emoji', () => {
    for (const ch of HANDBOOK) expect(emojiIn(ch.icon), ch.id).toEqual([]);
  });

  it('the view-models hand the UI none, from the Basement to Autonomy', () => {
    const states: Game[] = [];
    const every = 24 * 40;
    runProfile(3, { days: 320, runs: 1, rebirthAt: Number.MAX_SAFE_INTEGER, watch: { tick: (g) => void (g.world.tick % every === 0 && states.push(snapshot(g))) } });
    expect(states.length).toBeGreaterThan(6);
    expect(new Set(states.map((g) => g.world.era)).size).toBeGreaterThan(3);
    for (const g of states) {
      const ui = { newGameOpen: true, newGame: { genre: 'puzzle', size: 'small', model: 'f2p' } as const, confirm: null };
      const out: unknown[] = [
        topBarVM(g), objectiveVM(g), alertsVM(g), statisticsVM(g), programsVM(g), trayClock(g), dockVM(g),
        studioVM(g, ui), gigsVM(g, null), progressVM(g), improveVM(g), statsVM(g, emptyHistory()), networkVM(g),
        menuVM(g, true, true, null, true), briefingVM(g), wonVM(g), rebirthVM(g, null), runStats(g), treeVM(g, null, 'hometown'),
        ...Object.keys(g.world.entities).map((id) => inspectorVM(g, Number(id), null)),
      ];
      expect(emojiIn(JSON.stringify(out)), `day ${Math.floor(g.world.tick / 24)}, era ${g.world.era}`).toEqual([]);
    }
  }, 180_000);
});
