// The stage (rebuild step 7.1): the canvas the room is drawn on. Empty until Phase 8 and the canvas
// renderer; it already owns the viewport size and the input listeners, so camera and keys work.
import { useEffect, useRef } from 'preact/hooks';
import { attachInput } from '../input/dom';
import { Held, panHeld, type KeyContext } from '../input/keys';
import { PointerController } from '../input/pointer';

export interface StageProps {
  c: KeyContext;
  /** Called after every size change, so the first frame after a resize is drawn at the new size. */
  onResize?: () => void;
}

/** What the loop calls each frame to pan by the held keys; set while the stage is mounted. */
export const stageFrame: { run: (dtMs: number) => void } = { run: () => undefined };

export function Stage({ c, onResize }: StageProps) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return undefined;
    const held = new Held();
    const pointer = new PointerController(c.store, c.view);
    const size = (): void => {
      const r = canvas.getBoundingClientRect();
      c.view.viewport.w = r.width;
      c.view.viewport.h = r.height;
      onResize?.();
    };
    size();
    const observer = new ResizeObserver(size);
    observer.observe(canvas);
    const detach = attachInput(canvas, c, held, pointer);
    stageFrame.run = (dtMs) => {
      panHeld(c, held, dtMs);
      if (held.vector()[0] !== 0 || held.vector()[1] !== 0) pointer.refreshHover();
    };
    return () => {
      stageFrame.run = () => undefined;
      detach();
      observer.disconnect();
    };
  }, [c, onResize]);

  return <canvas id="room" ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} />;
}
