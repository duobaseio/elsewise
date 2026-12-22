// Drives the Elsewise desktop app through Playwright's Electron support.
//
//   node driver.mjs serve            launches the app and serves commands until `quit`
//   node driver.mjs <command> [...]  sends one command to the running driver and prints its output
//
// The app runs with HOME set to a folder of its own, so it never shares state with a developer's Elsewise.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const REPO = path.resolve(import.meta.dirname, '../../..');
const DESKTOP = path.join(REPO, 'apps/desktop');
const STATE = process.env.ELSEWISE_RUN_DIR || path.join(os.tmpdir(), 'elsewise-run');
const HOME = path.join(STATE, 'home');
const SHOTS = path.join(STATE, 'shots');
const SOCKET = path.join(STATE, 'driver.sock');
const RENDERER_URL = `http://localhost:${process.env.ELSEWISE_RUN_PORT ?? 43100}`;

// Where the app keeps its config and data under a home folder, per platform.
const APP_DIRS = {
  darwin: ['Library/Application Support/io.duobase.elsewise-dev'],
  linux: ['.config/elsewise-dev', '.local/share/elsewise-dev'],
}[process.platform] ?? [];

// What `seed` copies of each. The Chromium profile is large and is rebuilt on launch.
const SKIPPED = /(^|[\\/])chromium([\\/]|$)/;

if (process.argv[2] === 'serve') {
  await serve();
} else if (process.argv.length > 2) {
  await send(process.argv.slice(2).join(' '));
} else {
  console.log('usage: node driver.mjs serve | node driver.mjs <command> [...]   (try: help)');
}

async function send(line) {
  const socket = net.connect(SOCKET);
  socket.on('error', () => {
    console.log(`ERROR: no driver is serving at ${SOCKET}. Start one with: node driver.mjs serve`);
    process.exit(1);
  });
  socket.end(`${line}\n`);
  for await (const chunk of socket) {
    process.stdout.write(chunk);
  }
}

