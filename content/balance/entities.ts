// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
// §5. `growth` (V24, DESIGN §31.3): the next machine of a kind costs cost × growth^owned (the ones in the room).
export const entities = {
  rack:    { cost: 1000, watts: 0,    slots: 4, cooling: 0,  radius: 0, capacityW: 0, growth: 1.08 },
  // v2.0 the Basement (DESIGN §25.4): a wire shelf holds tower PCs; a box fan cools its neighbours a little.
  shelf:   { cost: 150,  watts: 0,    slots: 3, cooling: 0,  radius: 0, capacityW: 0, growth: 1.3 },
  boxFan:  { cost: 120,  watts: 40,   slots: 0, cooling: 3,  radius: 1, capacityW: 0, growth: 1.15 },
  fanWall: { cost: 700,  watts: 100,  slots: 0, cooling: 6,  radius: 1, capacityW: 0, growth: 1.15 },
  crac:    { cost: 4500, watts: 1200, slots: 0, cooling: 20, radius: 2, capacityW: 0, growth: 1.12 },
  pdu:     { cost: 1500, watts: 0,    slots: 0, cooling: 0,  radius: 0, capacityW: 3000, growth: 1.12 },
  ups:     { cost: 3000, watts: 50,   slots: 0, cooling: 0,  radius: 0, capacityW: 0, growth: 1.12 },
  // v0.2 late-tier content (DESIGN §13.9, decision U3)
  substation: { cost: 8000,  watts: 0,    slots: 0, cooling: 0,  radius: 0, capacityW: 10000, growth: 1.15 },
  chiller:    { cost: 12000, watts: 2000, slots: 0, cooling: 40, radius: 3, capacityW: 0, growth: 1.1 },
  // v0.3 DDoS defence (DESIGN §15.2): absorbs ddos.firewallAbsorb attack units.
  firewall:   { cost: 1500,  watts: 150,  slots: 0, cooling: 0,  radius: 0, capacityW: 0, growth: 1.15 },
  // v0.8 energy (DESIGN §22.2): stores cheap night power for the evening peak; numbers in energy.battery.
  battery:    { cost: 2500,  watts: 0,    slots: 0, cooling: 0,  radius: 0, capacityW: 0, growth: 1.12 },
  // v0.9 Game Studio (DESIGN §23.1): a hub that cables racks into one cluster; ports in network.ports.
  netSwitch:  { cost: 1200,  watts: 40,   slots: 0, cooling: 0,  radius: 0, capacityW: 0, growth: 1.12 },
} as const;
