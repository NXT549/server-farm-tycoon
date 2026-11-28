// The Studio program (rebuild step 8.5, DESIGN §23.2–23.3; a Windows 98 program since V21, DESIGN §27.4): projects in
// development, live games, the new-game form, the Market and the studio's history. The view-model decides
// everything; this draws it. M87 splits it into property tabs with a New Game dialog.
import type { BizModel, GameSize, Genre } from '../../content/index';
import type { KeyContext } from '../input/keys';
import type { AssignVM, ConfirmVM, GameVM, MarketVM, PickVM, ProjectVM, StudioVM, TextVM } from '../vm/studio';
import { Btn } from './Btn';
import { arm, pickGame, send, toggleNewGame } from './shell';
import { Icon, Rich, tip } from './win/kit';

const Text = ({ t }: { t: TextVM }) => (
  <span class={t.tone} title={tip(t.title)}>{t.icon ? <><Icon id={t.icon} /> </> : null}<Rich text={t.text} /></span>
);

function TwoStep({ c, d, label, title, sure, sureTitle, keepTitle }: { c: KeyContext; d: ConfirmVM; label: string; title: string; sure: string; sureTitle: string; keepTitle: string }) {
  if (!d.armed) return <button class="small ghost" title={title} onClick={() => arm(c.view, d.key)}>{label}</button>;
  return (
    <>
      <button class="small danger" title={sureTitle} onClick={() => { arm(c.view, null); send(c, d.cmd); }}>{sure}</button>
      <button class="small" title={keepTitle} onClick={() => arm(c.view, null)}>Keep</button>
    </>
  );
}

