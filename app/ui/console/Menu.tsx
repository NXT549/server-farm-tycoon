// The menu (DESIGN §30.2): what the Start menu held, minus the programs, which the nav rail has. It drops from the
// top bar's menu button (on a phone, from More): new company, save, load, help, the tutorial again, settings, exit.
import type { KeyContext } from '../../input/keys';
import { ERA_ICON } from '../../icons/maps';
import { NEW_GAME_KEY } from '../../vm/screens';
import { arm, showScreen } from '../shell';
import { Icon } from '../kit';
import { check } from '../../../core/index';
import { reasonText } from '../../text/en';

/** The menu's items, shared by the desktop's drop-down and the phone's More sheet. */
export function MenuItems({ c, onDone }: { c: KeyContext; onDone: () => void }) {
  c.store.rev.value; // follow the game: a component that reads a signal is skipped when its parent re-renders
  const v = c.view;
  const run = (f: () => void) => (): void => {
    onDone();
    f();
  };
  const replay = check(c.store.game, { t: 'tutorial.restart' });
  return (
    <ul class="menu-list" role="menu">
      <li><button role="menuitem" title="Start a new company (this one is abandoned; skills and ◆ are kept)" onClick={run(() => { showScreen(v, 'menu'); arm(v, NEW_GAME_KEY); })}><Icon id={ERA_ICON[1]} /> New company…</button></li>
      <li><button role="menuitem" title="Save now, into a copy of your own" onClick={run(() => void c.saves?.saveNow())}><Icon id="floppy" /> Save</button></li>
      <li><button role="menuitem" title="Your saves: load, export, import" onClick={run(() => { showScreen(v, 'slots'); void c.saves?.refresh(); })}><Icon id="folder" /> Load…</button></li>
      <li class="sep" role="separator" />
      <li><button role="menuitem" title="The Handbook (B, F1)" onClick={run(() => c.actions.openHandbook())}><Icon id="help" /> Help</button></li>
      <li><button role="menuitem" title={replay ? reasonText(replay, 'tutorial.restart') : 'The first-run tutorial again, from the start (steps you have done are passed over)'} class={replay ? 'disabled' : ''} onClick={run(() => void c.store.dispatch({ t: 'tutorial.restart' }))}><Icon id="info" /> Replay tutorial</button></li>
      <li><button role="menuitem" title="Display and sound" onClick={run(() => showScreen(v, 'settings'))}><Icon id="gear" /> Settings…</button></li>
      <li class="sep" role="separator" />
      <li><button role="menuitem" title="Save, then back to the main menu" onClick={run(() => (c.saves ? void c.saves.openMenu() : showScreen(v, 'menu')))}><Icon id="exit" /> Exit to menu</button></li>
    </ul>
  );
}

/** The desktop's drop-down, under the top bar's menu button; a click outside closes it. */
export function Menu({ c }: { c: KeyContext }) {
  const close = (): void => void (c.view.menuOpen.value = false);
  return (
    <>
      <div class="menu-scrim" onClick={close} />
      <div class="menu-pop">
        <MenuItems c={c} onDone={close} />
      </div>
    </>
  );
}
