<!-- Part of DESIGN.md. Status: BUILDING (decision V24, approved: user in chat 2026-12-13: "a full style change from the retro theme", a modern dark console, everything redrawn as vector art, desktop and phone designed together). Milestones M116–M120. Decisions LK1 (the look) and LK2 (vector art) in AGENT.md hold what was built; this section is the target. -->

## 30. V24 Part A: the console look

The owner asked for a full change of style away from the retro theme. Their choices:
- **A modern dark console**: dark panels, one accent per era, crisp modern type, big glowing numbers, live charts, softly lit status lights.
- **Everything redrawn**: the room, the machines, the icons and the world map become smooth vector art drawn in code. There are still no image, font or audio files.
- **Desktop and phone together**: one responsive layout, designed for both at once.

V21's Windows 98 desktop retires: the taskbar, the Start menu, bevels, title bars, the CRT filter, the LCD digits, the 16-colour pixel art and its generators.

Part A changes no game state, so it needs no save migration and the golden traces stay the same (as in V23). These stay:
- the view-models (`app/vm/`), adapted only where they modelled Windows 98 windows;
- the words (`app/text/`);
- input (`app/input/`);
- persistence (`app/persist/`);
- sound (`app/audio/`).

### 30.1 Tokens (`app/styles/tokens.css`)

| Token | Value | Use |
|---|---|---|
| `--bg` | `#0b0f14` | The page |
| `--bg-2` | `#0f141b` | Sunken areas: the room's backdrop, fields, tracks |
| `--panel` | `#131a23` | Panels and cards |
| `--panel-2` | `#18212c` | A raised or hovered row, a secondary button |
| `--panel-3` | `#1f2a36` | A pressed or selected row |
| `--line` | `#222c38` | Hairline borders and dividers |
| `--line-2` | `#2e3a48` | Borders that must show: fields, focused cards |
| `--text` | `#e6edf3` | Text |
| `--text-2` | `#9fb0c0` | Secondary text, labels |
| `--text-3` | `#6b7c8f` | Hints, disabled text |
| `--good` | `#3fb950` | Money in, health, done |
| `--warn` | `#d29922` | Worn, short, soon |
| `--bad` | `#f85149` | Failed, losing money, refused |
| `--info` | `#58a6ff` | Links, selection, neutral news |
| `--gold` | `#e3b341` | Founder Points ◆, bonuses, achievements |
| `--accent` | the era's | Primary buttons, the active nav entry, meters, glows |

**Era accents** (`#app[data-era]` sets `--accent`, `--accent-soft` at 14% alpha, and `--accent-glow` at 40%). They replace RB-L9's desktop patterns.

| Era | Accent | Hex |
|---|---|---|
| Basement | amber | `#f5a524` |
| Garage | orange | `#ff7849` |
| Data Hall | cyan | `#22c3ee` |
| Network | violet | `#8b7cf6` |
| Global | teal | `#2dd4bf` |
| Autonomy | rose | `#f472b6` |

**Type.** The system UI stack, and no font files:
- **Sans:** `ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`.
- **Mono**, for the Log, ids and code-like values: `ui-monospace, "SF Mono", "Cascadia Mono", Menlo, Consolas, monospace`.
- **Every number** uses `font-variant-numeric: tabular-nums`, so values don't jitter as they climb.
- **Scale:** 12 caption, 13 small, 14 body, 16 title, 20 heading, 28 stat, 36 hero.

**Shape and depth.**
- **Radii:** 6 for controls, 10 for cards, 14 for panels and dialogs.
- **Spacing:** steps of 4: 4, 8, 12, 16, 24, 32.
- **Elevation:** a 1 px inner highlight plus a soft shadow (`0 8px 24px rgb(0 0 0 / 35%)`).
- **Glows** are `box-shadow` and `text-shadow` in `--accent-glow`. They go only on the hero numbers, the active nav entry, a primary button's hover, meters, and status lights.

**Motion.**
- **Timing:** 120 ms for hover, 200 ms for panels and sheets.
- **Count-ups:** numbers count up over 300 ms after a purchase.
- **Reduced motion:** the setting, or the system's `prefers-reduced-motion`, turns off every transition, the count-ups and the room's effects (UI7 already does this for the room).

### 30.2 Layout (`app/ui/console/`)

One responsive shell replaces `app/ui/desktop/` (RB-L7, and RB-L24's layout). It lives in `app/ui/console/` rather than `app/ui/shell/`, because `app/ui/shell.ts` (the shell's actions) already has that name.

