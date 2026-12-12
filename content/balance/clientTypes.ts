// Part of BALANCE (content/balance/index.ts). V22 hosting clients (DESIGN §28.2.4): v0.3's types (decision C6) plus
// game servers and AI training. tier: the era a type opens in; weight picks among the open types; rate multiplies
// the offer's pay; strictness multiplies satisfaction lost when under-served (0 = flexible: served last, loses
// none). evening and night multiply the need from demand.eveningFrom and before demand.nightUntil; latency
// multiplies the cluster's hop overhead; holiday: the need rises by calendar.holidayMult while a holiday runs;
// edge: Edge Caches cut the need (infra.edge.edgeNeed); size multiplies the offer's compute; needsUps: a UPS in the
// room; needsGpu: a GPU rack in the cluster hosting it (no site has one).
export const clientTypes = {
  web:       { tier: 1, weight: 4, rate: 1,    strictness: 1,   evening: 1,   night: 1,   latency: 1,   holiday: true,  edge: true,  size: 1,   needsUps: false, needsGpu: false },
  game:      { tier: 1, weight: 3, rate: 1.1,  strictness: 1.2, evening: 1.4, night: 0.6, latency: 1.5, holiday: false, edge: false, size: 1,   needsUps: false, needsGpu: false },
  streaming: { tier: 2, weight: 2, rate: 1.15, strictness: 1,   evening: 1.5, night: 0.5, latency: 1,   holiday: true,  edge: true,  size: 1,   needsUps: false, needsGpu: false },
  research:  { tier: 2, weight: 2, rate: 0.85, strictness: 0,   evening: 1,   night: 1,   latency: 1,   holiday: false, edge: false, size: 1,   needsUps: false, needsGpu: false },
  fintech:   { tier: 3, weight: 2, rate: 1.4,  strictness: 2.5, evening: 1,   night: 1,   latency: 1,   holiday: false, edge: false, size: 1,   needsUps: true,  needsGpu: false },
  ai:        { tier: 4, weight: 2, rate: 1.6,  strictness: 1.5, evening: 1,   night: 1,   latency: 1,   holiday: false, edge: false, size: 1.5, needsUps: false, needsGpu: true },
} as const;
