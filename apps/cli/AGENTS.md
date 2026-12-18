# CLI

The `elsewise` command. It will reach the daemon from inside an Elsewise terminal; today it is a scaffold with one
command, `hello`.

The marketplace command line is `ewp`, in `apps/ewp/`.

Run pnpm from the **repo root**: `pnpm --filter @elsewise/cli <script>`.

## Layout

| Path                     | What it is                                                                       |
|--------------------------|----------------------------------------------------------------------------------|
| `src/main.ts`            | The entry point: builds the program and parses `process.argv`.                   |
| `src/program.ts`         | `createProgram` builds the `elsewise` command and registers every subcommand.    |
| `src/commands/<name>.ts` | One subcommand per file, exporting a `register<Name>` that adds it to a program. |
| `src/error.ts`           | `CliError`, which `main.ts` reports by its message and exits with status 1.      |
| `src/**/*.test.ts`       | A module's tests, beside it: they parse arguments through `createProgram`.       |
| `tsdown.config.ts`       | Bundles `src/main.ts` into `dist/elsewise.js`, which `bin` points at.            |

## Stack

- **commander** parses the command line. Adding a command means a file under `src/commands/` and one `register` line
  in `program.ts`.

`pnpm dev <args>` runs the sources through tsx. `pnpm build` writes `dist/elsewise.js`, with the dependencies left as
imports for the package manager to install.

## Output

A command's result goes to stdout through `process.stdout.write`, so it can be piped. An error goes to stderr.

## Imports

No aliases. Every import inside the package is relative, without the extension.

## Ordering

Exported declarations come first in a file, and the private helpers they call go below them.
