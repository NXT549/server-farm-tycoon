// The few Node file calls tools/golden-record.ts needs. The legacy tsconfig loads no Node types
// (tools/balance-sim.ts declares its own `process`); rebuild step 1.1 gives tools/ real Node types
// and removes this file.
declare module 'node:fs' {
  export function writeFileSync(path: string, data: string): void;
  export function readFileSync(path: string, encoding: 'utf8'): string;
  export function mkdirSync(path: string, options: { recursive: boolean }): void;
  export function existsSync(path: string): boolean;
}
