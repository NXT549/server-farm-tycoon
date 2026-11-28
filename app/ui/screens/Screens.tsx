// The screen layer (rebuild step 8.9; spec §10, §11, DESIGN §13.5, §25.6, §25.7): whichever full-screen overlay is
// up, over a dimmed game: the main menu, the saves, game over, the $1M win, the sale, the era briefing and the skill
// tree. The view-models (app/vm/screens.ts, tree.ts, saves.ts) decide everything; this draws them. The Handbook
// (8.10) and the cinematics (9.3) join later; until then their screens draw nothing.
import { Fragment } from 'preact';
import { BALANCE } from '../../../content/index';
import type { KeyContext } from '../../input/keys';
import { activeScreen, briefingVM, DELETE_SAVE_KEY, menuVM, NEW_GAME_KEY, rebirthVM, runStats, SALE_KEY, wonVM, type KV } from '../../vm/screens';
import { treeVM } from '../../vm/tree';
import { abandonCompany, arm, resume, sellCompany, send, showScreen } from '../shell';
import { OldSave, SavesScreen } from './Saves';
import { SkillTree } from './SkillTree';

function Stats({ rows }: { rows: KV[] }) {
  return <div class="kv screen-stats">{rows.map((r) => <Fragment key={r.k}><div class="k">{r.k}</div><div>{r.v}</div></Fragment>)}</div>;
}

