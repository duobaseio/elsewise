# Daemon

The Elsewise daemon: a plain Node process that serves the `elsewise.daemon.*` services over `@elsewise/transport`.
Today it listens for WebSocket clients on loopback; a later topology has it dial out to a backend instead, so nothing
outside `websocket.ts` may assume the daemon is the server.

Run pnpm from the **repo root**: `pnpm --filter @elsewise/daemon <script>`.

## Layout

| Path                         | What it is                                                                              |
|------------------------------|-----------------------------------------------------------------------------------------|
| `src/main.ts`                | The entry point: reads the environment, builds the daemon, listens, closes on a signal. |
| `src/daemon.ts`              | The composition root: `createDaemon` builds what the services share and registers them. |
| `src/websocket.ts`           | The WebSocket server: one `Channel` per connection, token checked before the upgrade.   |
| `src/directory-watcher.ts`   | The directory watcher the services share: one recursive subscription per watched root.  |
| `src/directories.ts`         | The config, data and code directories: `settings.json`, `elsewise.db`, `workspaces/`.   |
| `src/environment.ts`         | The login shell's environment, taken on at start-up, and how environments are merged.   |
| `src/plugin/`                | The plugin host's entry point and store, and the supervisor the daemon runs it with.    |
| `src/database/`              | The SQLite database: a Kysely dialect over `node:sqlite`, migrations, `openDatabase`.   |
| `src/<feature>/`             | One folder per service: its `ServiceImpl` in `service.ts`, beside what it is built on.  |
| `src/gen/`                   | Generated code, gitignored; `pnpm generate` rebuilds it. See below.                     |
| `src/**/*.test.ts`           | A module's direct tests, beside it: plain Vitest, no daemon started.                    |
| `test/**/*.e2e.test.ts`      | Suites that start a daemon and call it through a real client, grouped like `src/`.      |
| `database/`                  | `schema.sql`, the schema as it should be; `migrations/`, how to get there; `atlas.hcl`. |
| `scripts/build.mjs`          | Bundles the daemon into `dist/`, for the platform the build runs on.                    |
| `scripts/codegen.ts`         | Embeds the migrations and writes the Kysely types; part of `pnpm generate`.             |
| `scripts/migration-check.ts` | Fails unless the migrations add up to `schema.sql`; `pnpm migration:check`.             |

## Wiring

No DI framework. A service is a class that takes what it depends on in its constructor, and `createDaemon` is the
only place that constructs anything. Adding a service means a proto under `proto/elsewise/daemon/`, a folder
under `src/`, and one `serve` line in `daemon.ts`.

## Connecting

`main.ts` prints one JSON line to stdout, `{"port":…,"token":…}`, and nothing else ever goes there: whoever spawned
the daemon reads it to learn where to connect. Logs go to stderr.

| Variable                 | What it sets                                                                 |
|--------------------------|------------------------------------------------------------------------------|
| `ELSEWISE_DAEMON_PORT`   | The loopback port. Unset or `0` picks a free one.                            |
| `ELSEWISE_DAEMON_TOKEN`  | The token a client must offer. Unset generates a random one per start.       |
| `ELSEWISE_DAEMON_CONFIG` | The config directory. Unset uses `daemonConfigDir()` from core.              |
| `ELSEWISE_DAEMON_DATA`   | The data directory. Unset uses `daemonDataDir()` from `@elsewise/core/node`. |
| `ELSEWISE_DAEMON_CODE`   | Where new projects and workspaces go. Unset uses `projectDir()` from core.   |

The directories core returns are named `elsewise` in a production build and `elsewise-dev` in any other, so a daemon
under development never opens the installed application's data. `pnpm build` is the production build and writes `dist/`.
The desktop app's `pnpm dev` runs `scripts/build.mjs` without `--production`, which writes `dist-dev/`, so neither build
replaces the other.

A client offers two WebSocket subprotocols, the one header a browser's `WebSocket` can set: `elsewise.daemon.v1`,
and `elsewise.daemon.token.<token>` with the token as printed. The daemon refuses the upgrade without both and
selects `elsewise.daemon.v1`, so the token is never echoed. The token goes into a subprotocol name untransformed, so
it may only contain letters, digits, `_` and `-`; the daemon refuses to start with any other. The daemon mints even
stream ids, so a client's channel keeps the default odd parity.

## Bundling

`pnpm build` writes `dist/`: `daemon.mjs` and `plugin/plugin-host.mjs`, each with the workspace packages bundled by
esbuild, beside `node_modules/`, the production dependencies installed by `pnpm deploy` for the platform the build runs
on. The bundles import those as they are published, so a native addon, or a package that starts a file by path the way
`@lydell/node-pty` does, needs nothing from the build script. The tree is hoisted, so it holds no links into a store.

## Plugins

