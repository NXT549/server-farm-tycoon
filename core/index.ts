// core/: the pure simulation. Commands in, typed events out; no DOM, no Node, no text
// (docs/ARCHITECTURE.md §2.5). It may import only core/ and content/; core/tsconfig.json and the
// lint rules enforce it. The public API (createGame, apply, check, tick, …) lands in rebuild step 2.4.
export {};
