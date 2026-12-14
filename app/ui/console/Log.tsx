// The Log (DESIGN §27.4, §30.2): where everything the game says stays, at the foot of the context rail. Its five
// filters are toggle buttons on one row (UI6). It follows the newest line unless the player has scrolled up to read.
import { useEffect, useRef } from 'preact/hooks';
import type { KeyContext } from '../../input/keys';
import { speakerOf, stampOf, type LogLine } from '../../view/log';
import type { LogShow } from '../../view/state';
import { Icon } from '../kit';

/** The Log's filters (M111): toggle buttons on one row, pressed while their lines show. */
const FILTERS: readonly { k: keyof LogShow; label: string; what: string }[] = [
  { k: 'sys', label: 'System', what: 'what the game reports: contracts, failures, attacks' },
  { k: 'story', label: 'Story', what: "moments and Founder's Calls" },
  { k: 'you', label: 'Me', what: 'what you did, and why a click was refused' },
  { k: 'people', label: 'People', what: 'players, clients, researchers and sites talking' },
  { k: 'script', label: 'Scripts', what: 'what your scripts did' },
];

const shows = (line: LogLine, f: LogShow): boolean => f[line.source === 'sys' ? 'sys' : line.source === 'story' ? 'story' : line.source === 'you' ? 'you' : line.source === 'script' ? 'script' : 'people'];

/** One line. The day and hour are in its tooltip, so the rail keeps its width for the words. */
function Line({ l }: { l: LogLine }) {
  const when = l.tick !== null ? stampOf(l.tick) : undefined;
  if (l.source === 'story') {
    return (
      <div class="ln story" title={when}>
        <b>{l.title}</b> <span class="voice">{l.text}</span>
      </div>
    );
  }
  return (
    <div class={`ln ${l.source} ${l.level}`} title={when}>
      <span class="who">{speakerOf(l)}</span> {l.icon ? <Icon id={l.icon} /> : null} {l.text}
    </div>
  );
}

export function Log({ c }: { c: KeyContext }) {
  const lines = c.view.log.value;
  const f = c.view.logShow.value;
  const ref = useRef<HTMLDivElement>(null);
  const stuck = useRef(true);
  const shown = lines.filter((l) => shows(l, f));
  // Follow the newest line, unless the player has scrolled up to read.
  useEffect(() => {
    const el = ref.current;
    if (el && stuck.current) el.scrollTop = el.scrollHeight;
  }, [shown.length, shown[shown.length - 1]?.id]);
  const onScroll = (): void => {
    const el = ref.current;
    if (el) stuck.current = el.scrollHeight - el.scrollTop - el.clientHeight < 4;
  };
  const toggle = (k: keyof LogShow) => () => (c.view.logShow.value = { ...f, [k]: !f[k] });
  return (
    <section class="log" aria-label="Log">
      <header class="log-head">
        <h3 class="sec-cap">Log</h3>
        <div class="log-filters" role="toolbar" aria-label="Show in the Log">
          {FILTERS.map((x) => (
            <button key={x.k} class={`chip-btn ${f[x.k] ? 'active' : ''}`} aria-pressed={f[x.k]} title={`${f[x.k] ? 'Showing' : 'Hiding'} ${x.what}. Click to ${f[x.k] ? 'hide' : 'show'} them.`} onClick={toggle(x.k)}>
              {x.label}
            </button>
          ))}
        </div>
      </header>
      <div class="log-lines" ref={ref} onScroll={onScroll} role="log" aria-live="polite">
        {shown.length ? (
          shown.map((l) => <Line key={l.id} l={l} />)
        ) : lines.length ? (
          <div class="empty">{`The buttons above hide all ${lines.length} ${lines.length === 1 ? 'line' : 'lines'}. Press one to show its lines again.`}</div>
        ) : (
          <div class="empty">Quiet so far. Everything that happens is written here.</div>
        )}
      </div>
    </section>
  );
}
