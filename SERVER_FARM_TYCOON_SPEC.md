# Server Farm Tycoon — v0.1 Build Spec

> **For Claude Code:** Read this whole file before writing any code. Reply with a short plan (files, key types, milestone order) and wait for my OK. Then build **one milestone at a time** (Section 15). After each milestone: run the build and tests, tell me exactly what to try in the browser, and commit. If anything here is unclear, contradictory or a pain to build, say so and propose a simpler option. Don't silently change the design. Ask before building anything in "Out of scope".

---

## 1. Concept

A 2D top-down management game. You start with a small empty server room, a little cash and no customers. Buy racks, fill them with servers, keep them powered and cooled, and sign hosting contracts that pay every tick. Overload the power or let the room overheat and servers drop out. Then contracts go unserved, clients get unhappy, and they cancel.

**Core loop:** take a contract → buy just enough hardware to serve it → earn → take bigger contracts → manage power, heat and space → expand.

**Core tension:** every server earns money, but it also adds **power draw** and **heat**. Cooling fixes heat but costs money *and* draws power. The player is always juggling three budgets: **cash, watts and temperature**.

**Look:** clean, flat, top-down shapes drawn with Canvas. No external art or assets in v0.1. Readability beats prettiness.

**Platform:** desktop browser, mouse and keyboard. Mobile is not supported.

---

## 2. Tech stack

- **Vite + TypeScript** (strict mode), no UI framework
- **HTML5 Canvas 2D** for the room; plain HTML/CSS for the top bar and side panels
- **Vitest** for tests, set up in Milestone 1
- No backend; saves go in `localStorage`
- `npm install` → `npm run dev` must just work
- `npm test` runs the unit tests; `npm run sim` runs the balance simulator (Milestone 8)

### Structure
```
src/
  main.ts              // bootstrap, game loop
  state.ts             // GameState type + createInitialState()
  balance.ts           // EVERY tunable number lives here
  rng.ts               // seeded RNG (state stored in save)
  sim/
    tick.ts            // tick(state) -> state; calls the systems below in order
    power.ts
    heat.ts
    contracts.ts
    events.ts
  entities.ts          // entity definitions, built from balance.ts
  render/
    canvas.ts          // grid, entities, overlays, ghost preview
    ui.ts              // top bar, build menu, right panel, toasts
  input.ts             // mouse/keyboard, placement, selection, hotkeys
  save.ts              // save/load + versioning
  debug.ts             // dev-only debug panel
tools/
  balance-sim.ts       // headless sim with a simple bot (Milestone 8)
tests/
```

### Architecture rules
- **The simulation never touches the DOM or canvas.** `sim/` is pure logic: state in, new state out. That way it can run headless for tests and the balance sim.
- **Use a fixed-timestep loop.** The sim ticks at a fixed rate (1 tick/sec at 1×, 2/sec at 2×, 4/sec at 4×) through an accumulator. Rendering runs on `requestAnimationFrame`, separately.
- **All randomness goes through the seeded RNG** in `rng.ts`, never `Math.random()`. Same seed + same inputs = same game. This makes bugs reproducible.
- **No magic numbers outside `balance.ts`.**

---

## 3. Time

- 1 tick = 1 in-game hour. 24 ticks = 1 day. The top bar shows `Day 3, 14:00`.
- Speed: **Pause / 1× / 2× / 4×**. Space toggles pause; keys 1, 2 and 3 set the speed.
- The game starts **paused**, so the player can look around first.

---

## 4. The room

- Square tiles, about 48px each. The usable floor starts at **10 × 6** tiles, surrounded by walls.
- Pan with WASD/arrow keys or a right-mouse drag. Scroll to zoom between 0.5× and 2×.
- **Expand room** button: adds 4 columns of floor on the right side. The first expansion costs **$4,000**, and each one after costs ×1.8 the last. The room maxes out at 30 columns. (One direction only keeps v0.1 simple.)
- Every entity is **1×1** in v0.1, so there's no rotation or multi-tile logic.

---

## 5. Entities

All numbers below are **starting values**. They live in `balance.ts`.

| Entity | Cost | Power | Effect | Unlock |
|---|---|---|---|---|
| Server Rack | $1,000 | 0W | Holds 4 server slots | Start |
| Basic Server | $600 | 250W | 10 compute, 4 heat | Start |
| Pro Server | $2,800 | 700W | 40 compute, 9 heat | $25k lifetime earnings |
| Fan Wall | $700 | 100W | 6 cooling to every tile within radius 1 (3×3) | Start |
| CRAC Unit | $4,500 | 1,200W | 20 cooling to every tile within radius 2 (5×5) | $15k lifetime earnings |
| PDU | $1,500 | — | +3,000W capacity | Start |
| UPS | $3,000 | 50W | Protects against Power Flicker events | $10k lifetime earnings |

