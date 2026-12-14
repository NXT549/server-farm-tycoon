// The phone (DESIGN §30.2, decision LK1; RB-L24's touch rules stay): a compact top bar with cash, income, the speed
// and the context sheet's button; the program in between; bottom tabs (Room, Clients, Automation, Upgrades, More);
// sheets that slide up for the context rail and for More. A toast says what needs seeing for a few seconds.
import type { ComponentChildren } from 'preact';
import type { KeyContext } from '../../input/keys';
import { alertsVM } from '../../vm/hud';
import { consoleTopVM } from '../../vm/console';
import { navOf, navVM, shownProgram, type NavId } from '../../vm/tabs';
import type { Sheet as SheetId } from '../../view/state';
import { setProgram, setSpeed } from '../shell';
import { Icon } from '../kit';
import { Alerts, NextGoal } from './ContextRail';
import { Log } from './Log';
import { MenuItems } from './Menu';

/** The bottom tabs; More holds the rest. */
const TABS: readonly NavId[] = ['room', 'clients', 'automation', 'upgrades'];
/** The speeds the speed button cycles through. */
const CYCLE: readonly (1 | 2 | 4)[] = [1, 2, 4];

/** Pause or play, and the speed (tap to go faster). */
function RailTray({ c }: { c: KeyContext }) {
  c.store.rev.value; // follow the game: a component that reads a signal is skipped when its parent re-renders
  const v = c.view;
  const speed = c.store.game.world.speed;
  const paused = speed === 0;
  const now = paused ? v.lastSpeed.value : speed;
  const next = CYCLE[(CYCLE.indexOf(now) + 1) % CYCLE.length] ?? 1;
  return (
    <div class="rail-tray" data-tut="speeds">
      <button class={`icon ${paused ? 'active' : ''}`} title="Pause or play (Space)" aria-label={paused ? 'Play' : 'Pause'} onClick={() => setSpeed(c, paused ? v.lastSpeed.value : 0)}>
        <Icon id={paused ? 'play' : 'pause'} />
      </button>
      <button class="speedcycle" title={`Speed ${now}×: tap for ${next}×`} aria-label={`Speed ${now} times, tap for ${next} times`} onClick={() => setSpeed(c, next)}>
        {now}×
      </button>
    </div>
  );
}

/** The phone's top bar: cash and income, the era, the speed, and the button that opens the context sheet. */
export function PhoneTop({ c }: { c: KeyContext }) {
  c.store.rev.value;
  const g = c.store.game;
  const t = consoleTopVM(g);
  const alerts = alertsVM(g).length;
  const v = c.view;
  const open = (s: SheetId): void => void (v.sheet.value = v.sheet.value === s ? null : s);
  return (
    <header class="phone-top">
      <button class="phone-bar" title="What needs you: the next goal, alerts and the Log" aria-label="Open the goal, alerts and the Log" onClick={() => open('rail')}>
        <span class={`cash ${t.cash.negative ? 'neg' : ''}`}>{t.cash.text}</span>
        <span class={`income ${t.cash.incomePositive ? 'pos' : 'neg'}`}>{t.cash.income}</span>
        <span class="grow era">{t.era.name}</span>
        {alerts ? <span class="alerts">{alerts}</span> : null}
      </button>
      <RailTray c={c} />
    </header>
  );
}

/** The bottom tabs. */
export function BottomTabs({ c }: { c: KeyContext }) {
  c.store.rev.value;
  const g = c.store.game;
  const v = c.view;
  const nav = navVM(g);
  const here = navOf(shownProgram(g, v.program.value));
  const inMore = !TABS.includes(here);
  return (
    <nav class="bottom-tabs" aria-label="Programs">
      {TABS.map((id) => {
        const n = nav.find((x) => x.id === id);
        if (!n) return null;
        return (
          <button key={id} data-tut={`program-${id}`} class={`tab ${id === here && v.sheet.value === null ? 'active' : ''}`} title={n.title} onClick={() => setProgram(v, n.home)}>
            <Icon id={n.icon} />
            <span class="nav-label">{n.label}</span>
            {n.badge ? <span class={`nav-dot ${n.badge === 'bad' ? 'bad' : ''}`} /> : null}
          </button>
        );
      })}
      <button class={`tab ${v.sheet.value === 'more' || (inMore && v.sheet.value === null) ? 'active' : ''}`} title="Research, Network, Company, Help, Settings" onClick={() => (v.sheet.value = v.sheet.value === 'more' ? null : 'more')}>
        <Icon id="folder" />
        <span class="nav-label">More</span>
        {nav.some((n) => !TABS.includes(n.id) && n.badge) ? <span class="nav-dot" /> : null}
      </button>
    </nav>
  );
}

function Sheet({ c, title, children }: { c: KeyContext; title: string; children: ComponentChildren }) {
  const close = (): void => void (c.view.sheet.value = null);
  return (
    <>
      <div class="sheet-scrim" onClick={close} />
      <section class="sheet" role="dialog" aria-label={title}>
        <header class="sheet-head">
          <span class="sheet-grip" />
          <h2>{title}</h2>
          <button class="icon ghost" title="Close" aria-label="Close" onClick={close}><Icon id="cross" /></button>
        </header>
        <div class="sheet-body">{children}</div>
      </section>
    </>
  );
}

/** The open sheet: the context rail, or More. */
export function Sheets({ c }: { c: KeyContext }) {
  c.store.rev.value;
  const v = c.view;
  const s = v.sheet.value;
  if (s === 'rail') {
    return (
      <Sheet c={c} title="What needs you">
        <NextGoal c={c} />
        <Alerts c={c} />
        <Log c={c} />
      </Sheet>
    );
  }
  if (s === 'more') {
    const more = navVM(c.store.game).filter((n) => !TABS.includes(n.id));
    return (
      <Sheet c={c} title="More">
        <div class="more-grid">
          {more.map((n) => (
            <button key={n.id} data-tut={`program-${n.id}`} class="more-item" title={n.title} onClick={() => setProgram(v, n.home)}>
              <Icon id={n.icon} big />
              <span>{n.label}</span>
              {n.badge ? <span class={`nav-dot ${n.badge === 'bad' ? 'bad' : ''}`} /> : null}
            </button>
          ))}
          <button class="more-item" title={`Sound ${v.muted.value ? 'off' : 'on'}`} aria-label={`Sound ${v.muted.value ? 'off' : 'on'}`} onClick={() => c.actions.toggleMute()}>
            <Icon id={v.muted.value ? 'speakerOff' : 'speaker'} big />
            <span>{v.muted.value ? 'Sound off' : 'Sound on'}</span>
          </button>
        </div>
        <MenuItems c={c} onDone={() => (v.sheet.value = null)} />
      </Sheet>
    );
  }
  return null;
}

/** A message for the phone for a few seconds (a refusal, bad news); a tap puts it away. */
export function Toast({ c }: { c: KeyContext }) {
  const t = c.view.toast.value;
  if (!t) return null;
  return (
    <div class="toast-wrap" role="status" aria-live="polite">
      <button class={`toast ${t.level}`} onClick={() => (c.view.toast.value = null)}>
        {t.text}
      </button>
    </div>
  );
}
