# CLI

The `ewp` command. It creates a plugin with `init`, signs in to the Elsewise service with `login`, `logout` and
`whoami`, builds a plugin and packs it into the bundles the marketplace takes with `pack`, and publishes them with
`publish`.

The name `elsewise` is kept for the command line that talks to the daemon.

Run pnpm from the **repo root**: `pnpm --filter @elsewise/ewp <script>`.

## Layout

| Path                     | What it is                                                                       |
|--------------------------|----------------------------------------------------------------------------------|
| `src/main.ts`            | The entry point: builds the program and parses `process.argv`.                   |
| `src/program.ts`         | `createProgram` builds the `ewp` command and registers every subcommand.         |
| `src/commands/<name>.ts` | One subcommand per file, exporting a `register<Name>` that adds it to a program. |
| `src/commands/init/`     | `init`: `command.ts` registers it, `init.ts` fills in what `starter.ts` copies.  |
| `src/commands/pack/`     | `pack`: `command.ts` registers it, `pack.ts` packs, `validation.ts` refuses.     |
| `src/commands/publish/`  | `publish`: `command.ts` registers it, `publish.ts` uploads and publishes.        |
| `src/env.ts`             | `env`, the only place that reads an environment variable.                        |
| `src/auth.ts`            | The service's auth calls: the device flow, issuing an API key and whose it is.   |
| `src/credentials.ts`     | The sign-ins saved on disk, one for each service origin.                         |
| `src/error.ts`           | `CliError`, and `messageOf`, which `main.ts` prints before it exits with 1.      |
| `src/run.ts`             | `run` starts another program and throws a `CliError` when it fails.              |
| `src/step.ts`            | `step` shows what a command is waiting for.                                      |
| `src/links.ts`           | The links the command line prints.                                               |
| `src/**/*.test.ts`       | A module's tests, beside it. A command's run it through `createProgram`.         |
| `tsdown.config.ts`       | Bundles `src/main.ts` into `dist/ewp.js`, and copies the starter beside it.      |

## Stack

- **commander** parses the command line. Adding a command means a file under `src/commands/` and one `register` line
  in `program.ts`. A command that needs more than one file gets a folder there, with `register<Name>` in `command.ts`.
- **Zod** validates what comes in: an argument or option through its commander parser, which throws
  `InvalidArgumentError` so commander reports it, and a prompt through its `validate`.
- **@clack/prompts** asks for what the command line left out. A cancelled prompt exits with status 1.
- **Better Auth's client** calls the service's `/auth/*` routes. It is a dev dependency, so that the build bundles the
  part of it the command line uses instead of having every install fetch the whole package.
- **`@elsewise/service`** calls every other route, through the client generated from the service's OpenAPI document. A
  route is never called with a hand-written `fetch`.
- **tar** writes the bundles.

`pnpm dev <args>` runs the sources through tsx, with the variables in `.env` when there is one. `pnpm build` writes
`dist/ewp.js`, with the dependencies left as imports for the package manager to install and the dev dependencies
it imports bundled in.

## Creating a plugin

`init [id] [folder]` copies `plugins/starter` into a new folder with the plugin's name. It asks for the id when it is
left out, and refuses a folder that has anything but `.git` in it.

It also asks whether the plugin has a daemon part, unless `--daemon` or `--no-daemon` says so. Without a terminal to ask
in, the plugin has only a frontend part. Its `main.ts` is then the one in `init.ts`, as the starter's calls the daemon.

It asks whether to create a git repository too, unless `--git` or `--no-git` says so. Without a terminal, it creates
none.

It then runs `pnpm install` in the new folder. When that or `git init` fails, the files are kept and `init` only warns.

The build copies the starter into `dist/starter/`, so a plugin starts from the one its `ewp` was released with. Run
from source, `init` reads `plugins/starter` itself. `starter.ts` leaves out the lockfile and the repo's own docs, which
do not fit a new plugin, and every dotfile, since a `.env` in the starter would ship with `ewp`. `init` writes a
`.gitignore` of its own. Any other file added to the starter is copied.

