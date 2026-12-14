// Every tunable number lives under content/balance/ (CLAUDE.md hard rule 3), one file per top-level key.
// BALANCE has exactly the shape of the legacy src/balance.ts; tests/core/balance-parity.test.ts proves it.
import { start } from './start';
import { time } from './time';
import { calendar } from './calendar';
import { room } from './room';
import { entities } from './entities';
import { servers } from './servers';
import { progression } from './progression';
import { tech } from './tech';
import { holders } from './holders';
import { upgrades } from './upgrades';
import { upgradeTech } from './upgradeTech';
import { story } from './story';
import { automation } from './automation';
import { scripts } from './scripts';
import { course } from './course';
import { sites } from './sites';
import { power } from './power';
import { network } from './network';
import { energy } from './energy';
import { heat } from './heat';
import { locations } from './locations';
import { bank } from './bank';
import { repair } from './repair';
import { wear } from './wear';
import { sellRefund } from './sellRefund';
import { racks } from './racks';
import { ddos } from './ddos';
import { parts } from './parts';
import { milestones } from './milestones';
import { rebirth } from './rebirth';
import { perks } from './perks';
import { clientTypes } from './clientTypes';
import { demand } from './demand';
import { contracts } from './contracts';
import { events } from './events';
import { achievements } from './achievements';
import { economy } from './economy';
import { names } from './names';
import { ui } from './ui';
import { audio } from './audio';
import { research } from './research';
import { tune } from './tune';
import { infra } from './infra';

export const BALANCE = {
  start,
  time,
  calendar,
  room,
  entities,
  servers,
  progression,
  tech,
  research,
  tune,
  infra,
  holders,
  upgrades,
  upgradeTech,
  story,
  automation,
  scripts,
  course,
  sites,
  power,
  network,
  energy,
  heat,
  locations,
  bank,
  repair,
  wear,
  sellRefund,
  racks,
  ddos,
  parts,
  milestones,
  rebirth,
  perks,
  clientTypes,
  demand,
  contracts,
  events,
  achievements,
  economy,
  names,
  ui,
  audio,
} as const;

export type Balance = typeof BALANCE;
