// The desktop (DESIGN §27.2, decision RB-L7): the main window shows the program the taskbar picked; Statistics and
// the HQ window stay down the right. Caption buttons minimise to the taskbar and maximise across the desktop. The
// keyboard is attached here, to the window, so every program takes the keys.
import { useEffect } from 'preact/hooks';
import { attachKeys } from '../../input/dom';
import type { KeyContext } from '../../input/keys';
import type { IconId } from '../../icons/index';
import { gigsVM } from '../../vm/gigs';
import { alertsVM, topBarVM } from '../../vm/hud';
import { networkVM } from '../../vm/network';
import { studioVM } from '../../vm/studio';
import { gigsName, programsVM, shownProgram } from '../../vm/tabs';
import type { Layout, ProgramId } from '../../view/state';
import { Clients } from '../programs/Clients';
import { Bank, Dashboard, Upgrades } from '../programs/Company';
import { Research } from '../programs/Research';
import { TuneUp } from '../programs/TuneUp';
import { Network } from '../programs/Network';
import { Reports } from '../programs/Reports';
import { ServerRoom, ServerRoomStatus } from '../programs/ServerRoom';
import { Studio } from '../programs/Studio';
import { setProgram } from '../shell';
import { held, setFrameContext } from '../Stage';
import { Icon, Window } from '../win/kit';
import { HqWindow } from './Hq';
import { StatisticsWindow } from './Statistics';

function Program({ c, id }: { c: KeyContext; id: ProgramId }) {
  c.store.rev.value; // follow the game: a component that reads a signal is skipped when its parent re-renders
  const g = c.store.game;
  switch (id) {
    case 'room':
      return <ServerRoom c={c} />;
    case 'dashboard':
      return <Dashboard c={c} />;
    case 'studio':
      return <Studio c={c} vm={studioVM(g, { newGameOpen: c.view.newGameOpen.value, newGame: c.view.newGame.value, confirm: c.view.confirm.value, newGameOn: c.view.newGameOn.value })} />;
    case 'clients':
      return <Clients c={c} vm={gigsVM(g, c.view.confirm.value)} />;
    case 'research':
      return <Research c={c} />;
    case 'tuneup':
      return <TuneUp c={c} />;
    case 'network':
      return <Network c={c} vm={networkVM(g)} />;
    case 'upgrades':
      return <Upgrades c={c} />;
    case 'bank':
      return <Bank c={c} />;
    case 'reports':
      return <Reports c={c} />;
  }
}

function MainWindow({ c, layout, set, compact = false }: { c: KeyContext; layout: Layout; set: (l: Layout) => void; compact?: boolean }) {
  c.store.rev.value;
  const g = c.store.game;
  const id = shownProgram(g, c.view.program.value);
  const p = programsVM(g).find((x) => x.id === id);
  const icon: IconId = p?.icon ?? 'room';
  const title = id === 'clients' ? gigsName(g) : (p?.label ?? 'Server Room');
  const isRoom = id === 'room';
  return (
    <Window
      title={title}
      icon={icon}
      class={isRoom ? 'main room-win' : 'main'}
      flush={isRoom}
      {...(compact ? {} : { onMin: () => set({ ...layout, mainMin: true, max: layout.max === 'main' ? null : layout.max }), onMax: () => set({ ...layout, max: layout.max === 'main' ? null : 'main' }) })}
      maximised={layout.max === 'main'}
      {...(isRoom ? {} : { onClose: () => setProgram(c.view, 'room') })}
      status={isRoom ? <ServerRoomStatus c={c} /> : undefined}
    >
      <Program c={c} id={id} />
    </Window>
  );
}

/** A story moment in its own small window over the main one for a while; it never pauses the game. */
function MomentPop({ c }: { c: KeyContext }) {
  const m = c.view.moment.value;
  if (!m) return null;
  return (
    <div class="moment-pop" role="status">
      <Window title={m.line.title ?? 'A moment'} icon="info" onClose={() => (c.view.moment.value = null)}>
        <Icon id="info" big />
        <div class="voice">{m.line.text}</div>
      </Window>
    </div>
  );
}

/**
 * The phone's status strip (M103): your cash and income, the era, the day, and what needs you, always in view, since
 * Statistics is a screen of its own there. Tapping it opens Statistics.
 */
function PhoneBar({ c }: { c: KeyContext }) {
  c.store.rev.value;
  const g = c.store.game;
  const bar = topBarVM(g);
  const alerts = alertsVM(g).length;
  const open = (): void => void (c.view.pane.value = 'stats');
  return (
    <button class="phone-bar" title="Statistics" aria-label="Statistics: cash, income and what needs you" onClick={open}>
      <span class={`cash ${bar.cash.negative ? 'neg' : ''}`}>{bar.cash.text}</span>
      <span class={`income ${bar.cash.incomePositive ? 'pos' : 'neg'}`}>{bar.cash.income}</span>
      <span class="grow era">{bar.era.name}</span>
      <span class="day">{bar.clock.text}</span>
      {alerts ? <span class="alerts">{alerts}</span> : null}
    </button>
  );
}

/** A message for the phone for a few seconds (a refusal, bad news); a tap puts it away. */
function Toast({ c }: { c: KeyContext }) {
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

export function Desktop({ c }: { c: KeyContext }) {
  // The keyboard belongs to the whole desktop, and the loop pans the camera by the held keys.
  useEffect(() => {
    setFrameContext(c);
    const detach = attachKeys(window, c, held);
    return () => {
      detach();
      setFrameContext(null);
    };
  }, [c]);
  const layout = c.view.layout.value;
  const set = (l: Layout): void => void (c.view.layout.value = l);
  if (c.view.compact.value) {
    // The phone layout (DESIGN §27.2, M103): one window fills the screen; the taskbar picks which.
    const pane = c.view.pane.value;
    return (
      <div class="desk compact">
        <PhoneBar c={c} />
        <div class="desk-main">
          {pane === 'stats' ? <StatisticsWindow c={c} /> : pane === 'log' ? <HqWindow c={c} /> : <div class="main-wrap"><MainWindow c={c} layout={layout} set={set} compact /><MomentPop c={c} /></div>}
        </div>
        <Toast c={c} />
      </div>
    );
  }
  return (
    <div class={`desk ${layout.max === 'main' ? 'max-main' : ''}`}>
      <div class="desk-main">
        <div class="main-wrap">
          {layout.mainMin ? null : <MainWindow c={c} layout={layout} set={set} />}
          <MomentPop c={c} />
        </div>
      </div>
      <div class={`desk-side ${layout.max === 'hq' ? 'hq-max' : ''}`}>
        {layout.statsMin ? null : <StatisticsWindow c={c} onMin={() => set({ ...layout, statsMin: true })} />}
        {layout.hqMin ? null : <HqWindow c={c} onMin={() => set({ ...layout, hqMin: true, max: layout.max === 'hq' ? null : layout.max })} onMax={() => set({ ...layout, max: layout.max === 'hq' ? null : 'hq' })} maximised={layout.max === 'hq'} />}
        {layout.statsMin || layout.hqMin ? (
          <div class="restore-strip">
            {layout.statsMin ? <button class="small" onClick={() => set({ ...layout, statsMin: false })}><Icon id="chart" /> Statistics</button> : null}
            {layout.hqMin ? <button class="small" onClick={() => set({ ...layout, hqMin: false })}><Icon id="console" /> HQ</button> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
