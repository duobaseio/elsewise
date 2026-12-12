# Starter

A starter template for an Elsewise plugin, with a frontend part and a daemon part, which plugin authors copy. It is
its own pnpm workspace, fenced from the repo's: run pnpm from **this folder**, and run `pnpm install` here after the
repo's.

`frontend/` and `daemon/` are its packages. `build` bundles `frontend/src/main.ts` into `dist/frontend/main.js` and
`daemon/src/main.ts` into `dist/daemon/main.js`, the parts' main modules, copies `frontend/public/`, e.g. themes and
keymaps, into `dist/frontend/`, and runs `elsewise-plugin manifest`, which writes `manifest.json` into `dist/` with the
listing fields, `description`, `homepage`, `repository`, `issues`, `license` and `topics`, added from the root
`package.json`. `plugin.mjs add dist` installs it.

## Rules

- **`dist/` is the plugin as installed.** `manifest.json`, and a folder per part, laid out as in the data folder.
- **Peer modules stay out of the frontend bundle.** `frontend/vite.config.ts` externalizes the `PEER_MODULES`, which
  Elsewise provides at runtime. Declare the ones the part imports as peer dependencies, never as dependencies.
- **Only the part's own code goes into the daemon bundle.** The packages the part imports at runtime are the
  `dependencies` and `optionalDependencies` of `daemon/package.json`, and ship beside the bundle in `node_modules`.
  `daemon/vite.config.ts` is a server build that leaves them as imports, and `linkNodeModules` links
  `daemon/node_modules` to `dist/daemon/node_modules` for this machine. `devDependencies` are for building only, the
  linked contract included. Packaging a target's `node_modules` is the CLI's job, not `build`'s.
- **`@elsewise/transport` is the one module the daemon provides.** `daemon/vite.config.ts` externalizes it, so a
  `TransportError` the part throws is the one the daemon checks for. It never goes in the bundle or beside it.
- **The parts talk over a stream.** The frontend part's "Greet" command opens `greet`, which the daemon part handles.
- **The contracts are linked**, `link:../../../packages/frontend-plugin` and `link:../../../packages/daemon-plugin`,
  so the starter builds against the source. `@elsewise/plugin` is linked at the root, for its `elsewise-plugin`
  command. Nothing else from the repo may be imported.
- **Listing fields are written once**, in the root `package.json`. One written in `manifest.json` wins. No made-up
  URLs: the template has no homepage, repository or issue tracker of its own.
- **Keep it minimal.** It shows the shape of a two-part plugin, not the API; the examples under `../examples` do that.
- **The README is for plugin authors.** Keep it in step with the build, the manifest and `plugin.mjs`.
- **Comments**: `//` for comments, `/** … */` for doc comments. Wrap prose at 120 columns by hand.
