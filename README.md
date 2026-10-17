# Server Farm Tycoon

A 2D data-centre management game: build racks, wire up power and take on hosting contracts.

## ▶ Play it

### [⬇ Download the game: ServerFarmTycoon.html](ServerFarmTycoon.html)

1. Click the link above.
2. On the page that opens, click the **Download raw file** button (the ⬇ icon, top right of the file box).
3. Double-click the downloaded `ServerFarmTycoon.html`. It opens in your web browser. Play.

It's one file. There's nothing to install and it works offline. Use a desktop browser (Chrome, Edge, Firefox or Safari).

### Controls

| Key / mouse | Does |
|---|---|
| `R` `F` `E` | Pick Server Rack, Fan Wall or PDU to place |
| Left-click | Place / select |
| Shift + click | Place several |
| Right-click or `Esc` | Cancel |
| `Space`, `1` `2` `3` | Pause, game speed (also the top-bar buttons) |
| `WASD` / arrows, mouse wheel | Move and zoom the camera |

Accept a contract from the **Contracts** tab, put servers in your racks to supply the compute, and keep an eye on your power budget.

## For developers

```bash
npm install
npm run dev         # dev server with hot reload
npm test            # unit tests
npm run build       # builds dist/index.html, a single self-contained file
npm run build:game  # build, then refresh ServerFarmTycoon.html (the download above)
```

Run `npm run build:game` and commit `ServerFarmTycoon.html` whenever you want the download to pick up new changes. See `CLAUDE.md` for project rules.
