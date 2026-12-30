# Starter

A starter template for an Elsewise plugin. The plugin is divided into two parts: the frontend, which contains all the
UI and client-side logic, and the daemon, which contains the logic that runs next to the files, e.g. spawning language
servers.

| Path            |                                                               |
|-----------------|---------------------------------------------------------------|
| `manifest.json` | The plugin's metadata. See [Manifest](#manifest).             |
| `package.json`  | The scripts, and the plugin's listing in the marketplace.     |
| `frontend/`     | The frontend part, built against `@elsewise/frontend-plugin`. |
| `daemon/`       | The daemon part, built against `@elsewise/daemon-plugin`.     |

`ewp init` creates a plugin from it, in a new folder with the plugin's name, and asks whether to add a daemon part:

```bash
ewp init @acme/todo
```

## Manifest

`manifest.json` describes the plugin and its parts. A plugin has a frontend part, and may have a daemon part. The parts
share the plugin's id and version.

The marketplace lists a plugin with six fields. It needs `description` to publish a plugin; the rest are optional:

| Field         |                                                                        |
|---------------|------------------------------------------------------------------------|
| `description` | A one-line summary of the plugin.                                      |
| `homepage`    | The URL of the plugin's homepage.                                      |
| `repository`  | The URL of the plugin's source repository.                             |
| `issues`      | The URL of the plugin's issue tracker.                                 |
| `license`     | The plugin's license as an SPDX expression, e.g. `MIT`.                |
| `topics`      | The topics to find the plugin by: lowercase letters, digits, hyphens.  |

Write them once, in the root `package.json`: `build` adds the ones it finds there to `dist/manifest.json`. A field
written in `manifest.json` wins over `package.json`'s. The URLs are plain `http` or `https` URLs, so npm's object form
of `repository` is not accepted: `build` fails on a malformed manifest.

A daemon part with native code lists the platforms it runs on in `daemon.targets`, e.g.
`["darwin-arm64", "linux-x64"]`, and ships one bundle per target. A target is Node's `process.platform` and
`process.arch` joined by a hyphen, one of `darwin-arm64`, `darwin-x64`, `linux-arm64`, `linux-arm64-musl`, `linux-x64`,
`linux-x64-musl`, `win32-arm64` and `win32-x64`, each listed once; a Linux target is for glibc, or for musl with the
`-musl` suffix. Without `targets`, the daemon part is one bundle that runs on any platform.

See [`Manifest`](../../packages/plugin/src/manifest.ts) in `@elsewise/plugin` for a detailed description.

## Frontend

A frontend part may contain themes, keymaps and icons, with or without code. Without code, omit `main` in `manifest.json`.

### Themes

Themes modify Elsewise's appearance. They are individual JSON files in `frontend/public/themes/`, which `build` copies
into `dist/frontend/themes/`. A theme's file name is also its id, e.g. `dusk` for `dusk.json`.

See [`Theme`](../../packages/frontend-plugin/src/theme.ts) for a theme's schema.

### Keymaps

Keymaps change the keys that run Elsewise's commands. They are individual JSON files in `frontend/public/keymaps/`,
which `build` copies into `dist/frontend/keymaps/`. A keymap's file name is also its id, e.g. `eclipse` for
`eclipse.json`.

See [`Keymap`](../../packages/frontend-plugin/src/keymap.ts) for a keymap's schema.

### System icon themes

System icon themes modify the interface's icons, e.g. the back button. A system icon theme is a folder in
`frontend/public/system-icon-themes/`, which `build` copies into `dist/frontend/system-icon-themes/`. The folder contains
a `theme.json` and the monochrome SVG icons.

See [`SystemIconTheme`](../../packages/frontend-plugin/src/icon.ts) for a system icon theme's schema.

### File icon themes

File icon themes modify the icons of files and folders, e.g. in the file tree and tabs. Each is a folder in
`frontend/public/file-icon-themes/`, which `build` copies into `dist/frontend/file-icon-themes/`. The folder contains a
`theme.json` and the SVG icons.