```
┌ top bar 52 px ───────────────────────────────────────────────────────────────────────────┐
│ ▣ Era │ $ cash  +$/h ▁▂▅ │ Load 1.2K / 2K │ Automation 12 · alone 3 h │ Next ▓▓▓░ │ ◆ 12 │ ⏸ 1× 2× 4× │ ⚙ │
├────┬─────────────────────────────────────────────────────────────┬──────────────────────┤
│ nav│ main view: the open program                                 │ context rail         │
│ 76 │                                                             │ 320 px (360 ≥1600)   │
│    │                                                             │ · next goal          │
│    │                                                             │ · alerts with fixes  │
│    │                                                             │ · selection / room   │
│    │                                                             │ · Log with filters   │
└────┴─────────────────────────────────────────────────────────────┴──────────────────────┘
```

**The top bar** carries the numbers an incremental is played by, left to right:
- the era badge in its accent;
- cash, as the hero number, and income per hour with a sparkline of the last day;
- the load served against what is available;
- the automation level and how long the company would run alone (§31.8);
- the next goal's progress;
- Founder Points ◆;
- pause, 1×, 2× and 4×;
- Settings and the menu.

A click on a number opens its detail: cash opens the Bank, income opens Reports.

**The nav rail** has seven entries, each an icon with its label under it: Room, Clients, Automation, Upgrades, Research, Network (from the Network era, as now) and Company.
- **Badges** show what needs you: the taskbar's badges, from `programsVM`.
- **Under the entries** sit Help and the menu.
- **Company** absorbs the Dashboard (its *Overview* tab), the Bank, Reports and Achievements.
- **Tune-up** has no nav entry. It opens from a rack's inspector or from an alert, and has a back button.

**The main view** shows the open program, filling the space between the rails. A program lays itself out as cards on a 12-column grid. Two columns from 1500 px (UI6) become a grid rule, not one-off code.

**The context rail**, top to bottom:
- **Next goal:** the next era's goals as meters, with its move button. It shows *Sell the company* once the sale beats moving on (§31.10).
- **Alerts:** each with its fix and *Automate it*.
- **The selection:** the rack, machine or cluster under the cursor (Properties), or, with nothing selected, *The room* and *Needs a hand* (UI5).
- **The Log**, with its five filter buttons (UI6).

The rail folds away below 1280 px, and a toggle in the top bar brings it back as an overlay.

**On a phone** (≤ 900 px wide or ≤ 520 px tall, the RB-L24 test):
- **A 48 px top bar:** cash, income, the speed, and a button that opens the context rail as a sheet.
- **A bottom tab bar:** Room, Clients, Automation, Upgrades and More. More holds Research, Network, Company, Help and Settings.
- **Sheets:** the context rail, dialogs and the inspector slide up from the bottom. A drag down or a tap outside closes them.
- **Touch:** RB-L24's rules (long-press for the context menu, a two-finger pan and pinch) stay.

**As built (M116).** The files are:
- `TopBar.tsx`, `NavRail.tsx`, `ContextRail.tsx`, `Log.tsx`, `Menu.tsx`, `Phone.tsx` and `Console.tsx`;
- `app/ui/programs/RoomSide.tsx`, the room's side;
- styles in `app/styles/{tokens,kit,console,programs,dialogs,phone}.css`.

What differs from the target above:
- **The top bar** carries:
  - the era;
  - cash with income and a sparkline (a click opens the Bank);
  - Load;
  - Power with its meter;
  - Heat;
  - Automation (a click opens it);
  - ◆ once there are any;
  - the day;
  - the speeds, sound, and the menu under the gear.

  The next goal's progress is in the context rail's goal card. "Runs alone for" comes with time away (M125).
- **The nav rail** has Help at its foot. The menu drops from the top bar.
- **The Statistics window and HQ retire.**
  - Their numbers are Company › Overview's cards.
  - The Log moves to the context rail.
  - HQ's mini room is gone.
- **The tutorial's anchors move:**
  - `stat-clients` and `stat-power` are on the top bar;
  - `stat-next` is on the goal card;
  - Company's nav entry is `program-company`.
- **The context rail** stays down to the 1024 px minimum width. M120's size pass decides whether it should fold.
- **On a phone:**
  - The top bar's button shows cash, income, the era and the count of alerts, and opens the context rail's sheet. Play or pause and a speed button that cycles 1×, 2× and 4× sit beside it.
  - More holds Research, Network, Company, a Sound switch and the menu.
  - The room's side sits under the room.
  - Dialogs stay centred panels, and a sheet closes with its close button or a tap on the scrim.
  - A toast appears under the top bar, and a tap puts it away.
