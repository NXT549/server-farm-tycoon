// v2.0 Company tab (DESIGN §25.9): three views. Progress: the era, the next turning point and the
// tech you're learning. Improve: Improvements (the v0.2 upgrades), the bank and selling. Stats:
// charts, the studio's numbers, defence, the event log and achievements. Replaces the v0.1
// Progress, Upgrades and Stats tabs (decision RT4).
import { setAutopilot, setCourse, setCourseError, answerCall, buyUpgrade, buyUpgradeError, loanAmount, loanOwed, nextPointAt, repayLoan, salePoints, sellCompanyError, takeLoan, takeLoanError } from '../actions';
import { BALANCE } from '../balance';
import { ERA_COPY, TECH_LABEL, TECH_LESSON, UPGRADE_LABEL } from '../entities';
import { formatClock, formatMoney, formatNumber } from '../format';
import type { CompanyView, Game } from '../game';
import { ACHIEVEMENTS } from '../sim/achievements';
import { ddosFactor, ddosLeak, filteredStrength, firewallCount, publicCompute } from '../sim/ddos';
import { batteryCount, tariffOn } from '../sim/energy';
import { hottestTile } from '../sim/heat';
import { MAX_TIER, effectiveTier, mods, modsWith, tierDef, upgradePrice, type Mods } from '../sim/modifiers';
import { pue } from '../sim/power';
import { callDef } from '../sim/story';
import { moveError } from './hud';
import { eraLabel, moveCost, nextBreakthroughs, nextTier, techHint, techProgress, techReady, tierGoals, tierUpText, upgradeTech } from '../sim/progression';
import { AUTOPILOT_IDS, COURSE_IDS, UPGRADE_IDS, type AutopilotId, type Course, type GameState, type Tier, type UpgradeId } from '../state';
import { autopilotOn, automationFee } from '../sim/automation';
import { esc } from './ui';

export function attachCompany(game: Game): void {
  game.acts['company-view'] = (data) => {
    game.ui.companyView = (data.view ?? 'progress') as CompanyView;
  };
  game.acts['buy-upgrade'] = (data) => game.dispatch(buyUpgrade(game.state, data.id as UpgradeId));
  game.acts['take-loan'] = () => game.dispatch(takeLoan(game.state));
  game.acts['repay-loan'] = () => game.dispatch(repayLoan(game.state));
  game.acts.autopilot = (data) => game.dispatch(setAutopilot(game.state, data.id as AutopilotId, data.on === '1'));
  game.acts.course = (data) => {
    if (game.dispatch(setCourse(game.state, data.course as Course))) game.audio.play('stamp');
  };
  game.acts['answer-call'] = (data) => {
    if (game.dispatch(answerCall(game.state, data.choice === '1' ? 1 : 0))) game.audio.play('stamp');
  };
}

/** Something in the Company tab wants the player: the move is ready, or a Call is waiting. */
export function companyNeedsYou(s: GameState): boolean {
  return s.story.call !== null || (nextTier(s) !== null && moveError(s) === null);
}

export function renderCompany(game: Game): string {
  const v = game.ui.companyView;
  const tab = (id: CompanyView, label: string) => `<button class="small ${v === id ? 'active' : ''}" data-act="company-view" data-view="${id}">${label}</button>`;
  const nav = `<div class="subnav seg" style="display:flex">${tab('progress', 'Progress')}${tab('improve', 'Improve')}${tab('stats', 'Stats')}</div>`;
  const body = v === 'improve' ? renderImprove(game) : v === 'stats' ? renderStats(game) : renderProgress(game);
  return nav + body;
}

// ---- Progress ----

