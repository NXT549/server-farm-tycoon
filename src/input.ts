// Mouse and keyboard: camera pan/zoom, hotkeys, placement and selection.
// Never edits GameState directly; goes through actions via game.dispatch.
import { BALANCE } from './balance';
import { linkNodes, placeEntity, setSpeed } from './actions';
import { hotkeyToKind } from './entities';
import type { Game } from './game';
import { centerCamera, clampCamera, screenToTile, screenToWorld } from './render/canvas';
import { activeScreen } from './render/screens';
import { startBuild, toggleCableTool } from './render/ui';
import { isNode } from './sim/network';
import { entityAt, type Speed } from './state';

const PAN_KEYS: Record<string, [number, number]> = {
  w: [0, -1], arrowup: [0, -1],
  s: [0, 1], arrowdown: [0, 1],
  a: [-1, 0], arrowleft: [-1, 0],
  d: [1, 0], arrowright: [1, 0],
};

const MS_PER_SECOND = 1000;
const RIGHT_BUTTON_MASK = 2; // PointerEvent.buttons bit for the secondary button

export interface Input {
  /** Per-frame update for held keys (pan). */
  update(dtMs: number): void;
}

/** Zooms by `factor` around the middle of the room view, as the wheel zooms around the cursor (QOL). */
function zoomAtCentre(game: Game, factor: number): void {
  const { ui } = game;
  const cx = ui.canvasW / 2;
  const cy = ui.canvasH / 2;
  const before = screenToWorld(game, cx, cy);
  const c = ui.camera;
  c.zoom = Math.min(BALANCE.room.zoomMax, Math.max(BALANCE.room.zoomMin, c.zoom * factor));
  c.x = before.x - cx / c.zoom;
  c.y = before.y - cy / c.zoom;
  clampCamera(game);
}