- **A phone on its side:**
  - The tabs stand up down the left.
  - The build toolbar becomes a column beside the room, and the room's side goes beside it.
  - Sheets slide in from the right.

**As built (M117).**
- **The build toolbar:**
  - The tools sit in a strip that scrolls, by wheel, drag or swipe, and fades at an end that has more.
  - Cancel and Expand are pinned after the strip.
- **The room's status strip** holds the Heat and Power maps beside the zoom.
- **A selection in the room:** the Log shrinks to about a quarter of the rail, and the rail scrolls the property sheet into view.
- **Automation** stacks its sheet under the list below 1180 px.

### 30.3 The kit (`app/ui/kit/`)

The new kit replaces `app/ui/win/kit.tsx`. Each Windows 98 piece has an equivalent:

| Win98 kit | Console kit | Notes |
|---|---|---|
| `Window` | `Page` (a program's frame: a title row, actions, a scroll body) and `Card` | No caption buttons; Escape or the nav closes |
| `Group` | `Section` | A card with a small uppercase caption |
| `Tabs` | `Tabs` | Underlined tabs; they wrap (UI9) |
| `Progress` | `Meter` | Rounded, filled in the tone, with a glow at the head |
| `Lcd`, `LcdDigits` | `Stat` | A label, a big tabular number, a delta |
| `Check`, `CheckBox` | `Check`, `Toggle` | A tick mark, and a switch for on/off settings |
| `Icon` (pixel `<img>`) | `Icon` (inline SVG) | The same `IconId`s (§30.4) |
| (buttons in CSS) | `Button`, `IconButton` | `primary` in the accent, `secondary`, `ghost`, `danger` |
| — | `Sheet`, `Dialog`, `Toast`, `CoachMark`, `Sparkline`, `Badge` | New |

The rules carried over:
- **A refused button still works.** It looks off, and pressing it explains why in the Log (the `ButtonVM` rule, `app/ui/Btn.tsx`).
- **Every tutorial target keeps its `data-tut` anchor.** The tutorial's balloons become *coach marks*: a card with an arrow that rings its target with the accent's glow.
- **The keyboard:** Tab reaches every button, and Enter or Space presses it (RB-L17). Focus shows as a 2 px ring in `--info`.

**As built (M116).** `app/ui/kit/index.tsx` exports:
- `Panel`, for programs' dialogs and the Hire dialog. The main view's page frame is the shell's own.
- `Section`, `Tabs`, `Meter`, `Stat`, `Check`, `Toggle`, `Badge` and `Sparkline`.
- `Icon`, which stays the pixel image until M118.

Some pieces are not kit components:
- **Buttons** are CSS classes: `primary`, `ghost`, `danger`, `small`, `icon`, `chip-btn` and `link`.
- **Sheet and Toast** live in `app/ui/console/Phone.tsx`.
- **The coach marks** are the tutorial's balloons restyled (`app/styles/dialogs.css`): a card with a tail, and a pulsing ring in the accent.

**As built (M117).**
- **Numbers** take `.num`: tabular figures in the UI font. `.mono` is for code-like values only (the debug panel's seed and hash) and the Log.
- **Client-type badges** draw the type's hue on a faint wash of it, with an edge.
- **Close buttons** are the ghost icon button with the cross, everywhere.

### 30.4 Icons (`app/icons/`)

**The icons.** Every `IconId` becomes a 24×24 stroke icon drawn in code:
- a 1.75 px stroke with round caps and joins, coloured by `currentColor`;
- a few icons may fill a shape in `currentColor` at 20% to give it weight.

**How they are stored.** The drawings live in `app/icons/vector.ts` as path data, the `d` strings of SVG paths only. That lets one drawing serve both:
- the DOM (`<svg><path d=…/></svg>`);
- the canvas (`new Path2D(d)`).

**The API stays the same.** These keep their signatures, so no view-model changes:
- `IconId`, `ICON_IDS`, `isIconId`, `iconSvg` and `iconUrl`;
- the maps in `app/icons/maps.ts`.

A test fails if any id has no drawing.

**Pictures.**
- **Era cards:** each era's briefing gets a vector illustration (`sceneSvg(era)`): its building in the era's accent on a dark sky with a soft gradient.
- **The Welcome banner:** a vector illustration of the same kind.
- **The exe's icon:** redrawn in the new style (a rack with lit status lights on the accent). `electron/icon-art.cjs` renders it.

**Retired** with the pixel icons:
- `app/icons/{shade,art,art32,scenes,lcd}.ts`;
- `tools/art/icons32.ts` and `tools/art/scenes.ts`.

**As built (M118).**
- **The drawings.** 105 icons are made with path helpers in `app/icons/vector.ts`: `pl`, `pg`, `rect`, `circ`, `ell`, `arc`, `rpoly` (rounded corners), `cog`, `burst`, and `turn` (rotate, then move). They use absolute commands only, which the tests parse to keep every point on the grid.
- **Three layers.** `wash` is the body at 18%, filled evenodd. `line` is the stroke. `solid` holds the small filled marks. The speed buttons (pause, play, fast, faster) are solid only.
- **The stroke** is 2 units at 16 px and 1.6 at 32 px, rather than one 1.75, so 16 px stays as legible as 32. The nav rail and phone tabs draw at 20 to 22 px with 1.9.
- **The kit's `<Icon>`** renders inline SVG with `data-icon` set to the id. `iconSvg` and `iconUrl` make a standalone copy with an explicit `color` (the text colour by default).
- **Colour comes from where an icon sits.** An alert's level colours its icon. The active nav item, phone tab or tool is drawn in the accent, and so is the moment pop-up's icon. The error card's icon is red. A refused button's icon is at 60%, and a locked tool's at 45%.
- **The pictures** are in `app/icons/pictures.ts`, not `scenes.ts`: the pixel file of that name is retired. Each is drawn at 128×256 on a sky tinted 5% to 16% with the accent, under a few stars at fixed places and a soft glow:
  - the Basement: a dark house over its lit basement, with a tower PC, a desk and a monitor;
  - the Garage: its door half up, two racks inside, and light spilling down the drive;
  - the Data Hall: its louvres lit, and cooling on the roof;
  - the Network: three sites on the hills, linked through a mast;
  - Global: the Earth with its links, and a satellite on its orbit;
  - Autonomy: a dark hall under the moon, with only its status lights awake.

  The banner (360×88) strings the six eras along one cable, in a gradient through their accents. `sceneSky(era)` is the sky's top colour. The briefing's picture is sticky at the bottom of the dialog's scroll, so a tall briefing still shows its place.
- **The exe icon** draws the `rack` icon on a slate tile (`--panel-3` to `--bg`) with a hairline edge. It has green status lights and one amber, over a cyan glow.
- **Kept until M119.** `app/icons/art.ts` keeps the eight pixel icons of the script bubbles, which the room's canvas draws. `shade.ts`, the sprites and the world bitmap stay too.

### 30.5 The room (`app/canvas/`)

**How it is drawn.** Smooth vector shapes on a Canvas 2D context with smoothing on, drawn at the device's pixel ratio. It stays one 2D context, with no WebGL.

**Zoom** is continuous from 25% to 300%. The wheel and the pinch zoom about the cursor, and there is a **Fit**. UI5's zoom steps go; *Fit* and 100% stay, on the status bar's button and key 0.

**What is drawn:**

| Thing | How |
|---|---|
| Floor | A dark tile grid with hairline seams, in the era's palette (§30.5.1) |
| Walls | A thick rounded outline with an inner glow in the accent |
| Racks and shelves | Rounded cabinets seen from above. Each server slot is a thin blade with a **status light**: green running, amber worn, red failed, dim off. A light glows as a cached radial sprite; there is no shadowBlur per frame |
| Coolers | A housing with a **fan whose blades turn** at the cooler's speed. CRACs and Chillers breathe mist (UI7's effect, smooth) |
| Power | PDUs, UPSs and Substations carry a bolt and a level light. Batteries show their charge as a bar |
| Network | Firewalls and switches, with port lights that blink with traffic |
| Cables | Smooth curves between ports in the cluster's colour. **Traffic flows along them** as moving dashes, faster with more load (M99's open "session flow") |
| Heat | A smooth field: the tile temperatures interpolated on a small offscreen canvas, scaled up with smoothing, coloured cool to hot |
| Power overlay | Each source's reach as a soft disc, and each draw as a bar |
| Night | The room darkens and the status lights brighten. The lights are what you see at 3 a.m. |
| Selection | An accent ring with a soft glow; ghosts are translucent and their footprint is tinted good or bad |

