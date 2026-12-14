// The first-run tutorial on screen (rebuild step 8.11, DESIGN §27.7, decision RB-L11): a yellow balloon tip with a
// tail, pointing at the real control the step is about (a `data-tut` target, or a floor tile), with a dotted box
// round it; the welcome and the end are small dialogs. No guide character. The player clicks the real controls:
// nothing is dimmed or blocked. What shows comes from app/vm/tutorial.ts; the driver moves it on.
import { touchWords } from '../../text/touch';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { BALANCE } from '../../../content/index';
import { tileToScreen } from '../../input/camera';
import type { KeyContext } from '../../input/keys';
import { SCENE_H, SCENE_W, sceneSky, sceneUrl } from '../../icons/index';
import { TUTORIAL_DO_IT, TUTORIAL_SKIP } from '../../text/tutorial';
import type { View } from '../../view/state';
import { activeScreen } from '../../vm/screens';
import { tutorialVM, type TutorialAnchor, type TutorialStepVM } from '../../vm/tutorial';
import { Md } from '../help/Help';
import { Icon, Panel } from '../kit';
import type { TutorialDriver } from './driver';

const T = BALANCE.room.tilePx;
const GAP = 12; // between the target and the balloon: room for the tail
const MARGIN = 8; // from the screen's edges
const TAIL_IN = 16; // the tail stays this far inside the balloon's corners
const RING = 3; // the dotted box sits this far outside the target

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** A floor tile's box on screen, while the Server Room shows it. */
function tileBox(view: View, x: number, y: number): Box | null {
  const canvas = document.getElementById('room');
  if (!canvas) return null;
  const c = canvas.getBoundingClientRect();
  if (c.width === 0) return null;
  const p = tileToScreen(view.camera, x, y);
  const size = T * view.camera.zoom;
  const box = { left: c.left + p.x, top: c.top + p.y, width: size, height: size };
  const inside = box.left + size > c.left && box.left < c.right && box.top + size > c.top && box.top < c.bottom;
  return inside ? box : null;
}

/** Where the step points, on screen now: the first of its targets that shows, else its tile, else nowhere. */
function anchorBox(a: TutorialAnchor, view: View): Box | null {
  if (a.k === 'tile') return tileBox(view, a.x, a.y);
  if (a.k !== 'el') return null;
  for (const key of a.tut) {
    for (const el of document.querySelectorAll(`[data-tut="${key}"]`)) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight) return { left: r.left, top: r.top, width: r.width, height: r.height };
    }
  }
  return a.tile ? tileBox(view, a.tile.x, a.tile.y) : null;
}

/**
 * Brings the step's target into sight in its own window, once, as the step starts (M109): a long Statistics or a scrolled
 * list could hold it below the fold, where the balloon pointed at nothing anyone could see.
 */
function revealTarget(a: TutorialAnchor): void {
  if (a.k !== 'el') return;
  for (const key of a.tut) {
    for (const el of document.querySelectorAll(`[data-tut="${key}"]`)) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        if ('scrollIntoView' in el) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        return;
      }
    }
  }
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** Puts the balloon beside its target (below, else above, else to a side), its tail on the target. */
function place(balloon: HTMLElement, ring: HTMLElement, r: Box | null): void {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const bw = balloon.offsetWidth;
  const bh = balloon.offsetHeight;
  if (!r) {
    ring.style.display = 'none';
    balloon.dataset['dir'] = 'none';
    balloon.style.left = `${Math.round((vw - bw) / 2)}px`;
    balloon.style.top = `${Math.round((vh - bh) / 2)}px`;
    return;
  }
  Object.assign(ring.style, { display: 'block', left: `${r.left - RING}px`, top: `${r.top - RING}px`, width: `${r.width + RING * 2}px`, height: `${r.height + RING * 2}px` });
  const cx = r.left + r.width / 2;
  let x: number;
  let y: number;
  let dir: string;
  if (r.top + r.height + GAP + bh <= vh - MARGIN) [x, y, dir] = [cx - bw / 2, r.top + r.height + GAP, 'up'];
  else if (r.top - GAP - bh >= MARGIN) [x, y, dir] = [cx - bw / 2, r.top - GAP - bh, 'down'];
  else if (r.left - GAP - bw >= MARGIN) [x, y, dir] = [r.left - GAP - bw, r.top + r.height / 2 - bh / 2, 'right'];
  else [x, y, dir] = [r.left + r.width + GAP, r.top + r.height / 2 - bh / 2, 'left'];
  x = clamp(x, MARGIN, vw - bw - MARGIN);
  y = clamp(y, MARGIN, vh - bh - MARGIN);
  balloon.dataset['dir'] = dir;
  balloon.style.left = `${Math.round(x)}px`;
  balloon.style.top = `${Math.round(y)}px`;
  const tail = dir === 'up' || dir === 'down' ? clamp(cx - x, TAIL_IN, bw - TAIL_IN) : clamp(r.top + r.height / 2 - y, TAIL_IN, bh - TAIL_IN);
  balloon.style.setProperty('--tail', `${Math.round(tail)}px`);
}

