// The side panel (rebuild step 8.1): the tab strip and the panel under it (8.4 Inspector, 8.5 Studio, 8.6 Gigs,
// 8.7 Company, 8.8 Network). A selection in the room shows the inspector instead of the tab's panel.
import type { KeyContext } from '../input/keys';
import { gigsVM } from '../vm/gigs';
import { inspectorVM } from '../vm/inspector';
import { networkVM } from '../vm/network';
import { studioVM } from '../vm/studio';
import { tabsVM } from '../vm/tabs';
import { Company } from './Company';
import { Gigs } from './Gigs';
import { Inspector } from './Inspector';
import { Network } from './Network';
import { setTab } from './shell';
import { Studio } from './Studio';

export function SidePanel({ c }: { c: KeyContext }) {
  c.store.rev.value;
  const g = c.store.game;
  const tabs = tabsVM(g);
  const tab = c.view.tab.value;
  const shown = tabs.some((t) => t.tab === tab) ? tab : 'studio';
  const inspected = inspectorVM(g, c.view.selection.value, c.view.confirm.value);
  return (
    <aside id="side">
      <nav id="tabs">
        {tabs.map((t) => (
          <button key={t.tab} class={t.tab === shown && !inspected ? 'active' : ''} onClick={() => setTab(c.view, t.tab)}>
            {t.label}
            {t.dot ? <span class={`dot ${t.dot === 'bad' ? 'bad' : ''}`} /> : null}
          </button>
        ))}
      </nav>
      <div id="panel">
        {inspected ? (
          <Inspector c={c} vm={inspected} />
        ) : shown === 'studio' ? (
          <Studio c={c} vm={studioVM(g, { newGameOpen: c.view.newGameOpen.value, newGame: c.view.newGame.value, confirm: c.view.confirm.value })} />
        ) : shown === 'gigs' ? (
          <Gigs c={c} vm={gigsVM(g, c.view.confirm.value)} />
        ) : shown === 'company' ? (
          <Company c={c} />
        ) : (
          <Network c={c} vm={networkVM(g)} />
        )}
      </div>
    </aside>
  );
}
