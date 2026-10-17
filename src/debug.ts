// Dev-only debug panel (spec §12). main.ts imports this lazily under import.meta.env.DEV,
// so production builds never include it.
import { BALANCE } from './balance';
import { debugAddCash, debugUnlockAll } from './actions';
import type { Game } from './game';
import { byId, setHTML } from './render/ui';

export interface DebugPanel {
  toggle(): void;
  update(): void;
}

export function createDebugPanel(game: Game): DebugPanel {
  const el = byId('debug');

  game.acts['dbg-cash'] = () => game.dispatch(debugAddCash(game.state));
  game.acts['dbg-skip'] = () => game.runTicks(BALANCE.ui.debugSkipTicks);
  game.acts['dbg-unlock'] = () => game.dispatch(debugUnlockAll(game.state));
  game.acts['dbg-temps'] = () => {
    game.ui.debugTemps = !game.ui.debugTemps;
  };

  return {
    toggle() {
      game.ui.debugOpen = !game.ui.debugOpen;
      el.hidden = !game.ui.debugOpen;
    },
    update() {
      if (!game.ui.debugOpen) return;
      const s = game.state;
      setHTML(
        el,
        `<h3>Debug</h3>
        <button data-act="dbg-cash">+${BALANCE.ui.debugCash.toLocaleString('en-US')} cash</button>
        <button data-act="dbg-skip">Skip ${BALANCE.ui.debugSkipTicks} ticks</button>
        <button data-act="dbg-unlock" class="${s.flags.unlockAll ? 'active' : ''}">Unlock everything</button>
        <button data-act="dbg-temps" class="${game.ui.debugTemps ? 'active' : ''}">Show temperatures</button>
        <div class="muted mono">seed ${s.seed} · tick ${s.tick}</div>`,
      );
    },
  };
}
