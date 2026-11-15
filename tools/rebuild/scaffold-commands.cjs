// Rebuild Phase 4 scaffolding (one-off): a file per command group under core/commands/, each with a
// stub union for its commands, refusal codes and events, and an empty definitions object; the shared
// Command, ReasonCode and GameEvent unions and the registry merge them. Group files are then filled
// in independently. Run once: node tools/rebuild/scaffold-commands.cjs
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');
const at = (f) => path.join(root, f);
const write = (f, t) => fs.writeFileSync(at(f), t);
const read = (f) => fs.readFileSync(at(f), 'utf8');

const GROUPS = [
  ['build', 'Build', 'BUILD', '4.1', 'placing and selling entities, expanding the room', 'placeEntity, placementError, sellEntity, sellValue, expandRoom, expandCost, expandBlock, canExpand'],
  ['servers', 'Servers', 'SERVERS', '4.2', 'servers and racks: add, fill, sell, repair, grow, refit, service', 'addServer, addServerError, fitsIn, fillRack, fillRackError, fillRackPlan, sellServer, expandRack, expandRackError, expandRackPrice, nextRackSize, setRackBuild, setRackBuildError, refitCost, repairServer, repairCost, repairAll, repairAllCost, failedServers, serviceRack, serviceRackError, serviceRackCost, serviceAll, serviceAllCost, wornRacks, rackWear'],
  ['cables', 'Cables', 'CABLES', '4.3', 'cables and cluster tasks', 'linkNodes, linkError (sim/network.ts), cutCable, setClusterTask, setClusterTaskError'],
  ['contracts', 'Contracts', 'CONTRACTS', '4.4', 'accepting offers and cancelling contracts', 'acceptOffer, acceptOfferError, cancelContract, cancelPenalty'],
  ['studio', 'Studio', 'STUDIO', '4.5', 'the studio: start games, market, release, cancel, DLC and updates, live events, retire', 'projectCost, startGame, startGameError, marketProject, marketProjectError, releaseProject, releaseProjectError, cancelProject, contentSpec, startContent, startContentError, startEvent, startEventError, retireGame'],
  ['progression', 'Progression', 'PROGRESSION', '4.6', 'Improvements, the era move, the bank', 'buyUpgrade, buyUpgradeError, advanceEra, advanceEraError (sim/progression.ts), takeLoan, takeLoanError, repayLoan, loanAmount, loanOwed'],
  ['sites', 'Sites', 'SITES', '4.7', "remote sites, autopilot switches, the Course, answering Founder's Calls", 'openSite, openSiteError, expandSite, expandSiteError, serviceSite, serviceSiteError, setSiteHost, setAutopilot, setCourse, setCourseError, answerCall'],
  ['company', 'Company', 'COMPANY', '4.8', 'the company and the profile: sell, found, abandon, skills, tutorial, briefings, keep playing, debug', 'founderPointsFor, salePoints, sellCompany, sellCompanyError, buyPerk, buyPerkError, foundCompany, locationError, abandonCompany, startNewCompany, setTutorialStep, completeTutorial, skipTutorial, restartTutorial, markBriefingSeen, keepPlaying, debugAddCash, debugUnlockAll, debugTierUp, debugMaxUpgrades, debugAddPoints, debugSellCompany, debugDdos, debugTriggerEvent'],
];

write('core/commands/def.ts', [
  '// What a command is to the registry. Kept apart from registry.ts so command group files can import',
  '// it without importing the registry that imports them.',
  "import type { Command, Game, GameEvent, Reason } from '../types/index';",
  '',
  'export interface CommandDef<C extends Command> {',
  '  /** Read-only. Drives disabled buttons, ghosts and tooltips as well as apply(). */',
  '  check(g: Game, c: C): Reason | null;',
  '  /** Mutates the game. Only called after check passed. Bumps world.rev for whatever it changes. */',
  '  run(g: Game, c: C, out: GameEvent[]): void;',
  '  /** Accepted after the company is bankrupt or sold (founding the next one, buying skills, the tutorial). */',
  '  anyStatus?: true;',
  '}',
  '',
  '/** A group\'s definitions, one per member of its command union. */',
  'export type CommandDefs<C extends Command> = { [T in C[\'t\']]: CommandDef<Extract<C, { t: T }>> };',
  '',
].join('\n'));

write('core/commands/time.ts', [
  '// Game speed: 0 (paused), 1, 2 or 4 ticks a second. The speed is part of the World so a save resumes',
  "// as it was left; the loop that turns it into ticks is the app's.",
  "import type { Speed } from '../types/index';",
  "import type { CommandDefs } from './def';",
  '',
  "export type TimeCommand = { t: 'speed'; speed: Speed };",
  '',
  'export const TIME_COMMANDS: CommandDefs<TimeCommand> = {',
  '  speed: {',
  '    check: () => null,',
  '    run(g, c) {',
  '      g.world.speed = c.speed;',
  '    },',
  '  },',
  '};',
  '',
].join('\n'));

