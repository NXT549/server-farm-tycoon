<!-- Part of DESIGN.md, moved here verbatim on 2026-10-24 so agents read only what they need. Section numbers are unchanged, so "DESIGN §18.x" in code comments points here. Numbers in this file can be out of date: src/balance.ts holds the current values, and later sections or decisions in AGENT.md win over earlier ones. -->

## 18. v0.6: server wear and sound (M29–M31)

Requested by the user in chat ("keep working on the game") with an approved plan (decision V8). Wear comes from the user-shared review's hardware degradation (§2.3.3); sound from its Web Audio section (§4), which spec §14 had out of scope. Not taken, as before: loans, directional heat, power circuits, 42U parts, the payout formula.

### 18.1 Wear (M29, decision SV7)
- Every server has `wear` 0…1 (0 = new). Each tick in `stepFailures` (§6.3, after heat failures; tick order unchanged), online servers gain `BALANCE.wear.perTick` × 3 above 35°C (`heat.warn`) × 8 above 45°C (`heat.crit`) × the job multiplier (mining, training ×1.5). Offline, tripped, failed and repairing servers don't age.
- From `failFrom` (0.6) a server may fail each tick with chance `failMax × ((wear − 0.6) / 0.4)²` (1% at full wear). The roll uses `state.wear.rng`, its own stream like DDoS, so the main RNG sequence is unchanged. A worn-out failure is a normal `failed` server (repair as usual) and counts in `wear.failures`.
- Crossing 0.6 emits `serverWorn`; at most one "worn" toast per 24 ticks.
- Save v6: servers get `wear`, state gets `wear: { rng, failures, lastToastTick }`, meta gets `serviced`. v5 → v6 starts every server at 0.

### 18.2 Servicing
- **Service rack** (`serviceRack`): every working server in the rack (not failed or repairing) back to 0 wear, instantly, no downtime. Cost per server = base server price × `serviceFrac` (0.2) × wear × `repairCostMult` (On-call Techs and Maintenance Crew levels 2–3 make it cheaper, like repairs). A worn Basic at 0.6 costs $108 (B9), against $150 for a repair.
- **Service all** (`serviceAll`): racks with a server at ≥ 0.6, most worn first, while cash lasts (like Repair all).
- A finished repair resets wear (new parts).
- Maintenance Crew (level 1) also services servers at ≥ 0.6 on its own in the timers step, most worn first, while cash covers it.

### 18.3 UI
- Rack inspector: a health bar per server (100% − wear, amber from the worn line) and "🧰 Service $x" on the Servers card.
- Top bar: "🧰 n · $x" (Service all) while any rack has a worn server.
- Canvas: worn servers' LEDs alternate amber; such racks show a small amber wrench tag.
- Tip `wear` on the first worn server.

### 18.4 Sound (M30, decision SND1)
- Shell only: `src/render/audio.ts` (Web Audio synth) and `src/render/sounds.ts` (pure event → sound mapping, tested). Nothing in `src/sim` and no asset files. Hard rule 2 holds: the noise buffer comes from a fixed LCG, not `Math.random`.
- The `AudioContext` starts on the first click or key press (autoplay rules) and is suspended while the tab is hidden.
- Buses: master → effects and ambience. **Ambience** is a 50/100 Hz mains hum plus low rumble that follows power draw ÷ capacity, and an airy fan band that grows with the number of fan walls, CRACs and Chillers. It fades out while paused or behind a menu.
- **Effects**: click on every button, place, error buzz on a rejected action, chime (contract or job payout), ding (other good news), warn, two-tone alarm (bad toasts), DDoS siren, failure crackle, worn chirp, tier-up fanfare, achievement and skill-purchase arpeggio, game-over fall. Sale cinematic: power-down sweep, SOLD stamp thump at 36%, ◆ gem ticks from 72%, a closing chime; skipping cancels what's left. Found cinematic: a swell and a chime.
- `soundsFor(events, now, memory)`: one sound per id per batch, per-sound throttles (`BALANCE.audio.throttleMs`), at most `maxVoices` (3) per batch in `BALANCE.audio.priority` order. A failure's crackle replaces its alarm toast; a worn chirp replaces its warn toast.
- Settings (viewer preference, not `GameState`): master 60%, effects 80%, room hum 40%, mute, in localStorage `sft.audio`. The main menu has 🔊 On/Off and −/+ per channel; the top bar has a 🔊/🔇 button; **M** toggles mute.

### 18.5 Balance and polish (M31, decision B9)
- Bot: services a rack once its working servers average 0.5 wear, with 2× the cost spare. The report adds the service spend share, worn-out failures and mean server wear at $1M.
- Numbers: `wear.perTick` 0.00043 → **0.0011** (~550 ticks, about 9 minutes at 1×, from new to worn on a cool rack; ~180 ticks on a hot one), `serviceFrac` 0.2 → **0.3** (a service at the worn line costs 18% of the server's price, under a repair's 25%).
- Targets: service spend 2–5% of gross up to $1M (bot 2.8%); worn-out failures rare for a player who services (bot 0); pacing unchanged from B8 within noise.
- A bot that never services: ~144 worn-out failures by $1M, about one a minute, with the same pacing (it repairs at once, and a repair resets wear). So for the bot, neglect costs attention and downtime rather than money. For a person, constant failure toasts and contract downtime are the cost.
- Achievements 17–18: **Well Oiled** (service 50 servers on the profile) and **Silent Running** (reach Tier 4 with no worn-out failure in that company).
- README covers wear, servicing, sound and M; the one-file download is rebuilt.

### 18.6 Tests
| M | Tests |
|---|---|
| 31 | Bot services racks and stays deterministic; Well Oiled and Silent Running conditions; achievement table has 18 unique ids; the heat-failure test keeps wear under the worn line. |
| 30 | Event → sound mapping; one per batch and failure crackle replacing its alarm; throttling and release; voice cap with priority; determinism. `audio.ts` checked in the browser (context runs after a gesture, every voice builds nodes, mute silences, settings persist). |
| 29 | Wear rate by temperature and job; only online servers age; `serverWorn` once; failure curve; worn failures on the wear stream with the main RNG unchanged; determinism; service cost, reset, refusals, On-call discount; Service all most-worn-first with partial cash; repair resets wear; Maintenance Crew auto-service; v5 → v6 migration. |
