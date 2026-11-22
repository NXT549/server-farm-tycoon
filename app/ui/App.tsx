// The root component (rebuild steps 7.1, 7.4, 8.1): the era-accented grid of top bar, stage and side panel,
// and whatever screen is over it. The stage holds the room canvas and the HUD that floats on it.
import { effectiveEra } from '../../core/index';
import type { KeyContext } from '../input/keys';
import { Dock } from './Dock';
import { Alerts } from './hud/Alerts';
import { Feed } from './hud/Feed';
import { Objective } from './hud/Objective';
import { TopBar } from './hud/TopBar';
import { ErrorCard } from './screens/ErrorCard';
import { SidePanel } from './SidePanel';
import { Stage } from './Stage';

export interface AppProps {
  c: KeyContext;
  /** The bug report text for the error card. */
  report: () => string;
  reload: () => void;
}

export function App({ c, report, reload }: AppProps) {
  c.store.rev.value;
  const error = c.view.error.value;
  return (
    <div id="app" data-era={effectiveEra(c.store.game.world)}>
      <TopBar c={c} />
      <main id="stage">
        <Stage c={c} />
        <Objective c={c} />
        <Alerts c={c} />
        <Feed c={c} />
        <Dock c={c} />
      </main>
      <SidePanel c={c} />
      {c.view.screen.value === 'error' && error ? <ErrorCard error={error} report={report} onReload={reload} /> : null}
    </div>
  );
}