function renderProgress(game: Game): string {
  const s = game.state;
  const tier = effectiveTier(s);
  const def = tierDef(tier);
  const copy = ERA_COPY[tier - 1];
  const era = `<div class="card hero"><div class="row"><span class="title">${def.icon} ${esc(eraLabel(tier))}</span><span class="muted mono">${tier} / ${MAX_TIER}</span></div>
    ${copy ? `<div class="voice" style="margin:4px 0 6px">${esc(copy.line)}</div>
    <div class="kv"><div class="k">Where</div><div>${esc(copy.place)}</div><div class="k">The problem</div><div>${esc(copy.problem)}</div><div class="k">New verb</div><div>${esc(copy.verb)}</div></div>` : ''}
    ${s.flags.unlockAll ? '<div class="warn-text">Debug: everything unlocked</div>' : ''}</div>`;

  const next = nextTier(s);
  let move = '';
  if (next) {
    const goals = tierGoals(s, next)
      .map((g) => {
        const pct = g.need > 0 ? Math.min(100, (100 * g.have) / g.need) : 100;
        return `<div class="goal"><div class="row"><span><span class="check ${g.met ? 'done' : ''}">${g.met ? '✓' : ''}</span>${esc(g.label)}</span><span class="mono ${g.met ? 'pos' : 'muted'}">${formatNumber(Math.min(g.have, g.need))} / ${formatNumber(g.need)}</span></div>
          ${g.met ? '' : `<div class="bar accent"><div style="width:${pct}%"></div></div>`}</div>`;
      })
      .join('');
    const err = moveError(s);
    const brings = tierUpText(next).replace(/^[^:]+: /, '');
    move = `<div class="card"><div class="title">Next: ${tierDef(next).icon} ${esc(eraLabel(next))}</div>
      <div class="lead">${esc(ERA_COPY[next - 1]?.place ?? '')}. Brings ${esc(brings)}.</div>${goals}
      <div class="actions"><button class="primary ${err ? 'disabled' : ''}" data-act="advance-era" title="${esc(err ?? 'Everything you built comes with you')}">${esc(tierDef(next).act)} · ${formatMoney(moveCost(next))}</button></div></div>`;
  }

  const ideas = nextBreakthroughs(s, 3)
    .map((id) => {
      const p = techProgress(s, id);
      const pct = p.need > 0 ? Math.min(100, (100 * p.have) / p.need) : 0;
      const later = BALANCE.tech[id].era > tier ? ` <span class="chip">from ${esc(tierDef(BALANCE.tech[id].era as Tier).name)}</span>` : '';
      return `<div class="goal"><div class="row"><span>💡 ${esc(TECH_LABEL[id])}${later}</span><span class="mono muted">${Math.floor(pct)}%</span></div>
        <div class="lead" style="margin:1px 0 0">${esc(techHint(id))}</div><div class="bar accent"><div style="width:${pct}%"></div></div></div>`;
    })
    .join('');
  const learned = [...s.tech].reverse().map((id) => `<span class="chip" title="${esc(TECH_LESSON[id])}">${esc(TECH_LABEL[id])}</span>`).join(' ');
  const tech = `<div class="card"><div class="title">Tech</div>
    <div class="lead">Nothing is bought off a list: you learn new kit by living through its problem.</div>
    ${ideas || '<div class="muted">Nothing left to learn right now.</div>'}
    <h4>Learned</h4><div class="chips">${learned}</div></div>`;
  return renderCall(game) + renderCourse(game) + era + move + renderAutopilots(game) + tech;
}

const AUTOPILOT_BLURB: Record<AutopilotId, string> = {
  autoOps: 'Repairs failed servers, services worn racks and worn sites.',
  autoScale: 'Points every site at the game most short of servers.',
  autoStudio: 'Ships expansions and updates for fading games, on a free cluster.',
  autoLiveOps: 'Runs live events on healthy games, and teases launches.',
};

