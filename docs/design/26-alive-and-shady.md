<!-- Part of DESIGN.md. Status: PROPOSED (decision V17). Not built, not scheduled before the v3 cutover. Numbers here are placeholders: content/balance.ts will hold the real ones. -->

## 26. v3.1: Alive and Shady: a floor that visibly runs your business, and the risky ventures behind it

The user said the current systems are good but feel clunky, and asked for servers that feel alive: you can see your games grow, and you can run shady online businesses (decision V17). This is the first gameplay change planned after the v3 rebuild. It is **not** built during the rebuild: gameplay stays frozen until cutover so the parity tests keep proving the port.

### 26.0 The idea in one paragraph
Today a rack is a box with a number on it. After this version every server **has a job you can see**: customers arrive, sessions flow down cables into racks, racks light up per tenant, and the company's growth is visible on the floor and on a timeline. Alongside the legitimate work (the MMO, contracts, studio games) you can take on **grey ventures**: higher-paying online businesses that raise **Notoriety**. Notoriety brings abuse complaints, blocked servers, fines and raids. The player decides how much risk the floor carries, and the risk is visible on the floor.

### 26.1 Two layers, built in this order
| Layer | What | Touches the sim? | Needs a new decision? |
|---|---|---|---|
| **A. Alive** | Activity you can see: sessions, per-tenant rack colour, load by time of day, growth timeline, a live "what is my floor doing" feed. | **No.** Read-only views of `derive()` and events. | No: this is presentation. |
| **B. Shady** | Grey ventures, Notoriety, consequences, counters. | **Yes**: new state, commands, events, one tick system. | Yes: tick order (CLAUDE.md rule 6), save schema, balance. |

Layer A ships first and is worth shipping alone. Layer B builds on the tenant model Layer A introduces.

### 26.2 Layer A: alive (no gameplay change)
- **Tenants.** A server's work is one of: your MMO, a contract, a studio game, a rack job, a venture (Layer B). `derive()` already knows what each server serves; expose it as `tenantOf(entity)` so the renderer and the Inspector share one answer.
- **Rack lights.** LED colour per tenant, blink rate from utilisation, red when throttled or down. A hot server visibly sweats (the heat overlay already exists).
- **Session flow.** Dots travel from the room's door or the Network edge along cables into the racks serving them. Count scales with the real `players` or compute figure, capped for frame time (`BALANCE.ui`). Pure FX: no sim state, driven by events and derived load.
- **Daily rhythm.** A load curve over the day (the sim already has time-of-use prices and a calendar): evenings busy, nights quiet. Cosmetic first; it only becomes gameplay if the user later asks.
- **Growth you can see.** The room grows on screen when you expand; era changes restyle the room (Phase 9 art); the Company tab gets a **timeline** of milestones (first server, first contract, first site, era moves) drawn from the history sampler.
- **Floor feed.** The Feed (Phase 8.2) gains short, in-voice lines per tenant ("Rack 3: 40 new players", "Contract Acme: on time"), built from existing events through `eventText`. No new sim events.
- **Rule kept:** rendering never mutates the sim, and every number shown comes from `derive()` or an event.

### 26.3 Layer B: shady ventures
A **venture** is a product line like the MMO: you set it up on a rack (or a cluster), it earns per compute-hour, and it carries **Notoriety**. Placeholder set, all fictional and played for comedy in the era voice:

| Venture | Era | Pays | Risk | Flavour |
|---|---|---|---|---|
| **Offshore Hosting** | 2 | Steady, 1.4× contract rate | Low, grows with customers | "No questions asked" hosting |
| **Scraper Farm** | 3 | 1.8×, scales with bandwidth | Medium: rate-limits and bans | Harvesting listings and prices |
| **Click Farm** | 3 | 2.2× | High: ad networks audit | Fake traffic for ad money |
| **Crypto Mining** | 3 | 1.6×, ignores clients, huge heat and power | Medium: power bill and noise complaints | Uses your CRACs and your electricity share |
| **Proxy Network** | 4 | 2.5× | High | Resells bandwidth |
| **Pirate Streaming** | 4 | 3× | Very high | Big crowds, big lawyers |

