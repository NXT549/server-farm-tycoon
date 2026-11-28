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

/** The keyboard, on the window. Returns the function that detaches it. */
export function attachKeys(win: Window, c: KeyContext, held: Held): () => void {
  const onKeyDown = (e: KeyboardEvent): void => {
    const r = handleKey({ key: e.key, ctrl: e.ctrlKey, meta: e.metaKey, alt: e.altKey, repeat: e.repeat, inField: inTextField(e.target) }, c, held);
    if (r?.prevent) e.preventDefault();
  };
  const onKeyUp = (e: KeyboardEvent): void => held.delete(e.key.toLowerCase());
  const onBlur = (): void => held.clear();
  win.addEventListener('keydown', onKeyDown);
  win.addEventListener('keyup', onKeyUp);
  win.addEventListener('blur', onBlur);
  return () => {
    win.removeEventListener('keydown', onKeyDown);
    win.removeEventListener('keyup', onKeyUp);
    win.removeEventListener('blur', onBlur);
  };
}

/** Pointer and wheel on the room canvas. Returns the function that detaches them. */
export function attachPointer(canvas: HTMLCanvasElement, pointer: PointerController): () => void {
  const at = (e: PointerEvent | WheelEvent): { x: number; y: number } => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const onDown = (e: PointerEvent): void => {
    if (pointer.down({ ...at(e), button: e.button, buttons: e.buttons, shift: e.shiftKey })) canvas.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent): void => pointer.move({ ...at(e), buttons: e.buttons });
  const onUp = (e: PointerEvent): void => {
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