async function serve() {
  const require = createRequire(path.join(DESKTOP, 'package.json'));
  const { _electron } = require('playwright');
  const electronPath = require('electron');

  mkdirSync(SHOTS, { recursive: true });
  mkdirSync(HOME, { recursive: true });
  rmSync(SOCKET, { force: true });

  let app = null;
  let page = null;

  const commands = {
    help: () => Object.keys(commands).join(', '),

    // Copies the developer's own Elsewise config and state into the driven app's home. Only before `launch`.
    seed() {
      if (app) {
        return 'ERROR: seed before launch';
      }
      for (const dir of APP_DIRS) {
        const from = path.join(os.homedir(), dir);
        if (existsSync(from)) {
          cpSync(from, path.join(HOME, dir), { recursive: true, filter: (source) => !SKIPPED.test(path.relative(from, source)) });
        }
      }
      return `seeded ${HOME}`;
    },

    // Empties the driven app's home. Only before `launch`.
    reset() {
      if (app) {
        return 'ERROR: reset before launch';
      }
      rmSync(HOME, { recursive: true, force: true });
      mkdirSync(HOME, { recursive: true });
      return `emptied ${HOME}`;
    },

    async launch() {
      if (app) {
        return 'already launched';
      }
      try {
        await fetch(RENDERER_URL);
      } catch {
        return `ERROR: no renderer at ${RENDERER_URL}. Start it as SKILL.md says under "Run".`;
      }
      if (!existsSync(path.join(DESKTOP, 'out-dev/main/index.js')) || !existsSync(path.join(DESKTOP, 'out-dev/daemon/daemon.mjs'))) {
        return 'ERROR: apps/desktop/out-dev is missing. See "Build" in SKILL.md.';
      }

      app = await _electron.launch({
        executablePath: electronPath,
        args: ['out-dev/main/index.js'],
        cwd: DESKTOP,
        env: { ...process.env, HOME, ELECTRON_RENDERER_URL: RENDERER_URL },
        timeout: 30_000,
      });
      page = await app.firstWindow();
      await page.waitForSelector('#root > *, #app > *, body > div', { timeout: 30_000 });
      return `launched ${page.url()}`;
    },

    async ss(name) {
      const file = path.join(SHOTS, `${name || `ss-${Date.now()}`}.png`);
      await page.screenshot({ path: file });
      return `screenshot: ${file}`;
    },

    // Evaluates a JavaScript expression in the window and prints its JSON.
    eval: async (expression) => JSON.stringify(await page.evaluate(expression), null, 1),

    // Evaluates the body of `({ app, BrowserWindow, dialog, ... }) => { ... }` in the main process.
    main: async (body) =>
      JSON.stringify(await app.evaluate(new Function('electron', `with (electron) { ${body} }`)), null, 1),

    text: async (selector) =>
      page.evaluate((s) => (s ? document.querySelector(s) : document.body)?.innerText ?? '(null)', selector || null),

    async click(selector) {
      await page.locator(selector).first().click({ timeout: 10_000 });
      return `clicked ${selector}`;
    },

    async dblclick(selector) {
      await page.locator(selector).first().dblclick({ timeout: 10_000 });
      return `double-clicked ${selector}`;
    },

    async type(text) {
      await page.keyboard.type(text, { delay: 20 });
      return 'typed';
    },

    async press(key) {
      await page.keyboard.press(key);
      return `pressed ${key}`;
    },

    async wait(selector) {
      await page.waitForSelector(selector, { timeout: 10_000 });
      return `found ${selector}`;
    },

    // Presses the mouse on the middle of `from` and moves it over `to` in steps, without releasing:
    // `hold <from> -> <to>`, or `hold <from> -> <to> @0.5,0.9` for a point that far across and down `to`.
    // Follow with `drop`, or `press Escape` to cancel.
    async hold(args) {
      const [from, rest] = args.split(/\s+->\s+/);
      const [to, at = '0.5,0.5'] = rest.split(/\s+@/);
      const [across, down] = at.split(',').map(Number);
      const start = await point(from, 0.5, 0.5);
      const end = await point(to, across, down);
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      await page.mouse.move(end.x, end.y, { steps: 20 });
      await page.waitForTimeout(500);
      return `holding ${from} over ${to}`;
    },

    // Turns the mouse wheel over the middle of an element: `wheel <selector> <deltaY> [times]`.
    async wheel(args) {
      const [, selector, deltaY, times = '1'] = /^(.*?)\s+(-?\d+)(?:\s+(\d+))?$/.exec(args) ?? [];
      const at = await point(selector, 0.5, 0.5);
      await page.mouse.move(at.x, at.y);
      for (let turn = 0; turn < Number(times); turn++) {
        await page.mouse.wheel(0, Number(deltaY));
        await page.waitForTimeout(16);
      }
      return `wheeled ${selector} by ${deltaY} x ${times}`;
    },

    async drop() {
      await page.mouse.up();
      return 'dropped';
    },

    // Runs a command, then samples a JavaScript expression on every animation frame: `frames 30 press Escape :: <js>`.
    // Motion is only proven by its frames: a screenshot or an end state says nothing about what moved in between.
    async frames(args) {
      const [head, expression] = args.split(/\s+::\s+/);
      const [count, ...command] = head.split(/\s+/);
      await page.evaluate(
        ([n, source]) => {
          const sample = new Function(`return (${source});`);
          window.__frames = [];
          window.__sampling = new Promise((resolve) => {
            const tick = () => {
              window.__frames.push(sample());
              if (window.__frames.length < n) {
                requestAnimationFrame(tick);
              } else {
                resolve();
              }
            };
            requestAnimationFrame(tick);
          });
        },
        [Number(count), expression],
      );
      const output = command.length > 0 ? await run(command.join(' ')) : '';
      await page.evaluate(() => window.__sampling);
      const frames = await page.evaluate(() => window.__frames);
      return [output, ...frames.map((frame, index) => `f${index} ${JSON.stringify(frame)}`)].filter(Boolean).join('\n');
    },

    // The title and position of each tab in each dock tab strip, one strip per line.
    tabs: () =>
      page.evaluate(() =>
        [...document.querySelectorAll('.dv-tabs-container')]
          .map((strip) =>
            [...strip.querySelectorAll('.dv-tab')]
              .map((tab) => {
                const { left, top } = tab.getBoundingClientRect();
                return `${tab.textContent?.trim()}@${Math.round(left)},${Math.round(top)}`;
              })
              .join('  '),
          )
          .join('\n'),
      ),

    // Makes every native open dialog return `paths`, comma separated, instead of showing.
    async pick(paths) {
      await app.evaluate(({ dialog }, filePaths) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths });
      }, paths.split(','));
      return `open dialogs return ${paths}`;
    },

    // Creates a git repository with six files to import as a project, and prints its path.
    fixture() {
      const project = path.join(STATE, 'project');
      if (!existsSync(project)) {
        mkdirSync(project, { recursive: true });
        for (const name of ['a', 'b', 'c', 'd', 'e', 'f']) {
          writeFileSync(path.join(project, `${name}.ts`), `export const ${name} = 1;\n`);
        }
        const git = (...args) => execFileSync('git', ['-C', project, ...args]);
        git('init', '-q', '-b', 'main');
        git('add', '-A');
        git('-c', 'user.name=driver', '-c', 'user.email=driver@example.invalid', 'commit', '-qm', 'Initial commit');
      }
      return project;
    },

    async quit() {
      await app?.close().catch(() => {});
      app = null;
      page = null;
      setTimeout(() => process.exit(0), 100);
      return 'quit';
    },
  };

  const point = async (selector, across, down) => {
    const box = await page.locator(selector).first().boundingBox({ timeout: 10_000 });
    if (box === null) {
      throw new Error(`not visible: ${selector}`);
    }
    return { x: box.x + box.width * across, y: box.y + box.height * down };
  };

  const run = async (line) => {
    const [name, ...rest] = line.trim().split(/\s+/);
    const command = commands[name];
    if (command === undefined) {
      return `unknown: ${name} (try: help)`;
    }
    if (page === null && !['help', 'seed', 'reset', 'fixture', 'launch', 'quit'].includes(name)) {
      return 'ERROR: launch first';
    }
    try {
      return String(await command(line.trim().slice(name.length).trim()));
    } catch (error) {
      return `ERROR: ${error.message}`;
    }
  };

  // Commands run one at a time, in the order they arrive.
  let queue = Promise.resolve();
  net
    .createServer({ allowHalfOpen: true }, (socket) => {
      let line = '';
      socket.on('data', (chunk) => {
        line += chunk;
      });
      socket.on('end', () => {
        queue = queue.then(async () => {
          socket.end(`${await run(line)}\n`);
        });
      });
    })
    .listen(SOCKET, () => console.log(`serving at ${SOCKET}`));
}