**Effects.** UI7's effects layer keeps its two pools, its `hash2` noise and its rules (floaters, bonuses, script bubbles, sparks, smoke, mist and shimmer), restyled: smooth text, soft round particles.

**The world map** (Network) is drawn as vector shapes from the coastline polygons in `tools/art/world.ts`:
- land in `--panel-2` on a `--bg-2` sea;
- HQ and the sites as glowing markers;
- the links as arcs with traffic flowing along them.

UI8's bitmap map retires.

**Retired** with the pixel canvas:
- `app/canvas/{px,font}.ts` and `app/canvas/art/sprites.ts`;
- `tools/art/sprites.ts` and `tools/art/grid.ts`.

The room's screenshot baselines (RB-L6) are taken again from the new art.

**As built (M119).**
- **The frame** (`app/canvas/frame.ts`). Everything is drawn in world pixels (48 a tile) under one transform, the zoom times the device's pixel ratio. Text and the markers' bubbles are written in screen space, so a label is the same size at every zoom. What stays the same from frame to frame is cached in a form the zoom can't spoil:
  - the floor and walls as `Path2D` in world pixels (`app/canvas/layers/static.ts`), painted once a room shape;
  - the machines' bodies as images made at the zoom's scale bucket (quarter octaves, `scaleBucket`), remade only when the zoom leaves it;
  - each light's glow as one radial sprite per colour (`glowOf`), added with `lighter` after the night.
