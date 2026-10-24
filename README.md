# Server Farm Tycoon

A 2D data-centre management game: build racks, wire up power, take on hosting contracts, put spare servers to work and fight off DDoS attacks.

## ▶ Play it

<h3 align="center">
  <a href="https://github.com/NXT549/server-farm-tycoon/raw/master/ServerFarmTycoon.zip">⬇ Download Server Farm Tycoon</a>
</h3>

1. Click **Download** above. The game downloads straight away (`ServerFarmTycoon.zip`, about 235 KB).
2. Unzip it (double-click it on a Mac; right-click → **Extract All** on Windows), then double-click **`ServerFarmTycoon.html`**.
3. It opens in your web browser. Play.

Nothing to install, and it works offline. Use a computer with Chrome, Edge, Firefox or Safari. Your game saves in that browser.

<sub>Prefer the bare file? [ServerFarmTycoon.html](ServerFarmTycoon.html): open it, then click **Download raw file** (⬇, top right).</sub>

### Controls

| Key / mouse | Does |
|---|---|
| `R` `F` `C` `L` `E` `G` `U` `T` `X` | Pick Server Rack, Fan Wall, CRAC Unit, Chiller, PDU, Substation, UPS, Battery Bank or Firewall to place |
| Left-click | Place / select |
| Shift + click | Place several |
| Right-click or `Esc` | Cancel |
| `Space`, `1` `2` `3` | Pause, game speed (also the top-bar buttons) |
| `WASD` / arrows, mouse wheel | Move and zoom the camera |
| `P` / `H` | Show the power / heat overlay |
| `M` | Sound on / off (volumes in ☰ Menu) |
| `B` | Handbook: every system explained |

### How to play

The first time you start a game, a short animated tutorial walks you through your first client, rack and server (about a minute). After that, a short **guide** pops up the first time each new feature appears (overheating, DDoS attacks, rack jobs, the skill tree…), and the **📖 Handbook** (`B`) explains every system in detail. Guides can be turned off in **☰ Menu**.

1. **Contracts tab → Accept** a hosting contract. It pays every hour while you supply its compute.
2. Press **R**, click the floor to place a rack, then **+ Basic** in the Info panel to add servers.
3. Press **Space** to unpause. Served contracts pay; unserved ones lose satisfaction and eventually cancel.
4. Every server draws **power** (watch ⚡ in the top bar; add a **PDU** for more) and makes **heat** (press **H**; add **Fan Walls** next to busy racks or servers fail).
5. Completed contracts and perfect days raise **reputation**, which brings bigger offers.
6. Grow your **company tier** (Garage → Startup → Colocation → Regional → National → Hyperscale) by meeting its goals: lifetime earnings, reputation and contracts completed. The **Progress** tab shows them. Each tier gives more contract slots and a bigger room, and opens **licences**: buy one once to unlock an item (UPS, Firewall, Battery Bank, CRAC, Pro Server, then Substation, Chiller and Blade Server).
7. The **Upgrades** tab improves what you already own: lower watts, more cooling, overclocking, cheaper power, better pay and more.
8. From Tier 4 you can **sell the company** for Founder Points ◆. Then pick **where** to found the next one: 🏠 Hometown, ❄️ Nordic Fjord (cold air, cheap power, lower pay), ☀️ Desert Solar Park (very cheap power, but hot from day one) or 🏙️ Metro Hub (better pay, pricey power, bigger DDoS attacks). Spend them in the **Founder Skill Tree** (four branches: Capital, Infrastructure, Reputation, Operations; each node needs the one above it), then found your next company with a head start. Going bankrupt keeps your skills too. Selling plays a short animation; click or press Space to skip it.
9. **Rack jobs:** select a rack to give it a job. Contracts is the default; as you climb tiers you open Crypto Mining (the coin price swings), DDoS Shield, Own Hosting (your own user base that grows while you keep up), Bot Farm (pays well, but the police may raid you), Science Grid (earns reputation), AI Training (big payouts per run; an outage rolls it back to the last checkpoint) and HFT Trading (pay climbs while nothing goes down; needs a UPS). **Expand** a rack to 8 or 12 slots when you run out of floor, but watch the heat. Give each rack a **build**: CPU (High-Clock for trading, Many-Core for hosting), High-Memory, an accelerator (ASIC for mining, GPU for AI training) and a Titanium PSU. Better parts mean more compute for that job, but more power and heat.
10. **DDoS attacks** start at Tier 2. Threat intel warns you 3 hours ahead (🛡 in the top bar). Build **Firewalls** (X), switch racks to **DDoS Shield**, or buy **Traffic Filtering**. Anything that gets through slows your contracts, hosting and trading. Block a whole attack for +1 reputation.
11. **Servers wear out.** Each server has a health bar (select its rack). Health drops over time, about 3× faster on racks above 35°C. Worn servers (amber LEDs, a wrench tag on the rack) can fail. Press **🧰 Service** on the rack, or **🧰** in the top bar for every worn rack: it is instant and cheaper than a repair. A repair also restores full health, and the Maintenance Crew skill services worn servers for you.
12. **Bank** (top of the Upgrades tab): borrow $5,000 now ($40,000 from Tier 3, $300,000 from Tier 5). You pay back 25% more, and the bank takes a quarter of everything you earn until it's paid. Pay the rest off early whenever you like.
13. **Energy** (from Tier 2): electricity follows the clock: cheap at night (×0.6 until 07:00), dear at the evening peak (×1.8, 17:00–21:00), normal otherwise; the chip next to the clock shows the price now. A **Battery Bank** (T) charges itself at night from spare capacity and runs your room at peak. The **Rooftop Solar** upgrade adds free power during the day (most in the Desert, least in Nordic), and its spare sun charges your batteries. Both only lower your bill; neither adds capacity. **Stats** charts draw, grid and solar, and what you saved. The room darkens at night.
14. Random events start after Day 3: heatwaves, power flickers (a **UPS** blocks them) and traffic spikes (keep spare compute).
15. Keep cash above $0: 48 hours in the red is bankruptcy. Reach **$1,000,000** lifetime earnings to win.
16. Handy: **Fill** a rack with one click, **🔧 Repair all** from the top bar, watch income, power and heat over time in **Stats › History**, and collect 21 **achievements** (Progress tab) across all your companies.

The game has sound: a room hum that follows your power load, fan noise, and effects for payouts, alarms, attacks and tier-ups. Turn it off with **M** or the 🔊 button, or set the volumes in **☰ Menu**.

The game autosaves; **☰ Menu** saves and lets you start a new company (your ◆ and perks are kept). **Delete save** there wipes everything.

## For developers

```bash
npm install
npm run dev         # dev server with hot reload
npm test            # unit tests
npm run build       # builds dist/index.html, a single self-contained file
npm run build:game  # build, then refresh ServerFarmTycoon.html and .zip (the download above)
npm run sim         # headless balance simulator: 20 seeds × 2,000 days, prints pacing vs targets
npm run sim -- --runs 3 --rebirthAt 300000   # bot sells and replays: perks, ◆ and run-over-run speed-up
```

Run `npm run build:game` and commit `ServerFarmTycoon.html` and `ServerFarmTycoon.zip` whenever you want the download to pick up new changes. See `CLAUDE.md` for project rules.