for (const [file, Name, CONST, step, what, legacy] of GROUPS) {
  write(`core/commands/${file}.ts`, [
    `// Command group ${step} (docs/ARCHITECTURE.md Part 3, Phase 4): ${what}.`,
    `// Ported from src/actions.ts: ${legacy}.`,
    '// STUB until the group is ported: each union is `never` and the definitions object is empty.',
    "import type { CommandDefs } from './def';",
    '',
    '/** This group\'s commands. Add members to the union; CommandDefs then requires a definition for each. */',
    `export type ${Name}Command = never;`,
    '',
    '/** Why this group\'s commands are refused. Each code replaces one legacy refusal string. */',
    `export type ${Name}ReasonCode = never;`,
    '',
    '/** What this group\'s commands report (the legacy warning / notice strings, and anything new). */',
    `export type ${Name}Event = never;`,
    '',
    `export const ${CONST}_COMMANDS: CommandDefs<${Name}Command> = {};`,
    '',
  ].join('\n'));
}

write('core/types/commands.ts', [
  '// Every way the World changes from outside the tick (docs/ARCHITECTURE.md §2.5). Input, autopilots,',
  '// the bot, the debug panel and tests all go through apply(command). Commands are plain JSON, so a log',
  "// of them replays a game. Each group's union lives in its file under core/commands/; the registry",
  '// (core/commands/registry.ts) must cover every member, or it does not compile.',
  "import type { TimeCommand } from '../commands/time';",
  ...GROUPS.map(([f, N]) => `import type { ${N}Command } from '../commands/${f}';`),
  '',
  `export type Command = TimeCommand | ${GROUPS.map(([, N]) => `${N}Command`).join(' | ')};`,
  '',
  "export type CommandType = Command['t'];",
  'export type CommandOf<T extends CommandType> = Extract<Command, { t: T }>;',
  '',
].join('\n'));

write('core/types/reasons.ts', [
  '// Why a command was refused: a code plus the numbers or ids the message needs. The wording lives in',
  '// app/text (rebuild step 7.2); docs/rebuild/codes.md maps each code to the legacy string it replaces.',
  '// Each command group adds its codes in its file under core/commands/.',
  ...GROUPS.map(([f, N]) => `import type { ${N}ReasonCode } from '../commands/${f}';`),
  '',
  'export type ReasonCode =',
  '  /** The company went bankrupt: nothing can be done to it. */',
  "  | 'companyBankrupt'",
  '  /** The company was sold: found the next one first. */',
  "  | 'companySold'",
  ...GROUPS.map(([, N]) => `  | ${N}ReasonCode`),
  ';',
  '',
  'export type Reason = { code: ReasonCode; [param: string]: string | number | boolean | null };',
  '',
].join('\n').replace(/\n;\n/, ';\n'));

let ev = read('core/types/events.ts');
const evImport = "import type { Award } from './world';";
if (!ev.includes(evImport)) throw new Error('events import');
ev = ev.replace(evImport, [evImport, ...GROUPS.map(([f, N]) => `import type { ${N}Event } from '../commands/${f}';`)].join('\n'));
ev = ev.replace('export type GameEvent =\n', ['export type GameEvent =', "  // What commands report: each group's events, in its file under core/commands/.", ...GROUPS.map(([, N]) => `  | ${N}Event`), '  // What the tick reports.', ''].join('\n'));
write('core/types/events.ts', ev);

let r = read('core/commands/registry.ts');
const start = r.indexOf("import type { Command, CommandOf");
const end = r.indexOf('export type ApplyResult');
if (start < 0 || end < 0) throw new Error('registry');
r = r.slice(0, start) + [
  "import type { Command, CommandOf, CommandType, Game, GameEvent, Reason } from '../types/index';",
  ...GROUPS.map(([f, , C]) => `import { ${C}_COMMANDS } from './${f}';`),
  "import type { CommandDef } from './def';",
  "import { TIME_COMMANDS } from './time';",
  '',
  "export type { CommandDef, CommandDefs } from './def';",
  '',
  'const REGISTRY: { [T in CommandType]: CommandDef<CommandOf<T>> } = {',
  '  ...TIME_COMMANDS,',
  ...GROUPS.map(([, , C]) => `  ...${C}_COMMANDS,`),
  '};',
  '',
  '',
].join('\n') + r.slice(end);
write('core/commands/registry.ts', r);
console.log('scaffolded', GROUPS.length, 'groups');