- **The machines** (`app/canvas/art/entities.ts`). All 12 kinds are drawn with paths: the cached body, then the moving parts batched by colour (`Ink`: lights, fan blades, meters, battery cells, port lights) and filled in one pass, then the tops (fan grilles).
  - Server blades are coloured by kind: tower, basic, pro, blade.
  - A server's light follows its state (`ledOf`): green with a flicker of dim; amber alternating when worn; amber and orange while restarting; slow amber while repaired; blinking red when failed; dark when tripped.
  - A rack's top light shows its tenant: pink for your friend's MMO, cyan for clients, green for spare compute.
- **The room** (`app/canvas/art/room.ts`). Each era has its own palette and floor:
  - concrete with flecks and cracks in the Basement, with the bulb and the fuse box;
  - stains and slab joints in the Garage, with the roller door;
  - raised-floor panels with corner pins from the Data Hall to Global, with an exit sign in the Data Hall and glass walls from the Network on;
  - black glass in Autonomy.

  The walls are 14 px thick with rounded corners, and a thin line in the era's accent glows along their inside. From the Data Hall to Global, tiles next to a cooler get vent panels.
- **Night.** The room darkens to blue-black (up to 42%), and the status lights' glows grow and brighten with it. Noon warms the room a touch.
- **Cables.** Each is a curve that sags a little, at most half a tile, over a dark under-stroke. White dashes flow along it at 14 to 60 px a second, faster the fuller its cluster.
- **Overlays.**
  - **Heat:** the tiles' temperatures as a small image scaled with smoothing: blue below the comfortable band, clear inside it, yellow to red past warn.
  - **Power:** each source's reach as a disc, each draw as a bar, and the watts once a tile is 30 px on screen.
  - **Selection and ghosts:** the selection's ring pulses in the era's accent. Ghosts are translucent, with their footprint tinted green or red.
- **Effects.** UI7's pools and rules are unchanged, with positions in world pixels and floaters and markers in screen pixels.
  - A script's marker is a bubble holding its vector icon.
  - Smoke is grey puffs: dark smoke vanished on the dark floor.
  - Mist and shimmer are glows. Sparks are streaks added with `lighter`.
- **Zoom** (`app/input/camera.ts`) is continuous from 25% to 300%.
  - The wheel zooms by its travel, with nothing saved up between turns.
  - The + and − keys zoom by 1.25×, and a pinch follows the fingers' spread.
  - The fit (`fitZoom`) is exact. Fit and 100% stay, and the status bar shows the zoom as a percentage.
- **The world map** (`app/ui/programs/WorldMap.tsx`) is an inline SVG in the 192×80 map units of `app/icons/world.ts`. `tools/art/world.ts` now writes that file as path data:
  - land, with every ring wound clockwise;
  - lakes;
  - deserts and ice, clipped to the land;
  - the coast and a 30° graticule as hairlines.

  On it:
  - **Links** are arcs bowed north (`mapArc`) with traffic flowing along them. They take the short way round, so an arc that crosses an edge is drawn twice.
  - **The cable** is cut to how far it is built (`cutLines`).
  - **Edge caches** are squares.
  - **The uplink** is a bird with its beam.
  - **The low orbits** are dashed tracks with their birds.
