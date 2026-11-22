// The side panel (rebuild step 8.1): the tab strip and the panel under it. The panels arrive one by one
// (8.4 Inspector, 8.5 Studio, 8.6 Gigs, 8.7 Company, 8.8 Network); until then each tab says so.
import type { KeyContext } from '../input/keys';
import type { Tab } from '../view/state';
import { tabsVM } from '../vm/tabs';
import { setTab } from './shell';

const ARRIVES: Record<Tab, string> = { studio: '8.5', gigs: '8.6', company: '8.7', network: '8.8' };

export function SidePanel({ c }: { c: KeyContext }) {
  c.store.rev.value;
  const tabs = tabsVM(c.store.game);
  const tab = c.view.tab.value;
  const shown = tabs.some((t) => t.tab === tab) ? tab : 'studio';
  return (
    <aside id="side">
      <nav id="tabs">
        {tabs.map((t) => (
          <button key={t.tab} class={t.tab === shown ? 'active' : ''} onClick={() => setTab(c.view, t.tab)}>
            {t.label}
            {t.dot ? <span class={`dot ${t.dot === 'bad' ? 'bad' : ''}`} /> : null}
          </button>
        ))}
      </nav>
      <div id="panel">
        <div class="empty-state"><span class="big">🚧</span>This panel is built in step {ARRIVES[shown]} of the rebuild. The old game at /legacy.html has it.</div>
      </div>
    </aside>
  );
}