export function attachInput(game: Game, canvas: HTMLCanvasElement, onToggleDebug: () => void): Input {
  const held = new Set<string>();
  let drag: { x: number; y: number; camX: number; camY: number; moved: boolean } | null = null;
  /** Last pointer position in canvas pixels, so the hover tile can follow camera moves. */
  let pointer: { x: number; y: number } | null = null;

  const local = (e: MouseEvent) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  /** Re-derives the hovered tile after any camera change, so the ghost stays under the cursor. */
  const refreshHover = () => {
    game.ui.hoverTile = pointer ? screenToTile(game, pointer.x, pointer.y) : null;
  };

  const changeSpeed = (speed: Speed) => {
    if (speed > 0) game.ui.lastSpeed = speed as 1 | 2 | 4;
    game.dispatch(setSpeed(game.state, speed));
  };

  const cancel = () => {
    if (game.ui.cableMode) {
      // Esc first drops the cable in hand, then leaves the tool (DESIGN §23.1).
      if (game.ui.cableFrom !== null) game.ui.cableFrom = null;
      else game.ui.cableMode = false;
    } else if (game.ui.confirmCancelId !== null) game.ui.confirmCancelId = null;
    else if (game.ui.buildKind) game.ui.buildKind = null;
    else game.ui.selectedId = null;
  };

  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    // A rebirth cinematic eats every key; Space, Enter and Esc skip it (DESIGN §17.3).
    if (game.ui.cinematic) {
      if (e.key === ' ' || e.key === 'Enter' || e.key === 'Escape') {
        e.preventDefault();
        game.acts['skip-cinematic']?.({}, document.body);
      }
      return;
    }
    // The Handbook closes with Esc or B (DESIGN §21).
    if (game.ui.screen === 'handbook' && (e.key === 'Escape' || e.key.toLowerCase() === 'b')) {
      game.acts['hb-close']?.({}, document.body);
      return;
    }
    if (activeScreen(game) !== null) return; // menus and end screens are modal
    const key = e.key.toLowerCase();
    if (key === 'escape') return cancel();
    // Leave browser shortcuts (Ctrl+1, Cmd+A, Alt+Left…) alone.
    if (e.ctrlKey || e.metaKey || e.altKey) {
      held.clear();
      return;
    }
    if (key in PAN_KEYS) {
      held.add(key);
      e.preventDefault();
      return;
    }
    if (e.repeat) return;
    switch (key) {
      case ' ':
        e.preventDefault();
        changeSpeed(game.state.speed === 0 ? game.ui.lastSpeed : 0);
        return;
      case '1':
        changeSpeed(1);
        return;
      case '2':
        changeSpeed(2);
        return;
      case '3':
        changeSpeed(4);
        return;
      case '`':
        onToggleDebug();
        return;
      case 'home':
        // Recentres the room at 1× (QOL): the view never drifts out of reach.
        game.ui.camera.zoom = 1;
        centerCamera(game);
        clampCamera(game);
        return;
      case '+':
      case '=':
        zoomAtCentre(game, BALANCE.ui.zoomKeyStep);
        return;
      case '-':
      case '_':
        zoomAtCentre(game, 1 / BALANCE.ui.zoomKeyStep);
        return;
      case 'p':
        game.ui.overlay = game.ui.overlay === 'power' ? 'none' : 'power';
        return;
      case 'h':
        game.ui.overlay = game.ui.overlay === 'heat' ? 'none' : 'heat';
        return;
      case 'b':
        game.acts['open-handbook']?.({}, document.body);
        return;
      case 'k':
        toggleCableTool(game);
        return;
      case 'm':
        game.audio.setSettings({ muted: !game.audio.settings.muted });
        game.toast('info', game.audio.settings.muted ? 'Sound off (M)' : 'Sound on (M)');
        return;
    }
    const kind = hotkeyToKind(key);
    if (kind) startBuild(game, kind);
  });
  window.addEventListener('keyup', (e) => held.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => held.clear());

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('pointerdown', (e) => {
    const p = local(e);
    pointer = p;
    if (game.ui.view === 'map') return; // the Network map is to look at (DESIGN §25.5)
    if (e.button === 2) {
      drag = { x: p.x, y: p.y, camX: game.ui.camera.x, camY: game.ui.camera.y, moved: false };
      canvas.setPointerCapture(e.pointerId);
      return;
    }
    if (e.button !== 0) return;
    const t = screenToTile(game, p.x, p.y);
    const { ui } = game;
    if (ui.cableMode) {
      // Cable tool: the first click picks a node, each next click lays a cable from it and moves on.
      const node = entityAt(game.state, t.x, t.y);
      if (!node || !isNode(node.kind)) return;
      ui.selectedId = node.id;
      if (ui.cableFrom === null || ui.cableFrom === node.id) {
        ui.cableFrom = ui.cableFrom === node.id ? null : node.id;
        return;
      }
      if (game.dispatch(linkNodes(game.state, ui.cableFrom, node.id))) {
        game.audio.play('place');
        ui.cableFrom = node.id;
      }
      return;
    }
    if (ui.buildKind) {
      const placed = game.dispatch(placeEntity(game.state, ui.buildKind, t.x, t.y));
      if (placed) game.audio.play('place');
      if (placed && !e.shiftKey) {
        // Without Shift, leave build mode and select what was just placed (spec §5).
        ui.buildKind = null;
        ui.selectedId = entityAt(game.state, t.x, t.y)?.id ?? null;
        }
      return;
    }
    const hit = entityAt(game.state, t.x, t.y);
    ui.selectedId = hit?.id ?? null;
  });

  const endDrag = (e: PointerEvent) => {
    if (!drag || (e.buttons & RIGHT_BUTTON_MASK) !== 0) return;
    // A right-click without dragging cancels build mode (spec §5).
    if (e.type === 'pointerup' && e.button === 2 && !drag.moved) cancel();
    drag = null;
  };

  canvas.addEventListener('pointermove', (e) => {
    const p = local(e);
    pointer = p;
    if (drag && (e.buttons & RIGHT_BUTTON_MASK) === 0) drag = null; // released outside our view
    if (drag) {
      const dx = p.x - drag.x;
      const dy = p.y - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > BALANCE.ui.dragThresholdPx) drag.moved = true;
      if (drag.moved) {
        game.ui.camera.x = drag.camX - dx / game.ui.camera.zoom;
        game.ui.camera.y = drag.camY - dy / game.ui.camera.zoom;
        clampCamera(game);
      }
    }
    refreshHover();
  });

  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('lostpointercapture', (e) => {
    if (drag && (e.buttons & RIGHT_BUTTON_MASK) === 0) drag = null;
  });

  canvas.addEventListener('pointerleave', () => {
    if (drag) return; // keep panning under pointer capture
    pointer = null;
    game.ui.hoverTile = null;
  });

  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const p = local(e);
      // Normalise line/page deltas (e.g. Firefox mouse wheels) to pixels.
      const deltaPx =
        e.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? e.deltaY * BALANCE.ui.wheelLinePx
          : e.deltaMode === WheelEvent.DOM_DELTA_PAGE
            ? e.deltaY * game.ui.canvasH
            : e.deltaY;
      const before = screenToWorld(game, p.x, p.y);
      const c = game.ui.camera;
      const z = c.zoom * Math.exp(-deltaPx * BALANCE.ui.zoomPerWheelUnit);
      c.zoom = Math.min(BALANCE.room.zoomMax, Math.max(BALANCE.room.zoomMin, z));
      // Zoom around the cursor.
      c.x = before.x - p.x / c.zoom;
      c.y = before.y - p.y / c.zoom;
      clampCamera(game);
      pointer = p;
      refreshHover();
    },
    { passive: false },
  );

  return {
    update(dtMs: number) {
      let dx = 0;
      let dy = 0;
      for (const key of held) {
        const v = PAN_KEYS[key];
        if (v) {
          dx += v[0];
          dy += v[1];
        }
      }
      if (!dx && !dy) return;
      const step = (BALANCE.ui.panSpeedPx * Math.min(dtMs, BALANCE.ui.maxFrameMs)) / MS_PER_SECOND / game.ui.camera.zoom;
      game.ui.camera.x += dx * step;
      game.ui.camera.y += dy * step;
      clampCamera(game);
      refreshHover();
    },
  };
}
