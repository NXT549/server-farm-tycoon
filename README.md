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

Accept a contract from the **Contracts** tab, put servers in your racks to supply the compute, and keep an eye on your power budget and temperatures.

## For developers

```bash
npm install
npm run dev         # dev server with hot reload
npm test            # unit tests
npm run build       # builds dist/index.html, a single self-contained file
npm run build:game  # build, then refresh ServerFarmTycoon.html and .zip (the download above)
```

Run `npm run build:game` and commit `ServerFarmTycoon.html` and `ServerFarmTycoon.zip` whenever you want the download to pick up new changes. See `CLAUDE.md` for project rules.
