// Sound wired to the game (M100): the context wakes on the first click or key (browser autoplay rules), events make
// sounds, a button press clicks, a placement thuds, and the room hum follows the power load while the clock runs.
import { effect } from '@preact/signals';
import { derive } from '../../core/index';
import type { Store } from '../store';
import type { View } from '../view/state';
import type { AudioEngine } from './engine';

/** Fans, coolers and chillers: what the room's airy noise follows. */
const BLOWERS = new Set(['boxFan', 'fanWall', 'crac', 'chiller']);
/** The hum is never silent while the clock runs, and rises with load to full. */
const HUM_FLOOR = 0.35;

export function attachAudio(store: Store, view: View, audio: AudioEngine): () => void {
  const off: (() => void)[] = [];
  const wake = (): void => audio.unlock();
  document.addEventListener('pointerdown', wake);
  document.addEventListener('keydown', wake);
  off.push(() => document.removeEventListener('pointerdown', wake), () => document.removeEventListener('keydown', wake));

  const click = (e: Event): void => {
    if ((e.target as Element | null)?.closest?.('button')) audio.play('click');
  };
  document.addEventListener('pointerdown', click);
  off.push(() => document.removeEventListener('pointerdown', click));

  off.push(store.on((events) => audio.playEvents(events)));
  off.push(store.onCommand((c) => { if (c.t === 'place' || c.t === 'server.add') audio.play('place'); }));
  off.push(
    store.onTick((g) => {
      const w = g.world;
      const running = w.speed > 0 && w.status === 'running' && view.screen.value === null;
      const load = w.power.capacity > 0 ? Math.min(1, w.power.draw / w.power.capacity) : 0;
      audio.setAmbience(running ? HUM_FLOOR + (1 - HUM_FLOOR) * load : 0, derive(g).entities.filter((e) => BLOWERS.has(e.kind)).length);
    }),
  );
  // The tray's speaker and the Settings sliders are view signals; the engine follows them.
  const stop = effect(() => {
    const v = view.volume.value;
    audio.setSettings({ muted: view.muted.value, master: v.master, ambience: v.ambience, effects: v.effects });
  });
  off.push(stop);
  return () => off.forEach((f) => f());
}