function Menu({ c }: { c: KeyContext }) {
  const v = c.view;
  const slot = v.slot.value.id;
  // Boot may have opened the pagehide copy, which the list doesn't show: that is a save on disk too.
  const onDisk = v.hadSave.value || (v.saveList.value?.some((r) => r.slot === slot) ?? false);
  const vm = menuVM(c.store.game, v.started.value, v.hadSave.value, v.confirm.value, onDisk);
  const ng = vm.newGame;
  const del = vm.deleteSave;
  return (
    <div class="panel-screen">
      <h1>Server Farm Tycoon</h1>
      <p class="muted">From a tower PC in the basement to a company that runs itself. Keep your players online.</p>
      {vm.primary ? <button class="primary" onClick={() => resume(v)}>{vm.primary}</button> : null}
      {vm.run ? <div class="muted" style={{ fontSize: '12px' }}>Company #{vm.run.company} · <span class="meta-text">◆ {vm.run.points}</span></div> : null}
      {ng.k === 'start' ? (
        <button class="primary" onClick={() => resume(v)}>New game</button>
      ) : ng.armed ? (
        <div class="row center">
          <button class="danger" onClick={() => abandonCompany(c)}>Abandon this company? (skills and ◆ kept)</button>
          <button onClick={() => arm(v, null)}>Back</button>
        </div>
      ) : (
        <button onClick={() => arm(v, NEW_GAME_KEY)}>New game</button>
      )}
      {c.saves ? <button title="Save now, load, export and import" onClick={() => { showScreen(v, 'slots'); void c.saves?.refresh(); }}>Saves…</button> : null}
      {del && c.saves ? (
        del.armed ? (
          <div class="row center">
            <button class="danger" onClick={() => void c.saves?.deleteCurrent()}>Delete everything, skills and ◆ too?</button>
            <button onClick={() => arm(v, null)}>Keep it</button>
          </div>
        ) : (
          <button class="link danger" onClick={() => arm(v, DELETE_SAVE_KEY)}>Delete save</button>
        )
      ) : null}
    </div>
  );
}

function GameOver({ c }: { c: KeyContext }) {
  return (
    <div class="panel-screen">
      <h1 class="neg">Bankrupt</h1>
      <p class="muted">Cash stayed below $0 for {BALANCE.economy.bankruptTicks} hours.</p>
      <Stats rows={runStats(c.store.game)} />
      <button class="primary" onClick={() => showScreen(c.view, 'perks')}>Found new company (skills kept)</button>
    </div>
  );
}

function Won({ c }: { c: KeyContext }) {
  const vm = wonVM(c.store.game);
  return (
    <div class="panel-screen briefing">
      <div class="brief-icon">{vm.icon}</div>
      <h1>{vm.title}</h1>
      <p class="voice">{vm.story}</p>
      <Stats rows={vm.stats} />
      <button class="primary" onClick={() => send(c, { t: 'keepPlaying' })}>Keep playing</button>
      {vm.sell ? <button onClick={() => showScreen(c.view, 'rebirth')}>{vm.sell}</button> : null}
    </div>
  );
}

function Rebirth({ c }: { c: KeyContext }) {
  const vm = rebirthVM(c.store.game, c.view.confirm.value);
  return (
    <div class="panel-screen wide">
      <h1>Sell the company?</h1>
      <p class="muted center-text">You'd earn</p>
      <div class="big-points center-text">◆ {vm.points}</div>
      <div class="keep-lose">
        <div><b class="pos">You keep</b><ul>{vm.keep.map((x) => <li key={x}>{x}</li>)}</ul></div>
        <div><b class="neg">You lose</b><ul>{vm.lose.map((x) => <li key={x}>{x}</li>)}</ul></div>
      </div>
      {vm.armed ? (
        <button class="primary danger" onClick={() => sellCompany(c)}>Confirm sale: start over for ◆ {vm.points}</button>
      ) : (
        <button class="primary" onClick={() => arm(c.view, SALE_KEY)}>Sell company</button>
      )}
      <button onClick={() => showScreen(c.view, null)}>Keep running it</button>
    </div>
  );
}

function Briefing({ c }: { c: KeyContext }) {
  const vm = briefingVM(c.store.game);
  const n = vm.next;
  return (
    <div class="panel-screen briefing">
      <div class="brief-icon">{vm.icon}</div>
      <div class="brief-kicker">{vm.kicker}</div>
      <h1>{vm.name}</h1>
      {vm.copy ? (
        <>
          <p class="voice">{vm.copy.line}</p>
          <div class="brief-grid">
            <div><small>Where</small>{vm.copy.place}</div>
            <div><small>The problem</small>{vm.copy.problem}</div>
            <div><small>What's new</small>{vm.copy.verb}</div>
          </div>
        </>
      ) : null}
      {vm.kit.length ? <div class="brief-tech"><small>Comes with the place</small>{vm.kit.map((k) => <span key={k}><span class="chip era">{k}</span> </span>)}</div> : null}
      {vm.learn.length ? <div class="brief-tech"><small>You can learn here</small>{vm.learn.map((t) => <span key={t.label}><span class="chip" title={t.hint}>💡 {t.label}</span> </span>)}</div> : null}
      {vm.finale ? <p class="voice">{vm.finale}</p> : null}
      <p class="muted" style={{ fontSize: '12.5px' }}>
        {n.k === 'move' ? <>To move on: {n.goals}, then <b>{n.act}</b>.</> : n.k === 'won' ? 'You have already won. What is left is deciding what the company is for.' : `The finish line: ${n.target} in lifetime earnings.`}
      </p>
      <button class="primary" onClick={() => send(c, { t: 'briefing.seen', era: vm.era })}>Let's go</button>
    </div>
  );
}

export function Screens({ c }: { c: KeyContext }) {
  c.store.rev.value;
  const v = c.view;
  const g = c.store.game;
  const screen = activeScreen(g, v.screen.value, v.cinematic.value);
  let body = null;
  switch (screen) {
    case 'menu':
      body = <Menu c={c} />;
      break;
    case 'gameover':
      body = <GameOver c={c} />;
      break;
    case 'won':
      body = <Won c={c} />;
      break;
    case 'rebirth':
      body = <Rebirth c={c} />;
      break;
    case 'briefing':
      body = <Briefing c={c} />;
      break;
    case 'perks':
      body = <SkillTree c={c} vm={treeVM(g, v.selectedPerk.value, v.foundLocation.value)} />;
      break;
    case 'slots':
      body = <SavesScreen c={c} />;
      break;
    case 'oldsave':
      body = <OldSave c={c} />;
      break;
    default:
      body = null;
  }
  if (!body) return null;
  return <div id="screen">{body}</div>;
}
