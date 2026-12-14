// The rebrand's words (V22, DESIGN §28.7): every moment and Founder's Call has its words, and what the game says
// keeps none of the retired studio's (like the no-emoji guard, on the source the player reads), nor points at the
// retired Windows 98 desktop (V24). The studio's
// achievements keep their old words, marked "(retired)", for profiles that earned them.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CALLS, MOMENTS } from '../../core/systems/story';
import { CALL_TEXT, MOMENT_TEXT } from '../../app/text/story';

const ROOT = join(__dirname, '..', '..');

/**
 * The studio's words, retired with it (V22). Fans stay: they are box fans. M109 (V23): a game's audience went with them;
 * the Network program still spoke of it, since a site widened every game's audience before V22.
 */
const STUDIO = [/\bstudios?\b/i, /\bDLC\b/, /\bhype\b/i, /\bgenres?\b/i, /\bsequels?\b/i, /\brivals?\b/i, /game awards/i, /\bmarketing\b/i, /\bpublishers?\b/i, /\bcrunch\b/i, /\blive games?\b/i, /\baudiences?\b/i, /\bevery game\b/i, /\ba game far\b/i];

/**
 * The Windows 98 desktop's words, retired with it (V24, M117): Help and the tutorial pointed at a taskbar, a Start
 * menu, a tray, the Statistics and HQ windows and the Dashboard, none of which the console has.
 */
const DESKTOP = [/\bstart menu\b/i, /\btaskbar\b/i, /\bthe tray\b/i, /\bin Statistics\b/, /\bthe Dashboard\b/, /\bHQ window\b/i, /\bcaption buttons?\b/i, /\bover the desktop\b/i];

function filesUnder(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...filesUnder(p));
    else if (/\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}

/** The source without its comments: what the player can read. A `//` inside a string goes too, which only hides words. */
function words(src: string): string[] {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((line) => line.replace(/(^|[^:])\/\/.*$/, '$1'));
}

describe('the rebrand\'s words', () => {
  it('gives every moment and Founder\'s Call its words', () => {
    for (const m of MOMENTS) expect(MOMENT_TEXT[m.id], m.id).toBeDefined();
    for (const c of CALLS) expect(CALL_TEXT[c.id], c.id).toBeDefined();
  });

  it('keeps no studio words in what the game says, but the retired achievements\' own', () => {
    const found: string[] = [];
    for (const dir of ['app/text', 'app/vm', 'app/ui']) {
      for (const file of filesUnder(join(ROOT, dir))) {
        words(readFileSync(file, 'utf8')).forEach((line, i) => {
          if (line.includes('(retired)')) return;
          for (const re of STUDIO) if (re.test(line)) found.push(`${file.slice(ROOT.length + 1)}:${i + 1} ${re.source}: ${line.trim()}`);
        });
      }
    }
    expect(found).toEqual([]);
  });

  it('points at nothing the console retired (V24)', () => {
    const found: string[] = [];
    for (const dir of ['app/text', 'app/vm', 'app/ui']) {
      for (const file of filesUnder(join(ROOT, dir))) {
        words(readFileSync(file, 'utf8')).forEach((line, i) => {
          for (const re of DESKTOP) if (re.test(line)) found.push(`${file.slice(ROOT.length + 1)}:${i + 1} ${re.source}: ${line.trim()}`);
        });
      }
    }
    expect(found).toEqual([]);
  });
});
