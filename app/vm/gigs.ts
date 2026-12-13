// The Clients program's view-model (rebuild step 8.6; contracts, spec §7, DESIGN §14.3, §25.9; V22, §28.2, §28.6):
// the clients you host, where each runs and how well it is served, Move… to another cluster or site, Host all for
// the unhosted, and the board of offers and renewals. Pure: it reads the Game and the view's armed button and
// returns plain data; every button carries the command it sends. Ported from src/render/gigs.ts.
import { BALANCE, type ClientType } from '../../content/index';
import { derive, effectiveEra, type Contract, type Game } from '../../core/index';
import { cancelPenalty } from '../../core/commands/contracts';
import {
  allocate, allPlaces, anchorPlayers, bestPlace, contractNeed, effectivePay, placeFits, placeOf, spareOf, type Allocation, type Place,
} from '../../core/queries/contracts';
import { formatMoney, formatNumber } from '../text/format';
import { CLIENT_LABEL, CLIENT_RULE, LOCATION_LABEL } from '../text/labels';
import { buttonFor, type ButtonVM, type ConfirmVM, type TextVM } from './buttons';
import { servedText } from './cluster';
import { gigsName } from './tabs';

const C = BALANCE.contracts;
const DAY = BALANCE.time.ticksPerDay;
const SMALL_ERA = 2; // through the Garage the board is odd jobs for local businesses (DESIGN §25.8)
const SAD_AT = 30; // happiness at or below this: the bar turns red

/** "12h", or "1.5 days" from a day up. */
export function hours(ticks: number): string {
  return ticks >= DAY ? `${(ticks / DAY).toFixed(1)} days` : `${ticks}h`;
}

/** A place's name: "Cluster #12" or "Nordic Fjord site". */
export function placeName(place: Place): string {
  return place.kind === 'cluster' ? `Cluster #${place.key}` : `${LOCATION_LABEL[place.site.location]} site`;
}

/** The client type's badge and its rule (DESIGN §14.3, §28.2.4). */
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
  /** Your friend's MMO: no end date, no slot, and it can't be cancelled. */
  anchor: boolean;
  /** Where it runs: "Cluster #12", "Nordic Fjord site", or "No host". */
  host: TextVM;
  status: TextVM;
  tiles: TileVM[];
  happiness: number;
  barCls: '' | 'warn' | 'bad';
  /** Move…: the key it arms by, and a button for every other place that can run it, most spare compute first. */
  move: { key: string; armed: boolean; options: ButtonVM[] };
  /** Null for the anchor, which can't be cancelled. */
  cancel: (ConfirmVM & { title: string; sure: string }) | null;
}

export interface OfferVM {
  id: number;
  client: string;
  type: ClientVM;
  /** A client renewing, bigger: its offer lapses in this many hours. */
  renewal: string | null;
  pay: string;
  compute: number;
  /** The compute it needs, as the list prints it (with separators, like Hosting's Needs). */
  needs: string;
  fits: boolean;
  spare: string;
  /** Where Take it would put it now. */
  goesTo: string;
  /** The same, as the list shows it: green where it fits, and how much it is short where it doesn't (M111). */
  where: TextVM;
  duration: string;
  total: string;
  bonus: string;
  take: ButtonVM;
}

export interface GigsVM {
  name: string;
  intro: string;
  slots: number;
  /** Contracts in slots (the anchor takes none). */
  used: number;
  active: ContractVM[];
  /** Clients with nowhere to run, and the button that hosts them all. */
  unhosted: { count: number; hostAll: ButtonVM } | null;
  offers: OfferVM[];
  refreshIn: number;
}

function client(type: ClientType): ClientVM {
  return { type, label: CLIENT_LABEL[type], rule: CLIENT_RULE[type] };
}

/** Move… options for a client: every other place that can run it, the most spare compute first. */
function moveOptions(g: Game, c: Contract, alloc: Allocation): ButtonVM[] {
  const spare = spareOf(alloc);
  const here = placeOf(g, c.host)?.key ?? null;
  return allPlaces(g)
    .filter((p) => p.key !== here && placeFits(g, c.type, p))
    .sort((a, b) => (spare[b.key] ?? 0) - (spare[a.key] ?? 0) || a.key - b.key)
    .map((p) => buttonFor(g, { t: 'client.host', contract: c.id, host: p.key }, `${placeName(p)} · ${formatNumber(Math.floor(Math.max(0, spare[p.key] ?? 0)))} spare`, `Move ${c.client} to ${placeName(p)}`));
}

