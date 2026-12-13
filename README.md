# Server Farm Tycoon

**From a tower PC in the basement to a data centre that runs itself.** A data-centre tycoon about automation, with a story, on a Windows 98 style desktop. You start in your parents' basement, hosting your friend's small MMO on a second-hand tower PC. Its players, and the clients who come after them, outgrow your hardware, so you move into a garage, a data hall, a network of sites around the world, and finally a company that runs itself: six eras, each with its own problem, its own room and the tech you learn by living through it.

Every chore you do by hand (repairing servers, servicing them, taking on clients, moving them to a bigger cluster) teaches you a **script** that does it for you. Switch scripts on, level them up, and write yourself out of the job, until nobody needs to enter the building: **lights out**.

**Version 3.0 (release candidate).** The game runs as a desktop of programs you switch from the taskbar, with every picture drawn in pixel art and no emoji anywhere. Hosting clients is the business, and the **Automation** program is where your scripts are learned, switched on and levelled. There is Research (a team and queues that teach tech and scripts a second way), Tune-ups, Projects on the globe, and a Log where your clients, your friend, your staff and your scripts talk. The classic game (v2.x, with its game studio) is still in the repo as `legacy.html`; your classic save is brought over on the first start.

## Play it

- **In the browser:** https://nxt549.github.io/server-farm-tycoon/ (published from `master` on every push). It works on a phone too: turn it sideways or hold it upright, tap to build, drag to move around the room, pinch to zoom, and use the taskbar to switch between the programs, Stats and the Log.
- **Latest build as a file:** every push builds the one-file game; open the latest run under the repository's **Actions** tab and download the `ServerFarmTycoon` artifact, then double-click `index.html`. Nothing to install, and it works offline in Chrome, Edge, Firefox or Safari. Your game saves in that browser.
- **Stable downloads** (the classic game, with a Windows app) are under **Releases**.

## The desktop

| Where | What |
|---|---|
| Taskbar (bottom) | **Start** (save, load, Help, Settings, new company, replay the tutorial) and one button per program; the tray holds the speed buttons, sound and the clock |
| **Server Room** | Build with the toolbar, cable racks into clusters, expand the room, see heat and power; the **Selected** column shows what you clicked, the clients a cluster hosts, and what an upgrade would do (the **Upgrade Impact** box) |
| **Dashboard** | The era, its goals and the move, your scripts at a glance (the lights-out gauge), Founder's Calls, the Course; in Autonomy, your legacy |
| **Clients** | Who you host and on which cluster, your friend's MMO, the offers and renewals on the board; **Move…** a client that has outgrown its cluster |
| **Automation** | Your scripts: what each does and how close you are to learning it, the switch, its level and the next one, and its history |
| **Research** | Hire a team, set queues (Hardware, Operations, Finance), pull all-nighters |
| **Tune-up** | Service a worn rack the fun way: click the bad sectors for more compute |
| **Network** | Remote sites and Projects on the globe |
| **Upgrades, Bank, Reports** | Improvements, loans; charts, defence, records, the timeline, achievements |
| Statistics (top right) | Money, company, machines, clients, automation, the next era's goals, and what needs you, each with its fix (and **Automate it** when a script you have learned could do that chore) |
| HQ (bottom right) | The **Log** of what happened, what people say and what your scripts did, and a small view of the room |

### Controls

| Key / mouse | Does |
|---|---|
| Build toolbar | Everything you can build; hover for what it does and costs |
| `Q` `V` | Wire Shelf, Box Fan (the Basement kit) |
| `R` `N` `F` `C` `L` `E` `G` `U` `T` `X` | Server Rack, Network Switch, Fan Wall, CRAC Unit, Chiller, PDU, Substation, UPS, Battery Bank, Firewall (once learned) |
| `K` | Cable tool: click a rack or switch, then the next, to link them |
| Left-click | Place / select; Shift + click places several |
| Right-click or `Esc` | Cancel (`Esc` also closes the window a text field is in) |
| `Space`, `1` `2` `3` | Pause; game speed 1×, 2×, 4× |
| `Tab`, `Enter`, `Space` | Reach and press any button from the keyboard |
| `WASD` / arrows, mouse wheel, `+` `-`, `Home` | Move, zoom and recentre the room |
| `P` / `H` | Show the power / heat overlay |
| `M` | Sound on / off (volumes in Start › Settings) |
| `F1` or `B` | Help: every system explained, with search |

### How to play