function Assign({ c, a }: { c: KeyContext; a: AssignVM }) {
  if (a.none) return <div class="muted">{a.none}</div>;
  return (
    <div class="assign">
      {a.options.map((o) => (
        <button key={o.label} class={`small ${o.off ? 'disabled' : ''}`} title={tip(o.title)} onClick={() => send(c, o.cmd)}>
          <span class="cluster-dot" style={{ background: o.color }} />
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Project({ c, p }: { c: KeyContext; p: ProjectVM }) {
  return (
    <div class={`card project ${p.hero ? 'hero' : ''}`}>
      <div class="row">
        <span class="title">
          <Icon id={p.icon} /> {p.title}
          {p.first ? <> <span class="chip era" title="The game that started it all">your first</span></> : null}
        </span>
        <span class="chip">{p.kind}</span>
      </div>
      <div class="bar accent"><div style={{ width: `${p.barPct}%` }} /></div>
      <div class="row muted">
        <span>{p.progress}</span>
        {p.quality ? <span title={p.quality.title}>{p.quality.text}</span> : null}
      </div>
      {p.hype ? (
        <>
          <div class="row muted" style={{ marginTop: '4px' }}>
            <span title={tip(p.hype.lineTitle)}><Icon id={p.hype.lineIcon} /> {p.hype.line}</span>
            <Text t={p.hype.expect} />
          </div>
          <div class="bar hype"><div style={{ width: `${p.hype.barPct}%` }} /></div>
          <div class="row wrap">{p.hype.campaigns.map((b) => <Btn key={b.label} c={c} b={b} />)}</div>
        </>
      ) : null}
      {p.cluster ? (
        <div class="lead"><span class="cluster-dot" style={{ background: p.cluster.color }} />{p.cluster.text}</div>
      ) : (
        <>
          <div class="warn-text" style={{ marginTop: '4px' }}>No servers on it yet. Pick a cluster to build it:</div>
          {p.assign ? <Assign c={c} a={p.assign} /> : null}
        </>
      )}
      <div class="actions">
        <Btn c={c} b={p.release} />
        <TwoStep c={c} d={p.drop} label="Drop" title="Drop this project (the budget is spent)" sure="Drop it" sureTitle="The budget is spent" keepTitle="Keep developing" />
      </div>
    </div>
  );
}

function Game({ c, g }: { c: KeyContext; g: GameVM }) {
  return (
    <div class="card live-game">
      <div class="row">
        <span class="title">
          <Icon id={g.icon} /> {g.title}
          {g.first ? <> <span class="chip era" title="The game that started it all">your first</span></> : null}
        </span>
        <span class="stars" title={tip(g.starsTitle)}>{g.stars}</span>
      </div>
      <div class="row wrap muted" style={{ marginTop: '2px' }}>
        <span>{g.sub}</span>
        {g.badges.map((b) => <span key={b.text} class={`chip ${b.cls}`} title={tip(b.title)}>{b.icon ? <Icon id={b.icon} /> : null}{b.text}</span>)}
      </div>
      <div class="stat-grid">
        {g.tiles.map((t) => (
          <div class="stat-tile" key={t.label} title={tip(t.title)}>
            <small>{t.label}</small>
            <b class={t.cls}>{t.value}</b>
          </div>
        ))}
      </div>
      <div class={`bar ${g.loadCls}`}><div style={{ width: `${g.loadPct}%` }} /></div>
      <div class="row">
        <Text t={g.status} />
        {g.host ? <span class="muted"><span class="cluster-dot" style={{ background: g.host.color }} />#{g.host.id}</span> : null}
      </div>
      {g.assign ? <Assign c={c} a={g.assign} /> : null}
      {g.primary ? <div class="actions"><Btn c={c} b={g.primary} /></div> : null}
      <div class="actions">
        {g.rest.map((b) => <Btn key={b.label} c={c} b={b} />)}
        <TwoStep c={c} d={g.retire} label="Retire" title="Shut it down and free its servers" sure="Shut it down" sureTitle="Players leave; its servers go back to gigs" keepTitle="Keep it running" />
      </div>
    </div>
  );
}

function Chips({ picks, on }: { picks: PickVM[]; on: (id: string) => void }) {
  return (
    <div class="chips">
      {picks.map((p) => (
        <button key={p.id} class={`small ${p.active ? 'active' : ''} ${p.locked ? 'disabled' : ''}`} title={tip(p.locked ?? p.title)} onClick={() => on(p.id)}>
          {p.locked ? <Icon id="lock" /> : p.icon ? <Icon id={p.icon} /> : null}
          {p.label}
        </button>
      ))}
    </div>
  );
}

const SMALL = { fontSize: '11.5px', marginTop: '6px' } as const;

function NewGame({ c, form }: { c: KeyContext; form: Extract<StudioVM['form'], { mode: 'open' }> }) {
  const view = c.view;
  const start = (): void => {
    if (send(c, form.start.cmd)) view.newGameOpen.value = false;
  };
  return (
    <div class="card new-game">
      <div class="row"><span class="title">New game</span><button class="icon" title="Close" onClick={() => toggleNewGame(view)}>✕</button></div>
      <div class="muted" style={SMALL}>Genre</div>
      <Chips picks={form.genres} on={(id) => pickGame(view, { genre: id as Genre })} />
      <div class="muted" style={{ fontSize: '11.5px' }}>Size</div>
      <Chips picks={form.sizes} on={(id) => pickGame(view, { size: id as GameSize })} />
      <div class="muted" style={{ fontSize: '11.5px' }}>How it earns</div>
      <Chips picks={form.models} on={(id) => pickGame(view, { model: id as BizModel })} />
      <div class="lead">
        {form.lead}
        {form.notes.map((n) => <span key={n.text}> <Text t={n} /></span>)}
      </div>
      <div class="actions">
        <button class={`primary ${form.start.off ? 'disabled' : ''}`} title={tip(form.start.title)} onClick={start}>{form.start.label}</button>
      </div>
    </div>
  );
}

function Market({ m }: { m: MarketVM }) {
  return (
    <details class="card market" open={m.open}>
      <summary>
        <span class="title"><Icon id="news" /> Market</span>{' '}
        <span class="muted" title="Your best new game this year against the rivals' best, by quality">
          · <Icon id="trophy" /> Awards in {m.until}d{m.hot ? <> · <span class="neg">a hot rival</span></> : null}
        </span>
      </summary>
      {m.intro ? <div class="muted">{m.intro}</div> : null}
      {m.rows.map((r, i) => (
        <div class="row" key={`${i}:${r.title}`} title={tip(r.tip)}>
          <span><Icon id={r.icon} /> {r.title} <span class="muted">{r.stars}</span></span>
          <span class={r.tone}>{r.when}</span>
        </div>
      ))}
      {m.none ? <div class="muted">{m.none}</div> : null}
      <div class="kv" style={{ marginTop: '4px' }}>
        <div class="k">Your best</div>
        <div>{m.yours ?? <span class="muted">no release yet</span>}</div>
        <div class="k">Rivals' best</div>
        <div>{m.theirs ?? <span class="muted">none yet</span>}</div>
      </div>
      {m.last ? <div class="muted">{m.lastIcon ? <Icon id={m.lastIcon} /> : null} {m.last}</div> : null}
      {m.history ? (
        <details>
          <summary class="muted">{m.history.summary}</summary>
          {m.history.rows.map((r, i) => <div class="row" key={`${i}:${r.left}`}><span>{r.left}</span><span class="muted">{r.right}</span></div>)}
        </details>
      ) : null}
    </details>
  );
}

export function Studio({ c, vm }: { c: KeyContext; vm: StudioVM }) {
  const { fans, trend, holiday } = vm.head;
  return (
    <>
      <div class="row muted" style={{ margin: '0 2px 8px' }}>
        <Text t={fans} />
        <Text t={trend} />
        <Text t={holiday} />
      </div>
      {vm.empty ? <div class="card quiet empty-state"><span class="big"><Icon id="gamepad" big /></span>No game in the works. Start one, then put a cluster of servers on it to build it.</div> : null}
      {vm.projects.length ? <h4>In development</h4> : null}
      {vm.projects.map((p) => <Project key={p.id} c={c} p={p} />)}
      {vm.games.length ? <h4>Live</h4> : null}
      {vm.games.map((g) => <Game key={g.id} c={c} g={g} />)}
      {vm.form.mode === 'later' ? (
        <div class="card quiet">
          <div class="lead" style={{ margin: 0 }}>
            One game at a time until the {vm.form.era}. Keep {vm.form.title} alive: <b>updates</b> win back reviews, <b>expansions</b> open new lands and bring new players for good.
          </div>
        </div>
      ) : vm.form.mode === 'folded' ? (
        <div class="actions"><button class="block" onClick={() => toggleNewGame(c.view)}>New game…</button></div>
      ) : (
        <NewGame c={c} form={vm.form} />
      )}
      <Market m={vm.market} />
      {vm.past ? (
        <details class="card">
          <summary>{vm.past.summary}</summary>
          {vm.past.rows.map((r, i) => <div class="row" key={`${i}:${r.left}`}><span><Icon id={r.icon} /> {r.left}</span><span class="muted">{r.right}</span></div>)}
        </details>
      ) : null}
    </>
  );
}
