// The root component (rebuild step 7.1/7.4): the stage, and whatever screen is over it. Phase 8 adds the panels;
// until then only the stage and the error card exist.
import type { KeyContext } from '../input/keys';
import { ErrorCard } from './screens/ErrorCard';
import { Stage } from './Stage';

export interface AppProps {
  c: KeyContext;
  /** The bug report text for the error card. */
  report: () => string;
  reload: () => void;
}

export function App({ c, report, reload }: AppProps) {
  const error = c.view.error.value;
  return (
    <>
      <Stage c={c} />
      {c.view.screen.value === 'error' && error ? <ErrorCard error={error} report={report} onReload={reload} /> : null}
    </>
  );
}
