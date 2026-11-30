// Procedural sound (DESIGN §18.4, decision SND1; ported to app/ at M100): Web Audio only, no asset files. The context is
// created on the first click or key press (browser autoplay rules) and suspended while the tab is
// hidden. Voice shapes below are presentation, like the colours in render/; timings and volumes
// that the player tunes come from BALANCE.audio.
import { BALANCE } from '../../content/index';
import type { GameEvent } from '../../core/index';
import { soundsFor, type SoundId, type SoundMemory } from './sounds';

export interface AudioSettings {
  master: number;
  ambience: number;
  effects: number;
  muted: boolean;
}

export type AudioChannel = 'master' | 'ambience' | 'effects';

export interface AudioEngine {
  readonly settings: Readonly<AudioSettings>;
  /** Creates or resumes the context; call from a user gesture. */
  unlock(): void;
  play(id: SoundId, delayMs?: number): void;
  playEvents(events: readonly GameEvent[]): void;
  /** Ambience loudness 0–1 (0 = silent) and how many cooling units are blowing. */
  setAmbience(level: number, fans: number): void;
  setSettings(patch: Partial<AudioSettings>): void;
  /** Drops sounds scheduled with a delay (a skipped cinematic). */
  cancelScheduled(): void;
  /** "none" until the first gesture (debugging and the browser check). */
  status(): AudioContextState | 'none';
}

const STORAGE_KEY = 'sft.audio';
const A = BALANCE.audio;

function clamp01(x: number): number {
  return Math.min(1, Math.max(0, x));
}

function loadSettings(): AudioSettings {
  const fallback: AudioSettings = { master: A.master, ambience: A.ambience, effects: A.effects, muted: false };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const p = JSON.parse(raw) as Partial<AudioSettings>;
    const num = (x: unknown, d: number) => (typeof x === 'number' && Number.isFinite(x) ? clamp01(x) : d);
    return { master: num(p.master, fallback.master), ambience: num(p.ambience, fallback.ambience), effects: num(p.effects, fallback.effects), muted: p.muted === true };
  } catch {
    return fallback;
  }
}

function saveSettings(s: AudioSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    // storage blocked: settings last for this visit only
  }
}

interface ToneOpts {
  type?: OscillatorType;
  gain: number;
  /** Glide to this frequency over the tone. */
  to?: number;
  attack?: number;
  /** Seconds after now. */
  at?: number;
  /** Low-pass cutoff, if any. */
  lp?: number;
}

interface NoiseOpts {
  gain: number;
  filter: BiquadFilterType;
  freq: number;
  q?: number;
  at?: number;
}

/** A silent engine for browsers without Web Audio. */
function silentEngine(settings: AudioSettings): AudioEngine {
  return {
    settings,
    unlock() {},
    play() {},
    playEvents() {},
    setAmbience() {},
    setSettings(patch) {
      Object.assign(settings, patch);
      saveSettings(settings);
    },
    cancelScheduled() {},
    status: () => 'none',
  };
}

