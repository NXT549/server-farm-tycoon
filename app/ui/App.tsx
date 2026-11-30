// The root component (rebuild steps 7.1, 7.4, 8.1; the Windows 98 desktop since V21, DESIGN §27.2): the desktop
// with its windows, the taskbar, whatever dialog is up, and the error dialog. The era sets the desktop's pattern
// (decision RB-L9); the CRT filter is a setting.
import { effectiveEra } from '../../core/index';
import type { KeyContext } from '../input/keys';
import { Desktop } from './desktop/Desktop';
import { Taskbar } from './desktop/Taskbar';
import { ErrorCard } from './screens/ErrorCard';
import { debugWindow } from './devhook';
import { Screens } from './screens/Screens';
import type { TutorialDriver } from './tutorial/driver';
import { Tutorial } from './tutorial/Tutorial';

export interface AppProps {
  c: KeyContext;
  /** Moves the first-run tutorial on (app/ui/tutorial/driver.ts). */
  tutorial: TutorialDriver;
  /** The bug report text for the error card. */
  report: () => string;
  reload: () => void;
}

export function App({ c, tutorial, report, reload }: AppProps) {
  c.store.rev.value;
  const error = c.view.error.value;
  const { crt, reducedMotion } = c.view.settings.value;
  const DebugWindow = debugWindow.value;
  return (
    <div id="app" data-era={effectiveEra(c.store.game.world)} class={`${crt ? 'crt' : ''} ${reducedMotion ? 'still' : ''} ${c.view.compact.value ? 'compact' : ''}`}>
      <Desktop c={c} />
      <Taskbar c={c} />
      <Tutorial c={c} driver={tutorial} />
      {DebugWindow && c.view.debug.value.open ? <DebugWindow c={c} /> : null}
      <Screens c={c} />
      {c.view.screen.value === 'error' && error ? <ErrorCard error={error} report={report} onReload={reload} /> : null}
    </div>
  );
}
