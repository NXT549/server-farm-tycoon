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
| `heat.critical` | `rack`, `x`, `y` | bad | `A rack is overheating: servers may fail. Add cooling (F).` | `sim/heat.ts` `stepHeat` |
| `server.failed` (`cause: 'heat'`) | `rack`, `x`, `y` | bad | `A server overheated and failed at (x, y)` plus the `serverFailed` event | `sim/heat.ts` `stepFailures` |
| `server.failed` (`cause: 'wear'`) | `rack`, `x`, `y` | bad | `A worn-out server failed at (x, y). Service racks before they wear out.` plus the `serverFailed` event | `sim/heat.ts` `stepWear` |
| `server.worn` | `rack` | (flash only) | the `serverWorn` event | `sim/heat.ts` `stepWear` |
| `wear.warning` | `count` | warn | `A server is` / `N servers are` ` worn and may fail. Select the rack and Service it.` | `sim/heat.ts` `stepWear` |
| `income` | `rack`, `amount` | (floater) | the `income` event | `sim/contracts.ts` `emitIncome` |
| `contract.unhappy` | `contract`, `client` | warn | `{client} is unhappy: their contract isn't being fully served` | `sim/contracts.ts` `stepContracts` |
| `contract.cancelled` | `contract`, `client`, `penalty`, `rep` | bad | `{client} cancelled: −{penalty}, −{rep} rep` | same |
| `contract.completed` | `contract`, `client`, `bonus`, `rep` | info | `{client} contract complete: +{bonus} bonus, +{rep} rep` | same |
| `ddos.warned` | `strength`, `defence`, `inTicks` | info if defence ≥ strength, else warn | `Threat intel: a DDoS attack of {strength} hits in {inTicks}h. Your defence: {defence}` (+ ` (add Firewalls)` when short) | `sim/ddos.ts` `warnDdos` |
| `ddos.started` | `strength`, `defence` | info if defence ≥ strength, else bad | `DDoS attack ({strength}) underway: your defence ({defence}) is holding` / `DDoS attack! {strength} against your defence of {defence}: public services are slowing down` | `sim/ddos.ts` `stepDdosSchedule` |
| `ddos.ended` (`repelled`) | `rep` | info | `DDoS attack repelled: +{rep} rep` | `sim/ddos.ts` `stepDdosTimer` |
| `ddos.ended` (`missed`) | | info | `DDoS attack over. You had no public services running, so it hit nothing` | same |
| `ddos.ended` (`leaked`) | `worst` | warn | `DDoS attack over. At its worst it knocked out {round(worst × 100)}% of your public compute` | same |

The legacy DDoS lines were also appended to `events.log`; the rebuild drops that log (the app keeps the feed's history).

## Commands (`core/types/commands.ts`)

| Command | Legacy action | Notes |
|---|---|---|
| `speed` | `setSpeed` | `flags.hints.unpaused` is dropped with the hints |
