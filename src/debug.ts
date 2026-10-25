// Dev-only debug panel (spec §12). main.ts imports this lazily under import.meta.env.DEV,
// so production builds never include it.
import { BALANCE } from './balance';
import { debugAddCash, debugAddPoints, debugDdos, debugMaxUpgrades, debugSellCompany, debugTierUp, debugTriggerEvent, debugUnlockAll, fillRack, placeEntity, releaseProject, setClusterTask, startGame, type ActionResult } from './actions';
import { createInitialState, type GameState } from './state';
import { EVENT_KINDS, EVENT_LABEL } from './sim/events';
import type { EventKind } from './state';
import type { Game } from './game';
import { byId, setHTML } from './render/ui';
import { frameStats } from './render/canvas';

/**
 * DEV only: builds a state for checking the UI in the browser (window.__scenario('live', 2) = one
 * live game, moved two eras on). Goes through the real actions, so it stays a legal state.
 */
export function scenario(game: Game, name: string, eras = 0): string {
  let s: GameState = createInitialState(7);
  s.flags.tutorialStep = null;
  s.cash = 60_000;
  const apply = (r: ActionResult) => {
    if (r.ok) s = r.state;
    return r.ok;
  };
  for (let i = 0; i < eras; i++) apply(debugTierUp(s));
  if (name !== 'empty') {
    apply(placeEntity(s, 'rack', 2, 1));
    apply(placeEntity(s, 'rack', 4, 1));
    apply(placeEntity(s, 'fanWall', 3, 1));
    apply(placeEntity(s, 'pdu', 8, 4));
    for (const r of s.entities.filter((e) => e.kind === 'rack')) apply(fillRack(s, r.id, 'basic'));
  }
  game.reset(s);
  game.ui.screen = null;
  game.sessionActive = true;
  if (name === 'live' || name === 'dev') {
    apply(startGame(s, { genre: 'puzzle', size: 'small', model: 'f2p' }));
    const rack = s.entities.find((e) => e.kind === 'rack');
    const p = s.studio.projects[0];
    if (rack && p) apply(setClusterTask(s, rack.id, { kind: 'dev', id: p.id }));
    game.state = s;
    game.runTicks(name === 'live' ? 60 : 10);
    const ready = game.state.studio.projects[0];
    if (name === 'live' && ready) game.dispatch(releaseProject(game.state, ready.id));
    game.runTicks(name === 'live' ? 40 : 0);
  }
  return `${name}: era ${game.state.tier}, tick ${game.state.tick}`;
}

export interface DebugPanel {
  toggle(): void;
  update(): void;
}

export function createDebugPanel(game: Game): DebugPanel {
  const el = byId('debug');
  (window as unknown as { __scenario: (name: string, eras?: number) => string }).__scenario = (name, eras) => scenario(game, name, eras);

  game.acts['dbg-cash'] = () => game.dispatch(debugAddCash(game.state));
  game.acts['dbg-skip'] = () => game.runTicks(BALANCE.ui.debugSkipTicks);
  game.acts['dbg-unlock'] = () => game.dispatch(debugUnlockAll(game.state));
  game.acts['dbg-tier'] = () => game.dispatch(debugTierUp(game.state));
  game.acts['dbg-upgrades'] = () => game.dispatch(debugMaxUpgrades(game.state));
  game.acts['dbg-points'] = () => game.dispatch(debugAddPoints(game.state));
  game.acts['dbg-sell'] = () => game.dispatch(debugSellCompany(game.state));
  game.acts['dbg-event'] = (data) => game.dispatch(debugTriggerEvent(game.state, data.kind as EventKind));
  game.acts['dbg-ddos'] = () => game.dispatch(debugDdos(game.state));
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
        <button data-act="dbg-tier">Tier +1 (now T${s.tier})</button>
        <button data-act="dbg-upgrades">Max upgrades</button>
        <button data-act="dbg-points">+${BALANCE.ui.debugPoints} ◆</button>
        <button data-act="dbg-sell">Sell company now</button>
        <button data-act="dbg-unlock" class="${s.flags.unlockAll ? 'active' : ''}">Unlock all</button>
        <button data-act="dbg-temps" class="${game.ui.debugTemps ? 'active' : ''}">Show temperatures</button>
        ${EVENT_KINDS.map((k) => `<button data-act="dbg-event" data-kind="${k}">Trigger ${EVENT_LABEL[k]}</button>`).join('')}
        <button data-act="dbg-ddos">Trigger DDoS</button>
        <div class="muted mono">next event at tick ${s.events.nextAt} · DDoS at ${s.ddos.nextAt || 'n/a'}</div>
        <div class="muted mono">seed ${s.seed} · tick ${s.tick}</div>
        <div class="muted mono">${Math.round(frameStats().fps)} fps · ${frameStats().particles} particles</div>`,
      );
    },
  };
}
