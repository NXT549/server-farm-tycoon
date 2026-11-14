// Lint rules for the rebuilt layers (rebuild step 1.2, docs/ARCHITECTURE.md): CLAUDE.md's hard rules
// 1–3 as errors. Run from the repo root with `npm run lint` (install once with `npm run lint:setup`).
// This lives in its own package because typescript-eslint needs the TypeScript 6 JS API, which the
// TypeScript 7 the game builds with no longer ships.
import tseslint from 'typescript-eslint';

/** Rule 1: the core is pure. Nothing here may be read by content/ or core/. */
const IMPURE_GLOBALS = ['window', 'document', 'localStorage', 'sessionStorage', 'indexedDB', 'performance', 'Date', 'requestAnimationFrame', 'cancelAnimationFrame', 'navigator', 'setTimeout', 'setInterval', 'fetch', 'process', 'console'].map((name) => ({
  name,
  message: 'The core is pure (hard rule 1): no DOM, storage, clock or host API in content/ or core/.',
}));

/** Rule 2: randomness goes through core/rng.ts with its state in the World. */
const NO_MATH_RANDOM = [{ object: 'Math', property: 'random', message: 'No Math.random() anywhere (hard rule 2): use core/rng.ts.' }];

const outsideCore = [
  { group: ['**/app/**', '**/tools/**', '**/tests/**'], message: 'content/ and core/ may import only content/ and core/.' },
  { group: ['**/src/**'], message: 'The rebuilt layers never import the legacy src/ tree (only tests/parity and app/persist/legacy do).' },
  { group: ['preact', 'preact/*', '@preact/*'], message: 'No UI library below app/.' },
  { group: ['node:*'], message: 'No Node API in content/ or core/.' },
];

export default tseslint.config(
  { ignores: ['**/node_modules/**', 'dist/**', 'release/**'] },
  {
    files: ['content/**/*.ts', 'core/**/*.ts', 'app/**/*.ts', 'app/**/*.tsx'],
    languageOptions: { parser: tseslint.parser, parserOptions: { ecmaVersion: 2022, sourceType: 'module', ecmaFeatures: { jsx: true } } },
    plugins: { '@typescript-eslint': tseslint.plugin },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      'no-restricted-properties': ['error', ...NO_MATH_RANDOM],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-non-null-assertion': 'warn',
    },
  },
  {
    files: ['core/**/*.ts'],
    rules: {
      'no-restricted-globals': ['error', ...IMPURE_GLOBALS],
      'no-restricted-imports': ['error', { patterns: outsideCore }],
      // Rule 3: numbers live in content/balance. A named const is always allowed.
      '@typescript-eslint/no-magic-numbers': ['error', { ignore: [-1, 0, 1], ignoreArrayIndexes: true, ignoreEnums: true, ignoreNumericLiteralTypes: true, ignoreTypeIndexes: true, ignoreDefaultValues: false }],
    },
  },
  {
    // Bit arithmetic of the generator and the hash: their constants are the algorithm, not tunables.
    files: ['core/rng.ts', 'core/hash.ts'],
    rules: { '@typescript-eslint/no-magic-numbers': 'off' },
  },
  {
    files: ['content/**/*.ts'],
    rules: {
      'no-restricted-globals': ['error', ...IMPURE_GLOBALS],
      // content/ is the leaf: data and id lists only.
      'no-restricted-imports': ['error', { patterns: [...outsideCore, { group: ['**/core/**'], message: 'content/ is the leaf layer: it imports nothing from core/.' }] }],
    },
  },
  {
    // View-models are pure selectors that also run under Node in tests.
    files: ['app/vm/**/*.ts'],
    rules: {
      'no-restricted-globals': ['error', ...IMPURE_GLOBALS],
      'no-restricted-imports': ['error', { patterns: [{ group: ['preact', 'preact/*', '@preact/*'], message: 'View-models return plain data; components live in app/ui/.' }] }],
    },
  },
);