`init` puts the plugin's id and names in place of the starter's, and a version of each `@elsewise/*` package in place
of its link to this repo. The version is the one in the package's `package.json` when `ewp` is built, so release the
packages before `ewp`. The `description` and `topics` describe the starter, so `init` replaces them with a general
description, which publishing requires, and no topics. It sets each JSON field by name and leaves the code alone, so
the starter's code never mentions the starter.

## Signing in

The command line never keeps a session. `login` runs the OAuth device flow against the service as the client
`elsewise-cli`: it asks for a code, opens the browser on the page that approves it and polls until the service hands
over a session token. It spends that token at once on `POST /v1/auth/api-keys`, asking for a key that can only publish
(`marketplace:publish`) and expires in 12 hours, then ends the session.

The key is what stays on disk, and it is sent in the `x-api-key` header. It works only on the routes that take a key,
so it cannot issue another key or revoke itself. That shapes the other two commands:

- **`whoami` asks `GET /v1/auth/api-keys/current`** who the key acts as, and takes the key in `ELSEWISE_TOKEN` before
  the saved one. It prints the user, the start of the key with its name and where it came from, its scopes and its
  expiry. A saved key past its expiry counts as signed out without a request.
- **`logout` forgets the key** and leaves it to expire, as revoking one takes a session.

`login` and `logout` act on the saved key alone, and warn when `ELSEWISE_TOKEN` is set that its key is the one used.
`login` says how long the key lasts, and `logout` that it works until then.

Sign-ins are kept in `credentials.json` under `ewpConfigDir()`, readable by the user alone and keyed by the origin that
issued them, so a local service and the hosted one do not share one.

## Packing

`pack [folder]` builds the plugin, then packs `<folder>/dist/` into `<folder>/dist/bundles/`: `frontend.tgz`, and for a
daemon part a `daemon-<target>.tgz`, or `daemon-universal.tgz` when the manifest has no `daemon.targets`. A bundle holds
`manifest.json` and the part's folder. `frontend.tgz` also holds the plugin's `README.md`: the marketplace takes the
readme from there, and refuses a daemon bundle with a different one.

A daemon part is packed only for the target this machine is, since native code is built where it runs. The author packs
the others on another machine or in CI, or forces them with `--target`, once for each.

It builds with the command in `elsewise.build` of the plugin's `package.json`, or else with `node --run build` when
there is a `build` script, which works whatever package manager the plugin uses. A plugin with neither is packed as it
is, from `<folder>/dist/` when that has a `manifest.json` and from `<folder>` itself otherwise. Settings for packing go
in that `elsewise` object, never in `manifest.json`, which ships to users.

It refuses a folder that does not have both a `package.json` and a `manifest.json`, before it touches anything in it.

It refuses what the marketplace would refuse, so that a bad bundle is never uploaded: no `description` or `README.md`,
a blank `README.md`, a `manifest.json` or `README.md` that is not UTF-8, anything but files and folders, paths that
differ only in case, or a bundle, `manifest.json` or `README.md` over the size limits. It also refuses a missing main
module, which the marketplace does not notice, and a `.env`, `.envrc`, `.netrc` or `.npmrc`, since it may hold secrets.
A `.DS_Store`, `Thumbs.db` or `desktop.ini` is left out, and so is `dist/daemon/node_modules`.

The `dependencies` and `optionalDependencies` of the daemon part go into its bundle as `daemon/node_modules`. They are
read from `daemon/package.json`, or from the plugin's own `package.json` when it is a single package, and installed
fresh by `dependencies.ts` with `pnpm deploy`, at the versions in `pnpm-lock.yaml`. `pnpm install --frozen-lockfile
--lockfile-only` runs first, since `pnpm deploy` silently leaves out a dependency that is not in the lockfile. pnpm
before 12.8 ignores the platform it is given and installs this machine's packages, so an older one is refused.

