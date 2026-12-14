// The dialogs (rebuild step 8.9; Windows 98 dialogs since V21, DESIGN §27.5): whichever screen stops the game, as a
// window over the desktop: the main menu, the saves, game over, the $1M win, the sale, the era briefing, the skill
// tree, Settings. The view-models (app/vm/screens.ts, tree.ts, saves.ts) decide everything; this draws them. M88
// rebuilds them as proper dialogs (the briefing as a setup wizard); the Help viewer arrives in M91.
import { Fragment, type ComponentChildren } from 'preact';
import { BALANCE } from '../../../content/index';
import type { KeyContext } from '../../input/keys';
import { BANNER_H, BANNER_W, bannerUrl, SCENE_H, SCENE_W, sceneSky, sceneUrl, type IconId } from '../../icons/index';
import { activeScreen, briefingVM, DELETE_SAVE_KEY, menuVM, NEW_GAME_KEY, rebirthVM, runStats, SALE_KEY, wonVM, type KV } from '../../vm/screens';
import { treeVM } from '../../vm/tree';
import { abandonCompany, arm, resume, sellCompany, send, showScreen } from '../shell';
import { Toggle, Icon, Panel, Section } from '../kit';
import { OldSave, SavesScreen } from './Saves';
import { Help } from '../help/Help';
import { SkillTree } from './SkillTree';

function Stats({ rows }: { rows: KV[] }) {
  return <div class="kv screen-stats">{rows.map((r) => <Fragment key={r.k}><div class="k">{r.k}</div><div>{r.v}</div></Fragment>)}</div>;
}

/** A dialog window over the desktop; `max` fills the desktop (the skill tree); `cls` sizes one of its own (Help). */
function Dialog({ title, icon, children, onClose, max, cls = '' }: { title: string; icon: IconId; children: ComponentChildren; onClose?: () => void; max?: boolean; cls?: string }) {
  return (
    <div class={`dialog ${max ? 'max' : ''} ${cls}`} role="dialog" aria-label={title}>
      <Panel title={title} icon={icon} {...(onClose ? { onClose } : {})}>{children}</Panel>
    </div>
  );
}