The first time you start, a tutorial of balloon tips walks you through the Basement: a shelf, a tower, hosting your friend's MMO, its first players, and the chores your first scripts will take over. After that the **Statistics** window always says what to do next, a briefing opens each new era (with the scripts you can learn there), and **Help** explains every system.

**The eras.** Each one has a problem, a verb and a move that ends it.

1. **Basement: keep it alive.** Your friend's MMO has its first players and you have one household circuit. Put **tower PCs** on a **wire shelf**, point a **box fan** at them, host the MMO and a few small clients, and don't trip the fuse. Repairs, servicing and taking on clients by hand teach you your first three scripts: **Auto-repair**, **Auto-service** and the **Sales Desk**.
2. **Garage: build it right.** Real racks, servers, switches and cables, and clusters big enough for streaming and research clients. The heat, the overloads and the first DDoS attack each teach you the tech that answers them. Moving clients teaches the **Scheduler**, renewals the **Account Manager**, and you can hire your first researcher.
3. **Data Hall: engineer the floor.** A raised floor, CRACs, Battery Banks, Pro Servers, and bigger clients: fintech wants a UPS, and holidays are traffic peaks for the web and streaming. The **Provisioner** fills empty slots before a cluster runs short.
4. **Network: be everywhere.** Open a second site in a climate you choose. Sites widen your reach, so offers grow, and Projects on the globe (an undersea cable, edge caches) widen it further. AI training clients want GPU racks. **Site Ops** looks after the sites.
5. **Global: let it run.** Too much to watch, and only one of you. The **Orchestrator** runs every script, every hour, for less.
6. **Autonomy: decide what it's for.** Your scripts run on their own. You set the company's **Course**, answer the last Founder's Calls, and take every script to its last level: lights out.

**Tech comes from doing, or from research.** Keep servers hot and you learn Fan Walls; trip the power and you learn PDUs; or put your team on the Hardware queue and learn them on purpose. Research also teaches finance studies (a cheaper power bill, better contract pay, cheaper machines) that nothing else does.

**Scripts come the same way.** Each one is learned by doing its chore by hand enough times, or from the Operations queue. Switched on, it does that chore for a small fee an hour and leaves a reserve of cash alone. Levels make it run more often, do more a run, cost less and follow smarter rules. Your **automation level** (every script's level added up, out of 40) is an era goal from the Garage on, and **Hands-off** says how much of yesterday's work your scripts did.

**Founder's Calls.** From the Garage, every few days a decision card asks you something (a crypto miner who wants the whole floor, a bigger host trying to poach your friend's MMO, the night shift your scripts replaced). Each answer says plainly what it does; ignore it and the safe answer is taken.

**Always true:** servers draw **power** and make **heat**; clients pay every hour while their cluster keeps up, and lose patience when it lags; your friend's MMO grows while it is served and shrinks when it isn't (evenings are busiest); servers wear out, and a **Tune-up** resets the wear and speeds the rack up for a while; electricity is cheap at night and dear at the evening peak. Keep cash above $0: 48 hours in the red is bankruptcy. Reach **$1,000,000** lifetime earnings to win, and turn the lights out in Autonomy for the ending.

**Starting over.** From the Network era you can **sell the company** for Founder Points, spend them in the **Founder Skill Tree**, pick where to found the next one and start again with a head start.

The game has sound: a room hum that follows your power load, fan noise, and effects for payouts, alarms, attacks and era moves. Everything is synthesised, no sound files. It autosaves, and Start › Save keeps a copy of your own.

## For developers

```bash
npm install
npm run lint:setup   # first time: the linter's own packages
npm run dev          # dev server with hot reload
npm test             # unit tests (about half a minute)
npm run e2e          # Playwright: the room's pictures, the smoke test, keyboard and file:// checks
npm run check        # lint + tests + typecheck + build
npm run build        # builds dist/index.html, a single self-contained file
npm run sim          # the balance bot on the rebuilt core: 20 seeds × 2,000 days, prints pacing vs targets
npm run sim -- --seeds 40 --days 400   # the shorter run the balance numbers in AGENT.md come from
npm run golden:record   # re-record the golden traces (only for a deliberate gameplay change)
npm run golden:check    # record again and compare with the files on disk
```

The code is in three layers: `content/` (data), `core/` (the pure simulation: commands in, typed events out) and `app/` (the browser shell). `src/` is the classic v2.x game, frozen. See `CLAUDE.md` for project rules, `AGENT.md` for the live state and decisions, `docs/design/27-win98.md` for how the desktop is designed, and `docs/design/28-automation.md` for clients and scripts.
