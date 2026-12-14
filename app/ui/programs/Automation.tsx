// The Automation program (V22, DESIGN §28.6, M106), drawn as Windows 98's Scheduled Tasks: the scripts in a list
// (status, level boxes, fee, chores done today) under a header with the automation level, Hands-off, the fees and
// the next era's automation goal, and the selected script's property sheet: General, Level and History. The
// view-model (app/vm/automation.ts) decides everything; this draws it.
import { BALANCE } from '../../../content/index';
import type { KeyContext } from '../../input/keys';
import type { ScriptTab } from '../../view/state';
import { automationVM, type ScriptRowVM, type ScriptSheetVM, type ScriptStatus } from '../../vm/automation';
import { Btn } from '../Btn';
import { Goal, ImpactRows } from '../parts';
import { Section, Icon, Meter, Tabs, type TabDef } from '../kit';

const TABS: readonly TabDef<ScriptTab>[] = [
  { id: 'general', label: 'General' },
  { id: 'level', label: 'Level' },
  { id: 'history', label: 'History' },
];

/** How a status reads in the list: a script that is learned but off wants you. */
const TONE: Record<ScriptStatus, string> = { locked: 'muted', learning: '', off: 'warn-text', running: 'pos' };

/** A script's level as boxes, filled up to its level. */
function LevelBoxes({ level }: { level: number }) {
  const max = BALANCE.automation.maxLevel;
  return (
    <span class="lvl-boxes" title={level > 0 ? `Level ${level} of ${max}` : 'Not learned yet'} aria-label={`Level ${level} of ${max}`}>
      {Array.from({ length: max }, (_, i) => <i key={i} class={i < level ? 'on' : ''} />)}
    </span>
  );
}

function Row({ c, r }: { c: KeyContext; r: ScriptRowVM }) {
  const pick = (): void => void (c.view.script.value = r.id);
  return (
    <tr class={r.selected ? 'sel' : ''} onClick={pick}>
      <td><Icon id={r.icon} /> {r.name}</td>
      <td class={r.selected ? '' : TONE[r.status]}>{r.statusText}</td>
      <td><LevelBoxes level={r.level} /></td>
      <td class="num">{r.fee}</td>
      <td class="num">{r.today > 0 ? r.today : ''}</td>
    </tr>
  );
}

function General({ c, s }: { c: KeyContext; s: ScriptSheetVM }) {
  const g = s.general;
  return (
    <>
      <div class="lead">{g.does}</div>
      <div class="row"><span>Status</span><b>{g.status}</b></div>
      {g.always ? <div class="muted">{g.always}</div> : null}
      {g.toggle ? <div class="actions"><Btn c={c} b={g.toggle} /></div> : null}
      {g.learn ? (
        <Section caption="Learning it">
          <div>{g.learn.hint}</div>
          <Meter pct={g.learn.pct} title={`${g.learn.pct}% learned`} />
          <div class="row"><span>Progress</span><b class="num">{g.learn.have}</b></div>
          <div class="muted">{g.learn.research}</div>
          {g.learn.opens ? <div class="muted">{g.learn.opens}</div> : null}
        </Section>
      ) : null}
      {g.lesson ? <div class="voice">{g.lesson}</div> : null}
      {g.done ? <div class="muted">{g.done}</div> : null}
    </>
  );
}

function Level({ c, s }: { c: KeyContext; s: ScriptSheetVM }) {
  const l = s.level;
  return (
    <>
      <div class="row"><b>{l.head}</b><LevelBoxes level={l.level} /></div>
      <Section caption="Upgrade Impact" class="impact">
        <ImpactRows lines={l.lines} />
        {l.rule ? <div class="lead pos">{l.rule}</div> : null}
      </Section>
      {l.note ? <div class="muted">{l.note}</div> : null}
      {l.buy ? <div class="actions"><Btn c={c} b={l.buy} /></div> : null}
    </>
  );
}

function History({ s }: { s: ScriptSheetVM }) {
  const h = s.history;
  return (
    <div class="log-lines auto-history">
      {h.lines.length ? (
        h.lines.map((l, i) => (
          <div class="ln script" key={i}>
            <span class="who">{l.stamp}</span> {l.text}
          </div>
        ))
      ) : (
        <div class="empty">{h.empty}</div>
      )}
    </div>
  );
}

function Sheet({ c, s }: { c: KeyContext; s: ScriptSheetVM }) {
  return (
    <div class="auto-sheet">
      <div class="auto-title">
        <Icon id={s.icon} big />
        <b>{s.name}</b>
      </div>
      <Tabs tabs={TABS} active={s.tab} onPick={(t) => (c.view.scriptTab.value = t)}>
        {s.tab === 'general' ? <General c={c} s={s} /> : s.tab === 'level' ? <Level c={c} s={s} /> : <History s={s} />}
      </Tabs>
    </div>
  );
}

export function Automation({ c }: { c: KeyContext }) {
  c.store.rev.value; // follow the game: a component that reads a signal is skipped when its parent re-renders
  const vm = automationVM(c.store.game, c.view.script.value, c.view.scriptTab.value, c.view.log.value);
  const h = vm.head;
  return (
    <div class="automation">
      <Section caption="Automation" class="auto-head">
        <div class="auto-stats">
          <span class="auto-level">
            <span>Automation level <b class="num">{h.level}</b></span>
            <Meter pct={h.levelPct} slim title={`Automation level ${h.level}: the sum of your scripts' levels`} />
          </span>
          <span title="The share of yesterday's chores your scripts did">Hands-off <b class="num">{h.handsOff}</b></span>
          <span title="What running scripts cost">Fees <b class="num">{h.fee}</b></span>
        </div>
        {h.goal ? (
          <div class="auto-goal">
            <span class="muted">Toward {h.goal.era}:</span>
            <Goal g={h.goal.vm} />
          </div>
        ) : null}
        <div class="muted">{h.lightsOut}</div>
      </Section>
      <div class="listview auto-list">
        <table>
          <thead>
            <tr><th>Script</th><th>Status</th><th>Level</th><th class="num">Fee</th><th class="num">Today</th></tr>
          </thead>
          <tbody>
            {vm.rows.map((r) => <Row key={r.id} c={c} r={r} />)}
          </tbody>
        </table>
      </div>
      <Sheet c={c} s={vm.sheet} />
    </div>
  );
}