/** v2.0 autopilots (DESIGN §25.6): learned by doing; switched on here (always on in Autonomy). */
function renderAutopilots(game: Game): string {
  const s = game.state;
  const tier = effectiveTier(s);
  if (tier < BALANCE.tech.autoOps.era - 1) return '';
  const locked = tier >= BALANCE.automation.alwaysOnEra;
  const rows = AUTOPILOT_IDS.map((id) => {
    const learned = s.tech.includes(id) || s.flags.unlockAll;
    const on = autopilotOn(s, id);
    const p = techProgress(s, id);
    const pct = p.need > 0 ? Math.min(100, Math.floor((100 * p.have) / p.need)) : 0;
    const action = !learned
      ? `<span class="mono muted">${pct}%</span>`
      : locked
        ? '<span class="chip era">always on</span>'
        : `<button class="small ${on ? 'active' : ''}" data-act="autopilot" data-id="${id}" data-on="${on ? '0' : '1'}">${on ? 'On' : 'Off'}</button>`;
    return `<div class="slot ${learned ? '' : 'dim'}"><span class="grow"><b>${esc(TECH_LABEL[id])}</b><br><span class="muted" style="font-size:12px">${esc(learned ? AUTOPILOT_BLURB[id] : techHint(id))}</span></span>${action}</div>`;
  }).join('');
  return `<div class="card"><div class="row"><span class="title">Autopilots</span><span class="mono muted" title="What running autopilots cost">${formatMoney(automationFee(s))}/h</span></div>
    <div class="lead">Jobs you have done by hand so often that the company can do them. Each costs ${formatMoney(BALANCE.automation.feePerTick)}/h while it runs.</div>${rows}</div>`;
}

const COURSE_TEXT: Record<Course, { name: string; icon: string; line: string; effect: string }> = {
  grow: { name: 'Grow', icon: '📈', line: 'Bigger, everywhere.', effect: `Audiences ×${BALANCE.course.grow.audience}, power ×${BALANCE.course.grow.electricity}; sites add modules by themselves` },
  craft: { name: 'Craft', icon: '🎨', line: 'Fewer, better games.', effect: `Quality +${BALANCE.course.craft.quality} at release, development ×${BALANCE.course.craft.dev}` },
  community: { name: 'Community', icon: '❤', line: 'The players first.', effect: `Fans grow ×${BALANCE.course.community.fans}, ratings recover ×${BALANCE.course.community.recover}, spending ×${BALANCE.course.community.pay}` },
  harvest: { name: 'Harvest', icon: '💰', line: 'Take the money.', effect: `Spending ×${BALANCE.course.harvest.pay}, games fade ×${BALANCE.course.harvest.fade}, fans drift away ×${BALANCE.course.harvest.fanDecay}` },
};

/** v2.0 the Course (DESIGN §25.6): in Autonomy, the one thing the company needs you for. */
function renderCourse(game: Game): string {
  const s = game.state;
  if (!techReady(s, 'directives')) return '';
  const options = COURSE_IDS.map((c) => {
    const t = COURSE_TEXT[c];
    const err = setCourseError(s, c);
    const current = s.company.course === c;
    return `<button class="course ${current ? 'active' : ''} ${err && !current ? 'disabled' : ''}" data-act="course" data-course="${c}" title="${esc(current ? 'The course now' : (err ?? t.effect))}">
      <b>${t.icon} ${t.name}</b><span class="voice">${esc(t.line)}</span><small>${esc(t.effect)}</small></button>`;
  }).join('');
  return `<div class="card hero"><div class="title">What is the company for?</div>
    <div class="lead">${s.company.course === null ? 'It runs itself. Pick what it should care about. You can change your mind every couple of days.' : 'The company does the work. You decide what it optimises for.'}</div>
    <div class="course-grid">${options}</div></div>`;
}

/** v2.0 the pending Founder's Call (DESIGN §25.7): two answers, each saying plainly what it does. */
function renderCall(game: Game): string {
  const s = game.state;
  const pending = s.story.call;
  const def = pending ? callDef(pending.id) : undefined;
  if (!pending || !def) return '';
  const hours = Math.max(0, pending.until - s.tick);
  const option = (i: 0 | 1) => {
    const o = def.options[i];
    return `<div class="call-option"><button class="${i === 0 ? 'primary' : ''} block" data-act="answer-call" data-choice="${i}">${esc(o.label)}</button><div class="lead" style="margin:3px 2px 0">${esc(o.summary(s))}</div></div>`;
  };
  return `<div class="card hero call"><div class="row"><span class="title">📜 ${esc(def.title)}</span><span class="muted mono" title="If you don't answer, ${esc(def.options[def.fallback].label.toLowerCase())}">${hours}h</span></div>
    <div class="voice" style="margin:4px 0 8px">${esc(def.text(s))}</div>
    <div class="call-options">${option(0)}${option(1)}</div></div>`;
}

