# Packages

Shared Elsewise libraries.

| Package                                          | Path               | What it is                                                   |
|--------------------------------------------------|--------------------|--------------------------------------------------------------|
| [`@elsewise/bridge`](./bridge)                   | `bridge/`          | The contract between the UI and its embedder                 |
| [`@elsewise/components`](./components)           | `components/`      | Primitive UI components and design system                    |
| [`@elsewise/core`](./core)                       | `core/`            | Code shared by the frontend, desktop app and daemon          |
| [`@elsewise/daemon-plugin`](./daemon-plugin)     | `daemon-plugin/`   | The API for a plugin's daemon part.                          |
| [`@elsewise/frontend-plugin`](./frontend-plugin) | `frontend-plugin/` | The API for a plugin's frontend part.                        |
| [`@elsewise/otherwise`](./otherwise)             | `otherwise/`       | The state and events shared by Elsewise and its plugins      |
| [`@elsewise/otherwise`](./otherwise)             | `otherwise/`       | State and events that the host and plugins read and react to |
| [`@elsewise/plugin`](./plugin)                   | `plugin/`          | Types shared between a frontend and daemon parts of a plugin |
| [`@elsewise/service`](./service)                 | `service/`         | The client for the Elsewise service, generated from OpenAPI  |
| [`@elsewise/transport`](./transport/ts)          | `transport/ts/`    | The transport protocol implementation in TypeScript          |

## Running scripts

Run pnpm from the repo root, filtered to the package:

```bash
pnpm --filter @elsewise/bridge typecheck        # also: check
pnpm --filter @elsewise/components test         # also: typecheck, check, test:browser, test:visual
pnpm --filter @elsewise/core test               # also: typecheck, check
pnpm --filter @elsewise/daemon-plugin typecheck # also: check
pnpm --filter @elsewise/frontend-plugin test    # also: typecheck, check
pnpm --filter @elsewise/otherwise typecheck     # also: check
pnpm --filter @elsewise/otherwise test          # also: typecheck, check
pnpm --filter @elsewise/plugin test             # also: typecheck, check
pnpm --filter @elsewise/service typecheck       # also: check, generate, snapshot
pnpm --filter @elsewise/transport test          # also: typecheck, check, generate
```
