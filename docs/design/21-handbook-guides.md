## 21. Handbook and feature guides (M36–M38, decisions V11, HB1, GD1)

The user asked for "a textbook thing explaining everything" or "a tutorial for all features as things appear" (V11). Both are built: a Handbook that explains every system (M36), and short animated guides that appear the first time each feature does (M37).

### 21.1 Handbook (M36, HB1)

- **Content** is pure data in `src/handbook.ts`: 24 chapters in 7 groups (Basics, Power and heat, Business, Growing, Threats, Rebirth, Interface). Blocks are paragraphs, headings, lists, tables, tips and figures; inline `**bold**` and `` `key` `` marks. Every number and name comes from `BALANCE` and the label tables in `entities.ts` (`BUILD_DEFS`, `JOB_LABEL`, `perkEffect`…), so the Handbook can't drift from the game. Per-hour rates under $10 show cents.
- **Screen** (`src/render/handbook.ts`, `ui.screen = 'handbook'`): chapter list on the left, the chapter on the right with previous/next buttons; an "Opens at Tier N" badge on chapters for features the company hasn't reached. Small looping CSS figures: rack, power meter with a trip, heat tiles and a fan, satisfaction, wear and service, DDoS packets and a shield, tier steps, the skill tree. Reduced motion stops them.
- **Opening it:** `B`, the 📖 button in the top bar, 📖 Handbook in ☰ Menu, or `open-handbook` with a `data-chapter` (guides use this). `Esc` or `B` closes it and returns to the screen it was opened from. Like every screen, it pauses the game.
- `perkEffect` moved from `render/screens.ts` to the pure `entities.ts` so the skill tree and the Handbook share one wording.

### 21.2 Feature guides (M37)

Added when M37 is built.

### 21.3 Tests

| M | Tests |
|---|---|
| 36 | Chapter ids unique, grouped, non-empty; no `undefined`/`NaN`/`$0 per`/`$0.00`; table rows match their headers; small rates in cents; **coverage**: every building, server, rack job, client type, upgrade, part, skill, location and tier is named somewhere, plus the core rules (35°C, 45°C, bankruptcy hours, Founder Points, bank, DDoS, wear). A new feature without Handbook text fails this test. |