// ---- Improve ----

/** "+12%", "−6%", "±0%" for a multiplier. */
function pct(mult: number): string {
  const p = Math.round((mult - 1) * 1000) / 10;
  return p === 0 ? '±0%' : `${p > 0 ? '+' : '−'}${Math.abs(p)}%`;
}

const UPGRADE_EFFECT_LABEL: Record<UpgradeId, string> = {
  psu: 'Server watts',
  aisles: 'Cooling',
  overclock: 'Compute / heat',
  energy: 'Electricity price',
  bulk: 'Build prices',
  oncall: 'Repair cost / time',
  sales: 'Client pay',
  accounts: 'Happiness lost per unserved hour',
  filtering: 'DDoS attack strength',
  solar: 'Solar at noon',
};

function upgradeEffect(id: UpgradeId, m: Mods): string {
  switch (id) {
    case 'psu':
      return pct(m.wattsMult);
    case 'aisles':
      return pct(m.coolingMult);
    case 'overclock':
      return `${pct(m.computeMult)} / ${pct(m.heatMult)}`;
    case 'energy':
      return pct(m.electricityMult);
    case 'bulk':
      return pct(m.priceMult);
    case 'oncall':
      return `${pct(m.repairCostMult)} / ${m.repairTicks}h`;
    case 'sales':
      return pct(m.payMult);
    case 'accounts':
      return String(m.satUnserved);
    case 'filtering':
      return pct(m.ddosMult);
    case 'solar':
      return `${formatNumber(m.solarPeakW)}W`;
  }
}

/** The bank, named for the era (DESIGN §25.8): Mum and Dad, then the bank, then investors. */
export function lenderName(s: GameState): string {
  const t = effectiveTier(s);
  return t <= 2 ? 'Mum and Dad' : t <= 4 ? 'The bank' : 'Investors';
}