The plugins' daemon parts run in the plugin host, a process of its own, so a plugin that hangs or crashes leaves the
services running. `PluginSupervisor` forks `plugin/plugin-host` from beside `main`, with the data directory and the
close timeout as its arguments and its output on the daemon's stderr. The host reads the installed plugins in
`plugin/installed/` there and `plugin/manifest.json`, the list of which are enabled, and enables the plugins through the
`PluginStore`.
The host and its plugins share one copy of each of `PEER_MODULES` in `@elsewise/daemon-plugin/build`.
`sharePeerModules` makes a plugin's import of one return the host's copy, which is bundled into the host.
It logs an uncaught error and keeps running, and ignores `SIGINT` and `SIGTERM`, which the daemon acts on. When it
exits by itself the supervisor restarts it, and stops after three crashes in five minutes. The daemon's close
disconnects the host, which disables its plugins and exits; the host does the same when the daemon dies. A host that
takes longer than the close timeout, 20 seconds, exits by itself, and the supervisor kills it.

What a plugin saves goes in `plugin/data/<id>/` in the data directory, which `Daemon.dataDir` returns. It is outside
`plugin/installed/`, so installing a new version of the plugin leaves it alone.

The fork's IPC channel carries a `Channel` over an `IpcWire`, so it uses the `advanced` serialization and nothing else
may send over it. The supervisor registers the channel with the daemon, which serves the host every service a WebSocket
client gets; the daemon mints even stream ids here too. The host calls `WatchSettings` and enables its plugins once
the first settings arrive, so a plugin never sees defaults. Each later response replaces `Daemon.settings.daemon` and
calls the enabled plugins' `onDaemonSettingsChange`. A host whose watch fails disables its plugins and exits with 1,
which the supervisor counts as a crash.

A plugin's frontend part reaches its daemon part through `PluginService`, which carries payloads only the plugin reads.
The daemon serves it to WebSocket clients, never to the host, and `PluginServiceImpl` passes each call and stream on to
the same service on the host's channel. It fails with `UNAVAILABLE` while no host runs. In the host, `DaemonManager`
serves it: it finds the handler the plugin added with `handleCall` or `handleStream` by the plugin's id and the method,
and fails with `UNIMPLEMENTED` if there is none. While the plugins are being enabled, it waits for a handler that is not
added yet. Disposing a handler's scope aborts the signal of its running calls and streams and fails them with
`UNAVAILABLE`. An error a handler throws reaches the frontend part as `UNKNOWN` with its message: the daemon shares no
modules with its plugins, so a plugin cannot choose the code.

The host serves `PluginHostService` to the daemon alone, with the agents its plugins added. The daemon watches them and
serves them to WebSocket clients through `AgentService`, whose `WatchAgents` outlives the host: the list is empty while
no host runs. A terminal's first start asks the host for its agent's command through `GetAgentCommand`, which waits for
an agent that is not added yet while the plugins are being enabled. A plugin's `setStatus` and `setResume`, and the
methods that delete them, call `TerminalService`, so a status and a resume command are the terminal's, whichever program
runs in it. The sessions a plugin reads are the terminals that have an agent.

## Terminals

A terminal is a row of the `terminal` table; its shell is a process the daemon runs for it, started by the first
`AttachTerminal` and never by `CreateTerminal`. `GetDefaultShell` returns the shell it is when the settings name none.
A terminal's program runs without a shell, so the terminal ends with it. An agent is typed into the user's shell at the
first prompt instead, so the user is back in the shell once it ends. Only the terminal's first start types it: a later
one types the resume command `SetProgramResume` saved to the row, or starts the shell alone if there is none. A terminal
with a program runs the resume command in its place. Each shell in `src/terminal/integrations/` quotes the command line
its own way. If the user's shell is not one of them, the agent runs in zsh on macOS, bash on Linux and PowerShell on
Windows.
`src/terminal/shell.ts` pairs the pseudoterminal (`@lydell/node-pty`) with a headless xterm (`@xterm/headless`) that
keeps the buffer, so an attaching client gets the shell's size, the number of clients, one serialized snapshot
(`@xterm/addon-serialize`) and then the live output. The attach that starts the shell may give variables, which go over
the settings' and under the terminal's own. An attach to a running shell changes nothing. Every client is told of a
resize and of a client attaching or detaching. `src/terminal/shells.ts` is the registry the service builds over them: it
saves a running shell's buffer to the row shortly after each output and on exit. The service's `killWorkspace` is what
the project service calls before deleting a workspace, and its `close` is what the daemon's close awaits before the
database. A shell that the daemon's own close kills leaves no exit on the row, so after a restart the terminal is
`stopped` and the next attach writes a `daemon restarted` marker between the old buffer and the new shell.

## Settings

