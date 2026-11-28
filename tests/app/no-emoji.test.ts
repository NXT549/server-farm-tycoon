// No emoji anywhere in the UI (DESIGN §27.3, decision RB-L8). Three guards:
//   1. the UI's own source (app/ui, app/vm) holds no emoji: labels carry an `icon: IconId` instead;
//   2. every emoji the pinned text still holds (app/text, content/: the parity tests keep it word for word until
//      M93) has a pixel icon in the bridge, so the UI can draw it as one;
//   3. what the view-models hand the UI, across a whole bot game from the Basement to Autonomy, holds no emoji.
// ★ ☆ stay as typographic rating stars (RB-L8); ◆ is not pictographic.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { snapshot, type Game } from '../../core/index';
import { EMOJI_ICON, emojiIn, isKeycap, plainText, richParts } from '../../app/icons/emoji';
import { ICON_IDS } from '../../app/icons/index';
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
import { runProfile } from '../../tools/bot/play';

const ROOT = join(__dirname, '..', '..');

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
  it('the UI source holds none (labels carry pixel icons)', () => {
    for (const dir of ['app/ui', 'app/vm']) {
      for (const f of filesUnder(join(ROOT, dir), /\.(ts|tsx)$/)) {
        expect(emojiIn(readFileSync(f, 'utf8')), f.slice(ROOT.length + 1)).toEqual([]);
      }
    }
  });

  it('every emoji in the pinned text has a pixel icon to be drawn as', () => {
    const missing = new Set<string>();
    for (const dir of ['app/text', 'content']) {
      for (const f of filesUnder(join(ROOT, dir), /\.ts$/)) for (const e of emojiIn(readFileSync(f, 'utf8'))) if (!EMOJI_ICON[e] && !isKeycap(e)) missing.add(e);
    }
    expect([...missing]).toEqual([]);
    for (const id of Object.values(EMOJI_ICON)) expect(ICON_IDS).toContain(id);
  });

  it('draws a keycap as its digit, and drops emoji from tooltips', () => {
    expect(richParts('2️⃣ Sequel')).toEqual([{ k: 'text', text: '2 Sequel' }]);
    expect(plainText('🚀 Release, 2️⃣ times')).toBe('Release, 2 times');
    expect(richParts('Built 🏆 today')).toEqual([{ k: 'text', text: 'Built ' }, { k: 'icon', id: 'trophy' }, { k: 'text', text: ' today' }]);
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
