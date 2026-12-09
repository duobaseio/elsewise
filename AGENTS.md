# Elsewise

Rules for the whole repository. Each package's own `AGENTS.md` adds to these.

## Rules

- **There is no standalone web version.** Elsewise ships as the desktop app, and `apps/web` is its renderer.
- **Nothing has shipped.** Change a contract, schema or stored format outright; there is no compatibility to keep.
- **Mark stopgaps with `// TODO:`.** Code standing in for a missing mechanism, or working around another library's bug,
  says what replaces it: `// TODO: Bind through a terminal command once commands have a terminal scope.`
- **Never throw inside a `try` that its own `catch` receives.** A `try` wraps only the call that can fail. What the
  code throws itself goes before or after the block, where it does not pass through the `catch`.
- **Write a doc comment over three lines**, even a single sentence: `/**`, then ` * The text.`, then ` */`. Never
  `/** The text. */` on one line.
- **Name reads and writes the same way everywhere.**
  * A read is named after what it returns: `settings.frontend`, `projects.layout()`. No `get` or `load` prefix.
  * `get(id)` and `list()` are only for an object named after the thing: `plugins.get(id)`.
  * `setX` replaces the whole value. Never `saveX`.
  * `updateX` replaces part of the value and leaves the rest as is.
  * `deleteX` deletes it.
  * An IPC channel is named after its bridge method: `settings:set-frontend`.
  * RPCs follow `proto/AGENTS.md`.
- **Name a branch `<type>/<slug>`**, with the slug in kebab case and leading with the area when one fits:
  `feature/daemon-exec`, `fix/terminal-resize`, `refactor/proto-naming-consistency`. The type is one of:
  * `feature`: new functionality.
  * `fix`: a bug fix.
  * `refactor`: restructuring or renaming code, contracts included, without changing behaviour.
  * `chore`: dependencies, configuration and tooling.
  * `docs`: documentation only.
  * `ci`: the GitHub workflows.
