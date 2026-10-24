<!-- Part of DESIGN.md, moved here verbatim on 2026-10-24 so agents read only what they need. Section numbers are unchanged, so "DESIGN §16.x" in code comments points here. Numbers in this file can be out of date: src/balance.ts holds the current values, and later sections or decisions in AGENT.md win over earlier ones. -->

## 16. v0.4: quality of life, telemetry, achievements (M22–M24)

**Status:** M22–M24 built 2026-10-18; waiting on the user's playtest. After v0.3 the user said "just keep working on the game" twice without playtest feedback (decision V6). v0.4 adds no new sim mechanics. It makes the existing game easier to run, easier to read and gives long-term goals. Sound and a public release stay out until the user asks.

### 16.1 Quality of life (M22)

- **Fill rack** (`fillRack(s, rackId, kind)`): fills a rack's empty slots with one server kind, left to right, while cash and the licence allow. It's one action with one result. Each server follows the normal rule: online if its watts fit, else tripped (N1). It fails only if nothing could be added.
- **Repair all** (`repairAll(s)`): repairs every failed server, lowest id first, while cash allows. It fails only if none could be repaired. The top bar shows a `🔧 Repair n · $x` button while any server has failed.
- **Two-step sell** for a rack that holds servers, done in the panel like contract cancel (no `window.confirm`).

### 16.2 Telemetry (M23)

- The Stats tab gets a **History** card with three small charts over the last 72 ticks. Income per tick shows Contracts and the other jobs stacked. Power draw is drawn against capacity. The hottest tile is drawn against the warning and critical lines.
- **PUE** = total draw / server draw (1.00 = all power reaches servers). Cooling, Firewalls and the UPS raise it. Data centres aim for 1.1–1.5.
- History lives in the shell (`ui.history`), sampled after every tick. It isn't saved, so a reload starts the charts fresh. The sim and the save don't change.

### 16.3 Achievements and pacing (M24)

- 16 profile achievements in `meta.achievements` (kept across companies). Each is checked in `stepStats` after the tier-up check, so the tick order is unchanged. The definitions are pure predicates on the state, plus counters the state already has. Unlocking one shows a toast. A list on the Progress tab shows what's done and what's left.
- Older saves get `meta.achievements = []` when loaded (a field added within v4, like `tipsDismissed`), so no version bump is needed.
- **Pacing:** nudge the job economy so the bot's $1M moves from ~1.9h toward 2.2h (≈3h for a person). The current numbers are B5.

### 16.4 Tests

| M | Tests |
|---|---|
| 22 | `fillRack` fills only empty slots, stops at cash, respects licences, trips servers that don't fit, refuses a full rack; `repairAll` repairs lowest id first while cash lasts, refuses when nothing is failed; both are pure. |
| 23 | Shell-only: build, and checked by hand in the browser. A pure `pue(s)` helper is unit-tested. |
| 24 | Each achievement unlocks on its condition and only once; they're kept across `foundCompany`; an old save loads with an empty list; the bot is still deterministic; pacing report. |
