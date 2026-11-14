// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
// v0.6 sound (DESIGN §18.4, decision SND1). Shell-only; voice shapes (pitches, envelopes) live in
// render/audio.ts like colours do in render/. Volumes are 0–1 defaults; the player's own are in
// localStorage. Priority: which sounds win when a batch wants more than maxVoices.
export const audio = {
  master: 0.6,
  ambience: 0.4,
  effects: 0.8,
  volumeStep: 0.1,
  maxVoices: 3,
  defaultThrottleMs: 120,
  throttleMs: { chime: 250, ding: 400, warn: 600, alarm: 900, siren: 2500, crackle: 300, worn: 1500, achievement: 1200, fanfare: 2500, click: 40, gem: 40 } as Partial<Record<string, number>>,
  priority: ['gameOver', 'fanfare', 'achievement', 'siren', 'alarm', 'crackle', 'warn', 'worn', 'chime', 'ding', 'error', 'place', 'click', 'powerDown', 'stamp', 'gem', 'swell'],
  ambienceRampS: 0.6, // time constant for the hum and fans following load
  gemTicks: 9, // sale cinematic: ticks as the ◆ land
} as const;