- **Mains power:** a free 2,000W capacity to start.
- **Servers go inside racks**, not on the floor. Select a rack, then click **Add Basic / Add Pro** in the info panel.
- **Rack visuals:** each rack shows 4 small slot pips. Dark means empty, green means online, grey means tripped (no power), red means failed, and yellow means repairing.
- **Placement:** pick an item from the build menu and a ghost follows the mouse. The ghost is green on a valid tile and red on an invalid one. Left-click places it. Hold Shift to keep placing more of the same item. Right-click or Esc cancels.
- **Valid tile:** floor, empty, and inside the room.
- **Selling:** refunds 50% of the price. Selling a rack also sells the servers in it, at 50% each.
- **Unaffordable or locked items** appear greyed out. Their tooltip shows the price or the unlock condition.

---

## 6. Simulation — tick order

Each tick runs these steps **in this order**.

### 6.1 Power
- `draw` is the total watts of every powered entity: online servers, cooling units and UPS units.
- `capacity` is mains plus PDUs.
- If `draw > capacity`, servers **trip** one at a time, newest first, until `draw ≤ capacity`. Cooling is never tripped automatically.
- Tripped servers come back by themselves once there's spare capacity for them. They restart after a 2-tick delay.
- Show a red **"Power overload"** toast, and turn the power bar in the Stats tab red.

### 6.2 Heat
- Each floor tile has a temperature in °C. Ambient is **22°C**.
- `heatIn(tile)` is the sum of heat from online servers on that tile, multiplied by any event modifier.
- `coolingIn(tile)` is the sum of cooling from every cooling unit whose radius covers that tile. Cooling stacks.
- `target = 22 + max(0, heatIn − coolingIn) × 2`
- Each tick, the temperature moves **15%** of the way toward its target. Then it diffuses: `T += 0.1 × (average of the 4 neighbours − T)`.
- **Warning: 35°C** (amber). **Critical: 45°C** (red).
- While a rack tile is above critical, each online server in it has a **2% chance per tick to fail**.
- **Sanity check this behaviour:** 4 basic servers with no cooling should creep past critical. Add one fan wall and they should sit around warning. Add two fan walls and they should stay comfortably below warning.

### 6.3 Failures & repairs
- A failed server produces nothing and adds no heat, but it still sits in its slot.
- Click its rack, then **Repair**. A repair costs 25% of the server's price and takes 3 ticks.
- You can't start a repair if you can't afford it.

### 6.4 Compute & contracts
- `available compute` is the sum of compute from online servers.
- Compute goes to active contracts **oldest first**.
- A contract is **served** in a tick only if it gets its full compute requirement. Partial service counts as not served.
- **Served:** pays its rate for the tick, and satisfaction goes up by 2 (max 100).
- **Not served:** pays nothing, and satisfaction goes down by 5.
- Every active contract's duration counts down each tick, whether it was served or not.

### 6.5 Running costs
- Electricity costs `draw × $0.004` per tick, deducted each tick.

### 6.6 Stats
- **Uptime %:** over the last 24 ticks, the share of ticks where every active contract was served. If there are no contracts, uptime is 100%.
- **Lifetime earnings:** the total of all contract income and bonuses. Spending never reduces it. It drives unlocks.

---

## 7. Contracts

### Offers board
- Shows 3 offers at a time. Unaccepted offers expire and get replaced every 12 ticks.
- Each offer shows: client name, compute needed, pay per tick, duration, and total value.
- **First offer is guaranteed:** "Local Dental Clinic" — 10 compute, $7/tick, 96 ticks. One rack and one basic server can serve it.
- **Generated offers:**
  - `maxCompute = 15 + reputation × 3`
  - Compute is random between `0.3 × maxCompute` and `maxCompute`, rounded to a multiple of 5.
  - Pay per tick is compute × a random rate between $0.55 and $0.80.
  - Duration is random between 72 and 240 ticks.
- **Client names** come from a list of adjectives and business types, e.g. "Redland Bay Plumbing", "PixelForge Studios", "Nimbus Analytics". Generate them; don't hand-write 100.

### Active contracts
- **Slots:** 2 to start, plus 1 for every $20k of lifetime earnings, up to a maximum of 8.
- Each contract shows a satisfaction bar and the ticks remaining.
- **Satisfaction hits 0:** the client cancels. You pay a penalty of 5 ticks of that contract's pay, and lose 8 reputation.
- **Completed:** you get a bonus of 10 ticks of its pay, and gain 3 reputation.
- **Manual cancel:** there's a button for it. It costs the same penalty, but only 4 reputation.

### Reputation
- Ranges from 0 to 100 and starts at 10.
- You gain +1 for every full in-game day at 100% uptime with at least one active contract.

> **Design note:** contract size and slot count are the main pacing levers. Hardware earns money only if there is demand for it. That's what stops runaway exponential growth.

---

## 8. Events

One event fires at random every 48–96 ticks. The timer starts at Day 3, so the opening is calm.

| Event | Effect | Counter |
|---|---|---|
| **Heatwave** | Server heat ×1.3 for 24 ticks | More cooling |
| **Power Flicker** | All servers trip for 2 ticks | Owning at least one UPS prevents it ("UPS absorbed a power flicker") |
| **Traffic Spike** | A random active contract needs ×1.5 compute for 12 ticks | Spare compute headroom |

