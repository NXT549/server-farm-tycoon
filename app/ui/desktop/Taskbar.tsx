// The taskbar (DESIGN §27.2): the Start button and its menu, one button per program, and the tray with the speed
// buttons, the speaker and the in-game clock. Clicking the program on screen minimises it, as Windows 98 did.
import { useState } from 'preact/hooks';
import type { KeyContext } from '../../input/keys';
import type { IconId } from '../../icons/index';
import type { ProgramId } from '../../view/state';
import { ERA_ICON } from '../../icons/maps';
import { NEW_GAME_KEY } from '../../vm/screens';
import { alertsVM } from '../../vm/hud';
import { programsVM, shownProgram, trayClock } from '../../vm/tabs';
import { arm, setProgram, setSpeed, showScreen } from '../shell';
import { Icon } from '../win/kit';
import { check, effectiveEra } from '../../../core/index';
import { reasonText } from '../../text/en';

const SPEEDS: readonly { speed: 0 | 1 | 2 | 4; icon: IconId; title: string }[] = [
  { speed: 0, icon: 'pause', title: 'Pause (Space)' },
  { speed: 1, icon: 'play', title: 'Normal speed (1)' },
  { speed: 2, icon: 'fast', title: 'Double speed (2)' },
  { speed: 4, icon: 'faster', title: 'Quadruple speed (3)' },
];

function StartMenu({ c }: { c: KeyContext }) {
  c.store.rev.value; // follow the game: a component that reads a signal is skipped when its parent re-renders
  const v = c.view;
  const [sub, setSub] = useState(false);
  const programs = programsVM(c.store.game);
  const close = (): void => void (v.startOpen.value = false);
  const run = (f: () => void) => (): void => {
    close();
    f();
  };
  const era = effectiveEra(c.store.game.world);
  const replay = check(c.store.game, { t: 'tutorial.restart' });
  return (
    <>
      <div class="menu-scrim" onClick={close} />
      <div class="startmenu" role="menu">
        <div class="banner" title={`Era ${era}`}><span>Server Farm <small>Tycoon</small></span></div>
        <ul>
          <li onMouseEnter={() => setSub(true)} onMouseLeave={() => setSub(false)}>
            <button class={sub ? 'hot' : ''} role="menuitem" aria-haspopup="true" onClick={() => setSub(!sub)}>
              <Icon id="folder" big /> Programs <span class="arrow">▸</span>
            </button>
            {sub ? (
              <div class="submenu">
                <ul>
                  {programs.map((p) => (
                    <li key={p.id}><button role="menuitem" onClick={run(() => setProgram(v, p.id))}><Icon id={p.icon} /> {p.label}</button></li>
                  ))}
                </ul>
              </div>
            ) : null}
          </li>
          <li class="sep" />
          <li><button role="menuitem" title="Start a new company (this one is abandoned; skills and ◆ are kept)" onClick={run(() => { showScreen(v, 'menu'); arm(v, NEW_GAME_KEY); })}><Icon id={ERA_ICON[1]} big /> New company…</button></li>
          <li><button role="menuitem" title="Save now, into a copy of your own" onClick={run(() => void c.saves?.saveNow())}><Icon id="floppy" big /> Save</button></li>
          <li><button role="menuitem" title="Your saves: load, export, import" onClick={run(() => { showScreen(v, 'slots'); void c.saves?.refresh(); })}><Icon id="folder" big /> Load…</button></li>
          <li><button role="menuitem" title="The Handbook (B, F1)" onClick={run(() => c.actions.openHandbook())}><Icon id="help" big /> Help</button></li>
          <li><button role="menuitem" title={replay ? reasonText(replay, 'tutorial.restart') : 'The first-run tutorial again, from the start (steps you have done are passed over)'} class={replay ? 'disabled' : ''} onClick={run(() => void c.store.dispatch({ t: 'tutorial.restart' }))}><Icon id="info" big /> Replay tutorial</button></li>
          <li><button role="menuitem" title="Display and sound" onClick={run(() => showScreen(v, 'settings'))}><Icon id="gear" big /> Settings…</button></li>
          <li class="sep" />
          <li><button role="menuitem" title="Save, then back to the main menu" onClick={run(() => (c.saves ? void c.saves.openMenu() : showScreen(v, 'menu')))}><Icon id="exit" big /> Exit to menu</button></li>
        </ul>
      </div>
    </>
  );
}

/** The rail's labels, short enough to sit under an icon (the phone layout, M103). */
const SHORT: Record<ProgramId, string> = { dashboard: 'Home', room: 'Room', clients: 'Clients', automation: 'Scripts', research: 'Lab', tuneup: 'Tune-up', network: 'Network', upgrades: 'Upgrades', bank: 'Bank', reports: 'Reports' };
/** The speeds the rail's one speed button cycles through. */
const CYCLE: readonly (1 | 2 | 4)[] = [1, 2, 4];

