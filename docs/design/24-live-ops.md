<!-- Part of DESIGN.md. Section numbers are stable, so "DESIGN §24.x" in code comments points here. Numbers in this file can be out of date: src/balance.ts holds the current values, and later decisions in AGENT.md win over earlier ones. -->

## 24. v1.0: Live Ops, with hype, events, holidays, rivals and awards (M46–M49)

The user said "keep working on the game" after v0.9 (decision V14). v0.9 made the game about making games and keeping the fan base alive; the studio loop was start → build → release → DLC when fading. v1.0 adds the beats around that loop that a studio lives by: **the build-up to a launch, the live calendar after it, the competition, and the yearly recognition.** Each one ends in the same server question: will your clusters hold the crowd?

### 24.0 What changes, in one paragraph
Before a launch you **market** a game in development: campaigns build **hype**, which fades if you market too early. Hype brings a bigger launch crowd (so launch day needs more servers) and raises what players **expect**: a game that falls short is called overhyped and starts with a lower rating, and one that delivers wins fans. After launch, the **calendar** has seasons and two **holidays** a year that bring crowds to every live game, and you can run **live events** on a game (cash, no dev work) for a few days of extra players, extra spend and fans. **Rival studios** announce and launch games; a hot rival release takes players from your games in its genre, so you time your launches. At the end of each in-game year the **Game Awards** pick a Game of the Year from your releases and the rivals'.

### 24.1 Hype and marketing (M46, decision GS6)
- A **game** project (not a DLC or update) has `hype`, 0–100. A sequel starts with some hype from the original.
- **Campaigns**, each once per project, from the project card:
  - 📣 **Teaser** (Tier 1): a share of the game's budget, a small hype gain;
  - 🎬 **Trailer** (Tier 2): a bigger share and gain;
  - 🎪 **Showcase** (Tier 3): the biggest.

  A gain has diminishing returns: hype += gain × (1 − hype / 100).
- **Hype fades** each tick while the game is in development (`marketing.decay` of the current hype), so a campaign right before release is worth more than one at the start.
- **At release:**
  - the launch crowd is × (1 + `launchPerHype` × hype);
  - players **expect** `expectBase + expectPerHype × hype` quality. A game below that is **overhyped**: its starting rating loses `overhype` × the shortfall (its quality doesn't change, so the rating recovers as it is served, but players and fans suffer in the meantime);
  - a game that meets the bar with at least `fansFromHype` hype **lives up to the hype**: the studio gains `fansPerHype` fans per hype point.
- UI: the project card shows a hype bar, the campaign buttons, the expected launch crowd multiplier and "players expect ~N" next to the expected quality, in red when the game would fall short.

### 24.2 The calendar, holidays and live events (M47, decision GS7)
- **Calendar** (pure, from the tick, `src/sim/calendar.ts`): a year is 4 seasons × `calendar.seasonDays` days (Spring, Summer, Autumn, Winter). The top bar shows the season and the year.
- **Holidays:** a **Summer Sale** and the **Winter Holidays**, each `calendar.holidayDays` long, near the end of their season. During a holiday every live game's target audience is × `holiday.mult`. A toast warns `holiday.warnDays` ahead: "make room on your clusters".
- **Live events** on a live game (🎉 on its card): cost a share of the game's budget, no dev work, last `event.days` days, then a cooldown of `event.cooldownDays` from the start. While one runs:
  - target audience × `event.mult`;
  - hourly spend × `event.payMult`;
  - freshness doesn't fade;
  - fans grow × `event.fanMult`.

  Each genre has its own event name (Grand Prix, Double XP Weekend, World Event…). An event during a holiday stacks with it.

### 24.3 Rivals and the Game Awards (M48, decision GS8)
- **Rival studios** (four fictional ones) live on the studio's RNG stream. Every `rivals.gapMin`–`gapMax` days one **announces** a game: a generated title, a genre (the trending genre is likelier) and a quality, launching `rivals.announceDays` later.
- Once it launches it is **hot** for `rivals.hotDays`: your live games in its genre, and your launches in it, get target audience × (1 − `rivals.steal` × its quality / 100).
- The Studio tab's 📰 **Market** card lists announced and hot rival games, so you can time your releases.
- The **Game Awards** run at the end of each year. Game of the Year goes to the best game released that year, by quality: yours or the best rival's.
  - Win: fans × (1 + `awards.fansShare`) plus `awards.fansFlat`, reputation +`awards.rep`, and a prize of `awards.prizePerTier` × tier.
  - Within `awards.nomineeGap` of the winner: a nomination (some fans).
  - With no release that year the studio has no entry.
  - Every result is kept in the studio's history.

### 24.4 Balance and polish (M49, decision B13)
- The bot markets late, runs events when they pay, prepares capacity for holidays, and avoids launching into a hot rival in its genre.
- Targets:
  - $1M in about 3h for a person;
  - games still lead from Tier 3;
  - marketing pays back on Premium launches;
  - an event pays for itself on a healthy game;
  - the bot wins Game of the Year in some years, not all;
  - 0 bankruptcies.
- Polish: review quotes at release, a Handbook chapter, guides (hype, holiday, event, rival, awards), achievements (Hype Train, Game of the Year), README and the download.

### 24.4a Result (M49, B13)
| | Bot median (8 seeds, 500 days) |
|---|---|
| Tiers 2–6 | 7.6 / 50 / 60 / 89 / 103 min |
| $1M | 1.73h (v0.9 1.88h; a person ≈ 2.3–2.6h) |
| Game share of income | 64% |
| Electricity / upgrades / service | 20.8% / 35% / 3.1% to $1M |
| Live events | 242 per company, 5.2% of gross; one event returns ~1.8× its cost |
| Marketing | 0.1% of gross; a Teaser returns ~3× on a Premium launch |
| Game of the Year | 1 won of 4 years entered |
| DDoS repelled | 71% |
| Bankruptcies | 0 / 8 |

Live events started at 15% of the budget and returned ~9× their cost (measured by branching bot states with and without one event over 10 days), so they became 50% with a 10-day cooldown and ×1.2 spend. Hype on a Free-to-play launch only pays with servers for the extra crowd (revenue is capped by capacity); on Premium the launch sales pay at once. Rivals moved to Tier 3 in M48. The bot's $1M is ~8% faster than v0.9; the core pay is left for the playtest.

### 24.5 Saves (SV12)
Save v11. `migrateV10` adds hype and campaigns to game projects, event state to live games, and the rivals, awards and yearly bests to the studio. Fields added later within v11 get defaults in `deserialize`, as with v7.

### 24.6 Tests
| M | Tests |
|---|---|
| 46 | Campaigns: cost, once each, tier locks, diminishing gains, DLC/updates can't be marketed. Hype fades in development. Launch crowd × hype; overhyped rating; living up to the hype adds fans. Sequel starting hype. Determinism, save round trip, v10 migration. |
| 47 | Calendar maths; holiday audience; the warning toast; events: cost, cooldown, audience, pay, freshness held, fans; event names. |
| 48 | Rival schedule on the studio stream; hot rivals cut same-genre audiences only; Game of the Year: win, nomination, no entry; prize and fans; history. |
