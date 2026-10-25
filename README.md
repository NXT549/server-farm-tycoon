# Server Farm Tycoon

A data-centre tycoon with a story. You start in your parents' basement, keeping a small MMO alive on a second-hand tower PC. Its players outgrow your hardware, so you move into a garage, a data hall, a network of sites around the world, and finally a company that runs itself: six eras, each with its own problem, its own room and the tech you learn by living through it.

## ▶ Play it

<h3 align="center">
  <a href="https://github.com/NXT549/server-farm-tycoon/raw/master/ServerFarmTycoon.zip">⬇ Download Server Farm Tycoon</a>
</h3>

1. Click **Download** above. The game downloads straight away (`ServerFarmTycoon.zip`, about 350 KB).
2. Unzip it (double-click it on a Mac; right-click → **Extract All** on Windows), then double-click **`ServerFarmTycoon.html`**.
3. It opens in your web browser. Play.

Nothing to install, and it works offline. Use a computer with Chrome, Edge, Firefox or Safari. Your game saves in that browser.

**Windows app:** [ServerFarmTycoon.exe](https://github.com/NXT549/server-farm-tycoon/releases/latest/download/ServerFarmTycoon.exe) is the same game as a desktop app: one file, no install. Double-click it to play, in its own window (F11 for full screen). Saves live in `%APPDATA%\Server Farm Tycoon`, so they survive a new version of the .exe. Windows SmartScreen may warn that it's from an unknown publisher (it isn't code-signed): **More info → Run anyway**.

<sub>Prefer the bare file? [ServerFarmTycoon.html](ServerFarmTycoon.html): open it, then click **Download raw file** (⬇, top right).</sub>

### Controls

| Key / mouse | Does |
|---|---|
| `Q` `V` | Wire Shelf, Box Fan (the Basement kit) |
| `R` `N` `F` `C` `L` `E` `G` `U` `T` `X` | Server Rack, Network Switch, Fan Wall, CRAC Unit, Chiller, PDU, Substation, UPS, Battery Bank, Firewall (once learned) |
| Build dock | The same things with the mouse, at the bottom of the room |
| `K` | Cable tool: click a rack or switch, then the next, to link them |
| Left-click | Place / select |
| Shift + click | Place several |
| Right-click or `Esc` | Cancel |
| `Space`, `1` `2` `3` | Pause, game speed (also the top-bar buttons) |
| `WASD` / arrows, mouse wheel | Move and zoom the camera |
| `+` / `-`, `Home` | Zoom in and out; recentre the room |
| `P` / `H` | Show the power / heat overlay |
| `M` | Sound on / off (volumes in ☰ Menu) |
| `B` | Handbook: every system explained |

### How to play

The first time you start, a short tutorial plays the Basement's opening scene: a shelf, a tower, your MMO going live. After that the **objective card** (top left of the room) always says what to do next, a briefing opens each new era, and the **📖 Handbook** (`B`) explains every system.

**The eras.** Each one has a problem, a verb and a move that ends it. The **Company** tab shows the goals; when they are met, the objective card offers the move.

1. **🏚 Basement: keep it alive.** Your MMO has its first players and you have one household circuit. Put **tower PCs** on a **wire shelf** (Q), point a **box fan** (V) at them, and don't trip the fuse: draw more than the circuit can take and everything goes dark until you reset it.
2. **🚪 Garage: build it right.** Real racks, servers, switches and cables (K links racks into clusters). The heat, the overloads and the first DDoS attack each teach you the tech that answers them: Fan Walls, PDUs, UPS, Firewalls. One game at a time: grow the MMO with DLC and updates.
3. **🏢 Data Hall: engineer the floor.** A raised floor, CRACs, Battery Banks, Pro Servers. Now you can run several games at once: pick genres, sizes and business models in the **Studio** tab, hype them, release them, and keep them fresh with DLC, updates, live events and sequels through holidays, rival releases and the yearly Game Awards.
4. **🌐 Network: be everywhere.** Open a second site in a climate you choose (cold and cheap, sunny, or close to the clients) and watch it on the **Network map**. Every site widens every game's audience, wears with its climate and can host any game.
5. **🌍 Global: let it run.** Jobs you have done by hand hundreds of times become **autopilots**: Self-healing, Auto-scaling, a Release Pipeline and a Live-ops Director. Switch them on in **Company › Progress**; each costs a little an hour.
6. **🤖 Autonomy: decide what it's for.** The company runs itself. You set its **Course** (Grow, Craft, Community or Harvest) and answer the last Founder's Calls.

**Tech comes from doing.** Nothing is bought from a catalogue: keep servers hot and you learn Fan Walls; trip the power and you learn PDUs; weather an attack and you learn Firewalls. **💡 Next breakthroughs** in the dock and the Company tab show what's close.

**Founder's Calls.** From the Garage, every few days a decision card asks you something (a publisher's offer, a crunch, a merger). Each answer says plainly what it does; ignore it and the safe answer is taken.

**Always true:** servers draw **power** and make **heat** (press **P** and **H**); players pay every hour while their game's servers keep up and leave when it lags (evenings are busiest); servers wear out (🧰 Service); electricity is cheap at night and dear at the evening peak. Racks not running a game rent their compute to clients (**Side gigs** tab, later **Clients**). The **Improve** view holds upgrades, rack builds and the bank. Keep cash above $0: 48 hours in the red is bankruptcy. Reach **$1,000,000** lifetime earnings to win.

**Starting over.** From the Network era you can **sell the company** for Founder Points ◆, spend them in the **Founder Skill Tree**, pick where to found the next one (🏠 Hometown, ❄️ Nordic Fjord, ☀️ Desert Solar Park or 🏙️ Metro Hub) and start again with a head start.

Keep cash above $0: 48 hours in the red is bankruptcy. Reach **$1,000,000** lifetime earnings to win. Collect 26 **achievements** across all your companies.

The game has sound: a room hum that follows your power load, fan noise, and effects for payouts, alarms, attacks and era moves. Turn it off with **M** or the 🔊 button, or set the volumes in **☰ Menu**.

The game autosaves; **☰ Menu** saves and lets you start a new company (your ◆ and perks are kept). **Delete save** there wipes everything.

## For developers

```bash
npm install
npm run dev         # dev server with hot reload
npm test            # unit tests
npm run build       # builds dist/index.html, a single self-contained file
npm run build:game  # build, then refresh ServerFarmTycoon.html and .zip (the download above)
npm run app         # build, then run the game in its desktop window (Electron)
npm run build:exe   # build release/ServerFarmTycoon.exe: the portable Windows app, one file, ~75 MB
npm run sim         # headless balance simulator: 20 seeds × 2,000 days, prints pacing vs targets
npm run sim -- --runs 3 --rebirthAt 300000   # bot sells and replays: perks, ◆ and run-over-run speed-up
```

Run `npm run build:game` and commit `ServerFarmTycoon.html` and `ServerFarmTycoon.zip` whenever you want the download to pick up new changes. See `CLAUDE.md` for project rules.
