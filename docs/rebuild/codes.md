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
| `holiday.soon` | `id`, `inDays`, `mult` | warn | `{icon} {name} in {inDays} days: ×{mult} players on every game. Make room on your clusters` | `sim/studio.ts` `stepCalendar` |
| `holiday.started` | `id`, `days` | info | `{icon} {name} begin: players flood in for {days} days` | same |
| `trend` | `genre`, `bonus` | info | `📈 Trending now: {genre} games (quality +{bonus} at release)` | `sim/studio.ts` `stepTrend` |
| `project.ready` | `project`, `title` | info | `🎮 {title} is ready to release (keep polishing for more quality)` | `sim/studio.ts` `stepDevelopment` |
| `rival.announced` | `studio`, `title`, `genre`, `quality`, `inDays`, `mine` | warn if mine, else info | `📰 {studio} announce {title} ({genre icon} {genre}, {stars}): out in {inDays} days` (+ `. It will pull players from your {genre} games` if mine) | `sim/studio.ts` `announceRival` |
| `rival.launched` | `studio`, `title`, `genre`, `quality`, `mine`, `steal`, `days` | warn if mine, else info | `📰 {title} by {studio} is out ({stars})` (+ `: your {genre} games lose {round(steal × 100)}% of their audience for {days} days` if mine) | `sim/studio.ts` `stepRivals` |
| `award` (`won`) | `award`, `fans`, `rep`, `prize` | info | `🏆 Game of the Year {year}: {title}! +{fans} fans, +{rep} reputation and a {prize} prize` | `sim/studio.ts` `stepAwards` |
| `award` (`nominated`) | `award`, `fans` | info | `🥈 {title} was nominated for Game of the Year {year} ({rival} won): +{fans} fans` | same |
| `award` (`lost`) | `award` | info | `🏆 Game of the Year {year} goes to {rival}. Your best, {title}, wasn't nominated` | same |
| `award` (`none`) | `award` | info | `🏆 Game of the Year {year} goes to {rival or 'a rival'}. You released no new game this year` | same |
| `game.released` | `game`, `title`, `quality`, `players` | info | `🚀 {title} is out! Quality {quality} ({stars}), {players} players on day one. {reviewQuote(quality, game)}` | `sim/studio.ts` `shipProject` |
| `game.overhyped` | `game`, `title`, `expected`, `penalty` | warn | `📉 Reviews call {title} overhyped: players expected {expected}, rating −{penalty}` | same |
| `game.hypeDelivered` | `game`, `title`, `fans` | info | `📣 {title} lived up to the hype: +{fans} fans` | same |
| `dlc.released` | `game`, `title`, `sales` | info | `🎁 {title} is out: {sales} in DLC sales, and players are coming back` | same |
| `update.released` | `game`, `title` | info | `🛠 {title} is out: reviews pick up` | same |
| `liveEvent.ended` | `game`, `title`, `players` | info | `🎉 {title}'s event is over: {players} players stay on` | `sim/studio.ts` `stepLiveGames` |
| `game.viral` | `game`, `title`, `mult` | info | `🔥 {title} is going viral! Expect ×{mult} players for a while: make room on its cluster` | same |
| `loan.repaid` | | info | `Loan repaid: the bank is happy to lend again` | `sim/economy.ts` `stepLoan` |
| `uptime.perfect` | `rep` | info | `Perfect uptime today: +{rep} rep` | `sim/economy.ts` `stepStats` |
| `breakthrough` | `tech` | info | `💡 Breakthrough: {tech label}` (the legacy sent a `breakthrough` event too) | `sim/progression.ts` `stepDiscoveries` |
| `achievement` | `id` | info | `🏆 Achievement: {name} ({goal, first letter lower-cased})` | `sim/achievements.ts` `stepAchievements` |
| `bankrupt` | | (screen) | the `gameOver` event | `sim/economy.ts` `stepStats` |
| `won` (`first: true`) | `day`, `record` | (screen) | the `won` event | same |
| `won` (`first: false`) | `day`, `record` | info | `Another {formatMoney(winLifetime)} company, on Day {day}` (+ ` (a new record)`) | same |
| `event.heatwave` | `mult`, `ticks` | warn | `Heatwave! Server heat ×{mult} for {ticks}h` | `sim/events.ts` `triggerEvent` |
| `event.flicker` (`absorbed: true`) | | info | `UPS absorbed a power flicker` | same |
| `event.flicker` (`absorbed: false`) | | bad | `Power flicker! All servers tripped (a UPS prevents this)` | same |
| `event.spike` | `contract`, `client`, `mult`, `ticks` | warn | `Traffic spike: {client} needs ×{mult} compute for {ticks}h` | same |
| `moment` | `id`, `firstPlayer`, `mmo`, `site`, `awardWon`, `course` | (card, 14 s) | the `moment` event's title and text from `MOMENTS` in `sim/story.ts`; `first()` = firstPlayer or `your first player`, `mmo()` = mmo or `your game` | `sim/story.ts` `stepStory` |
| `call.opened` | `id` | info | `📜 A decision for you: {call title}` | `sim/story.ts` `stepCalls` |
| `call.defaulted` | `id`, `choice`, `era` | info | `📜 You never answered` (era ≤ 2) / `📜 The board decided for you` `: {title, lower-cased}. {label of the default}.` | same |

The legacy random-event lines were also appended to `events.log`; dropped with the log.

Numbers in events are raw; the text rounds them as the legacy toasts did (`Math.round`, `toLocaleString('en-US')`, `formatMoney`). Rival studio names are `content/names.ts` `RIVAL_STUDIOS[studio]`; the review quote stays app text (it uses no RNG).

The legacy DDoS lines were also appended to `events.log`; the rebuild drops that log (the app keeps the feed's history).

## Commands (`core/types/commands.ts`)

| Command | Legacy action | Notes |
|---|---|---|
| `speed` | `setSpeed` | `flags.hints.unpaused` is dropped with the hints |
