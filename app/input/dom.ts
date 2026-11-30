// The DOM end of input (rebuild step 7.1): turns browser events into the plain data keys.ts and pointer.ts
// take, and takes the listeners off again. No decisions are made here; those are tested without a browser.
// Since V21 the keyboard listens on the window for as long as the desktop is up (every program takes the keys),
// and the pointer listens on the room canvas only while the Server Room shows it.
import { handleKey, type Held, type KeyContext } from './keys';
import type { PointerController } from './pointer';

const LINE_MODE = 1;
const PAGE_MODE = 2;

/** An <input>, <textarea>, <select> or contenteditable element has the keyboard. */
export function inTextField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT';
}

/** A button (or a control drawn as one) has the keyboard: Space and Enter press it, as in Windows. */
export function onButton(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.tagName === 'BUTTON') return true;
  const role = target.getAttribute('role');
  return role === 'button' || role === 'menuitem' || role === 'treeitem' || role === 'checkbox' || role === 'tab';
}

/** The keyboard, on the window. Returns the function that detaches it. */
export function attachKeys(win: Window, c: KeyContext, held: Held): () => void {
  const onKeyDown = (e: KeyboardEvent): void => {
    // Space and Enter go to a button that has the keyboard (Tab put it there); otherwise they are the game's.
    const press = (e.key === ' ' || e.key === 'Enter') && onButton(e.target);
    const r = handleKey({ key: e.key, ctrl: e.ctrlKey, meta: e.metaKey, alt: e.altKey, repeat: e.repeat, inField: inTextField(e.target) || press }, c, held);
    if (r?.prevent) e.preventDefault();
  };
  // A click leaves no button holding the keyboard (Tab still reaches every button): not the one clicked, nor one
  // Tab had reached before, so Space after a click still pauses rather than pressing a button.
  const onMouseDown = (e: MouseEvent): void => {
    const t = e.target instanceof Element ? e.target.closest('button') : null;
    if (!t) return;
    e.preventDefault();
    const held = win.document.activeElement;
    if (held instanceof HTMLElement && onButton(held)) held.blur();
  };
  const onKeyUp = (e: KeyboardEvent): void => held.delete(e.key.toLowerCase());
  const onBlur = (): void => held.clear();
  win.addEventListener('keydown', onKeyDown);
  win.addEventListener('keyup', onKeyUp);
  win.addEventListener('blur', onBlur);
  win.addEventListener('mousedown', onMouseDown);
  return () => {
    win.removeEventListener('keydown', onKeyDown);
    win.removeEventListener('keyup', onKeyUp);
    win.removeEventListener('blur', onBlur);
    win.removeEventListener('mousedown', onMouseDown);
  };
}

/** Pointer and wheel on the room canvas. Returns the function that detaches them. */
export function attachPointer(canvas: HTMLCanvasElement, pointer: PointerController): () => void {
  const at = (e: PointerEvent | WheelEvent): { x: number; y: number } => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const onDown = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') {
      const p = at(e);
      pointer.touchDown(e.pointerId, p.x, p.y);
      canvas.setPointerCapture(e.pointerId);
      return;
    }
    if (pointer.down({ ...at(e), button: e.button, buttons: e.buttons, shift: e.shiftKey })) canvas.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') pointer.touchMove(e.pointerId, at(e).x, at(e).y);
    else pointer.move({ ...at(e), buttons: e.buttons });
  };
  const onUp = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') {
      pointer.touchUp(e.pointerId, at(e).x, at(e).y, e.type === 'pointercancel');
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
      return;
    }
    pointer.up({ ...at(e), button: e.button, buttons: e.buttons, type: e.type === 'pointercancel' ? 'pointercancel' : 'pointerup' });
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
  };
  const onLeave = (): void => pointer.leave();
  const onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const mode = e.deltaMode === LINE_MODE ? LINE_MODE : e.deltaMode === PAGE_MODE ? PAGE_MODE : 0;
    pointer.wheel({ ...at(e), deltaY: e.deltaY, mode });
  };
  const onContextMenu = (e: Event): void => e.preventDefault();
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('contextmenu', onContextMenu);
  return () => {
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerup', onUp);
    canvas.removeEventListener('pointercancel', onUp);
    canvas.removeEventListener('pointerleave', onLeave);
    canvas.removeEventListener('wheel', onWheel);
    canvas.removeEventListener('contextmenu', onContextMenu);
  };
}