- **Measured:**
  - A 30×10 room with 164 machines and 352 effects draws in 1.1 to 1.3 ms a frame, against a budget of 4 ms. The static layer is painted once.
  - The one-file build is 572 KB (193 KB gzipped), down from 577 KB.
- **Retired:**
  - `app/canvas/{px,font}.ts` and `app/canvas/art/sprites.ts`;
  - `app/icons/{shade,art}.ts`;
  - `tools/art/{sprites,grid}.ts`;
  - the world bitmap, `worldUrl` and `gridSvg`.

  `hash2` moved to `app/canvas/noise.ts`. In `BALANCE.ui`, `zoomSteps`, `wheelStepPx` and `pinchStep` gave way to `zoomMin`, `zoomMax` and `phoneZoom`.

**As built (M120): the frame budget on a real room.** M119's budget room had no servers, because its cash ran out, and no cables. A Global room the bot built (255 machines, 191 servers, 79 cables) took about 8 ms a frame, most of it in paths: fan blades, faceplates and small discs, some 6,500 path calls a frame. Now:
- **One picture of the room.** The machines' bodies, their servers' faceplates (`paintFaces`) and the coolers' grilles are composed into one image at the scale bucket (`composedFor`, `app/canvas/layers/entities.ts`). It is remade when a machine or server comes, goes or moves (the layout revision, with a signature of the servers in case a change ever skips it), when the world is replaced, or when the bucket changes. Past 4 million pixels or 4,096 a side (far zoomed in) the machines are drawn one by one, where few are on screen.
- **Rotors.** A fan's blades and hub are one cached image per size, count, colour and bucket (`rotorOf`), turned to the fan's angle.
- **Lights.** A status light under 1.25 device pixels is a square. Glows under 10 px on one tile in one colour merge into one, as big as their sum's area allows.
- **Cables.** Their curves, colours and flows are worked out once a tick (`wiringOf`), not once a frame.
- **Measured:** that room draws in about 2 ms at 1280×720 and 3.5 ms at 1920×1080 (2×). The budget test now builds a full 30×10 room: 300 machines, 1,800 servers in grown racks, 102 cables and 352 effects, in 2.0 ms against 4.

#### 30.5.1 Era palettes

| Era | Floor | Walls | Air |
|---|---|---|---|
| Basement | warm concrete `#1a1714` | brick brown `#3a2a22` | dim amber |
| Garage | oil-stained grey `#17191c` | corrugated steel `#2b3038` | orange work-light |
| Data Hall | raised-floor tiles `#111821` with perforations | white-grey panels `#2a3542` | cyan |
| Network | darker tiles `#0f151d` | glass `#263445` | violet |
| Global | slate `#0e1419` | concrete `#24313b` | teal |
| Autonomy | black glass `#0a0d12` | `#1e2633` | rose, with the lights off: lights out |

### 30.6 Superseded and retired

**Superseded decisions:**
- RB-L7 (the desktop layout);
- RB-L9 (era desktop patterns);
- RB-L10 (pixel-art room);
- RB-L14 (the pixel art pipeline);
- RB-L15 (the Founder tree at one CSS pixel per unit);
- RB-L24's layout part (its touch rules stay);
- UI5's zoom steps (Fit stays);
- UI8's bitmap map (the map stays, in vector).

**Retired settings:** the CRT filter, removed from Settings. A saved `crt: true` is ignored.

**Kept:** RB-L8 (no emoji). `★ ☆ ◆` stay allowed as glyphs.

### 30.7 Milestones (Part A)

| # | Milestone |
|---|---|
| M116 | Tokens, the kit and the responsive shell (top bar, nav rail, context rail, phone tabs and sheets); the Server Room and the Company overview (the old Dashboard) in the new kit |
| M117 | Every other program, dialog and screen in the new kit: Clients, Automation, Upgrades, Research, Network, Company (Bank, Reports, Achievements), Tune-up, Properties, the menu, saves, settings, briefings, the Founder tree, Help, the error card; the tutorial's coach marks |
| M118 | Vector icons, era illustrations, the Welcome banner and the exe icon; the pixel icon pipeline retired |
| M119 | The room, the effects and the world map in vector art; continuous zoom; the pixel canvas pipeline retired; the room's baselines re-taken |
| M120 | The checks: the e2e suite, a browser pass at 1280×720, 1920×1080 and an iPhone 13 both ways, the 4 ms frame budget, the size line (SZ1). Screenshots go to the owner; work carries on unless they redirect |
