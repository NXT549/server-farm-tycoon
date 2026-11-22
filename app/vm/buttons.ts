// A button that sends a command (rebuild step 8.4). Every panel button is one of these: the command it sends, the
// label, and the tooltip, which becomes the reason when the command would be refused right now. A refused button
// looks off but still works: pressing it says why (the legacy panels did the same). Pure, no preact.
import { check, type Command, type Game } from '../../core/index';
import { reasonText } from '../text/en';

export interface ButtonVM {
  label: string;
  title: string;
  /** The command would be refused now. */
  off: boolean;
  cmd: Command;
  /** Which style: the panel's one main action, a quiet one, or a destructive one. */
  style?: 'primary' | 'ghost' | 'danger';
}

export interface ChipVM extends ButtonVM {
  /** This is what it does now. */
  active: boolean;
}

/** A command button; the refusal, if any, replaces the tooltip. */
export function buttonFor(g: Game, cmd: Command, label: string, title: string, style?: ButtonVM['style']): ButtonVM {
  const reason = check(g, cmd);
  return { label, title: reason ? reasonText(reason, cmd.t) : title, off: reason !== null, cmd, ...(style ? { style } : {}) };
}
