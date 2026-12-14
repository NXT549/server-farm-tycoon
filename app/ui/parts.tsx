// Small pieces several windows share (DESIGN §27.4): a goal line with its check box, an alert row with its fix,
// a piece of text with its icon and tone, a client type's badge.
import type { ComponentChildren } from 'preact';
import type { KeyContext } from '../input/keys';
import type { ClientType } from '../../content/index';
import type { IconId } from '../icons/index';
import { formatNumber } from '../text/format';
import type { AlertVM, GoalVM } from '../vm/hud';
import type { ImpactLine } from '../vm/impact';
import { BADGE_EDGE, BADGE_WASH, CLIENT_COLOUR } from '../view/palette';
import { runHud } from './shell';
import { Check, Icon, Meter } from './kit';

/** One goal toward the next era: a check box, what it is, have / need, and a bar until it is met. */
export function Goal({ g, bar = true }: { g: GoalVM; bar?: boolean }) {
  const pct = g.need > 0 ? Math.min(100, (100 * g.have) / g.need) : 100;
  return (
    <div class="goal">
      <div class="row">
        <span><Check on={g.met} />{g.label}</span>
        <span class={`num ${g.met ? 'pos' : 'muted'}`}>{formatNumber(Math.min(g.have, g.need))} / {formatNumber(g.need)}</span>
      </div>
      {bar && !g.met ? <Meter pct={pct} slim /> : null}
    </div>
  );
}

/** The Upgrade Impact box's lines (DESIGN §27.8.1): ▲ better, ▼ worse. Properties and Automation's Level tab draw them. */
export function ImpactRows({ lines }: { lines: readonly ImpactLine[] }) {
  return (
    <>
      {lines.map((l) => (
        <div class="row" key={l.label}>
          <span>{l.label}:</span>
          <span class={l.dir === 'up' ? 'pos' : l.dir === 'down' ? 'neg' : ''}>{l.dir === 'up' ? '▲ ' : l.dir === 'down' ? '▼ ' : ''}{l.value}</span>
        </div>
      ))}
    </>
  );
}

/** A problem and its fix: the old alert pill as a row. */
export function AlertRow({ c, a }: { c: KeyContext; a: AlertVM }) {
  const b = a.button;
  const auto = a.automate;
  return (
    <div class={`alert-row ${a.level}`} title={a.title}>
      <Icon id={a.icon} />
      <span class="txt">{a.text}</span>
      {b ? <button class="small" onClick={() => runHud(c, b.action)}>{b.label}</button> : null}
      {auto ? <button class="small" title={auto.title} onClick={() => runHud(c, auto.action)}><Icon id="tasks" /> {auto.label}</button> : null}
    </div>
  );
}

/** Text with an optional icon, a tone and a tooltip (the view-models' TextVM). */
export function Said({ t }: { t: { text: string; tone?: string; title?: string; icon?: IconId } }) {
  return (
    <span class={t.tone ?? ''} title={t.title}>
      {t.icon ? <Icon id={t.icon} /> : null} {t.text}
    </span>
  );
}

/**
 * Two columns of group boxes on a wide main window (M111), stacked on a narrow one, left first. Explicit columns, not
 * CSS multi-column: that broke a group box across columns and threw the first group's caption to the top.
 */
export function PaneCols({ left, right }: { left: ComponentChildren; right: ComponentChildren }) {
  return (
    <div class="pane-cols">
      <div class="pane-col">{left}</div>
      <div class="pane-col">{right}</div>
    </div>
  );
}

/** A client type's badge: its name in the type's colour (CLIENT_COLOUR), the type's rule in the row's tooltip. */
export function ClientBadge({ type, label }: { type: ClientType; label: string }) {
  const hue = CLIENT_COLOUR[type];
  return <span class="client-badge" style={{ color: hue, background: `${hue}${BADGE_WASH}`, borderColor: `${hue}${BADGE_EDGE}` }}>{label}</span>;
}
