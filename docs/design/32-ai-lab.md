<!-- Part of DESIGN.md. Status: PLANNED (decision AI1, approved: user in chat 2026-12-14: "i wana be able to like train llms and publish them ingame". Their answers: the lab opens in the Data Hall; any server's spare compute trains, and GPU racks train faster; a published model's users pay and need serving; and all four extras: a leaderboard of rival labs, a name for each model, an open or closed release, and a bonus that survives a sale). Milestones M127–M128. Its numbers are drafts until M131 tunes them. -->

## 32. The AI lab: train and publish your own LLMs

From the Data Hall on, the company can train its own large language models on its spare compute, name them and publish them, open or closed.
- **A closed model** gets users who pay every hour, and serving them takes compute, like a client.
- **An open model** pays nothing itself, but brings reputation and bigger client offers.
- **Rival labs** release models too, and a leaderboard ranks them all. A model fades as better ones pass it, so you train the next, bigger one.
- **Your best model ever** gives a small bonus that survives selling the company.

It fits the incremental (§31):
- every run reaches the lab;
- each model size needs about ten times the compute of the last, and the era sets how big you can go;
- the lab's income is a second engine beside the spot market, and the choice between them is the point: spare compute either sells now or trains a model that pays later.

### 32.1 The lab opens (M127)

- **When:** in the Data Hall (era 3), with a moment and a line in the era's briefing (words in M130).
- **Where:** a new program, **AI Lab** (id `lab`), joins the nav rail after Research. On a phone it sits under More. Its icon is a new vector icon, `chip`.
- **GPU racks come with it.** The GPU part (`parts.accel.gpu`) moves from the Network (tier 4) to the Data Hall (tier 3). AI training clients still arrive from the Network, as now (§28.2.4).
- **Not a new server.** The owner's answer named "a new GPU server". The game already has GPU racks: a rack's build with the GPU part, dense, hot and hungry for power. The lab uses those, so there is no new server kind to draw or balance.

### 32.2 Training runs (M127)

**One run at a time, on one place.** The place is an HQ cluster or a remote site. The player picks the size and the place. The place with the most spare compute is offered first, with GPU clusters ahead of the rest.

**What a run uses.** Each hour the run takes its place's spare compute: whatever the place's clients and closed models left, after any DDoS leak. That compute doesn't sell on the spot market while the run lasts.

**GPUs train faster.** In a cluster with GPU racks the spare counts for more:

    progress += spare × (1 + gpuShare × (lab.gpuTrain − 1)) × mods.trainMult

- `gpuShare` is the GPU racks' share of the cluster's raw compute.
- `lab.gpuTrain` is 4 (draft).
- Sites have no GPU racks.

**Sizes.** Each step needs about ten times the compute of the last and scores higher. The era sets the biggest size you can start:

| Step | Size | From | Compute-hours (draft) | Score (draft) |
|---|---|---|---|---|
| 1 | 1B | Data Hall | 20,000 | 1,000 |
| 2 | 8B | Data Hall | 200,000 | 1,150 |
| 3 | 70B | Network | 2,000,000 | 1,300 |
| 4 | 400B | Global | 20,000,000 | 1,450 |
| 5 | 2T | Autonomy | 200,000,000 | 1,600 |
| 6+ | ×5 parameters a step | the endless endgame (after lights out, §31.11) | ×10 a step | +150 a step |

**Moving and stopping.**
- A run can move to another place and keep its progress (`lab.move`).
- Stopping it (`lab.stop`) throws the progress away, after a confirm.

**When it finishes,** the run becomes a trained model waiting to be published:
- Its score is the size's score, plus a seeded roll of ±30 from the world's rng.
- If M124's research adds a lab study, its bonus multiplies the score.
- A model waits for as long as you like.
- A toast, a sound and a Log line say it is ready.

### 32.3 Publishing (M127)

**A name.** You type it: 1 to 24 characters, from letters, digits, spaces, `-` and `.`, trimmed.
- A name is suggested from a list of made-up words and the size, for example "Juniper-8B".
- No real model's or lab's name is used, in the suggestions or in the rival labs.

**Open or closed.**

| Release | Needs compute | Pays | Also |
|---|---|---|---|
| **Closed** | Yes: you serve its users (§32.4) | Its users pay every hour | |
| **Open** | No: others run it | Nothing itself | Reputation on release (`lab.openRep`: +2, +3, +4, +5, +6 by size, draft). While it ranks in the top 5, new client offers are `lab.openOffers` bigger (×1.15, draft) |

**The command.** Publishing is one command, `lab.publish`, carrying the trained model's id, the name and the release. The model joins the leaderboard at once.

### 32.4 Users, serving and pay (M128)

**Users.** A closed model's users move toward a target each hour, closing a share of the gap (`lab.userEase`, 0.08):

    target = market(era) × shareOf(rank)

- `market` follows the era pay ladder (§31.5).
- `shareOf` is 40%, 22%, 14%, 9% and 6% for ranks 1 to 5, and 3% below (draft).

