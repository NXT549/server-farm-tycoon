<!-- Part of DESIGN.md, moved here verbatim on 2026-10-24 so agents read only what they need. Section numbers are unchanged, so "DESIGN §20.x" in code comments points here. Numbers in this file can be out of date: src/balance.ts holds the current values, and later sections or decisions in AGENT.md win over earlier ones. -->

## 20. First-run tutorial (M35, decisions V10, TU1)

Requested by the user in chat: "a tutorial with animations when you start a new game for the very first time".

- **When:** a brand-new profile starts with `flags.tutorialStep = 0`. Saves from before M35 load with `null` (their players know the game). New companies copy the flag, so once finished or skipped it never comes back by itself. ☰ Menu has **Replay tutorial** (during a company).
- **Steps** (`src/tutorial.ts`, pure): welcome → accept the first contract → pick Server Rack → place it → add a Basic server → unpause → get paid → power → heat → progress → done. The five action steps finish when the player does the thing (`actionDone`, reading the state plus the UI's `buildKind`); `resolveStep` moves past any already done, so a replay mid-game or doing things out of order never asks for something finished. Info steps have **Next**. Every card has **Skip tutorial**.
- **Overlay** (`src/render/tutorial.ts`): a spotlight (a box with a huge dim shadow) glides between the real controls; a pulsing ring marks the target; an animated hand bobs at action targets (taps with a ripple on the suggested floor tile, points down when there's no room below); the step card slides in next to the target with a progress bar. The welcome card has a small CSS rack with blinking LEDs and a spinning fan; the last card bursts confetti (positions from `hash2`, not `Math.random`). The overlay ignores the pointer except on the card, so the player clicks the real buttons. Steps that point into the side panel open the right tab and scroll the button into view once. Sounds: a ding per finished action step, a fanfare at the end. Reduced motion turns off the movement.
- **Finishing** closes the old "Getting started" box (`hintsDismissed`); **skipping** leaves it as a lighter guide. Tips wait until the tutorial is over.

| M | Tests |
|---|---|
| 35 | New games start at the welcome; info vs action steps; each action step finishes on its action (and `buildKind` for picking the rack); replay skips done steps but never passes the last; step validation and purity; finish vs skip and the hints box; Replay and its between-companies refusal; new companies copy the flag; old saves skip the tutorial, mid-tutorial saves keep their step. The overlay is checked in the browser. |
