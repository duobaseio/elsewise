# Otherwise

State and events: how managers hold what changes, and how the host and plugins read it and react to it.

Run pnpm from the **repo root**: `pnpm --filter @elsewise/otherwise <script>`.

This is a **source package**: `exports` points straight at `src/index.ts` and there is no build step.

## Rules

- **It runs anywhere.** It runs in the renderer and in Node, so nothing from `node:`, the DOM or React.
- **No dependencies.** The host and every plugin share one copy, so nothing else comes along with it.
- **Relative imports only**, without extensions. No aliases.
- **Comments**: `//` for comments, `/** … */` for doc comments. Wrap prose at 120 columns by hand.
