// The Windows 98 control kit (DESIGN §27.3, decision V21): small components the programs, the desktop and the
// dialogs are built from. They draw; they decide nothing (the view-models do). Styles: app/styles/controls.css
// and desktop.css.
import type { ComponentChildren } from 'preact';
import { iconUrl, type IconId } from '../../icons/index';
import { lcdImage } from '../../icons/lcd';
import { plainText, richParts } from '../../icons/emoji';

/** A 16×16 pixel icon, or 32×32 with `big`. */
export function Icon({ id, big = false, title }: { id: IconId; big?: boolean; title?: string }) {
  return <img class={big ? 'ico x2' : 'ico'} src={iconUrl(id, big ? 32 : 16)} width={big ? 32 : 16} height={big ? 32 : 16} alt="" draggable={false} {...(title ? { title } : {})} />;
}

/** Text the player reads, with any emoji drawn as its pixel icon (the bridge in app/icons/emoji.ts). */
export function Rich({ text }: { text: string }) {
  const parts = richParts(text);
  if (parts.length === 1 && parts[0]?.k === 'text') return <>{parts[0].text}</>;
  return (
    <span class="rich">
      {parts.map((p, i) => (p.k === 'text' ? <span key={i}>{p.text}</span> : <Icon key={i} id={p.id} />))}
    </span>
  );
}

/** A tooltip: tooltips can't hold an image, so any emoji is dropped. */
export function tip(text: string | undefined): string | undefined {
  return text === undefined ? undefined : plainText(text);
}

export interface WindowProps {
  title: string;
  icon?: IconId;
  /** The title bar is grey when another window has the focus. */
  inactive?: boolean;
  class?: string;
  /** Caption buttons: each is shown when its handler is given. */
  onMin?: () => void;
  onMax?: () => void;
  onClose?: () => void;
  maximised?: boolean;
  /** The body has no padding and no scroll of its own (the program lays itself out). */
  flush?: boolean;
  menu?: ComponentChildren;
  status?: ComponentChildren;
  children?: ComponentChildren;
  bodyClass?: string;
  id?: string;
}

/** A window: navy title bar with its icon and caption buttons, an optional menu bar and status bar. */
export function Window(p: WindowProps) {
  return (
    <section class={`win ${p.class ?? ''}`} id={p.id} aria-label={p.title}>
      <header class={`win-title ${p.inactive ? 'inactive' : ''}`}>
        {p.icon ? <Icon id={p.icon} /> : null}
        <span class="win-title-text">{p.title}</span>
        <span class="win-caps">
          {p.onMin ? <button class="cap min" title="Minimise" aria-label="Minimise" onClick={p.onMin} /> : null}
          {p.onMax ? <button class={`cap ${p.maximised ? 'restore' : 'max'}`} title={p.maximised ? 'Restore' : 'Maximise'} aria-label={p.maximised ? 'Restore' : 'Maximise'} onClick={p.onMax} /> : null}
          {p.onClose ? <button class="cap close" title="Close" aria-label="Close" onClick={p.onClose} /> : null}
        </span>
      </header>
      {p.menu ? <nav class="win-menu">{p.menu}</nav> : null}
      <div class={`win-body ${p.flush ? 'flush' : ''} ${p.bodyClass ?? ''}`}>{p.children}</div>
      {p.status ? <footer class="win-status">{p.status}</footer> : null}
    </section>
  );
}

/** An etched group box with a caption. */
export function Group({ caption, children, class: cls = '' }: { caption: ComponentChildren; children?: ComponentChildren; class?: string }) {
  return (
    <fieldset class={`group ${cls}`}>
      <legend>{caption}</legend>
      {children}
    </fieldset>
  );
}

export interface TabDef<T extends string> {
  id: T;
  label: string;
  icon?: IconId;
}

/** Property-sheet tabs; the body is the children. */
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

/** A segmented progress bar, 0–100. */
export function Progress({ pct, tone = '', slim = false, title }: { pct: number; tone?: '' | 'warn' | 'bad' | 'ok'; slim?: boolean; title?: string }) {
  const w = Math.max(0, Math.min(100, pct));
  return (
    <div class={`progress ${tone} ${slim ? 'slim' : ''}`} title={tip(title)} role="progressbar" aria-valuenow={Math.round(w)} aria-valuemin={0} aria-valuemax={100}>
      <i style={{ width: `${w}%` }} />
    </div>
  );
}

/** A sunken black panel with green digits. */
export function Lcd({ children, class: cls = '', title }: { children: ComponentChildren; class?: string; title?: string }) {
  return <div class={`lcd ${cls}`} title={tip(title)}>{children}</div>;
}

/** A number in the LCD's seven-segment pixels (app/icons/lcd.ts), at twice their size; read out as the number. */
export function LcdDigits({ text }: { text: string }) {
  const img = lcdImage(text);
  return <img class="px lcd-digits" src={img.url} width={img.w * 2} height={img.h * 2} alt={text} draggable={false} />;
}

/** A read-only check box (a goal met or not). */
export function Check({ on, title }: { on: boolean; title?: string }) {
  return <span class={`check ${on ? 'done' : ''}`} role="img" aria-label={on ? 'done' : 'not yet'} title={tip(title)} />;
}

/** A labelled check box the player can click. */
export function CheckBox({ on, label, onToggle }: { on: boolean; label: ComponentChildren; onToggle: () => void }) {
  const press = (e: KeyboardEvent): void => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      onToggle();
    }
  };
  return (
    <span class="checklabel" tabIndex={0} role="checkbox" aria-checked={on ? 'true' : 'false'} onClick={onToggle} onKeyDown={press}>
      <span class={`checkbox ${on ? 'on' : ''}`} />
      {label}
    </span>
  );
}
