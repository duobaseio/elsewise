---
name: run-desktop
description: Launch and drive the real Elsewise Electron app with mouse and keyboard, take screenshots of it, and sample motion frame by frame. Use when asked to run, start or screenshot the desktop app, or to confirm that a UI change works in the app itself and not only in tests. Use it for anything that moves: drags, drops, cancels, animations.
---

Elsewise is an Electron app whose renderer is `apps/web`. Drive it through
`.claude/skills/run-desktop/driver.mjs`, which launches Electron with Playwright and takes commands over a socket.

A headless browser test is not this. A change that a person will look at in the app is checked here before it is
reported as working.

All paths are relative to the repository root.

## Build

The driver launches `apps/desktop/out-dev`, which `pnpm dev` builds. Without a previous `pnpm dev`, build it as
`apps/desktop/scripts/dev.mjs` does:

```bash
(cd apps/desktop && node scripts/bundle.mjs)
(cd apps/daemon && node scripts/build.mjs)
(cd apps/desktop && node scripts/copy-daemon.mjs)
```

## Run

Start a renderer and the driver, each in the background. The renderer has a port (43100) and a dependency cache of
its own, so it shares neither with a developer's `pnpm dev`. Set `ELSEWISE_RUN_PORT` for both to use another port. It
serves the working tree, so edits to `apps/web` show after a reload.

```bash
pnpm --filter @elsewise/web exec vite dev --config ../../.claude/skills/run-desktop/vite.config.mts   # background
node .claude/skills/run-desktop/driver.mjs serve                                                     # background
```

Stop both when done: `node $D quit`, then stop the renderer. Never leave them running after the task.

Then send commands, one per call. Each prints its result and exits.

```bash
D=.claude/skills/run-desktop/driver.mjs
node $D launch
node $D ss landing
node $D quit
```

The app runs with `HOME` set to `$TMPDIR/elsewise-run/home` (override the folder with `ELSEWISE_RUN_DIR`), so it
shares no projects, settings or state with the developer's own Elsewise, and both can run at once. The home survives
`quit`, so a project imported once is still there on the next `launch`. Screenshots land in
`$TMPDIR/elsewise-run/shots`. Read each screenshot after taking it.

## Commands

| Command | What it does |
|---|---|
| `launch` | Launches the app and waits for its window. |
| `quit` | Closes the app and stops the driver. |
| `reset` | Empties the app's home. Only before `launch`. |
| `seed` | Copies the developer's own Elsewise config and state into the app's home, without the Chromium profile. Only before `launch`. |
| `fixture` | Creates a git repository with `a.ts` to `f.ts` and prints its path. |
| `pick <path>[,<path>]` | Makes native open dialogs return these paths instead of showing. |
| `ss [name]` | Takes a screenshot. |
| `text [selector]` | Prints the inner text of the element, or of the page. |
| `eval <js>` | Evaluates an expression in the window and prints its JSON. |
| `main <js body>` | Runs a function body in the main process, with Electron's exports in scope. |
| `click <selector>` / `dblclick <selector>` | Clicks with the real mouse. Selectors are Playwright's: `text=a.ts`, `.dv-tab:has-text("a.ts")`. |
| `type <text>` / `press <key>` | Keyboard input. |
| `wait <selector>` | Waits up to 10 s for an element. |
| `hold <from> -> <to> [@across,down]` | Presses the mouse on `from` and moves it over `to` in steps, without releasing. `@0.5,0.9` aims that far across and down `to`. |
| `drop` | Releases the mouse. |
| `wheel <selector> <deltaY> [times]` | Turns the mouse wheel over the middle of the element. |
| `tabs` | Prints each dock tab strip: the title and position of every tab. |
| `frames <n> [command] :: <js>` | Runs the command, then samples the expression on each of the next `n` animation frames. |

## A workspace with two tab groups

```bash
node $D launch
node $D pick "$(node $D fixture)"
node $D click 'button[aria-label="Add project"]'
node $D click 'text=Import project…'
for f in a b c d e; do node $D dblclick "text=$f.ts"; done
node $D hold '.dv-tab:has-text("d.ts") -> .dv-content-container @0.5,0.9'
node $D drop
node $D hold '.dv-tab:has-text("e.ts") -> .dv-tab:has-text("d.ts")'
node $D drop
node $D tabs
```

On a later `launch` the project is already there: `node $D click 'a:has-text("project")'` opens its workspace with the
tabs as they were left.

## Motion

A screenshot or an end state does not show what moved in between, and neither does a check that an element has an
animation. Sample every element's position on every frame and read the numbers:

```bash
node $D hold '.dv-tab:has-text("a.ts") -> .dv-tab:has-text("e.ts")'
node $D frames '24 press Escape :: [...document.querySelectorAll(".dv-tab")].map(t => t.textContent.trim() + ":" + Math.round(t.getBoundingClientRect().left) + "," + Math.round(t.getBoundingClientRect().top)).join(" ")'
```

A slide shows as a position that changes a little on each frame. A jump shows as one frame. Motion on the wrong axis
shows as a coordinate that should have stayed put.

## Gotchas

- **The app opens on the project list.** A relaunch does not return to the last workspace. Click the workspace's link.
- **Importing a folder needs a git repository.** A plain folder fails with "not a git repository". `fixture` makes one.
- **Adding a project opens a native dialog**, which Playwright cannot reach. Run `pick` first.
- **The window shows on the developer's screen and takes focus.** There is no virtual display on macOS.
- **A driver that was edited must be restarted.** `quit`, then `serve` again. The app's home is kept.
- **`seed` copies real projects.** The driven app's daemon then reads and writes the developer's real repositories.
  Prefer `fixture`.
- **`frames` counts display frames.** On a 120 Hz display 24 frames are 200 ms.
