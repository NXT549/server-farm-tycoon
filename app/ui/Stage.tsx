// The room canvas (rebuild step 7.1; inside the Server Room since V21, DESIGN §27.4). It owns the viewport size and
// the pointer while it is on screen. The keyboard is the desktop's (app/ui/desktop/Desktop.tsx), so keys work in
// every program. The room itself is drawn from rebuild step 9.1 (M89).
import { useEffect, useRef } from 'preact/hooks';
import { attachPointer } from '../input/dom';
import { Held, panHeld, type KeyContext } from '../input/keys';
import { PointerController } from '../input/pointer';

export interface StageProps {
  c: KeyContext;
  /** Called after every size change, so the first frame after a resize is drawn at the new size. */
  onResize?: () => void;
}

/** The held movement keys: one set per page, filled by the desktop's keyboard listener. */
export const held = new Held();

/** What the loop calls each frame: pan by the held keys, and keep the hover tile under the pointer. */
export const stageFrame: { run: (dtMs: number) => void } = { run: () => undefined };

let refreshHover: () => void = () => undefined;

/** Set by the desktop while it is up: the context the frame hook pans with. */
export function setFrameContext(c: KeyContext | null): void {
  stageFrame.run = c
    ? (dtMs) => {
        panHeld(c, held, dtMs);
        const [dx, dy] = held.vector();
        if (dx !== 0 || dy !== 0) refreshHover();
      }
    : () => undefined;
}

export function Stage({ c, onResize }: StageProps) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return undefined;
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
    const detach = attachPointer(canvas, pointer);
    refreshHover = () => pointer.refreshHover();
    return () => {
      refreshHover = () => undefined;
      detach();
      observer.disconnect();
    };
  }, [c, onResize]);

  return <canvas id="room" ref={ref} />;
}
