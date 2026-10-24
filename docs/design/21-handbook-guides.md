## 21. Handbook and feature guides (M36–M38, decisions V11, HB1, GD1)

The user asked for "a textbook thing explaining everything" or "a tutorial for all features as things appear" (V11). Both are built: a Handbook that explains every system (M36), and short animated guides that appear the first time each feature does (M37).

### 21.1 Handbook (M36, HB1)

- **Content** is pure data in `src/handbook.ts`: 24 chapters in 7 groups (Basics, Power and heat, Business, Growing, Threats, Rebirth, Interface). Blocks are paragraphs, headings, lists, tables, tips and figures; inline `**bold**` and `` `key` `` marks. Every number and name comes from `BALANCE` and the label tables in `entities.ts` (`BUILD_DEFS`, `JOB_LABEL`, `perkEffect`…), so the Handbook can't drift from the game. Per-hour rates under $10 show cents.
- **Screen** (`src/render/handbook.ts`, `ui.screen = 'handbook'`): chapter list on the left, the chapter on the right with previous/next buttons; an "Opens at Tier N" badge on chapters for features the company hasn't reached. Small looping CSS figures: rack, power meter with a trip, heat tiles and a fan, satisfaction, wear and service, DDoS packets and a shield, tier steps, the skill tree. Reduced motion stops them.
- **Opening it:** `B`, the 📖 button in the top bar, 📖 Handbook in ☰ Menu, or `open-handbook` with a `data-chapter` (guides use this). `Esc` or `B` closes it and returns to the screen it was opened from. Like every screen, it pauses the game.
- `perkEffect` moved from `render/screens.ts` to the pure `entities.ts` so the skill tree and the Handbook share one wording.

### 21.2 Feature guides (M37, GD1)

- **23 guides**, each 1–3 steps, shown the first time its feature comes up. Triggers are pure predicates on the state (`GUIDE_TRIGGERS` in `src/tutorial.ts`), in priority order: problems first (DDoS warning, a failed server, a rack over 35°C, power at 85% of capacity, worn servers, a random event), then growth (tier-up and licences, an affordable upgrade, the bank after the first finished contract, new client types, rack jobs, server builds), one per rack job the first time a rack does it (mining, shield, hosting, bot farm, science, training, trading), the first achievement, the Stats tab from Tier 3, selling from Tier 4, and the skill tree and location picker between companies.
- `nextGuide(s)` returns the first unseen guide whose trigger holds; none while the first-run tutorial runs, with guides off, or after bankruptcy. The skill-tree guide only shows between companies (on that screen); every other guide only during a company with no screen open.
- **Overlay** (`render/tutorial.ts`, text in `render/guides.ts`, shared helpers in `render/coach.ts`): the same spotlight, hand and card as the first-run tutorial, with a purple "💡 New" card: **Next / Got it**, **📖 Read more** (opens the guide's Handbook chapter, `GUIDE_CHAPTER`; the guide waits underneath), and **Turn off guides**. A guide **pauses the game** and resumes the old speed when closed; the next guide waits `BALANCE.guides.cooldownMs` (2.5 s). Steps that point into the side panel open the right tab, select the rack where needed, and scroll the target into view.
- **State:** `flags.guidesSeen` (kept across companies) and `flags.guidesOff`; actions `markGuideSeen`, `setGuidesOff`, `resetGuides`. ☰ Menu: "Feature guides: On/Off" and "Show guides again". Saves from before M37 get guides on with none seen (added within v7).
- The v0.2 one-line tips (DESIGN §13.8) are retired: the guides cover them. `flags.tipsDismissed` and `dismissTip` stay for old saves.

### 21.3 Tests

| M | Tests |
|---|---|
| 37 | A fresh company triggers no guide; each problem, growth and rack-job trigger; every guide links to a real Handbook chapter; priority order and skipping seen guides; none during the tutorial, with guides off or after bankruptcy; the skill-tree guide only between companies; mark/off/reset actions; new companies keep the flags; older saves default to on, none seen. |
| 36 | Chapter ids unique, grouped, non-empty; no `undefined`/`NaN`/`$0 per`/`$0.00`; table rows match their headers; small rates in cents; **coverage**: every building, server, rack job, client type, upgrade, part, skill, location and tier is named somewhere, plus the core rules (35°C, 45°C, bankruptcy hours, Founder Points, bank, DDoS, wear). A new feature without Handbook text fails this test. |
