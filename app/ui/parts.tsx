// Small pieces several windows share (DESIGN §27.4): a goal line with its check box, an alert row with its fix,
// a piece of text with its icon and tone.
import type { KeyContext } from '../input/keys';
import type { IconId } from '../icons/index';
import { formatNumber } from '../text/format';
import type { AlertVM, GoalVM } from '../vm/hud';
import { runHud } from './shell';
import { Check, Icon, Progress, Rich, tip } from './win/kit';

/** One goal toward the next era: a check box, what it is, have / need, and a bar until it is met. */
export function Goal({ g, bar = true }: { g: GoalVM; bar?: boolean }) {
  const pct = g.need > 0 ? Math.min(100, (100 * g.have) / g.need) : 100;
  return (
    <div class="goal">
      <div class="row">
        <span><Check on={g.met} />{g.label}</span>
        <span class={`mono ${g.met ? 'pos' : 'muted'}`}>{formatNumber(Math.min(g.have, g.need))} / {formatNumber(g.need)}</span>
      </div>
      {bar && !g.met ? <Progress pct={pct} slim /> : null}
    </div>
  );
}

/** A problem and its fix: the old alert pill as a row. */
export function AlertRow({ c, a }: { c: KeyContext; a: AlertVM }) {
  const b = a.button;
  return (
    <div class={`alert-row ${a.level}`} title={tip(a.title)}>
      <Icon id={a.icon} />
      <span class="txt"><Rich text={a.text} /></span>
      {b ? <button class="small" onClick={() => runHud(c, b.action)}>{b.label}</button> : null}
    </div>
  );
}

/** Text with an optional icon, a tone and a tooltip (the view-models' TextVM). */
export function Said({ t }: { t: { text: string; tone?: string; title?: string; icon?: IconId } }) {
  return (
    <span class={t.tone ?? ''} title={tip(t.title)}>
      {t.icon ? <Icon id={t.icon} /> : null} <Rich text={t.text} />
    </span>
  );
}
