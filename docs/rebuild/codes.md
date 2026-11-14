# Rebuild: codes that replace the legacy strings

Filled in as each file is ported (Phase 3 for `src/sim/`, Phase 4 for `src/actions.ts`). The legacy wording, from `docs/rebuild/strings.md`, moves verbatim to `app/text/en.ts` in step 7.2, keyed by these codes. The parity tests use the same mapping (`ToastMap` in `tests/parity/*.test.ts`).

## Reasons (`core/types/reasons.ts`)

| Code | Params | Legacy text | Legacy source |
|---|---|---|---|
| `companyBankrupt` | | `Game over` | the guard at the top of every action in `actions.ts` |
| `companySold` | | `The company has been sold` | same guard |

## Events (`core/types/events.ts`)

| Event | Fields | Level | Legacy text | Legacy source |
|---|---|---|---|---|
| `power.fuse` | | bad | `💥 The fuse blew! Everything is off. Fewer machines, or a bigger feed: the house circuit only takes so much` | `sim/power.ts` `stepPower` |
| `power.overload` | | bad | `Power overload: servers tripped` | `sim/power.ts` `stepPower` |

## Commands (`core/types/commands.ts`)

| Command | Legacy action | Notes |
|---|---|---|
| `speed` | `setSpeed` | `flags.hints.unpaused` is dropped with the hints |