Rules:
- A venture runs on racks you assign; those racks are **tagged** (Layer A tenant colour, a dull "covered label" art style).
- **Notoriety** (0–100, per company, name chosen so it never collides with thermal heat) rises while ventures run, in proportion to their weight on the floor, and decays slowly when idle. A **Clean Cover** (legit work on the same site) damps the rise.
- **Thresholds trigger consequences**, each a typed `GameEvent` with a refusal-style reason text:
  1. *Abuse complaint*: one venture rack is blocked for a while.
  2. *ISP warning*: bandwidth cut on the site.
  3. *Fine*: cash taken, scaled to what the venture earned.
  4. *Raid*: racks of the offending venture seized (the player loses the hardware, not the whole save), reputation hit, a Founder's Call about what to do next.
  5. *Rival tip-off*: rivals (DESIGN §24.3) use your Notoriety against you.
- **Counters** the player buys or builds: a **Lawyer** (retainer, cuts fines and raid chance), **Shell Company** (launders: lower Notoriety rise, takes a cut), an **Offshore site** (a site location with a low raid chance but slow links), **Lie Low** (pause a venture, Notoriety decays faster).
- **Risk is a choice, not a trap:** a player who never opens a venture loses nothing. The bot gets a risk-aware strategy to prove ventures are neither dominant nor useless.