**Serving.** A closed model is hosted on a place, like a client.
- You move it with **Move…**, and the Scheduler script places it the way it places clients.
- It needs `users × lab.computePerUser[size]` compute.
- It is served after the clients (they pay a premium and have contracts) and before the training run and the spot sale.
- When it is under-served it loses users: `users −= users × (1 − served) × lab.churn` (0.1, draft).

**Pay.** A closed model pays `users × lab.payPerUser × the era's pay × mods.payMult` an hour.
- The room's floaters show it with the clients' pay.
- Reports gets a **Models** line beside Clients, Your friend's MMO and Spot.

**Retiring.**
- `lab.retire` takes a model off the board and frees its compute.
- A closed model that has had no users for a day retires by itself.
- You keep at most 8 published models.

### 32.5 Rival labs and the leaderboard (M128)

**Five made-up labs,** each with a name and a colour (`app/text/lab.ts`), release models on a seeded schedule.
- Between them they release one every `lab.rivalEvery` days (3 to 6, draft).
- Each is up to one size above the biggest your era allows, so a rival can lead you.
- Each scores the size's score ± 60.

**The leaderboard** ranks every published model by score and shows the top 10, with yours highlighted.
- Each row shows the lab, the model, its size, its score, whether it is open or closed, and the day it came out.
- Rival models drop off after `lab.rivalLife` days (40, draft).

**Fading.** As better models pass yours:
- its rank drops;
- its target falls;
- its users drift away.

That is the cue to train the next one. Moments mark your first model, your first #1, and the day a rival passes your best (words in M130).

### 32.6 The best model survives a sale (M128)

- `profile.lab.best` keeps your best published model ever: its name, size and score. It survives selling the company and going public.
- It pays `lab.bestBonus` (+5% income, draft) for each size step it reached, through `mods`.
- The sale screen and Company show it, for example "Juniper-70B: +15% income in every company".

### 32.7 The program

**AI Lab** has three tabs.

| Tab | Shows | Buttons |
|---|---|---|
| **Train** | The run: its size, place, progress, compute an hour, GPU share and time left. The sizes your era allows, each with its compute and its time at the place's spare compute now. Trained models waiting | Move… and Stop for the run; **Publish…** for a waiting model |
| **Models** | Your published models: name, size, score, rank, open or closed, users, pay an hour, the share served, and the place | Move… and Retire |
| **Leaderboard** | The top 10 | |

- **Publish…** opens a dialog: the name with its suggestion, Open or Closed with what each gives, and Publish.
- **On a phone** each tab is a page, and the dialog is a sheet.
- **The context rail** shows a run's progress under the goal card while it lasts. An alert says when a trained model is waiting or a closed model is under-served.

### 32.8 Rules, ticks and saves

**Ticks.** TK4 is extended, and the tick order is unchanged:
- In the compute step: the clients first, then closed models' users, then the training run on what its place has left, then the spot sale (M122) on what is left after that.
- Rival releases happen in the events step, from the world's rng.
- The best model's bonus works through `mods`.
- Time away runs the lab like any other tick.

**State** (schema bumps, each with a migration, a fixture and a test):

| Schema | Milestone | Change |
|---|---|---|
| 24 | M127 | `world.lab`: the run (size, host, progress), the trained models waiting, and the published models (id, name, size, score, open, host, users, publishedAt) |
| 25 | M128 | `world.lab.rivals` and `nextRivalAt`; `profile.lab.best` |

Going public (§31.11, now M129) becomes schema 26.

**Commands:**
- `lab.train` (size, host)
- `lab.move` (host)
- `lab.stop`
- `lab.publish` (the trained model, the name, open or closed)
- `lab.host` (a model, a host)
- `lab.retire` (a model)

Each one checks, then applies, and a refusal explains itself.

**Events:** `labRunDone`, `labPublished`, `rivalReleased`, `labPassed` (a rival passed your best) and `labRetired`.

**Where things go:**
- numbers in `content/balance/lab.ts`;
- rules in `core/systems/lab.ts`, `core/queries/lab.ts` and `core/commands/lab.ts`;
- words in `app/text/lab.ts`;
- the program in `app/vm/lab.ts` and `app/ui/programs/Lab.tsx`.

### 32.9 The bot and balance

**The bot:**
- trains the biggest size it can finish within about 15 minutes at 1× on its best place, GPU clusters first;
- publishes closed, with a seeded name;
- retires models that have no users left;
- releases open when its reputation lags.

**Targets** (B22 extended):

| Target | Value |
|---|---|
| A 1B model | Trains in 2 to 4 min at 1× on a Data Hall cluster, and in under a minute on a GPU cluster |
| The lab's share | 15% to 35% of income at the Network's move |
| A #1 model | Holds the top spot for 5 to 15 game days before a rival passes it |

### 32.10 Milestones

| # | Milestone |
|---|---|
| M127 | The lab: GPU racks from the Data Hall, training runs on a place's spare compute, sizes by era, trained models, publishing with a name, open or closed (schema 24) |
| M128 | The market: closed models' users served like clients and paying, rival labs and the leaderboard, fading and retiring, the best model's bonus across sales (schema 25) |

Part B's later milestones move up two: going public is M129, the words M130, and the bot's balance and the stop for the playtest M131.