function Menu({ c }: { c: KeyContext }) {
  c.store.rev.value; // follow the game: a component that reads a signal is skipped when its parent re-renders
  const v = c.view;
  const slot = v.slot.value.id;
  // Boot may have opened the pagehide copy, which the list doesn't show: that is a save on disk too.
  const onDisk = v.hadSave.value || (v.saveList.value?.some((r) => r.slot === slot) ?? false);
  const vm = menuVM(c.store.game, v.started.value, v.hadSave.value, v.confirm.value, onDisk);
  const ng = vm.newGame;
  const del = vm.deleteSave;
  return (
    <div class="panel-screen welcome">
      <div class="welcome-banner" aria-hidden="true"><img src={bannerUrl()} width={BANNER_W} height={BANNER_H} alt="" draggable={false} /></div>
      <h1>Server Farm Tycoon</h1>
      <p class="muted">From a tower PC in the basement to a data centre that runs itself.</p>
      {vm.primary ? <button class="primary" onClick={() => resume(v)}>{vm.primary}</button> : null}
      {vm.run ? <div class="muted">Company #{vm.run.company} · <span class="meta-text">◆ {vm.run.points}</span></div> : null}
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
  c.store.rev.value; // follow the game: a component that reads a signal is skipped when its parent re-renders
  return (
    <div class="panel-screen">
      <Icon id="error" big />
      <h1 class="neg">Bankrupt</h1>
      <p class="muted">Cash stayed below $0 for {BALANCE.economy.bankruptTicks} hours.</p>
      <Stats rows={runStats(c.store.game)} />
      <button class="primary" onClick={() => showScreen(c.view, 'perks')}>Found new company (skills kept)</button>
    </div>
  );
}

function Won({ c }: { c: KeyContext }) {
  c.store.rev.value; // follow the game: a component that reads a signal is skipped when its parent re-renders
  const vm = wonVM(c.store.game);
  return (
    <div class="panel-screen briefing">
      <div class="brief-icon"><Icon id={vm.icon} big /></div>
      <h1>{vm.title}</h1>
      <p class="voice">{vm.story}</p>
      <Stats rows={vm.stats} />
      <button class="primary" onClick={() => send(c, { t: 'keepPlaying' })}>Keep playing</button>
      {vm.sell ? <button onClick={() => showScreen(c.view, 'rebirth')}>{vm.sell}</button> : null}
    </div>
  );
}

function Rebirth({ c }: { c: KeyContext }) {
  c.store.rev.value; // follow the game: a component that reads a signal is skipped when its parent re-renders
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
      <div class="row center">
        {vm.armed ? (
          <button class="primary danger" onClick={() => sellCompany(c)}>Confirm sale: start over for ◆ {vm.points}</button>
        ) : (
          <button class="primary" onClick={() => arm(c.view, SALE_KEY)}>Sell company</button>
        )}
        <button onClick={() => showScreen(c.view, null)}>Keep running it</button>
      </div>
    </div>
  );
}

/** The era briefing as a setup wizard (DESIGN §27.5): the place's picture down the left, the copy on the right. */
function Briefing({ c }: { c: KeyContext }) {
  c.store.rev.value; // follow the game: a component that reads a signal is skipped when its parent re-renders
  const vm = briefingVM(c.store.game);
  const n = vm.next;
  return (
    <div class="wizard">
      <div class="wizard-art" aria-hidden="true" style={{ background: sceneSky(vm.era) }}>
        <img src={sceneUrl(vm.era)} width={SCENE_W} height={SCENE_H} alt="" draggable={false} />
      </div>
      <div class="wizard-body">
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
        {vm.learn.length ? <div class="brief-tech"><small>You can learn here</small>{vm.learn.map((t) => <span key={t.label}><span class="chip" title={t.hint}><Icon id="idea" /> {t.label}</span> </span>)}</div> : null}
        {vm.scripts.length ? <div class="brief-tech"><small>Scripts you can learn here</small>{vm.scripts.map((s) => <span key={s.label}><span class="chip" title={s.hint}><Icon id={s.icon} /> {s.label}</span> </span>)}</div> : null}
        {vm.finale ? <p class="voice">{vm.finale}</p> : null}
        <p class="muted">
          {n.k === 'move' ? <>To move on: {n.goals}, then <b>{n.act}</b>.</> : n.k === 'won' ? 'You have already won. What is left is deciding what the company is for.' : `The finish line: ${n.target} in lifetime earnings.`}
        </p>
        <div class="wizard-foot">
          <button disabled>&lt; Back</button>
          <button class="primary" onClick={() => send(c, { t: 'briefing.seen', era: vm.era })}>Let's go &gt;</button>
        </div>
      </div>
    </div>
  );
}

function Settings({ c }: { c: KeyContext }) {
  const v = c.view;
  const s = v.settings.value;
  return (
    <div class="panel-screen wide">
      <Section caption="Display">
        <Toggle on={s.reducedMotion} label="Reduced motion: still selection boxes, no effects in the room, no cinematics" onToggle={() => (v.settings.value = { ...s, reducedMotion: !s.reducedMotion })} />
      </Section>
      <Section caption="Numbers">
        <div class="seg" role="radiogroup" aria-label="Numbers">
          {(['short', 'scientific'] as const).map((n) => (
            <button key={n} role="radio" aria-checked={s.numbers === n} class={s.numbers === n ? 'active' : ''} onClick={() => (v.settings.value = { ...s, numbers: n })}>
              {n === 'short' ? 'Short: $1.23M' : 'Scientific: $1.23e6'}
            </button>
          ))}
        </div>
        <div class="lead muted">How numbers from a million are written. Past 10^36 they are always scientific.</div>
      </Section>
      <Section caption="Sound">
        <Toggle on={!v.muted.value} label="Sound on (M)" onToggle={() => c.actions.toggleMute()} />
        {(['master', 'effects', 'ambience'] as const).map((k) => (
          <label class="row" key={k} style={{ marginTop: '6px' }}>
            <span>{k === 'master' ? 'Volume' : k === 'effects' ? 'Effects' : 'Room hum'}</span>
            <input type="range" min="0" max="100" step="5" value={Math.round(v.volume.value[k] * 100)} onInput={(e) => (v.volume.value = { ...v.volume.value, [k]: Number((e.target as HTMLInputElement).value) / 100 })} />
          </label>
        ))}
      </Section>
      <p class="muted">Settings are kept on this computer, apart from your saves.</p>
      <div class="row center"><button class="primary" onClick={() => showScreen(v, null)}>OK</button></div>
    </div>
  );
}

export function Screens({ c }: { c: KeyContext }) {
  c.store.rev.value;
  const v = c.view;
  const g = c.store.game;
  const screen = activeScreen(g, v.screen.value, v.cinematic.value);
  const close = (): void => showScreen(v, null);
  switch (screen) {
    case 'menu':
      return <div id="screen"><Dialog title="Welcome" icon="tower"><Menu c={c} /></Dialog></div>;
    case 'gameover':
      return <div id="screen"><Dialog title="Bankrupt" icon="error"><GameOver c={c} /></Dialog></div>;
    case 'won':
      return <div id="screen"><Dialog title="$1 million" icon="trophy"><Won c={c} /></Dialog></div>;
    case 'rebirth':
      return <div id="screen"><Dialog title="Sell the company" icon="moneyBag" onClose={close}><Rebirth c={c} /></Dialog></div>;
    case 'briefing':
      return <div id="screen"><Dialog title="Era Setup" icon={briefingVM(g).icon}><Briefing c={c} /></Dialog></div>;
    case 'perks':
      return <div id="screen"><Dialog title="Founder Skill Tree" icon="star" max><SkillTree c={c} vm={treeVM(g, v.selectedPerk.value, v.foundLocation.value)} /></Dialog></div>;
    case 'slots':
      return <div id="screen"><Dialog title="File: Saves" icon="floppy" onClose={() => showScreen(v, 'menu')}><SavesScreen c={c} /></Dialog></div>;
    case 'oldsave':
      return <div id="screen"><Dialog title="Saves couldn't be opened" icon="warning"><OldSave c={c} /></Dialog></div>;
    case 'settings':
      return <div id="screen"><Dialog title="Settings" icon="gear" onClose={close}><Settings c={c} /></Dialog></div>;
    case 'handbook':
      return <div id="screen"><Dialog title="Server Farm Tycoon Help" icon="help" cls="help-dlg" onClose={() => c.actions.closeHandbook()}><Help c={c} /></Dialog></div>;
    default:
      return null;
  }
}
