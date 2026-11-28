// The HQ window (DESIGN §27.4): the Log console, where everything the game says stays (it replaced v2.0's six-second
// feed), and a live view of the room for when another program has the main window. The room is drawn from rebuild
// step 9.1 (M89); until then the Room tab says so.
import { useEffect, useRef } from 'preact/hooks';
import type { KeyContext } from '../../input/keys';
import { speakerOf, stampOf, type LogLine } from '../../view/log';
import type { HqTab, LogShow } from '../../view/state';
import { setProgram } from '../shell';
import { CheckBox, Icon, Rich, Tabs, Window } from '../win/kit';

const TABS: readonly { id: HqTab; label: string }[] = [
  { id: 'log', label: 'Log' },
  { id: 'room', label: 'Room' },
];

const shows = (line: LogLine, f: LogShow): boolean => (line.source === 'sys' ? f.sys : line.source === 'story' ? f.story : line.source === 'you' ? f.you : true);

/** One line. The day and hour are in its tooltip, so the narrow window keeps its width for the words. */
function Line({ l }: { l: LogLine }) {
  const when = l.tick !== null ? stampOf(l.tick) : undefined;
  if (l.source === 'story') {
    return (
      <div class="ln story" title={when}>
        <b>{l.title}</b> <span class="voice"><Rich text={l.text} /></span>
      </div>
    );
  }
  return (
    <div class={`ln ${l.source} ${l.level}`} title={when}>
      <span class="who">{speakerOf(l)}</span> {l.icon ? <Icon id={l.icon} /> : null} <Rich text={l.text} />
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
      </div>
      <div class="console" ref={ref} onScroll={onScroll} role="log" aria-live="polite">
        {shown.length ? shown.map((l) => <Line key={l.id} l={l} />) : <div class="empty">Quiet so far. Everything that happens is written here.</div>}
      </div>
    </>
  );
}

function RoomView({ c }: { c: KeyContext }) {
  return (
    <div class="mini-room" title="Open the Server Room" onClick={() => setProgram(c.view, 'room')}>
      <div class="room-note">The room view is drawn from the next builds (M89).<br />Click to open the Server Room.</div>
    </div>
  );
}

export function HqWindow({ c, onMin, onMax, maximised }: { c: KeyContext; onMin: () => void; onMax: () => void; maximised: boolean }) {
  const tab = c.view.hqTab.value;
  return (
    <Window title="HQ" icon="console" class="hq" onMin={onMin} onMax={onMax} maximised={maximised}>
      <Tabs tabs={TABS} active={tab} onPick={(t) => (c.view.hqTab.value = t)}>
        {tab === 'log' ? <Console c={c} /> : <RoomView c={c} />}
      </Tabs>
    </Window>
  );
}