function renderBank(s: GameState): string {
  const loan = s.bank.loan;
  const who = lenderName(s);
  if (loan) {
    const paid = 1 - loan.owed / loanOwed(loan.amount);
    const poor = s.cash < loan.owed;
    return `<div class="card"><div class="row"><span class="title">🏦 ${who}</span><span class="mono">${formatMoney(loan.owed)} to go</span></div>
      <div class="bar"><div style="width:${Math.round(paid * 100)}%"></div></div>
      <div class="lead">${Math.round(BALANCE.bank.repayShare * 100)}% of everything you earn goes back until it's paid.</div>
      <div class="actions"><button class="small ${poor ? 'disabled' : ''}" data-act="repay-loan" title="${esc(poor ? `Not enough cash (${formatMoney(loan.owed)} needed)` : 'Pay off the rest now')}">Repay ${formatMoney(loan.owed)} now</button></div></div>`;
  }
  const amount = loanAmount(s);
  const owed = loanOwed(amount);
  const err = takeLoanError(s);
  const ladder = BALANCE.bank.loans.map((l) => `${effectiveTier(s) >= l.tier ? '' : '🔒 '}${formatMoney(l.amount)} from ${tierDef(l.tier as Tier).name}`).join(' · ');
  return `<div class="card"><div class="title">🏦 ${who}</div>
    <div class="lead">Borrow to grow faster. You pay back ${Math.round(BALANCE.bank.fee * 100)}% more, out of ${Math.round(BALANCE.bank.repayShare * 100)}% of what you earn.</div>
    <div class="actions"><button class="small ${err ? 'disabled' : ''}" data-act="take-loan" title="${esc(err ?? `You'll owe ${formatMoney(owed)}`)}">Borrow ${formatMoney(amount)} · repay ${formatMoney(owed)}</button></div>
    <div class="lead">${ladder}</div></div>`;
}

/** From the era before selling opens: the sale panel with a live ◆ preview (DESIGN §13.5). */
function renderSellPanel(s: GameState): string {
  const min = BALANCE.rebirth.minTier;
  if (s.tier < min - 1) return '';
  const points = salePoints(s);
  const err = sellCompanyError(s);
  return `<div class="card"><div class="row"><span class="title">Step away</span><span class="mono meta-text">◆ ${points}</span></div>
    <div class="lead">Sell the company for Founder Points, spend them on skills, and start again somewhere new. Next ◆ at ${formatMoney(nextPointAt(s.lifetimeEarnings))} lifetime.</div>
    <div class="actions"><button class="small ${err ? 'disabled' : ''}" data-act="open-rebirth" title="${esc(err ?? 'Review what you keep and lose')}">${err ? `🔒 ${tierDef(min as Tier).name}` : 'Sell the company…'}</button></div></div>`;
}

function renderImprove(game: Game): string {
  const s = game.state;
  const tier = effectiveTier(s);
  const now = mods(s);
  const rows = UPGRADE_IDS.filter((id) => BALANCE.upgrades[id].tier <= tier + 1)
    .map((id) => {
      const def = BALANCE.upgrades[id];
      const level = s.upgrades[id];
      const locked = tier < def.tier;
      const maxed = level >= def.max;
      const pips = Array.from({ length: def.max }, (_, i) => (i < level ? '●' : '○')).join('');
      let effect = `${UPGRADE_EFFECT_LABEL[id]}: ${upgradeEffect(id, now)}`;
      if (!maxed) effect += ` → ${upgradeEffect(id, modsWith(s, { ...s.upgrades, [id]: level + 1 }))}`;
      const tech = upgradeTech(id);
      let action: string;
      if (locked) action = `<span class="chip">${esc(tierDef(def.tier as Tier).name)}</span>`;
      else if (maxed) action = '<span class="pos">Max</span>';
      else {
        const err = buyUpgradeError(s, id);
        action = `<button class="small ${err ? 'disabled' : ''}" data-act="buy-upgrade" data-id="${id}" title="${esc(err ?? `Level ${level + 1}`)}">${formatMoney(upgradePrice(s, id))}</button>`;
      }
      const sub = locked ? `Opens in ${eraLabel(def.tier as Tier)}` : tech && !s.tech.includes(tech) && !s.flags.unlockAll ? `Needs ${TECH_LABEL[tech]}: ${techHint(tech)}` : effect;
      return `<div class="slot ${locked ? 'dim' : ''}"><span class="grow">${UPGRADE_LABEL[id]} <span class="mono accent-text">${pips}</span><br>
        <span class="muted" style="font-size:12px">${esc(sub)}</span></span>${action}</div>`;
    })
    .join('');
  return `<div class="card"><div class="title">Improvements</div>
    <div class="lead">Make what you already own better, level by level. They last for this company.</div>${rows}</div>
    ${renderBank(s)}${renderSellPanel(s)}`;
}

// ---- Stats: history charts (DESIGN §16.2) and the rest ----

const CHART_W = 100;
const CHART_H = 34;

/** SVG points for `values` scaled to [0, max], oldest on the left, newest at the right edge. */
function chartPoints(values: readonly number[], max: number, len: number): string {
  const n = Math.max(2, len);
  const off = n - values.length;
  return values.map((v, i) => `${(((off + i) / (n - 1)) * CHART_W).toFixed(1)},${(CHART_H - 1 - (Math.min(v, max) / max) * (CHART_H - 2)).toFixed(1)}`).join(' ');
}

/** A closed area under `top`, down to `base` (stacked) or to the axis. */
function areaPath(top: readonly number[], base: readonly number[] | null, max: number, len: number): string {
  if (top.length < 2) return '';
  const upper = chartPoints(top, max, len).split(' ');
  let lower: string[];
  if (base) {
    lower = chartPoints(base, max, len).split(' ').reverse();
  } else {
    const x = (p: string | undefined) => (p ?? '0,0').split(',')[0];
    lower = [`${x(upper[upper.length - 1])},${CHART_H}`, `${x(upper[0])},${CHART_H}`];
  }
  return `M${[...upper, ...lower].join(' L')} Z`;
}

function guide(value: number, max: number, cls: string): string {
  const y = (CHART_H - 1 - (Math.min(value, max) / max) * (CHART_H - 2)).toFixed(1);
  return `<line class="${cls}" x1="0" x2="${CHART_W}" y1="${y}" y2="${y}" />`;
}

function chart(body: string): string {
  return `<svg class="chart" viewBox="0 0 ${CHART_W} ${CHART_H}" preserveAspectRatio="none">${body}</svg>`;
}

/** Income, power and heat over the last 72 ticks, plus PUE. */
function renderHistory(game: Game): string {
  const h = game.ui.history;
  const s = game.state;
  const len = BALANCE.ui.historyTicks;
  if (h.draw.length < 2) return `<div class="card"><div class="title">History</div><div class="muted">Charts fill in as the clock runs.</div></div>`;
  const total = h.contracts.map((c, i) => c + (h.jobs[i] ?? 0));
  const incMax = Math.max(1, ...total) * 1.1;
  const incNow = total[total.length - 1] ?? 0;
  const pwrMax = Math.max(1, ...h.capacity, ...h.draw) * 1.05;
  const H = BALANCE.heat;
  const tMax = Math.max(H.crit + 5, ...h.hottest);
  const hotNow = h.hottest[h.hottest.length - 1] ?? H.ambient;
  const p = pue(s);
  const pueText = p === null ? 'n/a' : p.toFixed(2);
  const pueCls = p === null ? '' : p <= 1.3 ? 'pos' : p <= 1.6 ? 'warn-text' : 'neg';
  return `<div class="card"><div class="title">The last ${len / BALANCE.time.ticksPerDay} days</div>
    <div class="row"><span>Income <span class="legend contracts">gigs</span> <span class="legend jobs">games</span></span><span class="mono">${formatMoney(incNow, 0)}/h</span></div>
    ${chart(`<path class="area-contracts" d="${areaPath(h.contracts, null, incMax, len)}" /><path class="area-jobs" d="${areaPath(total, h.contracts, incMax, len)}" />`)}
    <div class="row" title="Solid: power draw. Dashed: capacity."><span>Power</span><span class="mono">${formatNumber(s.power.draw)} / ${formatNumber(s.power.capacity)}W</span></div>
    ${chart(`<polyline class="line-cap" points="${chartPoints(h.capacity, pwrMax, len)}" /><polyline class="line-draw" points="${chartPoints(h.draw, pwrMax, len)}" />`)}
    <div class="row"><span>Hottest tile</span><span class="mono ${hotNow > H.crit ? 'neg' : hotNow > H.warn ? 'warn-text' : ''}">${hotNow.toFixed(1)}°C</span></div>
    ${chart(`${guide(H.warn, tMax, 'guide-warn')}${guide(H.crit, tMax, 'guide-crit')}<polyline class="line-heat" points="${chartPoints(h.hottest, tMax, len)}" />`)}
    ${renderEnergyChart(game, len)}
    <div class="row" title="Power Usage Effectiveness: total draw ÷ server draw. 1.00 means every watt reaches a server."><span>PUE</span><span class="mono ${pueCls}">${pueText}</span></div></div>`;
}

/** v0.8 Energy chart (DESIGN §22.5): draw, what the grid supplied, and Rooftop Solar. */
function renderEnergyChart(game: Game, len: number): string {
  const s = game.state;
  const h = game.ui.history;
  if (!tariffOn(s) && batteryCount(s) === 0 && mods(s).solarPeakW === 0) return '';
  const max = Math.max(1, ...h.draw, ...h.grid, ...h.solar) * 1.05;
  return `<div class="row" title="How your power was paid for: draw, grid (what you bought) and solar."><span>Energy <span class="legend draw">draw</span> <span class="legend grid">grid</span> <span class="legend solar">solar</span></span><span class="mono">saved ${formatMoney(s.energy.saved)}</span></div>
    ${chart(`<path class="area-solar" d="${areaPath(h.solar, null, max, len)}" /><polyline class="line-draw" points="${chartPoints(h.draw, max, len)}" /><polyline class="line-grid" points="${chartPoints(h.grid, max, len)}" />`)}`;
}

/** Defence card (DESIGN §15.4): from the era attacks start in. */
function renderDefence(s: GameState): string {
  const D = BALANCE.ddos;
  if (effectiveTier(s) < D.fromTier && !s.ddos.incoming && !s.ddos.active) return '';
  const m = mods(s);
  const fw = firewallCount(s) * D.firewallAbsorb;
  const pub = publicCompute(s, m);
  const typical = `${formatNumber(Math.round(filteredStrength(pub * D.fracMin, m)))}–${formatNumber(Math.round(filteredStrength(pub * D.fracMax, m)))}`;
  const act = s.ddos.active;
  const status = act ? `<div class="${ddosLeak(s, m) > 0 ? 'neg' : 'pos'}">Under attack: ${act.ticksLeft}h more${ddosLeak(s, m) > 0 ? `, public compute −${Math.round((1 - ddosFactor(s, m)) * 100)}%` : ', fully absorbed'}</div>` : '';
  return `<div class="card"><div class="row"><span class="title">DDoS defence</span><span class="mono">${formatNumber(fw)}</span></div>
    <div class="kv"><div class="k">Firewalls</div><div>${firewallCount(s)} × ${D.firewallAbsorb}</div>
    <div class="k">Filtering</div><div>${Math.round(m.ddosMult * 100)}% attack strength</div>
    <div class="k">Typical attack</div><div>${typical}</div>
    <div class="k">Record</div><div>${s.ddos.repelled} repelled of ${s.ddos.attacks}</div></div>${status}</div>`;
}

/** Profile achievements (DESIGN §16.3), kept across companies. */
function renderAchievements(s: GameState): string {
  const got = new Set(s.meta.achievements);
  const items = ACHIEVEMENTS.map((a) => {
    const done = got.has(a.id);
    return `<div class="ach ${done ? 'done' : ''}" title="${esc(a.goal)}"><span>${done ? '🏆' : '·'}</span><span class="grow"><b>${esc(a.name)}</b><br><span class="muted">${esc(a.goal)}</span></span></div>`;
  }).join('');
  return `<details class="card achievements-card"><summary><span class="title" style="color:var(--text)">Achievements</span> <span class="mono muted">${got.size} / ${ACHIEVEMENTS.length}</span></summary>
    <div class="lead">Kept across every company you found.</div><div class="ach-list">${items}</div></details>`;
}

function renderStats(game: Game): string {
  const s = game.state;
  const uptime = s.uptimeHistory.length ? (100 * s.uptimeHistory.filter(Boolean).length) / s.uptimeHistory.length : 100;
  const h = hottestTile(s);
  const log = [...s.events.log]
    .reverse()
    .slice(0, 8)
    .map((e) => `<div class="slot"><span class="mono muted">${formatClock(e.tick).replace('Day ', 'D')}</span><span class="grow">${esc(e.text)}</span></div>`)
    .join('');
  const head = `<div class="card"><div class="stat-grid">
      <div class="stat-tile" title="Reputation 0–100: bigger offers, and an era goal"><small>Rep</small><b>${Math.round(s.reputation)}</b></div>
      <div class="stat-tile" title="Fans raise every game's audience and launch"><small>Fans</small><b>${formatNumber(s.studio.fans)}</b></div>
      <div class="stat-tile" title="Share of the last day with every gig served"><small>Uptime</small><b>${Math.round(uptime)}%</b></div>
      <div class="stat-tile" title="Founder Points, spent between companies"><small>◆ Points</small><b class="meta-text">${s.meta.founderPoints}</b></div></div>
    <div class="kv" style="margin-top:8px"><div class="k">Lifetime earnings</div><div>${formatMoney(s.lifetimeEarnings)}</div>
      <div class="k">Games / gigs</div><div>${formatMoney(s.income.games, 2)}/h · ${formatMoney(s.income.contracts, 2)}/h</div>
      <div class="k">Hottest tile</div><div>${h.t.toFixed(1)}°C at (${h.x}, ${h.y})</div>
      <div class="k">Company</div><div>#${s.meta.runs}</div></div></div>`;
  return `${head}${renderHistory(game)}${renderDefence(s)}
    <div class="card"><div class="title">Event log</div>${log || '<div class="muted">Quiet so far.</div>'}</div>
    ${renderAchievements(s)}`;
}
