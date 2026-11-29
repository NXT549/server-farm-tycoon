# Legacy save fixtures

One save per schema version, `v1.json` to `v12.json`, plus `v11-tier1.json` (a Garage-era v1.0 save
mid-tutorial, the decision SV14 case). Written once by `tools/legacy-fixtures.ts` (on `src/` and the legacy bot);
that tool went with the parity suites at Decision 1 (M93, the `parity-end` tag), so the files are fixed now.

**How they were made.** `v12` is a real state of the bot at day 90 (a studio with live games and a loan),
saved by `src/save.ts`. The older versions are **not** saves written by those versions' builds: the
plan's first choice (check out each `SAVE_VERSION` bump commit and run its bot) is not possible, because
those commits predate the tooling and the bot. Each is built from the next version's save by undoing,
field by field, what that version's migration adds, so the shapes are exactly those of the `V*State`
types in `app/persist/legacy/v1-v12.ts` and the values come from a real game:

| Version | Built from | What was taken out or put back |
|---|---|---|
| v11 | v12 | `tech` → `licences`; `exp`, `company`, `sites`, `story`, `power.fuseTicks` removed |
| v10 | v11 | hype, campaigns, live-event fields, rivals, year, awards removed |
| v9 | v10 | rack `job`s, an ASIC build, `market`/`hosting`/… counters added; `income` removed; mid-tutorial step |
| v8 … v1 | the early state (day 4, era 1) | studio and cables (v8), energy (v7), location, bank (v6), wear (v5), newest perks (v4), DDoS and newest upgrades (v3), client types (v2), tier, licences, upgrades, profile (v1) |

`v1.json` has lifetime earnings of $30,000, enough for all three v0.1 licences.

Until Decision 1 (M93), `tests/parity/persist-legacy.test.ts` also held the ported chain to `src/save.ts` on
every file here. `tests/persist/legacy.test.ts` is the permanent test.