function Balloon({ c, vm, driver }: { c: KeyContext; vm: TutorialStepVM; driver: TutorialDriver }) {
  const balloon = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const anchor = JSON.stringify(vm.anchor);
  // Follows its target as windows move, panels scroll and the room pans: positions only, never the game.
  useLayoutEffect(() => {
    revealTarget(vm.anchor);
    let raf = 0;
    const frame = (): void => {
      if (balloon.current && ring.current) place(balloon.current, ring.current, anchorBox(vm.anchor, c.view));
      raf = requestAnimationFrame(frame);
    };
    frame();
    return () => cancelAnimationFrame(raf);
  }, [vm.id, anchor]);
  return (
    <div class="tut-layer">
      <div class="tut-ring" ref={ring} aria-hidden="true" />
      <div class="tut-balloon" ref={balloon} role="dialog" aria-label={vm.title} data-dir="none">
        <div class="tut-head">
          <Icon id="info" />
          <b class="grow">{vm.title}</b>
          <button class="tut-x icon ghost" title={TUTORIAL_SKIP} aria-label={TUTORIAL_SKIP} onClick={() => driver.skip()}><Icon id="cross" /></button>
        </div>
        <div class="tut-body"><Md text={c.view.compact.value ? touchWords(vm.body) : vm.body} /></div>
        <div class="tut-foot">
          {vm.count ? <span class="muted">Step {vm.count.n} of {vm.count.of}</span> : null}
          <span class="grow" />
          {vm.next ? <button class="small primary" onClick={() => driver.next()}>{vm.next}</button> : <span class="tut-do">{TUTORIAL_DO_IT}</span>}
        </div>
      </div>
    </div>
  );
}

/** The welcome and the end: a small dialog in the middle of the desktop. */
function TutorialDialog({ vm, driver }: { vm: TutorialStepVM; driver: TutorialDriver }) {
  const welcome = vm.id === 'welcome';
  return (
    <div class="tut-layer modal">
      <div class="dialog tut-dialog" role="dialog" aria-label={vm.title}>
        <Panel title={welcome ? 'Welcome to the Basement' : 'Tutorial'} icon={welcome ? 'house' : 'idea'}>
          <div class="tut-dlg">
            {welcome ? (
              <div class="wizard-art" aria-hidden="true" style={{ background: sceneSky(1) }}><img class="px" src={sceneUrl(1)} width={SCENE_W * 2} height={SCENE_H * 2} alt="" draggable={false} /></div>
            ) : (
              <div class="tut-dlg-icon"><Icon id="idea" big /></div>
            )}
            <div class="tut-dlg-copy">
              <h2>{vm.title}</h2>
              <p><Md text={vm.body} /></p>
              <div class="row end">
                {welcome ? <button onClick={() => driver.skip()}>{TUTORIAL_SKIP}</button> : null}
                <button class="primary" onClick={() => driver.next()}>{vm.next}</button>
              </div>
            </div>
          </div>
        </Panel>
      </div>
    </div>
  );
}

export function Tutorial({ c, driver }: { c: KeyContext; driver: TutorialDriver }) {
  c.store.rev.value;
  const g = c.store.game;
  const v = c.view;
  const vm = tutorialVM(g);
  const id = vm?.id ?? null;
  // As a step comes up (and after a load), one already done is passed over.
  useEffect(() => {
    if (id !== null) driver.settle();
  }, [id]);
  if (!vm || !v.started.value || v.menuOpen.value || activeScreen(g, v.screen.value, v.cinematic.value) !== null) return null;
  return vm.dialog ? <TutorialDialog vm={vm} driver={driver} /> : <Balloon c={c} vm={vm} driver={driver} />;
}
