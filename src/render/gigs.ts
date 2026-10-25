// The Side gigs / Clients tab (DESIGN §25.9; contracts, spec §7, DESIGN §14.3): odd jobs for local
// businesses in the Basement and the Garage, hosting clients from the Data Hall on. Same rules.
import { acceptOffer, acceptOfferError, cancelContract, cancelPenalty } from '../actions';
import { BALANCE } from '../balance';
import { CLIENT_LABEL, CLIENT_RULE } from '../entities';
import { formatMoney, formatNumber } from '../format';
import type { Game } from '../game';
import { allocate, contractNeed, contractSlots } from '../sim/contracts';
import { effectivePay, effectiveTier } from '../sim/modifiers';
import type { ClientType, GameState } from '../state';
import { esc } from './ui';

/** "Side gigs" while you're small, "Clients" once you have a data hall (DESIGN §25.8). */
export function gigsName(s: GameState): string {
  return effectiveTier(s) <= 2 ? 'Side gigs' : 'Clients';
}

export function attachGigs(game: Game): void {
  game.acts.accept = (data) => game.dispatch(acceptOffer(game.state, Number(data.id)));
  // Manual cancel is two-step: Cancel arms it, the confirm button applies it.
  game.acts['cancel-contract'] = (data) => {
    game.ui.confirmCancelId = Number(data.id);
  };
  game.acts['confirm-cancel'] = (data) => {
    game.ui.confirmCancelId = null;
    game.dispatch(cancelContract(game.state, Number(data.id)));
  };
  game.acts['keep-contract'] = () => {
    game.ui.confirmCancelId = null;
  };
}

function hours(ticks: number): string {
  const perDay = BALANCE.time.ticksPerDay;
  return ticks >= perDay ? `${(ticks / perDay).toFixed(1)} days` : `${ticks}h`;
}

/** Client type badge and its rule in one line (DESIGN §14.3). */
function clientBadge(type: ClientType): string {
  return `<div class="client-line"><span class="client-badge client-${type}">${CLIENT_LABEL[type]}</span><span class="muted">${esc(CLIENT_RULE[type])}</span></div>`;
}

export function renderGigs(game: Game): string {
  const s = game.state;
  const alloc = allocate(s);
  const slots = contractSlots(s);
  const spare = alloc.available - alloc.used;
  const small = effectiveTier(s) <= 2;

  const active = [...s.contracts]
    .sort((a, b) => a.acceptedAtTick - b.acceptedAtTick || a.id - b.id)
    .map((c) => {
      const need = contractNeed(c, s.tick);
      const f = alloc.fraction[c.id] ?? 0;
      const status = f >= 1 ? '<span class="pos">● served</span>' : f > 0 ? `<span class="warn-text">● ${Math.floor(f * 100)}% served</span>` : '<span class="neg">● not served</span>';
      const sat = Math.max(0, c.satisfaction);
      const barCls = sat <= 30 ? 'bad' : sat <= BALANCE.contracts.unhappyAt ? 'warn' : '';
      const cancel =
        game.ui.confirmCancelId === c.id
          ? `<button class="small danger" data-act="confirm-cancel" data-id="${c.id}">Cancel: −${formatMoney(cancelPenalty(s, c), 2)}, −${BALANCE.contracts.repManualCancel} rep</button><button class="small" data-act="keep-contract">Keep</button>`
          : `<button class="small ghost" data-act="cancel-contract" data-id="${c.id}" title="Penalty ${formatMoney(cancelPenalty(s, c), 2)}, −${BALANCE.contracts.repManualCancel} rep">Cancel…</button>`;
      return `<div class="card">
        <div class="row"><span class="title">${esc(c.client)}</span>${status}</div>
        ${clientBadge(c.type)}
        <div class="stat-grid three">
          <div class="stat-tile"><small>Needs</small><b>${need}${c.spikeTicks > 0 ? ' ⚠' : ''}</b></div>
          <div class="stat-tile"><small>Pays</small><b>${formatMoney(effectivePay(s, c), 2)}/h</b></div>
          <div class="stat-tile"><small>Left</small><b>${hours(c.remaining)}</b></div></div>
        <div class="row" style="margin-top:6px"><span class="muted">Happiness</span><span class="mono">${Math.round(sat)}%</span></div>
        <div class="bar ${barCls}"><div style="width:${sat}%"></div></div>
        <div class="actions">${cancel}</div></div>`;
    })
    .join('');

  const offers = s.offers
    .map((o) => {
      const err = acceptOfferError(s, o.id);
      const fits = o.compute <= spare;
      const pay = effectivePay(s, o);
      return `<div class="card">
        <div class="row"><span class="title">${esc(o.client)}</span><span class="mono">${formatMoney(pay, 2)}/h</span></div>
        ${clientBadge(o.type)}
        <div class="lead">Needs <b>${o.compute}</b> compute <span class="${fits ? 'pos' : 'muted'}">(${fits ? 'you have spare' : `spare: ${formatNumber(Math.floor(spare))}`})</span> for ${hours(o.duration)}: ${formatMoney(pay * o.duration)} plus a ${formatMoney(BALANCE.contracts.completeBonusTicks * pay)} bonus.</div>
        <div class="actions"><button class="${err ? 'disabled' : 'primary'}" data-act="accept" data-id="${o.id}" title="${esc(err ?? 'Take it: idle servers do the work')}">Take the job</button></div>
      </div>`;
    })
    .join('');

  const refreshIn = Math.max(0, s.offersRefreshAt - s.tick);
  const intro = small
    ? 'Odd jobs for local businesses. Any rack that isn’t building or hosting your game does them, and they pay the rent while the game finds its players.'
    : 'Hosting clients. Racks with no game work for them. Keep them served or they leave, and take your reputation with them.';
  return `<div class="lead">${intro}</div>
    <h4>Active · ${s.contracts.length} of ${slots}</h4>
    ${active || '<div class="card quiet empty-state">Nothing running. Take a job below.</div>'}
    <h4>Offers · new ones in ${refreshIn}h</h4>
    ${offers || '<div class="card quiet empty-state">No offers right now. New ones arrive soon.</div>'}`;
}
