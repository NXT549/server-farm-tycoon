// The HQ window (DESIGN §27.4): the Log console, where everything the game says stays (it replaced v2.0's six-second
// feed), and a live view of the room (./RoomView.tsx) for when another program has the main window.
import { useEffect, useRef } from 'preact/hooks';
import type { KeyContext } from '../../input/keys';
import { speakerOf, stampOf, type LogLine } from '../../view/log';
import type { HqTab, LogShow } from '../../view/state';
import { CheckBox, Icon, Tabs, Window } from '../win/kit';
import { RoomView } from './RoomView';

const TABS: readonly { id: HqTab; label: string }[] = [
  { id: 'log', label: 'Log' },
  { id: 'room', label: 'Room' },
];

const shows = (line: LogLine, f: LogShow): boolean => f[line.source === 'sys' ? 'sys' : line.source === 'story' ? 'story' : line.source === 'you' ? 'you' : line.source === 'script' ? 'script' : 'people'];

/** One line. The day and hour are in its tooltip, so the narrow window keeps its width for the words. */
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

function Console({ c }: { c: KeyContext }) {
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
    <>
      <div class="log-filters">
        <CheckBox on={f.sys} label="System" onToggle={toggle('sys')} />
        <CheckBox on={f.story} label="Story" onToggle={toggle('story')} />
        <CheckBox on={f.you} label="Me" onToggle={toggle('you')} />
        <CheckBox on={f.people} label="People" onToggle={toggle('people')} />
        <CheckBox on={f.script} label="Scripts" onToggle={toggle('script')} />
      </div>
      <div class="console" ref={ref} onScroll={onScroll} role="log" aria-live="polite">
        {shown.length ? shown.map((l) => <Line key={l.id} l={l} />) : <div class="empty">Quiet so far. Everything that happens is written here.</div>}
      </div>
    </>
  );
}

function MiniRoom({ c }: { c: KeyContext }) {
  return (
    <div class="mini-room">
      <RoomView c={c} />
    </div>
  );
}

export function HqWindow({ c, onMin, onMax, maximised = false }: { c: KeyContext; onMin?: () => void; onMax?: () => void; maximised?: boolean }) {
  const tab = c.view.hqTab.value;
  return (
    <Window title="HQ" icon="console" class="hq" {...(onMin ? { onMin } : {})} {...(onMax ? { onMax } : {})} maximised={maximised}>
      <Tabs tabs={TABS} active={tab} onPick={(t) => (c.view.hqTab.value = t)}>
        {tab === 'log' ? <Console c={c} /> : <MiniRoom c={c} />}
      </Tabs>
    </Window>
  );
}
