# Daemon plugin

The contract between the daemon and a plugin's daemon part: what the part's main module exports, and what the daemon
provides it when enabling it. The daemon implements the contract; plugins build against it.

Run pnpm from the **repo root**: `pnpm --filter @elsewise/daemon-plugin <script>`.

This is a **source package**: `exports` points straight at `src/` and there is no build step.

`src/build.ts`, exported as `@elsewise/daemon-plugin/build`, is for a plugin's build rather than its runtime:
`linkNodeModules` is a Vite plugin that links a daemon part's `node_modules` into the output folder, for the bundle to
find its dependencies.

## Rules

- **`@elsewise/plugin` and `@elsewise/transport` are the only dependencies**, the transport for its stream types.
- **Types only, and runtime values only if a second copy is harmless.** Node has no import map, so a plugin that
  imports this package at runtime inlines its own copy. Anything with identity reaches a plugin through the daemon's
  API, never through an import.
- **`@elsewise/transport` is the one module a plugin shares with the daemon.** The plugin host resolves a plugin's
  import of it to its own copy, so a `TransportError` a plugin throws is the one the daemon checks for. A plugin leaves
  it out of its bundle.
- **Relative imports only**, without extensions. No aliases.
- **Comments**: `//` for comments, `/** … */` for doc comments. Wrap prose at 120 columns by hand.
