// The touch wording (M103): the tutorial's own sentences, rewritten for a phone.
import { describe, expect, it } from 'vitest';
import { touchWords } from '../../app/text/touch';
import { TUTORIAL_TEXT } from '../../app/text/tutorial';
import { TUTORIAL_STEPS } from '../../content/index';

const FACTS = { mmo: 'Starwake', cash: '$3,500', shelfPrice: '$150', towerCompute: 5 } as unknown as Parameters<(typeof TUTORIAL_TEXT)[keyof typeof TUTORIAL_TEXT]>[0];

describe('touchWords', () => {
  it('turns clicks into taps and drops key hints', () => {
    expect(touchWords('Click **Shelf** in the toolbar, or press `Q`.')).toBe('Tap **Shelf** in the toolbar.');
    expect(touchWords('Place it. Right-click or `Esc` puts the tool away.')).toBe('Place it. Cancel in the toolbar puts the tool away.');
    expect(touchWords('The game starts paused. Press `Space`, or the play button down here. One hour is a second.')).toBe('The game starts paused. Tap the play button in the rail. One hour is a second.');
  });

  it('leaves no click or key in any tutorial step', () => {
    for (const id of TUTORIAL_STEPS) {
      const text = touchWords(TUTORIAL_TEXT[id](FACTS).body);
      expect(text, id).not.toMatch(/\bclick|`Esc`|`Space`|press `/i);
    }
  });
});
