// The root component (rebuild steps 7.1, 7.4, 8.1; the console since V24, DESIGN §30.2): the console with its
// rails and the open program, the tutorial's coach marks, whatever dialog is up, and the error dialog. The era sets
// the accent (decision LK1).
import { effectiveEra } from '../../core/index';
import type { KeyContext } from '../input/keys';
import { Console } from './console/Console';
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
  const { reducedMotion } = c.view.settings.value;
  const DebugWindow = debugWindow.value;
  return (
    <div id="app" data-era={effectiveEra(c.store.game.world)} class={`${reducedMotion ? 'still' : ''} ${c.view.compact.value ? 'compact' : ''}`}>
      <Console c={c} />
      <Tutorial c={c} driver={tutorial} />
      {DebugWindow && c.view.debug.value.open ? <DebugWindow c={c} /> : null}
      <Screens c={c} />
      {c.view.screen.value === 'error' && error ? <ErrorCard error={error} report={report} onReload={reload} /> : null}
    </div>
  );
}
