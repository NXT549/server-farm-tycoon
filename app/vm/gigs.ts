// The Side gigs / Clients tab's view-model (rebuild step 8.6; contracts, spec §7, DESIGN §14.3, §25.9): odd jobs for
// local businesses in the Basement and the Garage, hosting clients from the Data Hall on. Same rules. Pure: it reads
// the Game and the view's armed button and returns plain data; every button carries the command it sends. Ported
// from src/render/gigs.ts.
import { BALANCE, type ClientType } from '../../content/index';
import { derive, effectiveEra, type Game } from '../../core/index';
import { cancelPenalty } from '../../core/commands/contracts';
import { allocate, contractNeed, effectivePay } from '../../core/queries/contracts';
import { formatMoney, formatNumber } from '../text/format';
import { CLIENT_LABEL, CLIENT_RULE } from '../text/labels';
import { buttonFor, type ButtonVM } from './buttons';
import type { ConfirmVM, TextVM } from './studio';
import { gigsName } from './tabs';

const C = BALANCE.contracts;
const DAY = BALANCE.time.ticksPerDay;
const PERCENT = 100;
const SMALL_ERA = 2; // through the Garage these are odd jobs, after that hosting clients (DESIGN §25.8)
const SAD_AT = 30; // happiness at or below this: the bar turns red

/** "12h", or "1.5 days" from a day up. */
export function hours(ticks: number): string {
  return ticks >= DAY ? `${(ticks / DAY).toFixed(1)} days` : `${ticks}h`;
}

/** The client type's badge and its rule (DESIGN §14.3). */
export interface ClientVM {
  type: ClientType;
  label: string;
  rule: string;
}

export interface TileVM {
  label: string;
  value: string;
}

export interface ContractVM {
  id: number;
  client: string;
  type: ClientVM;
  status: TextVM;
  tiles: TileVM[];
  happiness: number;
  barCls: '' | 'warn' | 'bad';
  cancel: ConfirmVM & { title: string; sure: string };
}

export interface OfferVM {
  id: number;
  client: string;
  type: ClientVM;
  pay: string;
  compute: number;
  fits: boolean;
  spare: string;
  duration: string;
  total: string;
  bonus: string;
  take: ButtonVM;
}

export interface GigsVM {
  name: string;
  intro: string;
  slots: number;
  active: ContractVM[];
  offers: OfferVM[];
  refreshIn: number;
}

function client(type: ClientType): ClientVM {
  return { type, label: CLIENT_LABEL[type], rule: CLIENT_RULE[type] };
}

export function gigsVM(g: Game, confirm: string | null): GigsVM {
  const w = g.world;
  const m = derive(g).mods;
  const alloc = allocate(g, m);
  const spare = alloc.available - alloc.used;
  const small = effectiveEra(w) <= SMALL_ERA;

  const active = [...w.contracts.active]
    .sort((a, b) => a.acceptedAtTick - b.acceptedAtTick || a.id - b.id)
    .map((c): ContractVM => {
      const need = contractNeed(c, w.tick);
      const f = alloc.fraction[c.id] ?? 0;
      const status: TextVM =
        f >= 1 ? { text: '● served', tone: 'pos' } : f > 0 ? { text: `● ${Math.floor(f * PERCENT)}% served`, tone: 'warn-text' } : { text: '● not served', tone: 'neg' };
      const sat = Math.max(0, c.satisfaction);
      const penalty = formatMoney(cancelPenalty(g, c), 2);
      const key = `cancel:${c.id}`;
      return {
        id: c.id,
        client: c.client,
        type: client(c.type),
        status,
        tiles: [
          { label: 'Needs', value: `${need}${c.spikeTicks > 0 ? ' (spike)' : ''}` },
          { label: 'Pays', value: `${formatMoney(effectivePay(c, m), 2)}/h` },
          { label: 'Left', value: hours(c.remaining) },
        ],
        happiness: Math.round(sat),
        barCls: sat <= SAD_AT ? 'bad' : sat <= C.unhappyAt ? 'warn' : '',
        cancel: {
          key,
          armed: confirm === key,
          cmd: { t: 'contract.cancel', contract: c.id },
          title: `Penalty ${penalty}, −${C.repManualCancel} rep`,
          sure: `Cancel: −${penalty}, −${C.repManualCancel} rep`,
        },
      };
    });

  const offers = w.contracts.offers.map((o): OfferVM => {
    const pay = effectivePay(o, m);
    return {
      id: o.id,
      client: o.client,
      type: client(o.type),
      pay: `${formatMoney(pay, 2)}/h`,
      compute: o.compute,
      fits: o.compute <= spare,
      spare: formatNumber(Math.floor(spare)),
      duration: hours(o.duration),
      total: formatMoney(pay * o.duration),
      bonus: formatMoney(C.completeBonusTicks * pay),
      take: buttonFor(g, { t: 'offer.accept', offer: o.id }, 'Take the job', 'Take it: idle servers do the work', 'primary'),
    };
  });

  return {
    name: gigsName(g),
    intro: small
      ? 'Odd jobs for local businesses. Any rack that isn’t building or hosting your game does them, and they pay the rent while the game finds its players.'
      : 'Hosting clients. Racks with no game work for them. Keep them served or they leave, and take your reputation with them.',
    slots: m.slots,
    active,
    offers,
    refreshIn: Math.max(0, w.contracts.refreshAt - w.tick),
  };
}
