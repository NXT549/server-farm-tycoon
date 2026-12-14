// The console kit (DESIGN §30.3, decision LK1): the small components every program, dialog and the shell are built
// from, in the dark console look. They draw; they decide nothing (the view-models do). Each replaces a piece of V21's
// Windows 98 kit: Panel for Window, Section for Group, Meter for Progress, Stat for the LCD, Toggle for the check box.
// Styles: app/styles/kit.css.
import type { ComponentChildren } from 'preact';
import { drawingOf, ICON_GRID, type IconId } from '../../icons/index';

const VIEW_BOX = `0 0 ${ICON_GRID} ${ICON_GRID}`;

/**
 * An icon in the text's colour (DESIGN §30.4, decision LK2): its vector drawing inline, 16 px, or 32 px with `big`.
 * The stylesheet strokes it (tokens.css `.ico`), so a button's state, an alert's level or the era's accent colours it.
 */
export function Icon({ id, big = false, title }: { id: IconId; big?: boolean; title?: string }) {
  const d = drawingOf(id);
  const px = big ? 32 : 16;
  return (
    <svg class={big ? 'ico x2' : 'ico'} viewBox={VIEW_BOX} width={px} height={px} aria-hidden="true" focusable="false" data-icon={id}>
      {title ? <title>{title}</title> : null}
      {d.wash ? <path class="wash" d={d.wash} /> : null}
      {d.line ? <path d={d.line} /> : null}
      {d.solid ? <path class="solid" d={d.solid} /> : null}
    </svg>
  );
}

export interface PanelProps {
  title: string;
  icon?: IconId;
  class?: string;
  /** A close button in the head, shown when given (Escape does the same where the panel is a dialog). */
  onClose?: () => void;
  /** Controls at the right of the head. */
  actions?: ComponentChildren;
  /** The body has no padding and no scroll of its own (the program lays itself out). */
  flush?: boolean;
  /** A strip under the body: a program's status fields. */
  status?: ComponentChildren;
  children?: ComponentChildren;
  bodyClass?: string;
  id?: string;
}

/** A panel: a head with its icon, title and controls, a body, and an optional status strip. */
export function Panel(p: PanelProps) {
  return (
    <section class={`panel ${p.class ?? ''}`} id={p.id} aria-label={p.title}>
      <header class="panel-head">
        {p.icon ? <Icon id={p.icon} /> : null}
        <h2 class="panel-title">{p.title}</h2>
        {p.actions ? <div class="panel-actions">{p.actions}</div> : null}
        {p.onClose ? (
          <button class="icon ghost panel-close" title="Close (Esc)" aria-label="Close" onClick={p.onClose}>
            <Icon id="cross" />
          </button>
        ) : null}
      </header>
      <div class={`panel-body ${p.flush ? 'flush' : ''} ${p.bodyClass ?? ''}`}>{p.children}</div>
      {p.status ? <footer class="panel-foot">{p.status}</footer> : null}
    </section>
  );
}

/** A card with a small caption: one topic inside a program or a dialog. */
export function Section({ caption, children, class: cls = '' }: { caption?: ComponentChildren; children?: ComponentChildren; class?: string }) {
  return (
    <section class={`sec ${cls}`}>
      {caption !== undefined ? <h3 class="sec-cap">{caption}</h3> : null}
      {children}
    </section>
  );
}

export interface TabDef<T extends string> {
  id: T;
  label: string;
  icon?: IconId;
}

/** Tabs over a body; the strip wraps on a narrow screen (UI9). */
export function Tabs<T extends string>({ tabs, active, onPick, children, class: cls = '' }: { tabs: readonly TabDef<T>[]; active: T; onPick: (id: T) => void; children?: ComponentChildren; class?: string }) {
  return (
    <div class={`tabbed ${cls}`}>
      <div class="tabs" role="tablist">
        {tabs.map((t) => (
          <button key={t.id} role="tab" aria-selected={t.id === active} class={t.id === active ? 'active' : ''} onClick={() => onPick(t.id)}>
            {t.icon ? <Icon id={t.icon} /> : null}
            {t.label}
          </button>
        ))}
      </div>
      <div class="tab-body" role="tabpanel">{children}</div>
    </div>
  );
}

export type Tone = '' | 'ok' | 'warn' | 'bad';

/** A meter, 0–100, filled in its tone with a glow at its head. */
export function Meter({ pct, tone = '', slim = false, title }: { pct: number; tone?: Tone | 'gold'; slim?: boolean; title?: string }) {
  const w = Math.max(0, Math.min(100, pct));
  return (
    <div class={`meter ${tone} ${slim ? 'slim' : ''}`} title={title} role="progressbar" aria-valuenow={Math.round(w)} aria-valuemin={0} aria-valuemax={100}>
      <i style={{ width: `${w}%` }} />
    </div>
  );
}

/** A big number with its label: the readouts the console is played by. */
export function Stat({ label, value, sub, tone = '', title, class: cls = '' }: { label: ComponentChildren; value: ComponentChildren; sub?: ComponentChildren; tone?: string; title?: string; class?: string }) {
  return (
    <div class={`stat ${cls}`} title={title}>
      <span class="stat-label">{label}</span>
      <b class={`stat-value ${tone}`}>{value}</b>
      {sub !== undefined ? <span class="stat-sub">{sub}</span> : null}
    </div>
  );
}

/** A read-only tick (a goal met or not). */
export function Check({ on, title }: { on: boolean; title?: string }) {
  return <span class={`check ${on ? 'done' : ''}`} role="img" aria-label={on ? 'done' : 'not yet'} title={title} />;
}

/** A switch with its label, for an on/off choice. */
export function Toggle({ on, label, onToggle }: { on: boolean; label: ComponentChildren; onToggle: () => void }) {
  const press = (e: KeyboardEvent): void => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      onToggle();
    }
  };
  return (
    <span class="toggle" tabIndex={0} role="switch" aria-checked={on ? 'true' : 'false'} onClick={onToggle} onKeyDown={press}>
      <span class={`switch ${on ? 'on' : ''}`} />
      {label}
    </span>
  );
}

/** A small count or word on a pill. */
export function Badge({ children, tone = '', title }: { children: ComponentChildren; tone?: Tone | 'info' | 'gold'; title?: string }) {
  return (
    <span class={`badge-pill ${tone}`} title={title}>
      {children}
    </span>
  );
}

/** A small line chart of recent values (the top bar's income): drawn to fit, newest at the right. */
export function Sparkline({ values, title, class: cls = '' }: { values: readonly number[]; title?: string; class?: string }) {
  const W = 64;
  const H = 18;
  if (values.length < 2) return <svg class={`spark ${cls}`} width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true" />;
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of values) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const span = hi - lo || 1;
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * W).toFixed(1)},${(H - 1 - ((v - lo) / span) * (H - 2)).toFixed(1)}`).join(' ');
  return (
    <svg class={`spark ${cls}`} width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      {title ? <title>{title}</title> : null}
      <polyline points={pts} />
    </svg>
  );
}
