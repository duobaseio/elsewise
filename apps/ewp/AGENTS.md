# CLI

The `ewp` command. It will publish a plugin to the marketplace; today it signs in to the Elsewise service with
`login`, `logout` and `whoami`.

The name `elsewise` is kept for the command line that talks to the daemon.

Run pnpm from the **repo root**: `pnpm --filter @elsewise/ewp <script>`.

## Layout

| Path                     | What it is                                                                       |
|--------------------------|----------------------------------------------------------------------------------|
| `src/main.ts`            | The entry point: builds the program and parses `process.argv`.                   |
| `src/program.ts`         | `createProgram` builds the `ewp` command and registers every subcommand.         |
| `src/commands/<name>.ts` | One subcommand per file, exporting a `register<Name>` that adds it to a program. |
| `src/env.ts`             | `env`, the only place that reads an environment variable.                        |
| `src/auth.ts`            | The service's auth calls: the device flow, issuing an API key and whose it is.   |
| `src/credentials.ts`     | The sign-ins saved on disk, one for each service origin.                         |
| `src/error.ts`           | `CliError`, which `main.ts` reports by its message and exits with status 1.      |
| `src/**/*.test.ts`       | A module's tests, beside it: they parse arguments through `createProgram`.       |
| `tsdown.config.ts`       | Bundles `src/main.ts` into `dist/ewp.js`, which `bin` points at.                 |

## Stack

- **commander** parses the command line. Adding a command means a file under `src/commands/` and one `register` line
  in `program.ts`.
- **Zod** validates what comes in: an argument or option through its commander parser, which throws
  `InvalidArgumentError` so commander reports it, and a prompt through its `validate`.
- **@clack/prompts** asks for what the command line left out. A cancelled prompt exits with status 1.
- **Better Auth's client** calls the service's `/auth/*` routes. It is a dev dependency, so that the build bundles the
  part of it the command line uses instead of having every install fetch the whole package.
- **`@elsewise/service`** calls every other route, through the client generated from the service's OpenAPI document. A
  route is never called with a hand-written `fetch`.

`pnpm dev <args>` runs the sources through tsx, with the variables in `.env` when there is one. `pnpm build` writes
`dist/ewp.js`, with the dependencies left as imports for the package manager to install and the dev dependencies
it imports bundled in.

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

Sign-ins are kept in `credentials.json` under `ewpConfigDir()`, readable by the user alone and keyed by the origin that
issued them, so a local service and the hosted one do not share one.

## Environment

Every variable is read through `env` in `src/env.ts`, which validates them with Zod and returns them typed. A new
variable is added to its schema and to `.env.example`, never read from `process.env` elsewhere.

| Variable           | What it is                                                                  |
|--------------------|-----------------------------------------------------------------------------|
| `ELSEWISE_API_URL` | The origin of the Elsewise service. Defaults to `https://api.elsewise.dev`. |
| `ELSEWISE_TOKEN`   | An API key used in place of the saved one, for CI. Unset by default.        |

## Planned: credentials for publishing

Nothing below is built. `publish` does not exist yet, and neither do the service's routes for it.

1. **Publishing takes an API key and nothing else.** `currentKey` in `src/credentials.ts` is what `publish` will send:
   the key in `ELSEWISE_TOKEN` before the saved one. A 401 means the key expired, and the person signs in again.
2. **CI passes a longer-lived key in `ELSEWISE_TOKEN`**, created in the web app with the same scope.
3. **A theft is visible and reversible.** The organization is told of every publish, a published version cannot be
   replaced, and the web app lists the keys and revokes them.
4. **Later, CI publishes without a secret.** A GitHub workflow proves which repository it runs for through OIDC, and
   the service checks that against the plugin's settings.

The saved key stays in a file. The OS keychain is left out until someone needs it: it costs native code and a fallback
for machines without one, and the key it would guard can only publish and expires within hours.

## Output

A command's result goes to stdout through `process.stdout.write`, so it can be piped; prompts and everything else
are clack's.

## Imports

No aliases. Every import inside the package is relative, without the extension.

## Ordering

Exported declarations come first in a file, and the private helpers they call go below them.

## Comments

Same conventions as `apps/web/`: `//` for normal comments, `/** … */` only for doc comments, prose wrapped at 120
columns by hand. Keep comments in test files to a minimum.