/** The phone's pinned controls: pause or play, the speed (tap to go faster), and sound. */
function RailTray({ c }: { c: KeyContext }) {
  c.store.rev.value; // follow the game: a component that reads a signal is skipped when its parent re-renders
  const v = c.view;
  const speed = c.store.game.world.speed;
  const paused = speed === 0;
  const now = paused ? v.lastSpeed.value : speed;
  const next = CYCLE[(CYCLE.indexOf(now) + 1) % CYCLE.length] ?? 1;
  const muted = v.muted.value;
  return (
    <div class="tray rail-tray" data-tut="speeds">
      <button class={paused ? 'active' : ''} title="Pause or play (Space)" aria-label={paused ? 'Play' : 'Pause'} onClick={() => setSpeed(c, paused ? v.lastSpeed.value : 0)}>
        <Icon id={paused ? 'play' : 'pause'} />
      </button>
      <button class="speedcycle" title={`Speed ${now}×: tap for ${next}×`} aria-label={`Speed ${now} times, tap for ${next} times`} onClick={() => setSpeed(c, next)}>
        {now}×
      </button>
      <button title={`Sound ${muted ? 'off' : 'on'} (M)`} aria-label={`Sound ${muted ? 'off' : 'on'}`} onClick={() => c.actions.toggleMute()}>
        <Icon id={muted ? 'speakerOff' : 'speaker'} />
      </button>
    </div>
  );
}

export function Taskbar({ c }: { c: KeyContext }) {
  c.store.rev.value;
  const g = c.store.game;
  const v = c.view;
  const programs = programsVM(g);
  const shown = shownProgram(g, v.program.value);
  const layout = v.layout.value;
  const clock = trayClock(g);
  const muted = v.muted.value;
  const press = (id: (typeof programs)[number]['id']): void => {
    if (!v.compact.value && id === shown && !layout.mainMin) v.layout.value = { ...layout, mainMin: true, max: layout.max === 'main' ? null : layout.max };
    else setProgram(v, id);
  };
  return (
    <footer class="taskbar">
      <button class={`start ${v.startOpen.value ? 'open' : ''} ${v.glow.value ? 'flash' : ''}`} title="Start: new company, save, load, help, settings" aria-haspopup="menu" onClick={() => (v.startOpen.value = !v.startOpen.value)}>
        <Icon id="tower" /> <span class="label">Start</span>
      </button>
      <span class="task-sep" />
      <div class="tasks">
        {v.compact.value ? (
          <>
            <button class={v.pane.value === 'stats' ? 'active' : ''} title="Statistics: money, machines, what needs you" onClick={() => { v.pane.value = 'stats'; v.startOpen.value = false; }}>
              <Icon id="chart" />
              <span class="label">Stats</span>
              {alertsVM(g).length ? <span class="badge bad" /> : null}
            </button>
            <button class={v.pane.value === 'log' ? 'active' : ''} title="Log: what happened and what people say" onClick={() => { v.pane.value = 'log'; v.startOpen.value = false; }}>
              <Icon id="console" />
              <span class="label">Log</span>
            </button>
          </>
        ) : null}
        {programs.map((p) => (
          <button key={p.id} data-tut={`program-${p.id}`} class={p.id === shown && (v.compact.value ? v.pane.value === 'main' : !layout.mainMin) ? 'active' : ''} title={p.title} onClick={() => press(p.id)}>
            <Icon id={p.icon} />
            <span class="label">{v.compact.value ? (SHORT[p.id] ?? p.label) : p.label}</span>
            {p.badge ? <span class={`badge ${p.badge === 'bad' ? 'bad' : ''}`} /> : null}
          </button>
        ))}
      </div>
      {v.compact.value ? <RailTray c={c} /> : null}
      <div class="tray" style={v.compact.value ? { display: 'none' } : undefined}>
        <span data-tut="speeds" style={{ display: 'inline-flex' }}>
          {SPEEDS.map((s) => (
            <button key={s.speed} class={g.world.speed === s.speed ? 'active' : ''} title={s.title} aria-label={s.title} onClick={() => setSpeed(c, s.speed)}>
              <Icon id={s.icon} />
            </button>
          ))}
        </span>
        <span class="tray-sep" />
        <button title={`Sound ${muted ? 'off' : 'on'} (M)`} aria-label={`Sound ${muted ? 'off' : 'on'}`} onClick={() => c.actions.toggleMute()}>
          <Icon id={muted ? 'speakerOff' : 'speaker'} />
        </button>
        <span class="clock" title={clock.title}>{clock.text}</span>
      </div>
      {v.startOpen.value ? <StartMenu c={c} /> : null}
    </footer>
  );
}
