// The HQ window's Room view (DESIGN §27.2): the whole room, live, in a small canvas, for when another program has
// the main window. Same renderer as the Server Room, with a camera that fits the room and nothing in hand; a click
// opens the Server Room.
import { useEffect, useRef } from 'preact/hooks';
import { fitCamera } from '../../canvas/fit';
import { RoomRenderer, type Scene } from '../../canvas/renderer';
import type { KeyContext } from '../../input/keys';
import { setProgram } from '../shell';
import { addFrameHook } from '../Stage';

export function RoomView({ c }: { c: KeyContext }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return undefined;
    const r = new RoomRenderer(canvas, () => performance.now());
    return addFrameHook((dtMs, now) => {
      const box = canvas.getBoundingClientRect();
      if (box.width < 1 || box.height < 1) return;
      const g = c.store.game;
      const viewport = { w: box.width, h: box.height };
      const scene: Scene = {
        camera: fitCamera(g.world.room, viewport, window.devicePixelRatio || 1),
        viewport,
        overlay: 'none',
        selection: c.view.selection.value,
        tool: { kind: 'idle' },
        hover: null,
        still: c.view.settings.value.reducedMotion,
      };
      r.draw(g, scene, { now, dtMs });
    });
  }, [c]);
  return <canvas class="room-mini" ref={ref} title="Open the Server Room" onClick={() => setProgram(c.view, 'room')} />;
}
