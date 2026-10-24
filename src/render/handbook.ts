// The Handbook screen (DESIGN §21, HB1): chapter list on the left, the chapter on the right, small
// CSS-animated figures. Content is the pure src/handbook.ts; this file only turns it into HTML.
import type { Game } from '../game';
import { chapterById, HANDBOOK, HANDBOOK_GROUPS, type Chapter, type ChapterId, type FigureId, type HandbookBlock } from '../handbook';
import { bandMult, daylight, type TariffBand } from '../sim/energy';
import { effectiveTier } from '../sim/modifiers';
import { BALANCE } from '../balance';
import { esc } from './ui';

/** Escapes, then turns **bold** into <b> and `key` into <kbd>. */
export function inline(text: string): string {
  return esc(text)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/`([^`]+)`/g, '<kbd>$1</kbd>');
}

/**
 * v0.8 Energy figure (DESIGN §22.5): a day of prices as bars (from BALANCE), the sun's arch, and a
 * clock line sweeping across while a battery fills at night and empties at peak.
 */
function energyFigure(): string {
  const E = BALANCE.energy;
  const day = BALANCE.time.ticksPerDay;
  const band = (h: number): TariffBand => (h < E.nightUntil ? 'night' : h >= E.peakFrom && h < E.peakUntil ? 'peak' : 'day');
  const W = 10;
  const H = 60;
  const top = E.peakMult;
  const bars = Array.from({ length: day }, (_, h) => {
    const b = band(h);
    const bh = (bandMult(b) / top) * (H - 14);
    return `<rect class="${b}" x="${h * W + 1}" y="${(H - bh).toFixed(1)}" width="${W - 2}" height="${bh.toFixed(1)}" rx="1.5"/>`;
  }).join('');
  const sun = Array.from({ length: day * 2 + 1 }, (_, i) => `${(i * W) / 2},${(H - 4 - daylight(i / 2) * (H - 18)).toFixed(1)}`).join(' ');
  return `<div class="hb-fig fig-energy"><svg viewBox="0 0 ${day * W} ${H}" preserveAspectRatio="none" aria-hidden="true">${bars}<polyline class="sun" points="${sun}"/><line class="clock" x1="0" x2="0" y1="0" y2="${H}"/></svg><div class="battery"><i></i></div><div class="caption">Bars: the price each hour (night cheap, evening peak dear). Yellow: the sun. The battery fills overnight and empties at the peak.</div></div>`;
}

const FIGURES: Record<FigureId, string> = {
  energy: energyFigure(),
  rack: '<div class="hb-fig fig-rack"><div class="tut-rack">' + Array.from({ length: 4 }, (_, i) => `<div class="tut-bay"><i style="--d:${i * 0.37}s"></i><i style="--d:${i * 0.23 + 0.5}s"></i><span></span></div>`).join('') + '</div><div class="tut-fan"><div class="blades"></div></div></div>',
  power: '<div class="hb-fig fig-power"><div class="label">⚡ draw / capacity</div><div class="meter"><i></i></div><div class="servers"><b></b><b></b><b></b><b class="trip"></b></div><div class="caption">Over capacity, the newest server trips</div></div>',
  heat: '<div class="hb-fig fig-heat"><div class="tiles">' + Array.from({ length: 5 }, (_, i) => `<i style="--i:${i}"></i>`).join('') + '</div><div class="fan"><div class="blades"></div></div><div class="caption">Heat spreads; a cooler pulls the area back down</div></div>',
  contract: '<div class="hb-fig fig-contract"><div class="label">Satisfaction</div><div class="meter"><i></i></div><div class="caption">Short of compute it falls; served, it recovers</div></div>',
  wear: '<div class="hb-fig fig-wear"><div class="label">Server health</div><div class="meter"><i></i></div><div class="wrench">🧰</div><div class="caption">Wear builds up; a service restores it</div></div>',
  ddos: '<div class="hb-fig fig-ddos"><div class="lane">' + Array.from({ length: 6 }, (_, i) => `<i style="--i:${i}"></i>`).join('') + '</div><div class="shield">🛡</div><div class="caption">Firewalls and Traffic Filtering absorb the flood</div></div>',
  tiers: '<div class="hb-fig fig-tiers"><div class="steps">' + Array.from({ length: 6 }, (_, i) => `<i style="--i:${i}"></i>`).join('') + '</div><div class="climber">🏢</div></div>',
  tree: '<div class="hb-fig fig-tree"><svg viewBox="0 0 160 70" aria-hidden="true"><path d="M80 10 L30 40 M80 10 L65 40 M80 10 L95 40 M80 10 L130 40 M30 40 L20 62 M30 40 L40 62 M130 40 L140 62"/><circle cx="80" cy="10" r="6" class="root"/><circle cx="30" cy="40" r="5" style="--i:0"/><circle cx="65" cy="40" r="5" style="--i:1"/><circle cx="95" cy="40" r="5" style="--i:2"/><circle cx="130" cy="40" r="5" style="--i:3"/><circle cx="20" cy="62" r="4" style="--i:4"/><circle cx="40" cy="62" r="4" style="--i:5"/><circle cx="140" cy="62" r="4" style="--i:6"/></svg></div>',
};

function block(b: HandbookBlock): string {
  if ('p' in b) return `<p>${inline(b.p)}</p>`;
  if ('h' in b) return `<h3>${inline(b.h)}</h3>`;
  if ('tip' in b) return `<div class="hb-tip">💡 ${inline(b.tip)}</div>`;
  if ('figure' in b) return FIGURES[b.figure];
  if ('list' in b) return `<ul>${b.list.map((x) => `<li>${inline(x)}</li>`).join('')}</ul>`;
  const { head, rows } = b.table;
  return `<div class="hb-table"><table><thead><tr>${head.map((h) => `<th>${inline(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

function chapterHtml(game: Game, c: Chapter): string {
  const locked = c.tier !== undefined && effectiveTier(game.state) < c.tier;
  const badge = locked ? `<span class="hb-badge">Opens at Tier ${c.tier}</span>` : '';
  return `<article class="hb-chapter" data-chapter="${c.id}"><h2>${esc(c.icon)} ${esc(c.title)}${badge}</h2>${c.blocks.map(block).join('')}</article>`;
}

export function renderHandbook(game: Game): string {
  const current = chapterById(game.ui.handbookChapter) ?? HANDBOOK[0];
  if (!current) return '';
  const nav = HANDBOOK_GROUPS.map(
    (g) =>
      `<div class="hb-group">${esc(g)}</div>` +
      HANDBOOK.filter((c) => c.group === g)
        .map((c) => `<button class="hb-link ${c.id === current.id ? 'active' : ''}" data-act="hb-chapter" data-id="${c.id}"><span>${esc(c.icon)}</span>${esc(c.title)}</button>`)
        .join(''),
  ).join('');
  const i = HANDBOOK.indexOf(current);
  const prev = HANDBOOK[i - 1];
  const next = HANDBOOK[i + 1];
  const pager = `<div class="hb-pager">${prev ? `<button data-act="hb-chapter" data-id="${prev.id}">← ${esc(prev.title)}</button>` : '<span></span>'}${next ? `<button class="primary" data-act="hb-chapter" data-id="${next.id}">${esc(next.title)} →</button>` : ''}</div>`;
  return `<div class="panel-screen handbook"><div class="hb-head"><h1>📖 Handbook</h1><button class="small" data-act="hb-close" title="Close (Esc or B)">✕ Close</button></div>
    <div class="hb-body"><nav class="hb-nav">${nav}</nav><div class="hb-content">${chapterHtml(game, current)}${pager}</div></div></div>`;
}

/** Registers the Handbook's acts. `open-handbook` takes an optional data-chapter. */
export function attachHandbook(game: Game): void {
  game.acts['open-handbook'] = (data) => {
    if (data.chapter && chapterById(data.chapter)) game.ui.handbookChapter = data.chapter as ChapterId;
    if (game.ui.screen !== 'handbook') game.ui.handbookReturn = game.ui.screen;
    game.ui.screen = 'handbook';
  };
  game.acts['hb-chapter'] = (data) => {
    if (data.id && chapterById(data.id)) game.ui.handbookChapter = data.id as ChapterId;
    document.querySelector('.hb-content')?.scrollTo({ top: 0 });
  };
  game.acts['hb-close'] = () => {
    game.ui.screen = game.ui.handbookReturn;
    game.ui.handbookReturn = null;
  };
}
