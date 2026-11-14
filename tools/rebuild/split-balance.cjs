// Rebuild step 1.3 (docs/ARCHITECTURE.md): splits src/balance.ts into one file per top-level key under
// content/balance/, plus an index.ts that reassembles the same BALANCE. One-off generator, kept so the
// split can be repeated if src/balance.ts changes on master before cutover (a playtest fix):
//   node tools/rebuild/split-balance.cjs
// tests/core/balance-parity.test.ts proves the result deep-equals the original.
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');
const src = fs.readFileSync(path.join(root, 'src/balance.ts'), 'utf8').split(/\r?\n/);
const open = src.findIndex((l) => l.startsWith('export const BALANCE = {'));
const close = src.findIndex((l, i) => i > open && l.startsWith('} as const;'));
if (open < 0 || close < 0) throw new Error('BALANCE literal not found');

/** Splits "code // comment" at the first comment marker that follows whitespace. */
function splitComment(line) {
  const m = line.match(/^(.*?)(\s+\/\/.*)$/);
  return m ? [m[1], m[2]] : [line, ''];
}

/** Net bracket depth of a line's code, ignoring strings and the trailing comment. */
function depthOf(line) {
  const code = splitComment(line)[0].replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/g, '');
  let d = 0;
  for (const ch of code) d += '{[('.includes(ch) ? 1 : '}])'.includes(ch) ? -1 : 0;
  return d;
}

const chunks = []; // { key, lead: string[], body: string[] }
let pending = [];
let current = null;
let depth = 0;
for (let i = open + 1; i < close; i++) {
  const line = src[i];
  if (depth > 0) {
    current.body.push(line);
    depth += depthOf(line);
    continue;
  }
  const key = line.match(/^ {2}([A-Za-z]\w*):\s?(.*)$/);
  if (key) {
    current = { key: key[1], lead: pending, body: [`  ${key[2]}`] };
    pending = [];
    chunks.push(current);
    depth = depthOf(key[2]);
    continue;
  }
  if (line.trim() === '' || /^ {2}\/\//.test(line)) {
    pending.push(line);
    continue;
  }
  throw new Error(`Unexpected top-level line ${i + 1}: ${line}`);
}

const dedent = (l) => (l.startsWith('  ') ? l.slice(2) : l);
const outDir = path.join(root, 'content/balance');
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

for (const c of chunks) {
  const lead = c.lead.map(dedent);
  while (lead.length && lead[0].trim() === '') lead.shift();
  while (lead.length && lead[lead.length - 1].trim() === '') lead.pop();
  const body = c.body.map(dedent);
  // The last line ends the value with a comma, perhaps followed by a comment.
  const [code, comment] = splitComment(body[body.length - 1]);
  if (!code.trimEnd().endsWith(',')) throw new Error(`${c.key}: value does not end with a comma: ${code}`);
  const value = code.trimEnd().slice(0, -1);
  // A value that already ends in a type assertion keeps it; everything else is frozen like the original `as const`.
  const tail = value.slice(Math.max(value.lastIndexOf('}'), value.lastIndexOf(']')) + 1);
  const asserted = /\bas\s/.test(tail);
  body[body.length - 1] = `${value}${asserted ? '' : ' as const'};${comment}`;
  body[0] = `export const ${c.key} = ${body[0]}`;
  const header = `// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.`;
  fs.writeFileSync(path.join(outDir, `${c.key}.ts`), [header, ...lead, ...body, ''].join('\n'));
}

const keys = chunks.map((c) => c.key);
const index = [
  '// Every tunable number lives under content/balance/ (CLAUDE.md hard rule 3), one file per top-level key.',
  '// BALANCE has exactly the shape of the legacy src/balance.ts; tests/core/balance-parity.test.ts proves it.',
  ...keys.map((k) => `import { ${k} } from './${k}';`),
  '',
  `export const BALANCE = {`,
  ...keys.map((k) => `  ${k},`),
  '} as const;',
  '',
  'export type Balance = typeof BALANCE;',
  '',
].join('\n');
fs.writeFileSync(path.join(outDir, 'index.ts'), index);
console.log(`${keys.length} keys: ${keys.join(', ')}`);