export function gigsVM(g: Game, confirm: string | null): GigsVM {
  const w = g.world;
  const m = derive(g).mods;
  const alloc = allocate(g, m);
  const spare = spareOf(alloc);
  const free = alloc.available - alloc.used;
  const small = effectiveEra(w) <= SMALL_ERA;

  const active = [...w.contracts.active]
    .sort((a, b) => Number(b.anchor === true) - Number(a.anchor === true) || a.acceptedAtTick - b.acceptedAtTick || a.id - b.id)
    .map((c): ContractVM => {
      const need = contractNeed(w, c);
      const place = placeOf(g, c.host);
      const f = alloc.fraction[c.id] ?? 0;
      const sat = Math.max(0, c.satisfaction);
      const key = `cancel:${c.id}`;
      const moveKey = `move:${c.id}`;
      const penalty = formatMoney(cancelPenalty(g, c), 2);
      return {
        id: c.id,
        client: c.client,
        type: client(c.type),
        anchor: c.anchor === true,
        host: place ? { text: placeName(place), tone: '' } : { text: 'No host', tone: 'neg', title: 'It gets nothing until it runs somewhere: Move… or Host all' },
        status: servedText(f),
        tiles: [
          { label: 'Needs', value: `${formatNumber(Math.ceil(need))}${c.spikeTicks > 0 ? ' (spike)' : ''}` },
          { label: 'Pays', value: `${formatMoney(effectivePay(c, m, w), 2)}/h` },
          { label: 'Left', value: c.anchor ? `${formatNumber(Math.round(anchorPlayers(c)))} players` : hours(c.remaining) },
        ],
        happiness: Math.round(sat),
        barCls: sat <= SAD_AT ? 'bad' : sat <= C.unhappyAt ? 'warn' : '',
        move: { key: moveKey, armed: confirm === moveKey, options: moveOptions(g, c, alloc) },
        cancel: c.anchor
          ? null
          : { key, armed: confirm === key, cmd: { t: 'contract.cancel', contract: c.id }, title: `Penalty ${penalty}, −${C.repManualCancel} rep`, sure: `Cancel: −${penalty}, −${C.repManualCancel} rep` },
      };
    });

  const stranded = w.contracts.active.filter((c) => placeOf(g, c.host) === null).length;
  const offers = w.contracts.offers.map((o): OfferVM => {
    const pay = effectivePay(o, m, w);
    const old = o.renewal ? placeOf(g, o.renewal.host) : null;
    const to = old && placeFits(g, o.type, old) ? old : bestPlace(g, o.type, spare);
    const room = to ? Math.max(0, spare[to.key] ?? 0) : 0;
    const short = Math.max(0, Math.ceil(o.compute - room));
    return {
      id: o.id,
      client: o.client,
      type: client(o.type),
      renewal: o.renewal ? hours(Math.max(0, o.renewal.until - w.tick)) : null,
      pay: `${formatMoney(pay, 2)}/h`,
      compute: o.compute,
      needs: formatNumber(o.compute),
      fits: to !== null && o.compute <= (spare[to.key] ?? 0),
      spare: formatNumber(Math.floor(Math.max(0, free))),
      goesTo: to ? placeName(to) : 'nowhere yet',
      where: !to
        ? { text: 'nowhere yet', tone: 'muted', title: 'Nothing you have can run it yet' }
        : short === 0
          ? { text: placeName(to), tone: 'pos', title: `Take it and it runs on ${placeName(to)}, which has the compute to spare` }
          : {
              text: `${placeName(to)}: ${formatNumber(short)} short`,
              tone: 'warn-text',
              title: `Take it and it runs on ${placeName(to)}, which has ${formatNumber(Math.floor(room))} of the ${formatNumber(o.compute)} compute it needs spare. Add servers there, or move a client off it.`,
            },
      duration: hours(o.duration),
      total: formatMoney(pay * o.duration),
      bonus: formatMoney(C.completeBonusTicks * pay),
      take: buttonFor(g, { t: 'offer.accept', offer: o.id }, o.renewal ? 'Renew' : 'Take the job', o.renewal ? 'Renew: it stays where it ran' : 'Take it: it runs where there is the most spare compute', 'primary'),
    };
  });

  return {
    name: gigsName(g),
    intro: small
      ? 'Side gigs for local businesses, and your friend’s MMO. Each runs on the cluster you host it on: keep them served and they pay the rent.'
      : 'Hosting clients. Each runs on the cluster or site you host it on. Keep them served, or they leave and take your reputation with them.',
    slots: m.slots,
    used: w.contracts.active.filter((c) => !c.anchor).length,
    active,
    unhosted: stranded ? { count: stranded, hostAll: buttonFor(g, { t: 'client.hostAll' }, 'Host all', 'Host every client with nowhere to run where there is the most spare compute', 'primary') } : null,
    offers,
    refreshIn: Math.max(0, w.contracts.refreshAt - w.tick),
  };
}