`SettingsService` keeps the settings in `settings.json` in the config directory, as `DaemonSettings` from
`@elsewise/plugin` reads them: a missing or invalid value takes its default. `UpdateSettings` edits the file itself and
keeps the keys the schema does not know. An update gives a setting a value or unsets it, which removes it from the file
so that it takes its default. It refuses the whole call if a path is neither a setting nor under a key of a record
setting, if an update has no value, or if a value is one the setting refuses without its fallback. The file is read at
start-up, so a hand edit takes effect when the daemon restarts.

Each service takes a getter for its section of the settings. A method calls it once, at its start, and uses that copy
throughout, so a change never reaches an operation halfway. A limit applies from the next call, and a poll interval, a
debounce or a terminal stream's max queued bytes from the next watch or attach. A new terminal takes the default name,
and a new shell the shell, the variables, the scrollback and the save delay, and `createDaemon` hands running shells a
changed scrollback. It also has the directory watcher read its excluded patterns again, and the watcher watches again
the roots whose patterns differ. The plugin host takes the crash limits and its close timeout when it starts, and the
supervisor kills it on that same timeout. The login shell's environment timeout applies from the daemon's next start.
Tests set the settings by writing `settings.json` before the daemon starts.

### Plugin settings

A plugin's settings are the JSON object in `plugin/<id>/settings.json` in the config directory, whose shape is the
plugin's own. `GetPluginSettings` returns the file and `UpdatePluginSettings` edits it as `UpdateSettings` edits the
daemon's, without a schema to refuse a path or a value. Nothing watches the file, so a hand edit is not reported.
`WatchPluginSettings` sends a plugin's settings after each `UpdatePluginSettings` that changes them, and nothing when
it starts. The plugin host reaches the first two through `Settings.pluginDaemon` and `updatePluginDaemon`, and watches
from its start to call the plugin's own `onPluginDaemonSettingsChange`.

### Project settings

A workspace's project settings are the `ProjectSettings` in its own `.elsewise/settings.json`, the copy its branch has
checked out. No other workspace's file is read in its place, so a workspace without the file has none.
`SettingsService` serves them: `WatchProjectSettings` reads the file again whenever it or its folder changes, by hand
or by git, and every `fileSystem.pollInterval`, which is what reaches a root the watcher cannot watch.
`GetProjectSettings` reads it once, which the plugin host reaches through `Settings.project`.
`UpdateProjectSettings` edits it as `UpdateSettings` edits the daemon's, where unsetting a setting makes it inherited.
`src/settings/updates.ts` holds what the two share.

A plugin's project settings are the JSON object in the workspace's `.elsewise/plugin/<id>/settings.json`.
`GetPluginProjectSettings` and `UpdatePluginProjectSettings` are to it what `GetPluginSettings` and
`UpdatePluginSettings` are to the plugin's file in the config directory, and nothing watches it either. The plugin host
reaches both through `Settings.pluginProject` and `updatePluginProject`.

The directory watcher asks for a root's excluded patterns when it starts watching it: the project settings'
`fileSystem.exclusions` of the root if it sets one, otherwise the daemon's. It asks again when the root's file changes.

## Imports

No aliases. Every import inside the package is relative, including tests reaching back into `src/`.

## Ordering

Exported declarations come first in a file, and the private helpers they call go below them. In a class, `#private`
members go after the public ones.

## Database

One SQLite file, `elsewise.db` in the data directory, read through Kysely. `database/schema.sql` is the schema as it
should be and is edited by hand; `database/migrations/` is how a database gets there and is written by Atlas:

```sh
pnpm --filter @elsewise/daemon migration v0_2_0     # after editing schema.sql; then `pnpm generate` to embed it
pnpm --filter @elsewise/daemon migration:check      # fails unless the migrations add up to schema.sql
```

A migration is named after the daemon version that ships it, `v<major>_<minor>_<patch>`; Atlas prefixes a timestamp it
needs for ordering, so the file is `<timestamp>_v0_2_0.sql`. Never edit a migration that is on `main`; add the next one.
The daemon applies the migrations itself at start-up (`src/database/migrate.ts`, recording them in
`schema_revision`), so Atlas is a development tool only and the bundle never needs it.

Queries live in a feature's `store.ts` and are typed against `src/gen/database.ts`. Tests open `:memory:` databases;
there is nothing to run in a container.

## Generated code

Never hand-edit; Biome excludes `src/gen/`. `prepare` regenerates on install. `pnpm generate` runs two generators:
`buf generate` for the protobuf-es bindings, and `scripts/codegen.ts`, which embeds `database/migrations/*.sql` into
`src/gen/migrations.ts` (the bundle ships no loose files) and runs kysely-codegen over a migrated in-memory database
into `src/gen/database.ts`.

## Comments

Same conventions as `apps/web/`: `//` for normal comments, `/** … */` only for doc comments, prose wrapped at 120
columns by hand. Keep comments in test files to a minimum.