See [`FileIconTheme`](../../packages/frontend-plugin/src/icon.ts) for a file icon theme's schema and which icon a file
uses.

### File icons

File icons add icons for the files a plugin supports, e.g. a Terraform plugin's icons for Terraform files. The
`frontend/public/file-icons` folder contains an `icons.json` and the SVG icons, which `build` copies into \
`dist/frontend/file-icons/`.

See [`FileIcons`](../../packages/frontend-plugin/src/icon.ts) for the file icons' schema.

## Communication

The frontend part communicates with the daemon part using unary and stream RPCs.

|                      | Frontend part                         | Daemon part                                   |
|----------------------|---------------------------------------|-----------------------------------------------|
| Unary                | `daemon.call(scope, method, payload)` | `daemon.handleCall(scope, method, handler)`   |
| Bidirectional stream | `daemon.stream(scope, method)`        | `daemon.handleStream(scope, method, handler)` |

Payloads are `Uint8Array` which plugins are responsible for encoding and decoding.

## Running scripts

The starter is its own pnpm workspace, so run pnpm from this folder:

```bash
pnpm install
pnpm build          # also: typecheck, check
```

`build` bundles each part into `dist/`:

| Source                                | Output                              |
|---------------------------------------|-------------------------------------|
| `manifest.json`                       | `dist/manifest.json`                |
| `package.json`                        | `dist/manifest.json`                |
| `frontend/src/main.ts`                | `dist/frontend/main.js`             |
| `frontend/public/themes/`             | `dist/frontend/themes/`             |
| `frontend/public/keymaps/`            | `dist/frontend/keymaps/`            |
| `frontend/public/system-icon-themes/` | `dist/frontend/system-icon-themes/` |
| `frontend/public/file-icon-themes/`   | `dist/frontend/file-icon-themes/`   |
| `frontend/public/file-icons/`         | `dist/frontend/file-icons/`         |
| `daemon/src/main.ts`                  | `dist/daemon/main.js`               |

Elsewise provides several modules, e.g. React, listed in [`PEER_MODULES`](../../packages/frontend-plugin/src/build.ts),
that a plugin's frontend can reuse. If you require those modules in your frontend part, declare them as
`peerDependencies`. Do **NOT** declare them as `dependencies` as that installs a copy of its own, which may cause
runtime issues.

The same goes for the daemon part and the modules listed in the daemon's
[`PEER_MODULES`](../../packages/daemon-plugin/src/build.ts).

The daemon part's `main.js` holds only its own code. Any other package it imports at runtime goes in the `dependencies` of
`daemon/package.json`, or its `optionalDependencies` when it only installs on some platforms: `build` leaves it as an
import and links `daemon/node_modules` to `dist/daemon/node_modules`, so the build runs on this machine.
`devDependencies` are for building only. If a dependency has native code, e.g. `@parcel/watcher`, list the platforms
the part runs on in `daemon.targets`.

### Existing pnpm workspace

To put the plugin in an existing pnpm workspace, delete its `pnpm-workspace.yaml` and `pnpm-lock.yaml`, and add the
plugin and its parts to the workspace's `pnpm-workspace.yaml`:

```yaml
packages:
  - plugins/my-plugin
  - plugins/my-plugin/frontend
  - plugins/my-plugin/daemon
```

Then run `pnpm install` from the workspace root. `pnpm build` from the plugin's folder still builds both parts, since
`pnpm -r` only runs in the packages under the current folder. Package names must be unique in a workspace, so rename
`starter`, `starter-frontend` and `starter-daemon`.

## Packing

`ewp pack` builds the plugin and packs it into the bundles the marketplace takes, in `dist/bundles/`:

```bash
ewp pack
```

| Bundle                | Contents                                                             |
|-----------------------|----------------------------------------------------------------------|
| `frontend.tgz`        | `manifest.json`, `README.md` and `dist/frontend/`                    |
| `daemon-<target>.tgz` | `manifest.json`, `dist/daemon/` and its dependencies                 |

