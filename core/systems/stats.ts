// Tick step 6, stats (spec §6.6). The income window and uptime, daily reputation for perfect uptime
// (decision R1), compute-hours as experience, then breakthroughs (RT1) and achievements, then the end
// states: bankruptcy after bankruptTicks below $0, and the $1M win once per company (the win screen
// once per profile, RB3). Ported from src/sim/economy.ts (stepStats), src/sim/progression.ts
// (stepDiscoveries) and src/sim/achievements.ts (stepAchievements).
import { BALANCE, TECH_IDS } from '../../content/index';
import { derive } from '../derived/index';
import { addExp } from '../ops/exp';
import type { System } from '../pipeline';
import { ACHIEVED, ACHIEVEMENT_ORDER } from '../queries/achievements';
import { clampRep, rackCompute } from '../queries/contracts';
import { learnable, techDef, techRatio } from '../queries/progression';
import { stepScriptProgress } from './automation';
import { stepResearch } from './research';

const E = BALANCE.economy;
const DAY = BALANCE.time.ticksPerDay;

export const stats: System = {
  name: 'stats',
  step(g, ctx) {
    const w = g.world;
    const st = w.stats;

    // Net cash change this tick (purchases happen between ticks, so they're excluded).
    st.incomeHistory.push(w.cash - ctx.cashAtStart);
    if (st.incomeHistory.length > E.incomeAvgTicks) st.incomeHistory.shift();

    // Uptime: a tick counts if every active contract was served (or there were none).
    const tickOk = !ctx.hadContracts || ctx.allServed;
    st.uptimeHistory.push(tickOk);
    if (st.uptimeHistory.length > E.uptimeWindow) st.uptimeHistory.shift();

    const day = w.contracts.day;
    day.allServed = day.allServed && tickOk;
    day.hadContract = day.hadContract || ctx.hadContracts;
    if (w.tick % DAY === DAY - 1) {
      if (day.allServed && day.hadContract) {
        w.reputation = clampRep(w.reputation + BALANCE.contracts.repDailyUptime);
        ctx.events.push({ t: 'uptime.perfect', rep: BALANCE.contracts.repDailyUptime });
      }
      w.contracts.day = { allServed: true, hadContract: false };
    }

    // Experience: compute delivered this tick (eras move by the player's act, never here).
    let compute = 0;
    for (const e of derive(g).holders) compute += rackCompute(e, ctx.mods);
    addExp(w, 'computeHours', compute);

    // Research's hour (M94, TK2): before the discoveries, so the study that completes a tech counts this tick.
    stepResearch(g, ctx);

    // Every tech whose era is reached and whose experience is met is learned, or whose experience and research
    // together are (exp / need + study / hours ≥ 1, DESIGN §27.8.2). Experience and study before the era count.
    for (const id of TECH_IDS) {
      if (!learnable(w, id)) continue;
      const def = techDef(id);
      if (def.exp === 'kit') continue;
      if (w.progress.exp[def.exp] < def.need && techRatio(w, id) < 1) continue;
      w.progress.tech.push(id);
      ctx.events.push({ t: 'breakthrough', tech: id });
    }
    // Scripts learned the same way, Hands-off's daily tally and lights out (V22, DESIGN §28.3, TK3).
    stepScriptProgress(g, ctx);

    for (const id of ACHIEVEMENT_ORDER) {
      if (g.profile.achievements.includes(id) || !ACHIEVED[id](g)) continue;
      g.profile.achievements.push(id);
      ctx.events.push({ t: 'achievement', id });
    }

    w.negativeCashTicks = w.cash < 0 ? w.negativeCashTicks + 1 : 0;
    if (w.negativeCashTicks >= E.bankruptTicks) {
      w.status = 'bankrupt';
      w.speed = 0;
      ctx.events.push({ t: 'bankrupt' });
    }
    if (!w.win.reached && w.lifetimeEarnings >= E.winLifetime) {
      w.win.reached = true;
      const ticks = w.tick + 1;
      const best = g.profile.fastest1MTicks;
      g.profile.fastest1MTicks = best === null ? ticks : Math.min(best, ticks);
      const first = !g.profile.wonEver;
      if (first) {
        // The win screen: once per profile, and it pauses the game.
        g.profile.wonEver = true;
        w.speed = 0;
      } else {
        w.win.keepPlaying = true;
      }
      ctx.events.push({ t: 'won', first, day: Math.floor(ticks / DAY) + 1, record: best === null || ticks < best });
    }
  },
};
