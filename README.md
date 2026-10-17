# Server Farm Tycoon

A 2D data-centre management game: build racks, wire up power and take on hosting contracts.

## ▶ Play it

<h3 align="center">
  <a href="https://github.com/NXT549/server-farm-tycoon/raw/master/ServerFarmTycoon.zip">⬇ Download Server Farm Tycoon</a>
</h3>

1. Click **Download** above. The game downloads straight away (`ServerFarmTycoon.zip`, about 40 KB).
2. Unzip it (double-click it on a Mac; right-click → **Extract All** on Windows), then double-click **`ServerFarmTycoon.html`**.
3. It opens in your web browser. Play.

Nothing to install, and it works offline. Use a computer with Chrome, Edge, Firefox or Safari. Your game saves in that browser.

<sub>Prefer the bare file? [ServerFarmTycoon.html](ServerFarmTycoon.html): open it, then click **Download raw file** (⬇, top right).</sub>

### Controls

| Key / mouse | Does |
|---|---|
| `R` `F` `C` `E` `U` | Pick Server Rack, Fan Wall, CRAC Unit, PDU or UPS to place |
| Left-click | Place / select |
| Shift + click | Place several |
| Right-click or `Esc` | Cancel |
| `Space`, `1` `2` `3` | Pause, game speed (also the top-bar buttons) |
| `WASD` / arrows, mouse wheel | Move and zoom the camera |
| `P` / `H` | Show the power / heat overlay |

### How to play

1. **Contracts tab → Accept** a hosting contract. It pays every hour while you supply its compute.
2. Press **R**, click the floor to place a rack, then **+ Basic** in the Info panel to add servers.
3. Press **Space** to unpause. Served contracts pay; unserved ones lose satisfaction and eventually cancel.
4. Every server draws **power** (watch ⚡ in the top bar; add a **PDU** for more) and makes **heat** (press **H**; add **Fan Walls** next to busy racks or servers fail).
5. Completed contracts and perfect days raise **reputation**, which brings bigger offers. Lifetime earnings unlock the UPS, CRAC and Pro Server, and more contract slots.
6. Random events start after Day 3: heatwaves, power flickers (a **UPS** blocks them) and traffic spikes (keep spare compute).
7. Keep cash above $0: 48 hours in the red is bankruptcy. Reach **$1,000,000** lifetime earnings to win.

The game autosaves; **☰ Menu** saves, and lets you start over.

## For developers

```bash
npm install
npm run dev         # dev server with hot reload
npm test            # unit tests
npm run build       # builds dist/index.html, a single self-contained file
npm run build:game  # build, then refresh ServerFarmTycoon.html and .zip (the download above)
npm run sim         # headless balance simulator: 20 seeds × 2,000 days, prints pacing vs targets
```

Run `npm run build:game` and commit `ServerFarmTycoon.html` and `ServerFarmTycoon.zip` whenever you want the download to pick up new changes. See `CLAUDE.md` for project rules.
