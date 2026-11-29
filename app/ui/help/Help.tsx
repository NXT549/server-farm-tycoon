// Help (rebuild step 8.10, DESIGN §27.7, decision RB-L11): the Handbook as a Windows 98 help viewer. Contents down
// the left (a tree of the Handbook's groups and chapters, each group opened or closed with its +/− box), the page on
// the right with Previous and Next under it, Back to the page before, and Search over the chapters' words. The
// words are app/text/handbook.ts, the logic app/vm/help.ts; it opens on the chapter the view asks for.
import { Fragment } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { KeyContext } from '../../input/keys';
import { HANDBOOK, HANDBOOK_GROUPS, type HandbookBlock } from '../../text/handbook';
import { ENERGY_CAPTION, FIGURES, energyDay, helpPage, searchHelp } from '../../vm/help';
import { FLAT } from '../../icons/shade';
import { Icon, Rich } from '../win/kit';

/** The Handbook's light markup: **bold** and `keys`, with any emoji drawn as icons. */
export function Md({ text }: { text: string }) {
  const out: preact.JSX.Element[] = [];
  const re = /\*\*([^*]+)\*\*|`([^`]+)`/g;
  let at = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(text)) !== null) {
    if (m.index > at) out.push(<Rich key={k++} text={text.slice(at, m.index)} />);
    if (m[1] !== undefined) out.push(<b key={k++}><Rich text={m[1]} /></b>);
    else out.push(<kbd key={k++}>{m[2]}</kbd>);
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push(<Rich key={k++} text={text.slice(at)} />);
  return <>{out}</>;
}

// The Energy figure, in pixels: one bar per hour, as tall as that hour's price, coloured by its band, the sun's
// arch dotted over them.
const BAR_W = 8;
const BAR_H = 40;
const SUN_TOP = 4;
const BAND_FILL = { night: FLAT.n, day: FLAT.o, peak: FLAT.r } as const;

function EnergyFigure() {
  const day = energyDay();
  const top = Math.max(...day.map((h) => h.mult));
  const w = day.length * BAR_W;
  return (
    <div class="help-figure energy">
      <svg width={w * 2} height={BAR_H * 2} viewBox={`0 0 ${w} ${BAR_H}`} shape-rendering="crispEdges" aria-hidden="true">
        <rect width={w} height={BAR_H} fill={FLAT.k} />
        {day.map((h) => {
          const bh = Math.max(1, Math.round((h.mult / top) * (BAR_H - SUN_TOP * 2)));
          return <rect key={h.hour} x={h.hour * BAR_W + 1} y={BAR_H - bh} width={BAR_W - 2} height={bh} fill={BAND_FILL[h.band]} />;
        })}
        {day.filter((h) => h.sun > 0).map((h) => <rect key={`s${h.hour}`} x={h.hour * BAR_W + BAR_W / 2 - 1} y={Math.round(BAR_H - SUN_TOP - h.sun * (BAR_H - SUN_TOP * 3))} width={2} height={2} fill={FLAT.y} />)}
      </svg>
      <span>{ENERGY_CAPTION}</span>
    </div>
  );
}

function Block({ b }: { b: HandbookBlock }) {
  if ('p' in b) return <p><Md text={b.p} /></p>;
  if ('h' in b) return <h4><Md text={b.h} /></h4>;
  if ('list' in b) return <ul>{b.list.map((x, i) => <li key={i}><Md text={x} /></li>)}</ul>;
  if ('tip' in b) return <div class="help-tip"><Icon id="idea" /> <span><Md text={b.tip} /></span></div>;
  if ('figure' in b) {
    if (b.figure === 'energy') return <EnergyFigure />;
    const f = FIGURES[b.figure];
    return (
      <div class="help-figure">
        <span class="icons">{f.icons.map((id, i) => <Icon key={i} id={id} big />)}</span>
        <span><Rich text={f.caption} /></span>
      </div>
    );
  }
  return (
    <div class="listview">
      <table>
        <thead><tr>{b.table.head.map((h) => <th key={h}><Md text={h} /></th>)}</tr></thead>
        <tbody>{b.table.rows.map((r, i) => <tr key={i}>{r.map((cell, j) => <td key={j}><Md text={cell} /></td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export function Help({ c }: { c: KeyContext }) {
  c.store.rev.value;
  const v = c.view;
  const page = helpPage(c.store.game, v.handbook.value.chapter);
  const current = page.chapter;
  const [trail, setTrail] = useState<string[]>([]);
  const [closed, setClosed] = useState<ReadonlySet<string>>(() => new Set(HANDBOOK_GROUPS.filter((g) => g !== current.group)));
  const [query, setQuery] = useState('');
  const hits = useMemo(() => searchHelp(query), [query]);
  const pageRef = useRef<HTMLDivElement>(null);
  // A new page starts at its top, and its group opens in the contents (Help can be opened on any chapter).
  useEffect(() => {
    pageRef.current?.scrollTo({ top: 0 });
    setClosed((prev) => {
      if (!prev.has(current.group)) return prev;
      const next = new Set(prev);
      next.delete(current.group);
      return next;
    });
  }, [current.id, current.group]);
  const open = (id: string): void => {
    if (id === current.id) return;
    setTrail([...trail, current.id]);
    v.handbook.value = { ...v.handbook.value, chapter: id };
  };
  const back = (): void => {
    const prev = trail[trail.length - 1];
    if (prev === undefined) return;
    setTrail(trail.slice(0, -1));
    v.handbook.value = { ...v.handbook.value, chapter: prev };
  };
  const toggle = (group: string): void => {
    const next = new Set(closed);
    if (next.has(group)) next.delete(group);
    else next.add(group);
    setClosed(next);
  };
  const leaf = (id: string, title: string) => (
    <button key={id} role="treeitem" aria-selected={id === current.id} class={`node leaf ${id === current.id ? 'sel' : ''}`} onClick={() => open(id)}>
      <Icon id="page" /> {title}
    </button>
  );
  return (
    <div class="help">
      <div class="toolbar help-bar">
        <button class="flat" disabled={!trail.length} title="Back to the page before" onClick={back}><Icon id="exit" /> Back</button>
        <span class="tsep" />
        <label class="help-search">
          Search: <input type="text" value={query} placeholder="a word or two" onInput={(e) => setQuery((e.currentTarget as HTMLInputElement).value)} />
        </label>
      </div>
      <div class="help-split">
        <div class="tree-view help-tree" role="tree" aria-label="Contents">
          {query.trim() ? (
            hits.length ? hits.map((ch) => leaf(ch.id, ch.title)) : <div class="muted">No chapter mentions that.</div>
          ) : (
            HANDBOOK_GROUPS.map((group) => {
              const shut = closed.has(group);
              return (
                <Fragment key={group}>
                  <button role="treeitem" aria-expanded={!shut} class="node" onClick={() => toggle(group)}>
                    <span class={`pm ${shut ? '' : 'open'}`} />
                    <Icon id="folder" /> {group}
                  </button>
                  {shut ? null : HANDBOOK.filter((ch) => ch.group === group).map((ch) => leaf(ch.id, ch.title))}
                </Fragment>
              );
            })
          )}
        </div>
        <div class="help-page" role="document" ref={pageRef}>
          <h3>
            <Rich text={current.icon} /> {current.title}
            {page.badge ? <span class="help-badge">{page.badge}</span> : null}
          </h3>
          {current.blocks.map((b, i) => <Block key={i} b={b} />)}
          <div class="help-pager">
            {page.prev ? <button onClick={() => open(page.prev?.id ?? current.id)}>&lt; {page.prev.title}</button> : <span />}
            {page.next ? <button onClick={() => open(page.next?.id ?? current.id)}>{page.next.title} &gt;</button> : <span />}
          </div>
        </div>
      </div>
    </div>
  );
}
