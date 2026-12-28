# Elsewise

Rules for the whole repository. Each package's own `AGENTS.md` adds to these.

## Rules

- **There is no standalone web version.** Elsewise ships as the desktop app, and `apps/web` is its renderer.
- **Nothing has shipped.** Change a contract, schema or stored format outright; there is no compatibility to keep.
- **Mark stopgaps with `// TODO:`.** Code standing in for a missing mechanism, or working around another library's bug,
  says what replaces it: `// TODO: Bind through a terminal command once commands have a terminal scope.`
- **Never throw inside a `try` that its own `catch` receives.** A `try` wraps only the call that can fail. What the
  code throws itself goes before or after the block, where it does not pass through the `catch`.
- **Compare values with `isEqual` from `@elsewise/otherwise`.** It compares objects, arrays, maps, sets and bytes by
  what they hold. Never compare `JSON.stringify` output or write a `sameX` function.
  * An instance of a class is only equal to itself, unless the class has an `equals(other)` method, which `isEqual`
    calls.
  * `isEqual(undefined, undefined)` is `true`. Check for `undefined` first where two missing values must differ.
- **Sort with the comparators from `@elsewise/core`.** `by` compares items by what its selector returns, `chain` tries
  each comparator until one tells the items apart, and `descending` reverses one:
  `groups.sort(chain(by(({ order }) => order ?? Number.POSITIVE_INFINITY), by(({ id }) => id, text)))`.
  * `by` compares numbers by value and strings by code unit. Pass `text` for strings the user reads.
  * Destructure in the selector: `by(({ root }) => root)`, never `by((root) => root.root)`.
  * Never write `a < b ? -1 : 1`, which is never 0, or subtract values that may both be infinite, which is `NaN`.
  * A bare `.sort()` on strings and a comparator over one number, `(a, b) => a.from - b.from`, stay as they are.
- **Leave code that reads on its own uncommented.** Never add a comment that restates what the code beneath it does.
  A comment is for what the code cannot show: why it is this way, or what breaks when it changes. When unsure, leave
  it out.
- **Write a doc comment over three lines**, even a single sentence: `/**`, then ` * The text.`, then ` */`. Never
  `/** The text. */` on one line.
- **Make a private member `#x`.** Never `private x`. Only a constructor is `private`, since it cannot be `#`.
  `protected` stays for what a subclass uses. Declare a field in the class body, never as a constructor parameter
  property.
- **Name reads and writes the same way everywhere.**
  * A read is named after what it returns: `settings.frontend`, `projects.layout()`. No `get` or `load` prefix.
  * `get(id)` and `list()` are only for an object named after the thing: `plugins.get(id)`.
  * `setX` replaces the whole value. Never `saveX`.
  * `updateX` replaces part of the value and leaves the rest as is.
  * `deleteX` deletes it.
  * An IPC channel is named after its bridge method: `settings:set-frontend`.
  * RPCs follow `proto/AGENTS.md`.
- **Name events and their listeners the same way everywhere.**
  * A listener is a function called when an event occurs. Never a hook, an observer, a subscriber or a callback.
  * `onX` is where a listener goes: a `Plugin`'s `onThemeChange`, a component's `onChange`, or a method that takes one,
    `docks.onPanelOpen(listener)`.
  * A method that takes a listener returns a function that removes it: a `Disposable` if plugins can call it, otherwise
    `() => void`, which an effect can return. A bridge method returns nothing, since its listener lasts as long as the
    window.
  * What `onX(listener)` returns is held as `unsubscribe`.
  * The listeners are kept in `listeners`, or `xListeners` when an object has several sets.
  * `notify` calls the listeners. Never `emit`, `publish` or `announce`.
  * Docs and test names say "calls": ``Calls `listener` when a panel opens.``, `calls listener with each new theme`.
- **Order tests like the code they check.** The `describe` blocks of `auth.test.ts` follow the order of the functions in
  `auth.ts`.
- **Name a branch `<type>/<slug>`**, with the slug in kebab case and leading with the area when one fits:
  `feature/daemon-exec`, `fix/terminal-resize`, `refactor/proto-naming-consistency`. The type is one of:
  * `feature`: new functionality.
  * `fix`: a bug fix.
  * `refactor`: restructuring or renaming code, contracts included, without changing behaviour.
  * `chore`: dependencies, configuration and tooling.
  * `docs`: documentation only.
  * `ci`: the GitHub workflows.