Install scripts run only when packing for this machine, and `pack` warns about the ones that did not. Whether a package
works on a platform is up to the author. A universal bundle is refused when pnpm skipped a package made for another
platform or it has a `.node` file, since it would only run on some platforms.

The limits are the service's, in `bundle.ts` of its repository. Change them together.

## Publishing

`publish [folder]` runs `pack`, asks the service for a link to upload each bundle to, uploads them one at a time, and
tells the service to publish the version. The service checks the bundles before the version is public, and its reason
for refusing one is printed as it is. When that last request gets no answer or a server error, the version may be public
all the same, so `publish` says that instead of reporting a failure.

The links go straight to the storage, so a bundle is uploaded with `fetch` and the headers the service gave, never with
the API key.

A published version cannot be changed, so all its bundles are uploaded together: `publish` refuses a daemon part that is
not packed for every platform in `daemon.targets`.

`publish --bundles <folder>` publishes what `pack` made on several machines, without the plugin's folder. `bundles.ts`
reads the manifest from `frontend.tgz` and takes the daemon bundles it calls for. It refuses one that is missing, cannot
be read to its end or has a different manifest, which the marketplace refuses too.

It sends the key from `currentKey` in `src/credentials.ts`: the one in `ELSEWISE_TOKEN` before the saved one. Without a
key it stops before the build.

## Environment

Every variable is read through `env` in `src/env.ts`, which validates them with Zod and returns them typed. A new
variable is added to its schema and to `.env.example`, never read from `process.env` elsewhere.

| Variable           | What it is                                                                  |
|--------------------|-----------------------------------------------------------------------------|
| `ELSEWISE_API_URL` | The origin of the Elsewise service. Defaults to `https://api.elsewise.dev`. |
| `ELSEWISE_TOKEN`   | An API key used in place of the saved one, for CI. Unset by default.        |

## Planned: credentials for publishing

Nothing below is built.

1. **CI passes a longer-lived key in `ELSEWISE_TOKEN`**, created in the web app with the same scope.
2. **A theft is visible and reversible.** The organization is told of every publish, a published version cannot be
   replaced, and the web app lists the keys and revokes them.
3. **Later, CI publishes without a secret.** A GitHub workflow proves which repository it runs for through OIDC, and
   the service checks that against the plugin's settings.

The saved key stays in a file. The OS keychain is left out until someone needs it: it costs native code and a fallback
for machines without one, and the key it would guard can only publish and expires within hours.

## Output

Everything the command line prints goes through clack. Only a command's result goes to stdout (e.g. the bundles `pack`
made). Questions, steps, warnings and errors go to stderr, so they still show when stdout goes to a file.

A command says what it does before it waits for the service, through `step` in `src/step.ts`: a spinner in a terminal,
and a plain line anywhere else. Work that prints something itself, like a build, gets a `log.step` instead, since a
spinner would write over it.

Every request to the service ends after `REQUEST_TIMEOUT` from `src/auth.ts`, so that a service that does not answer
cannot hang a command. The two without a limit are an upload and the last request of `publish`, which take longer the
larger the bundles are.

`main.ts` prints a `CliError` and a system error (e.g. no permission to write a file) by their message alone. Any other
error is a bug in `ewp`, so it is printed with its stack trace and a link to report it.

`--help` shows examples for every command that takes arguments. The links it prints are in `src/links.ts`.

What a plugin's build prints goes straight to stderr, never through clack: catching it would hide a question the build
asks and mix up the order of its output and errors.

## Imports

No aliases. Every import inside the package is relative, without the extension.

## Ordering

Exported declarations come first in a file, and the private helpers they call go below them.

## Comments

Same conventions as `apps/web/`: `//` for normal comments, `/** … */` only for doc comments, prose wrapped at 120
columns by hand. Keep comments in test files to a minimum.
