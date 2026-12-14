// The console (DESIGN §30.2, decision LK1): the top bar across, the nav rail down the left, the open program in the
// main view, the context rail down the right. On a phone: a compact top bar, the program, bottom tabs and sheets.
// It replaces V21's desktop and taskbar. The keyboard is attached here, to the window, so every program takes the keys.
import { useEffect } from 'preact/hooks';
import { attachKeys } from '../../input/dom';
import type { KeyContext } from '../../input/keys';
import { gigsVM } from '../../vm/gigs';
import { networkVM } from '../../vm/network';
import { COMPANY_TABS, gigsName, navOf, programsVM, shownProgram } from '../../vm/tabs';
import type { ProgramId } from '../../view/state';
import { Automation } from '../programs/Automation';
import { Clients } from '../programs/Clients';
import { Bank, Dashboard, Upgrades } from '../programs/Company';
import { Research } from '../programs/Research';
import { TuneUp } from '../programs/TuneUp';
import { Network } from '../programs/Network';
import { Reports } from '../programs/Reports';
import { RoomSide } from '../programs/RoomSide';
import { ServerRoom } from '../programs/ServerRoom';
import { setProgram } from '../shell';
import { held, setFrameContext } from '../Stage';
import { Icon } from '../kit';
import { ContextRail } from './ContextRail';
import { NavRail } from './NavRail';
import { BottomTabs, PhoneTop, Sheets, Toast } from './Phone';
import { TopBar } from './TopBar';

function Program({ c, id }: { c: KeyContext; id: ProgramId }) {
  c.store.rev.value; // follow the game: a component that reads a signal is skipped when its parent re-renders
  const g = c.store.game;
  switch (id) {
    case 'room':
      return <ServerRoom c={c} />;
    case 'dashboard':
      return <Dashboard c={c} />;
    case 'clients':
      return <Clients c={c} vm={gigsVM(g, c.view.confirm.value)} />;
    case 'automation':
      return <Automation c={c} />;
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

/** The open program in its page: a head with its name (Company's with its tabs; Tune-up's with the way back). */
function MainView({ c }: { c: KeyContext }) {
  c.store.rev.value;
  const g = c.store.game;
  const v = c.view;
  const id = shownProgram(g, v.program.value);
  const p = programsVM(g).find((x) => x.id === id);
  const company = navOf(id) === 'company';
  const title = company ? 'Company' : id === 'clients' ? gigsName(g) : (p?.label ?? 'Server Room');
  const isRoom = id === 'room';
  return (
    <section class={`page ${isRoom ? 'room-page' : ''} page-${id}`} aria-label={title}>
      <header class="page-head">
        <span class="page-icon"><Icon id={company ? 'dashboard' : (p?.icon ?? 'room')} /></span>
        <h1>{title}</h1>
        {company ? (
          <div class="page-tabs" role="tablist">
            {COMPANY_TABS.map((t) => (
              <button key={t.id} role="tab" aria-selected={t.id === id} class={t.id === id ? 'active' : ''} onClick={() => setProgram(v, t.id)}>
                {t.label}
              </button>
            ))}
          </div>
        ) : null}
        {id === 'tuneup' ? (
          <button class="small ghost page-back" title="Back to the Server Room" onClick={() => setProgram(v, 'room')}>
            <Icon id="room" /> Server Room
          </button>
        ) : null}
      </header>
      <div class={`page-body ${isRoom ? 'flush' : ''}`}>
        <Program c={c} id={id} />
      </div>
      {isRoom && v.compact.value ? <RoomSide c={c} /> : null}
    </section>
  );
}

/** A story moment in its own small card over the main view for a while; it never pauses the game. */
function MomentPop({ c }: { c: KeyContext }) {
  const m = c.view.moment.value;
  if (!m) return null;
  return (
    <div class="moment-pop" role="status">
      <div class="moment-card">
        <span class="moment-icon"><Icon id="info" big /></span>
        <div class="grow">
          <b>{m.line.title ?? 'A moment'}</b>
          <div class="voice">{m.line.text}</div>
        </div>
        <button class="icon ghost" title="Close" aria-label="Close" onClick={() => (c.view.moment.value = null)}>
          <Icon id="cross" />
        </button>
      </div>
    </div>
  );
}

export function Console({ c }: { c: KeyContext }) {
  // The keyboard belongs to the whole console, and the loop pans the camera by the held keys.
  useEffect(() => {
    setFrameContext(c);
    const detach = attachKeys(window, c, held);
    return () => {
      detach();
      setFrameContext(null);
    };
  }, [c]);
  if (c.view.compact.value) {
    return (
      <div class="console compact">
        <PhoneTop c={c} />
        <main class="main">
          <MainView c={c} />
          <MomentPop c={c} />
        </main>
        <BottomTabs c={c} />
        <Sheets c={c} />
        <Toast c={c} />
      </div>
    );
  }
  return (
    <div class="console">
      <TopBar c={c} />
      <NavRail c={c} />
      <main class="main">
        <MainView c={c} />
        <MomentPop c={c} />
      </main>
      <ContextRail c={c} />
    </div>
  );
}