Without `daemon.targets`, the daemon part is packed as `daemon-universal.tgz`. With them, it is packed only for the
platform `ewp pack` runs on, so pack the others on another machine or in CI. `ewp pack --target linux-x64` packs for
another platform from this one; repeat `--target` for several.

The command it builds with is `elsewise.build` in the root `package.json`. It runs in the plugin's folder and does not
find the tools in `node_modules`, so have it call a script, e.g. `pnpm build` rather than `vite build`. When it is left
out, `ewp pack` runs `node --run build`, which skips `prebuild` and `postbuild` scripts.

The daemon part's `dependencies` are packed with it, at the versions in `pnpm-lock.yaml`. This needs pnpm 12.8 or newer
and a `pnpm-workspace.yaml`. To use another package manager, have Vite bundle them into `main.js` with
`ssr: { noExternal: true }` and list them in `devDependencies`. That does not work for native code. Install scripts only
run when packing for the platform `ewp pack` runs on, so pack there if a dependency needs its script.

The shortcuts in `node_modules/.bin` are not packed, since most of them need Node on the user's `PATH`. To start a
dependency's command, run its file with the Node the daemon part runs on:

```ts
const server = createRequire(import.meta.url).resolve('typescript-language-server/lib/cli.mjs');
spawn(process.execPath, [server, '--stdio']);
```

The plugin needs a `README.md`, which the marketplace shows. `ewp pack` refuses a part with a `.env`, `.envrc`, `.netrc`
or `.npmrc` file in it, since anyone can read a published plugin.

## Publishing

`ewp publish` packs the plugin and publishes it to the marketplace as the `version` in `manifest.json`:

```bash
ewp login
ewp publish
```

The plugin's scope, `example` in `@example/starter`, has to be a publisher you manage. A published version cannot be
changed, so raise `version` for the next one.

With `daemon.targets`, every platform is published together. Give each one with `--target`, as for `ewp pack`, or run
`ewp pack` on each platform, collect the bundles from every `dist/bundles/` in one folder and publish that:

```bash
ewp publish --bundles bundles/
```

Pack them all from the same source, since their manifests have to match. Every machine makes the same `frontend.tgz`, so
keep any one of them.

## Installing

Elsewise loads plugins from its data folder:

| Platform | Data folder                                                     |
|----------|-----------------------------------------------------------------|
| macOS    | `~/Library/Application Support/io.duobase.elsewise/data`        |
| Windows  | `%LOCALAPPDATA%\duobase\elsewise\data`                          |
| Linux    | `$XDG_DATA_HOME/elsewise`, by default `~/.local/share/elsewise` |

An Elsewise run with `pnpm dev` uses `elsewise-dev` in place of `elsewise` in these paths.

```
<data folder>/
├── frontend/
│   └── plugin/
│       ├── manifest.json
│       └── installed/
│           └── @<scope>/
│               └── <name>/
│                   ├── manifest.json
│                   └── frontend/
│                       ├── main.js
│                       ├── themes/
│                       ├── keymaps/
│                       ├── system-icon-themes/
│                       ├── file-icon-themes/
│                       └── file-icons/
└── daemon/
    └── plugin/
        ├── manifest.json
        ├── installed/
        │   └── @<scope>/
        │       └── <name>/
        │           ├── manifest.json
        │           └── daemon/
        │               └── main.js
        └── data/
            └── @<scope>/
                └── <name>/
```

`plugin/manifest.json` lists which plugins are enabled on that side. `plugin/data/` holds the plugins' data folders,
which `daemon.dataDir(scope)` returns.

### Hot-reloading plugins (WIP)

`plugin.mjs add` installs a plugin under development into the Elsewise that `pnpm dev` runs. It links the parts rather
than copying them, so a rebuild needs no second `add`, but a change to the manifest needs a rebuild and `add`:

```bash
pnpm build
node ../../apps/desktop/scripts/plugin.mjs add dist
```

Restart Elsewise and the daemon to load it. To remove it, run `plugin.mjs remove @example/starter`.