Each event shows a toast and an entry in a small event log (keep the last 20).

---

## 9. UI

- **Top bar:**
  - Cash
  - Net income per tick, green or red, averaged over 6 ticks so it doesn't flicker
  - Day and time
  - Speed buttons
  - Reputation
  - Uptime %
  - Power as `1,450 / 2,000W`
- **Left panel — Build menu:** a button for each entity, with its cost and hotkey hints.
- **Right panel — tabs:**
  - *Info:* the selected entity's stats and actions (add server, repair, sell)
  - *Contracts:* offers and active contracts
  - *Stats:* power bar, compute used vs available, hottest tile, event log
- **Overlays:**
  - **H** — heat map, tinted from blue (cool) to red (hot). Hover a tile to see its °C.
  - **P** — power view. Dims everything except powered entities and shows their draw.
- **Feedback:**
  - Floating "+$" text over racks when income arrives. Throttle it so it isn't noisy.
  - Toasts for warnings.
  - The rack tile flashes when a server fails.
- **First-run hints:** a small dismissible hint box with 3 steps:
  1. Accept your first contract
  2. Place a rack and add a server
  3. Unpause

---

## 10. Money, win & lose

- **No debt from purchases.** You can't buy, expand or repair without enough cash.
- **Cash can go negative only from running costs and penalties.**
- **Bankruptcy:** if cash stays below $0 for 48 consecutive ticks, the game is over. Show a visible countdown warning while cash is negative.
- **Game over screen:** days survived, lifetime earnings, contracts completed, then **Restart**.
- **Win:** reaching **$1,000,000 lifetime earnings** shows a congratulations screen with stats. The player can choose **Keep playing**.

---

## 11. Save / load

- Autosave every 30 seconds, and on `visibilitychange` / `beforeunload`.
- The main menu has **New Game**, **Continue** (only if a save exists) and **Delete save**, with a confirmation.
- The save includes `saveVersion: 1` and the RNG state.
- If the version doesn't match, show "Save from an older version — start new game?" instead of crashing.

---

## 12. Debug panel (dev builds only)

Toggle it with the backtick key. It's only included when `import.meta.env.DEV`.
- +$10k
- Skip 24 ticks
- Trigger each event
- Unlock everything
- Show temperatures on tiles
- Show the RNG seed

---

## 13. Balance targets

These are the targets, not the formulas. Tune the numbers in `balance.ts` until a reasonable player hits them at 1× speed:

| Milestone | Target |
|---|---|
| First contract served | Within 1 minute |
| First Fan Wall genuinely needed | Around Day 2–3 |
| First PDU needed | Around Day 4–6 |
| $25k lifetime (Pro Server unlock) | About 20–30 minutes |
| $1M lifetime | About 3–4 hours |
| Basic server payback on a typical contract | About 80–150 ticks |
| Electricity as a share of gross income | About 10–20% |

**Balance sim (`npm run sim`):** runs a headless game with a simple bot. The bot always accepts the most profitable offer it can serve, buys servers to meet demand, and adds a fan wall whenever any rack tile goes over 35°C. Each run is 2,000 in-game days. The sim prints when each milestone was reached, plus how many times the bot went bankrupt, across 20 seeds. Use it to tune toward the table above. It doesn't have to be perfect.

---

## 14. Out of scope for v0.1

- Multiple rooms, buildings or a world map
- Staff (technicians, security)
- Networking, bandwidth or switches
- Research tree
- Sound and music
- Sprite art
- Multiplayer or leaderboards
- Mobile/touch support
- Rotation or multi-tile entities

---

## 15. Milestones

Each milestone ends with: a passing build, passing tests, a list of what to try, and a commit.

1. **Scaffold & loop** — Vite + TS + Vitest. Canvas grid with walls, camera pan/zoom, a fixed-timestep loop, the clock, speed controls, the seeded RNG and the debug panel shell.
   *Done when:* the clock runs, pauses and changes speed.
2. **Placement** — build menu, ghost preview, place and sell (Shift for repeat placement), selection, info panel.
   *Done when:* I can place and sell items, can't place on walls or occupied tiles, and cash updates correctly.
3. **Servers & power** — adding servers to racks, slot pips, draw vs capacity, tripping and auto-restart, PDUs, power overlay (P).
   *Tests:* the trip order, and recovery after adding a PDU.
4. **Contracts & economy** — offers board, the guaranteed first contract, allocation, satisfaction, payouts, electricity costs, reputation, contract slots.
   *Done when:* the game is playable end to end (earn money, lose money). **Stop here and let me play it before continuing.**
   *Tests:* allocation order, the served/not-served payout, and the cancel penalty.
5. **Heat & failures** — temperature grid, cooling, heat overlay (H), failures, repairs, unlocks.
   *Tests:* that the Section 6.2 sanity check holds.
6. **Events** — the three events, UPS protection, toasts, event log.
7. **Save/load & screens** — autosave, main menu, versioning, bankruptcy countdown, game over and win screens.
8. **Balance & polish** — the balance sim, tuning toward Section 13, floating money text, first-run hints, tooltips, and a README with controls.
