// The pointer (rebuild step 7.3, docs/ARCHITECTURE.md §2.4): pan, zoom, hover, click. The controller
// takes plain event data in canvas pixels, so it is tested without a browser; attachPointer() in the
// shell turns DOM events into those calls.
//
//   left click    the tool in hand: select, place, or lay a cable (tools.clickTile)
//   right drag    pan the camera
//   right click   (not a drag) one step back, as Esc
//   wheel         zoom around the cursor
import { BALANCE } from '../../content/index';
import type { Reason } from '../../core/index';
import type { Store } from '../store';
import type { View } from '../view/state';
import { dragTo, screenToTile, wheelZoom, type WheelAcc } from './camera';
import { cancel, clickTile } from './tools';

const RIGHT_BUTTON = 2;
/** PointerEvent.buttons is a bit mask; the secondary button is bit 2, the same value as its index. */
const RIGHT_BUTTON_MASK = RIGHT_BUTTON;

export interface PointerInfo {
  /** Canvas pixels. */
  x: number;
  y: number;
  button?: number;
  buttons?: number;
  shift?: boolean;
}

export interface WheelInfo {
  x: number;
  y: number;
  deltaY: number;
  /** WheelEvent.deltaMode: 0 pixels, 1 lines, 2 pages. */
  mode: 0 | 1 | 2;
}

export class PointerController {
  private drag: { x: number; y: number; camX: number; camY: number; moved: boolean } | null = null;
  /** The last pointer position, so the hover tile can follow camera moves made by keys. */
  private at: { x: number; y: number } | null = null;
  /** Wheel travel not yet a zoom step (the zoom moves in whole steps, DESIGN §27.6). */
  private readonly wheelAcc: WheelAcc = { px: 0 };

  /** Called when a click made a command the core refused (the shell turns it into a notice). */
  constructor(
    private readonly store: Store,
    private readonly view: View,
    private readonly onRefused: (r: Reason) => void = () => undefined,
  ) {}

  get dragging(): boolean {
    return this.drag !== null;
  }

  /** Re-derives the hovered tile after any camera change, so the ghost stays under the cursor. */
  refreshHover(): void {
    this.view.hover.value = this.at ? screenToTile(this.view.camera, this.at.x, this.at.y) : null;
  }

  /** True when the shell should capture the pointer (a pan began). */
  down(e: PointerInfo): boolean {
    this.at = { x: e.x, y: e.y };
    if (this.view.stage.value === 'map') return false; // the Network map is to look at (DESIGN §25.5)
    if (e.button === RIGHT_BUTTON) {
      this.drag = { x: e.x, y: e.y, camX: this.view.camera.x, camY: this.view.camera.y, moved: false };
      return true;
    }
    if (e.button !== 0) return false;
    const t = screenToTile(this.view.camera, e.x, e.y);
    const refused = clickTile(this.store, this.view, { x: t.x, y: t.y, shift: e.shift === true });
    if (refused) this.onRefused(refused);
    return false;
  }

  move(e: PointerInfo): void {
    this.at = { x: e.x, y: e.y };
    if (this.drag && ((e.buttons ?? 0) & RIGHT_BUTTON_MASK) === 0) this.drag = null; // released outside our view
    if (this.drag) {
      if (Math.abs(e.x - this.drag.x) + Math.abs(e.y - this.drag.y) > BALANCE.ui.dragThresholdPx) this.drag.moved = true;
      if (this.drag.moved) dragTo(this.view.camera, this.drag, e.x, e.y, this.store.game.world.room, this.view.viewport);
    }
    this.refreshHover();
  }

  /** pointerup and pointercancel. */
  up(e: PointerInfo & { type?: 'pointerup' | 'pointercancel' }): void {
    if (!this.drag || ((e.buttons ?? 0) & RIGHT_BUTTON_MASK) !== 0) return;
    // A right-click without dragging cancels build mode (spec §5).
    if (e.type !== 'pointercancel' && e.button === RIGHT_BUTTON && !this.drag.moved) cancel(this.view);
    this.drag = null;
  }

  leave(): void {
    if (this.drag) return; // keep panning under pointer capture
    this.at = null;
    this.view.hover.value = null;
  }

  wheel(e: WheelInfo): void {
    wheelZoom(this.view.camera, e.deltaY, e.mode, e.x, e.y, this.store.game.world.room, this.view.viewport, this.wheelAcc);
    this.at = { x: e.x, y: e.y };
    this.refreshHover();
  }
}