export function createAudio(): AudioEngine {
  const settings = loadSettings();
  const Ctor = typeof window !== 'undefined' ? (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext) : undefined;
  if (!Ctor) return silentEngine(settings);

  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let fx: GainNode | null = null;
  let amb: GainNode | null = null;
  let hum: GainNode | null = null;
  let fans: GainNode | null = null;
  let noiseBuf: AudioBuffer | null = null;
  let ambTarget = { level: 0, fans: 0 };
  const memory: SoundMemory = {};
  const timers = new Set<number>();

  const masterLevel = () => (settings.muted ? 0 : settings.master);

  function applyLevels(): void {
    if (!ctx || !master || !fx || !amb) return;
    const t = ctx.currentTime;
    master.gain.setTargetAtTime(masterLevel(), t, 0.05);
    fx.gain.setTargetAtTime(settings.effects, t, 0.05);
    amb.gain.setTargetAtTime(settings.ambience, t, 0.05);
  }

  function applyAmbience(): void {
    if (!ctx || !hum || !fans) return;
    const t = ctx.currentTime;
    hum.gain.setTargetAtTime(ambTarget.level * 0.05, t, A.ambienceRampS);
    fans.gain.setTargetAtTime(ambTarget.level * Math.min(1, ambTarget.fans / 8) * 0.035, t, A.ambienceRampS);
  }

  /** Two seconds of white noise, looped by the ambience and sliced by the noise voices. */
  function makeNoise(c: AudioContext): AudioBuffer {
    const buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const data = buf.getChannelData(0);
    // A fixed LCG, not Math.random (CLAUDE.md rule 2 covers the whole project).
    let x = 0x2545f491;
    for (let i = 0; i < data.length; i++) {
      x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
      data[i] = (x / 0xffffffff) * 2 - 1;
    }
    return buf;
  }

  function startAmbience(c: AudioContext, out: GainNode, buf: AudioBuffer): void {
    hum = c.createGain();
    hum.gain.value = 0;
    hum.connect(out);
    // Mains hum: 50 Hz and its harmonic, plus low rumble from filtered noise.
    for (const [f, g] of [[50, 0.6], [100, 0.3]] as const) {
      const o = c.createOscillator();
      o.frequency.value = f;
      const og = c.createGain();
      og.gain.value = g;
      o.connect(og).connect(hum);
      o.start();
    }
    const rumble = c.createBufferSource();
    rumble.buffer = buf;
    rumble.loop = true;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 260;
    rumble.connect(lp).connect(hum);
    rumble.start();
    // Fans: airy band of noise.
    fans = c.createGain();
    fans.gain.value = 0;
    fans.connect(out);
    const air = c.createBufferSource();
    air.buffer = buf;
    air.loop = true;
    air.playbackRate.value = 0.7;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 900;
    bp.Q.value = 0.5;
    air.connect(bp).connect(fans);
    air.start();
  }

  function unlock(): void {
    if (ctx) {
      if (ctx.state === 'suspended' && document.visibilityState === 'visible') void ctx.resume();
      return;
    }
    try {
      ctx = new (Ctor as typeof AudioContext)();
    } catch {
      return;
    }
    master = ctx.createGain();
    master.gain.value = masterLevel();
    master.connect(ctx.destination);
    fx = ctx.createGain();
    fx.gain.value = settings.effects;
    fx.connect(master);
    amb = ctx.createGain();
    amb.gain.value = settings.ambience;
    amb.connect(master);
    noiseBuf = makeNoise(ctx);
    startAmbience(ctx, amb, noiseBuf);
    applyAmbience();
  }

  function tone(freq: number, dur: number, o: ToneOpts): void {
    if (!ctx || !fx) return;
    const t0 = ctx.currentTime + (o.at ?? 0);
    const osc = ctx.createOscillator();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t0 + dur);
    const g = ctx.createGain();
    const attack = o.attack ?? 0.005;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(o.gain, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + dur);
    let node: AudioNode = osc.connect(g);
    if (o.lp) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = o.lp;
      node = node.connect(f);
    }
    node.connect(fx);
    osc.start(t0);
    osc.stop(t0 + attack + dur + 0.05);
  }

  function noise(dur: number, o: NoiseOpts): void {
    if (!ctx || !fx || !noiseBuf) return;
    const t0 = ctx.currentTime + (o.at ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = o.filter;
    f.frequency.value = o.freq;
    f.Q.value = o.q ?? 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(o.gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(fx);
    src.start(t0, (t0 * 0.37) % 1.5);
    src.stop(t0 + dur + 0.05);
  }

  const VOICES: Record<SoundId, () => void> = {
    click: () => tone(900, 0.03, { to: 520, gain: 0.04 }),
    place: () => {
      tone(200, 0.14, { type: 'triangle', to: 90, gain: 0.16 });
      noise(0.08, { gain: 0.12, filter: 'lowpass', freq: 500 });
    },
    error: () => {
      tone(150, 0.07, { type: 'square', gain: 0.05, lp: 900 });
      tone(150, 0.07, { type: 'square', gain: 0.05, lp: 900, at: 0.11 });
    },
    chime: () => {
      tone(880, 0.35, { gain: 0.1 });
      tone(1318.5, 0.45, { gain: 0.09, at: 0.09 });
    },
    ding: () => tone(1046.5, 0.3, { gain: 0.07 }),
    warn: () => tone(660, 0.18, { type: 'triangle', to: 520, gain: 0.09 }),
    alarm: () => {
      tone(880, 0.14, { type: 'square', gain: 0.06, lp: 2200 });
      tone(440, 0.18, { type: 'square', gain: 0.06, lp: 2200, at: 0.16 });
    },
    siren: () => {
      tone(480, 0.45, { type: 'sawtooth', to: 920, gain: 0.05, lp: 1800 });
      tone(920, 0.45, { type: 'sawtooth', to: 480, gain: 0.05, lp: 1800, at: 0.45 });
    },
    crackle: () => {
      noise(0.28, { gain: 0.22, filter: 'bandpass', freq: 2600, q: 0.8 });
      tone(90, 0.2, { to: 45, gain: 0.18 });
    },
    worn: () => {
      tone(520, 0.1, { type: 'triangle', to: 470, gain: 0.06 });
      tone(520, 0.1, { type: 'triangle', to: 470, gain: 0.06, at: 0.16 });
    },
    fanfare: () => [523.3, 659.3, 784, 1046.5].forEach((f, i) => tone(f, i === 3 ? 0.6 : 0.2, { type: 'triangle', gain: 0.1, at: i * 0.1 })),
    achievement: () => [784, 987.8, 1318.5].forEach((f, i) => tone(f, i === 2 ? 0.45 : 0.14, { gain: 0.09, at: i * 0.07 })),
    powerDown: () => {
      tone(220, 1.4, { type: 'sawtooth', to: 38, gain: 0.1, lp: 900 });
      noise(1.2, { gain: 0.06, filter: 'lowpass', freq: 700 });
    },
    stamp: () => {
      noise(0.2, { gain: 0.45, filter: 'lowpass', freq: 320 });
      tone(75, 0.28, { to: 38, gain: 0.35 });
    },
    gem: () => tone(1568, 0.08, { to: 2093, gain: 0.05 }),
    swell: () => [261.6, 329.6, 392, 523.3].forEach((f) => tone(f, 1.1, { type: 'triangle', gain: 0.05, attack: 0.7 })),
    gameOver: () => [392, 329.6, 261.6, 196].forEach((f, i) => tone(f, i === 3 ? 0.7 : 0.2, { type: 'triangle', gain: 0.1, at: i * 0.2 })),
  };

  function playNow(id: SoundId): void {
    if (!ctx || settings.muted || ctx.state !== 'running') return;
    VOICES[id]();
  }

  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.visibilityState === 'hidden') void ctx.suspend();
    else void ctx.resume();
  });

  return {
    settings,
    unlock,
    play(id, delayMs = 0) {
      if (delayMs <= 0) return playNow(id);
      const handle = window.setTimeout(() => {
        timers.delete(handle);
        playNow(id);
      }, delayMs);
      timers.add(handle);
    },
    playEvents(events) {
      if (!ctx || settings.muted) return;
      for (const id of soundsFor(events, performance.now(), memory)) playNow(id);
    },
    setAmbience(level, fanCount) {
      const next = { level: clamp01(level), fans: Math.max(0, fanCount) };
      if (Math.abs(next.level - ambTarget.level) < 0.01 && next.fans === ambTarget.fans) return;
      ambTarget = next;
      applyAmbience();
    },
    setSettings(patch) {
      Object.assign(settings, patch);
      settings.master = clamp01(settings.master);
      settings.ambience = clamp01(settings.ambience);
      settings.effects = clamp01(settings.effects);
      saveSettings(settings);
      applyLevels();
    },
    cancelScheduled() {
      for (const h of timers) window.clearTimeout(h);
      timers.clear();
    },
    status: () => ctx?.state ?? 'none',
  };
}