### 26.4 What it touches (checklist for the later build)
- **Tick order** (CLAUDE.md rule 6): add `stepVentures` after compute and contracts, before running costs, so venture income and fines land in the same bill. Needs an `AGENT.md` decision before the code.
- **State and saves:** `world.ventures`, `profile` unaffected except achievements. Bump the save envelope schema (v3 `FIRST_SCHEMA`+1) with a reconcile default of "no ventures", so every existing save loads.
- **Content:** ventures in `content/catalog.ts`, numbers in `content/balance.ts` (rule 3), era text in `app/text/*`, handbook chapter, tutorial hint at the first offer.
- **Commands and events:** `startVenture`, `stopVenture`, `hireLawyer`, `formShell`, `lieLow`; events `venture.started`, `notoriety.threshold`, `complaint`, `fine`, `raid`; each with a `ReasonCode` and `eventText` wording (the switches are exhaustive, so the compiler lists what is missing).
- **Tests:** new content has no legacy to match, so parity does not apply. Record **new golden traces** (a legit-only game must hash **identically** to today's, which proves Layer B is inert when unused), add property tests (Notoriety bounded, a raid never leaves negative entities), and extend the bot and its baseline.

### 26.5 What Phases 8 and 9 do now so this is cheap later
No gameplay is added, but the rebuild keeps the doors open:
- **8.3 Dock / 8.4 Inspector:** build lists come from the catalog, never a hand-written list of kinds, so a venture is one catalog entry plus a view-model row.
- **8.2 HUD:** the alert pills are a list of `Command`-bearing rows, so "Notoriety rising" is one more row.
- **9.2 Entities layer:** the renderer asks a single `tenantOf(entity)` for colour and LED behaviour instead of switching on kind inside the draw code.
- **9.3 FX layer:** a particle emitter that follows cable paths (needed for session flow) is built as a general "stream along a path" helper.
- **Company tab (8.7):** the history sampler stores a labelled milestone list as well as numbers, so the timeline needs no new sampler.

### 26.6 Milestones (after Phase 11)
| | |
|---|---|
| **A1** | `tenantOf`, rack lights, tenant colours (render only) |
| **A2** | Session flow, daily rhythm, floor feed lines |
| **A3** | Growth timeline in Company; era restyle of the floor if not already in Phase 9 |
| **B1** | Venture state, commands, first two ventures (Offshore Hosting, Scraper Farm), income only |
| **B2** | Notoriety, thresholds, consequences, events and text |
| **B3** | Counters (Lawyer, Shell, Offshore site, Lie Low) |
| **B4** | Remaining ventures, new golden traces, bot strategy, balance pass |
Then the usual stop for the user's playtest.

### 26.7 Open questions (the user decides before B1)
1. **Tone:** comedy in the era voice (recommended: fictional shady, no real brands, nothing instructional), or something grittier?
2. **Raid severity:** lose the venture's racks only (recommended), or a chance of a game over?
3. **Daily rhythm:** cosmetic only, or should evening peaks change income and heat?
4. **Order:** ship Layer A alone first (recommended), or A and B together?

### 26.8 More ideas that serve the same vision (all proposals; the user picks)
Grouped by what they do for "alive, growing, running a business". Each is small enough to be its own milestone; none is scheduled.

**Make it less clunky (the user's first complaint)**
- **Blueprints:** select a rack row, save it, stamp it elsewhere or in a new site. Pairs with undo.
- **Undo and redo for building** (placing, moving, cabling). The command log already makes this cheap: undo = replay the log minus the last command.
- **Multi-select and bulk actions:** drag-select racks, then power off, service or sell together; shift-click to place a line of racks.
- **Command palette** (Ctrl+K): "build chiller", "open Gigs", "go to site 2". Uses the keymap table, so it can't drift.
- **Context action bar:** the Inspector shows the three most likely actions for the selection as big buttons.
- **Autopilot rules:** "service anything over 70% wear", "restart downed servers", set once per site. Extends the era-5 automation.

**Customers who feel like people**
- **A named cast of tenants** (a hobby-site kid, a startup, a regional bank, a shady "consultant") with a personality line, a growth path and a loyalty meter. A hobby site that grows into a big account is a story you watch happen.
- **Customers grow or churn visibly:** a tenant's rack count and revenue climb while you keep them happy; neglect shows as complaint lines in the Feed.
- **Invest in a tenant** (equity for a discount) for a late payout when they go big: a long-term way to "see games grow".

**A floor with people and noise**
- **Named staff** walking the floor: a sysadmin, an electrician, a lawyer (Layer B). Their traits matter (fast, careful, cheap) and their walking is the Maintenance Crew made visible.
- **Incidents as scenes:** an outage shows the cause (a smoking PSU, a cable pulled, a flooded floor), a short "war room" banner, and a satisfying fix.
- **Sound that scales:** fan hum and relay clicks follow load, a hush at 3 am, a siren on raids. Phase 9.4 already maps events to sounds.
- **Wall screen:** a big in-room monitor that shows your live numbers, so the room itself is the dashboard.

**The company and the world**
- **Rival hosts** compete for the same customers (price wars, poaching). Extends DESIGN §24.3.
- **World events** in the era voice: a regulation crackdown, a crypto crash, a viral game, a heatwave. They hit ventures and heat in clear ways.
- **Black-market hardware:** cheap, fast, unlabeled servers that fail harder and raise Notoriety if audited. Ties the shady theme into the build dock.
- **Security:** cameras, guards, locks reduce raid and sabotage chance; rivals can try a break-in.
- **Reputation with two faces:** "Trusted" (clean) and "Notorious" (shady), each opening different customers, perks and an ending, so a run has an identity.
- **Endings and rebirth:** end screens by path (Tech Titan, Quiet Empire, Underworld Hosting); rebirth keeps a legacy perk per path.

**Showing growth**
- **Then and now:** a before and after of the floor on each era move.
- **Building exterior** per era in the Network map (basement, garage, hall, campus).
- **Shareable run card:** an image of your final floor and stats.

**Suggested order after Layer A and B:** blueprints and undo (fixes clunky first), named tenants, staff and incident scenes, world events, black-market hardware, reputation faces and endings. The user can reorder this list.
