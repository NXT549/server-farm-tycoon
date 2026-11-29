// Research's hour (V21, DESIGN §27.8.2; decision TK2: it runs inside tick step 6, stats, before the discoveries,
// so an hour of study and the breakthrough it completes land in the same tick). The board is drawn again each day
// once you can hire; learned items leave the queues; then you and each of your staff, in order, put this hour's
// research-hours into what your queue works on. A finance study is done the moment it is complete (it has no era);
// a tech waits for the discoveries below, which also need its era. Salaries are charged in costs, and the
// all-nighter's countdown runs in timers.
import { BALANCE, NAMES, QUEUE_IDS, type FinanceId, type QueueId } from '../../content/index';
import { touchMods } from '../ops/_rev';
import type { TickCtx } from '../pipeline';
import { hoursOf, isFinance, outputOf, staffCap, studied, targetOf } from '../queries/research';
import { rngInt, rngPick, rngRange } from '../rng';
import type { Game } from '../types/index';

const R = BALANCE.research;
const CENTS = 100; // unit conversion: salaries are kept to the cent

/** Draws a new board of candidates on the staff stream. Each takes the next id. */
export function drawCandidates(g: Game): void {
  const w = g.world;
  const rng = w.rng.staff;
  w.research.candidates = Array.from({ length: R.candidates }, () => {
    const name = `${rngPick(rng, NAMES.STAFF_FIRST)} ${rngPick(rng, NAMES.STAFF_LAST)}`;
    const skill = rngInt(rng, R.skillMin, R.skillMax);
    const base = R.salary[skill - 1] ?? R.salary[0];
    const salary = Math.round(base * rngRange(rng, 1 - R.salaryJitter, 1 + R.salaryJitter) * CENTS) / CENTS;
    return { id: w.nextId++, name, skill, salary };
  });
}

/** Puts `hours` into `queue`'s work. Returns the finance study it finished, if it did. */
function study(g: Game, queue: QueueId, hours: number): FinanceId | null {
  const w = g.world;
  const id = targetOf(w, queue);
  if (id === null) return null;
  w.research.study[id] += hours;
  if (isFinance(id) && w.research.study[id] >= hoursOf(id)) {
    w.research.finance.push(id);
    return id;
  }
  return null;
}

export function stepResearch(g: Game, ctx: TickCtx): void {
  const w = g.world;
  const r = w.research;
  if (staffCap(w) > 0 && w.tick >= r.refreshAt) {
    drawCandidates(g);
    r.refreshAt = w.tick + R.refreshEvery;
  }
  for (const q of QUEUE_IDS) if (r.queues[q].some((id) => studied(w, id))) r.queues[q] = r.queues[q].filter((id) => !studied(w, id));
  const done: FinanceId[] = [];
  const you = study(g, r.you, outputOf(w, R.youSkill));
  if (you) done.push(you);
  for (const s of r.staff) {
    const id = study(g, s.queue, outputOf(w, s.skill));
    if (id) done.push(id);
  }
  if (!done.length) return;
  // A finance study changes what things cost and pay: the mods follow.
  touchMods(w);
  for (const id of done) {
    for (const q of QUEUE_IDS) r.queues[q] = r.queues[q].filter((x) => x !== id);
    ctx.events.push({ t: 'research.done', study: id });
  }
}
