// The Studio program (rebuild step 8.5, DESIGN §23.2–23.3; a property sheet since V21, DESIGN §27.4): your games in
// development and live, the Market, the history. "New game…" opens a dialog that picks the genre, size and model and
// can put a free cluster on it in the same step (it used to take five). The view-model decides everything.
import type { BizModel, GameSize, Genre } from '../../../content/index';
import type { KeyContext } from '../../input/keys';
import type { StudioTab } from '../../view/state';
import type { AssignVM, ConfirmVM, GameVM, MarketVM, PickVM, ProjectVM, StudioVM, TextVM } from '../../vm/studio';
import { Btn } from '../Btn';
import { arm, pickGame, send, startNewGame, toggleNewGame } from '../shell';
import { Group, Icon, Progress, Rich, Tabs, Window, tip } from '../win/kit';

const Said = ({ t }: { t: TextVM }) => (
  <span class={t.tone} title={tip(t.title)}>{t.icon ? <><Icon id={t.icon} /> </> : null}<Rich text={t.text} /></span>
);

function TwoStep({ c, d, label, title, sure, sureTitle, keepTitle }: { c: KeyContext; d: ConfirmVM; label: string; title: string; sure: string; sureTitle: string; keepTitle: string }) {
  if (!d.armed) return <button class="small" title={title} onClick={() => arm(c.view, d.key)}>{label}</button>;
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
    <Group caption={<><Icon id={p.icon} /> {p.title}{p.first ? <> <span class="chip era" title="The game that started it all">your first</span></> : null}</>}>
      <div class="row"><span class="muted">{p.kind}</span>{p.quality ? <span title={tip(p.quality.title)}>{p.quality.text}</span> : null}</div>
      <Progress pct={p.barPct} />
      <div class="muted">{p.progress}</div>
      {p.hype ? (
        <>
          <div class="row" style={{ marginTop: '4px' }}>
            <span title={tip(p.hype.lineTitle)}><Icon id={p.hype.lineIcon} /> {p.hype.line}</span>
            <Said t={p.hype.expect} />
          </div>
          <Progress pct={p.hype.barPct} slim />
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
        <TwoStep c={c} d={p.drop} label="Drop…" title="Drop this project (the budget is spent)" sure="Drop it" sureTitle="The budget is spent" keepTitle="Keep developing" />
      </div>
    </Group>
  );
}

function Game({ c, g }: { c: KeyContext; g: GameVM }) {
  return (
    <Group caption={<><Icon id={g.icon} /> {g.title}{g.first ? <> <span class="chip era" title="The game that started it all">your first</span></> : null}</>}>
      <div class="row">
        <span class="muted">{g.sub}</span>
        <span class="stars" title={tip(g.starsTitle)}>{g.stars}</span>
      </div>
      {g.badges.length ? <div class="row wrap">{g.badges.map((b) => <span key={b.text} class={`chip ${b.cls}`} title={tip(b.title)}>{b.icon ? <Icon id={b.icon} /> : null}{b.text}</span>)}</div> : null}
      <div class="stat-grid">
        {g.tiles.map((t) => (
          <div class="stat-tile" key={t.label} title={tip(t.title)}>
            <small>{t.label}</small>
            <b class={t.cls}>{t.value}</b>
          </div>
        ))}
      </div>
      <Progress pct={g.loadPct} tone={g.loadCls} title="How full its servers are" />
      <div class="row">
        <Said t={g.status} />
        {g.host ? <span class="muted"><span class="cluster-dot" style={{ background: g.host.color }} />#{g.host.id}</span> : null}
      </div>
      {g.assign ? <Assign c={c} a={g.assign} /> : null}
      <div class="actions">
        {g.primary ? <Btn c={c} b={g.primary} /> : null}
        {g.rest.map((b) => <Btn key={b.label} c={c} b={b} />)}
        <TwoStep c={c} d={g.retire} label="Retire…" title="Shut it down and free its servers" sure="Shut it down" sureTitle="Players leave; its servers go back to gigs" keepTitle="Keep it running" />
      </div>
    </Group>
  );
}

function Radios({ picks, on, name }: { picks: PickVM[]; on: (id: string) => void; name: string }) {
  return (
    <div class="radios" role="radiogroup" aria-label={name}>
      {picks.map((p) => (
        <button key={p.id} class={`radio-row ${p.locked ? 'disabled' : ''}`} role="radio" aria-checked={p.active} title={tip(p.locked ?? p.title)} onClick={() => on(p.id)}>
          <span class={`radio ${p.active ? 'on' : ''}`} />
          {p.locked ? <Icon id="lock" /> : p.icon ? <Icon id={p.icon} /> : null}
          <span>{p.label}</span>
        </button>
      ))}
    </div>
  );
}

/** "New game": a dialog over the Studio (it does not stop the clock). Start pays, starts and assigns in one go. */
function NewGameDialog({ c, form }: { c: KeyContext; form: Extract<StudioVM['form'], { mode: 'open' }> }) {
  const v = c.view;
  const on = form.buildOn.chosen;
  return (
    <div class="inner-dialog" role="dialog" aria-label="New game">
      <Window title="New game" icon="gamepad" onClose={() => toggleNewGame(v)}>
        <div class="newgame">
          <Group caption="Genre"><Radios name="Genre" picks={form.genres} on={(id) => pickGame(v, { genre: id as Genre })} /></Group>
          <div>
            <Group caption="Size"><Radios name="Size" picks={form.sizes} on={(id) => pickGame(v, { size: id as GameSize })} /></Group>
            <Group caption="How it earns"><Radios name="How it earns" picks={form.models} on={(id) => pickGame(v, { model: id as BizModel })} /></Group>
          </div>
        </div>
        <Group caption="Estimate">
          <div class="lead" style={{ margin: 0 }}>
            <Rich text={form.lead} />
            {form.notes.map((n) => <span key={n.text}> <Said t={n} /></span>)}
          </div>
        </Group>
        <Group caption="Build on">
          {form.buildOn.options.length ? (
            <select
              aria-label="Build on"
              value={on === null ? '' : String(on)}
              onChange={(e) => {
                const val = (e.currentTarget as HTMLSelectElement).value;
                v.newGameOn.value = val === '' ? 'none' : Number(val);
              }}
            >
              {form.buildOn.options.map((o) => <option key={o.id} value={String(o.id)} title={o.title}>{o.label}</option>)}
              <option value="">Don't assign servers yet</option>
            </select>
          ) : (
            <div class="muted">No free cluster: put one on it later from the In development tab.</div>
          )}
        </Group>
        <div class="actions" style={{ justifyContent: 'flex-end' }}>
          <button class={form.start.off ? 'disabled' : 'primary'} title={tip(form.start.title)} onClick={() => startNewGame(c, form.start.cmd, on)}>{form.start.label}</button>
          <button onClick={() => toggleNewGame(v)}>Cancel</button>
        </div>
      </Window>
    </div>
  );
}

function Market({ m }: { m: MarketVM }) {
  return (
    <>
      <Group caption={<><Icon id="news" /> Rivals</>}>
        {m.intro ? <div class="muted">{m.intro}</div> : null}
        {m.rows.length ? (
          <div class="listview">
            <table>
              <thead><tr><th>Game</th><th>Rating</th><th>When</th></tr></thead>
              <tbody>
                {m.rows.map((r, i) => (
                  <tr key={`${i}:${r.title}`} title={tip(r.tip)}>
                    <td><Icon id={r.icon} /> {r.title}</td>
                    <td class="stars">{r.stars}</td>
                    <td class={r.tone}>{r.when}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        {m.none ? <div class="muted">{m.none}</div> : null}
      </Group>
      <Group caption={<><Icon id="trophy" /> The Game Awards in {m.until} days</>}>
        <div class="kv">
          <div class="k">Your best</div>
          <div>{m.yours ?? <span class="muted">no release yet</span>}</div>
          <div class="k">Rivals' best</div>
          <div>{m.theirs ?? <span class="muted">none yet</span>}</div>
        </div>
        {m.last ? <div class="muted" style={{ marginTop: '4px' }}>{m.lastIcon ? <Icon id={m.lastIcon} /> : null} {m.last}</div> : null}
      </Group>
    </>
  );
}

export function Studio({ c, vm }: { c: KeyContext; vm: StudioVM }) {
  const { fans, trend, holiday } = vm.head;
  const tabs: { id: StudioTab; label: string }[] = [
    { id: 'dev', label: `In development (${vm.projects.length})` },
    { id: 'live', label: `Live (${vm.games.length})` },
    { id: 'market', label: 'Market' },
    { id: 'history', label: 'History' },
  ];
  const want = c.view.studioTab.value;
  // Open where the action is: development while nothing is live, else the live games, unless the player chose.
  const tab: StudioTab = want ?? (vm.games.length && !vm.projects.length ? 'live' : 'dev');
  const form = vm.form;
  return (
    <div class="prog-pane wide studio">
      <div class="row studio-head">
        <Said t={fans} />
        <Said t={trend} />
        <Said t={holiday} />
        {form.mode === 'later' ? (
          <span class="muted" title={`One game at a time until the ${form.era}`}>New games: {form.era}</span>
        ) : (
          <button class="primary" onClick={() => toggleNewGame(c.view)}>New game…</button>
        )}
      </div>
      <Tabs tabs={tabs} active={tab} onPick={(t) => (c.view.studioTab.value = t)}>
        {tab === 'dev' ? (
          vm.projects.length ? vm.projects.map((p) => <Project key={p.id} c={c} p={p} />) : <div class="empty-state"><Icon id="gamepad" big /><br />No game in the works. Start one with New game…, and put a cluster of servers on it.</div>
        ) : tab === 'live' ? (
          <>
            {vm.games.length ? vm.games.map((g) => <Game key={g.id} c={c} g={g} />) : <div class="empty-state">Nothing live yet. Release a game when it is ready.</div>}
            {form.mode === 'later' ? (
              <div class="lead">
                One game at a time until the {form.era}. Keep {form.title} alive: <b>updates</b> win back reviews, <b>expansions</b> open new lands and bring new players for good.
              </div>
            ) : null}
          </>
        ) : tab === 'market' ? (
          <Market m={vm.market} />
        ) : (
          <>
            <Group caption="Past games">
              {vm.past ? vm.past.rows.map((r, i) => <div class="row" key={`${i}:${r.left}`}><span><Icon id={r.icon} /> {r.left}</span><span class="muted">{r.right}</span></div>) : <div class="muted">Nothing retired yet.</div>}
            </Group>
            <Group caption="Awards">
              {vm.market.history ? vm.market.history.rows.map((r, i) => <div class="row" key={`${i}:${r.left}`}><span>{r.left}</span><span class="muted">{r.right}</span></div>) : <div class="muted">No awards night yet.</div>}
            </Group>
          </>
        )}
      </Tabs>
      {form.mode === 'open' ? <NewGameDialog c={c} form={form} /> : null}
    </div>
  );
}
