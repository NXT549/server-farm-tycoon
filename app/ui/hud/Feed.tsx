// The feed (rebuild step 8.2): notes and moment cards from the events, short-lived, never over the controls.
import { effectiveEra, eraDef } from '../../../core/index';
import type { KeyContext } from '../../input/keys';

export function Feed({ c }: { c: KeyContext }) {
  const items = c.view.feed.value;
  c.store.rev.value;
  const icon = eraDef(effectiveEra(c.store.game.world)).icon;
  return (
    <div id="feed">
      {items.map((it) =>
        it.level === 'card' ? (
          <div key={it.id} class="note moment"><span class="ic">{icon}</span><span><b>{it.title}</b><br />{it.text}</span></div>
        ) : (
          <div key={it.id} class={`note ${it.level} ${it.icon === '💡' ? 'idea' : ''}`}><span class="ic">{it.icon}</span><span>{it.text}</span></div>
        ),
      )}
    </div>
  );
}
