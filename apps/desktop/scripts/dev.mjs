// Dev runner for the Electron shell (no electron-vite — plain glue):
//   1. bundle main/preload with esbuild, and the daemon that main starts into out-dev/daemon
//   2. wait for the web app's Vite dev server to be reachable
//   3. launch Electron pointed at it
//   4. rebuild + restart Electron when main/preload or daemon sources change
//
// The renderer's HMR is handled entirely by Vite in apps/web — nothing to do here.
import { execFileSync, spawn } from 'node:child_process';
import { statSync, watch } from 'node:fs';
import path from 'node:path';
import electronPath from 'electron';

// Matches apps/web's dev server (`vite dev --port 3000`). Override with:
//   ELECTRON_RENDERER_URL=http://localhost:4000 pnpm --filter @elsewise/desktop dev
const RENDERER_URL = process.env.ELECTRON_RENDERER_URL || 'http://localhost:3000';

function bundle() {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ['scripts/bundle.mjs'], { stdio: 'inherit' });
    p.on('exit', (code) => (code === 0 ? resolve() : reject(new Error('bundle failed'))));
  });
}

async function bundleDaemon() {
  await new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ['scripts/build.mjs'], { cwd: '../daemon', stdio: 'inherit' });
    p.on('exit', (code) => (code === 0 ? resolve() : reject(new Error('daemon bundle failed'))));
  });
  await new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ['scripts/copy-daemon.mjs'], { stdio: 'inherit' });
    p.on('exit', (code) => (code === 0 ? resolve() : reject(new Error('daemon copy failed'))));
  });
}

async function waitForUrl(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      await fetch(url);
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 300));
    }
  }
  throw new Error(`Renderer dev server not reachable at ${url} (is apps/web running?)`);
}

// How long Electron may take to quit, disabling its plugins, before it is killed. Above the main process's 3 s close
// timeout, so Electron always gets to quit on its own.
const STOP_TIMEOUT_MS = 5000;

// Electron's starts and stops, one at a time, so a restart never overlaps another restart or the shutdown and leaves
// an Electron behind.
let queue = Promise.resolve();
function enqueue(step) {
  queue = queue.then(step);
  return queue;
}

let electron;
async function startElectron() {
  // On macOS, a restart replacing an Electron that is not the frontmost app stays in the background.
  let background = false;
  if (electron && process.platform === 'darwin') {
    try {
      const front = execFileSync('lsappinfo', ['front'], { encoding: 'utf8' }).trim();
      const pid = execFileSync('lsappinfo', ['info', '-only', 'pid', front], { encoding: 'utf8' }).match(/=(\d+)/)?.[1];
      background = Number(pid) !== electron.pid;
    } catch {}
  }

  await stopElectron();
  electron = spawn(electronPath, ['out-dev/main/index.js'], {
    stdio: 'inherit',
    env: {
      ...process.env,
      ELECTRON_RENDERER_URL: RENDERER_URL,
      ...(background && { ELSEWISE_DEV_BACKGROUND: '1' }),
    },
  });
  // Quit the dev runner when the app window is closed by the user.
  electron.on('exit', () => process.exit(0));
}

// Asks Electron to quit, which lets the renderer disable its plugins, and resolves once it has exited.
function stopElectron() {
  const stopping = electron;
  electron = undefined;
  if (!stopping || stopping.exitCode !== null || stopping.signalCode !== null) {
    return Promise.resolve();
  }

  stopping.removeAllListeners('exit');
  return new Promise((resolve) => {
    const timer = setTimeout(() => stopping.kill('SIGKILL'), STOP_TIMEOUT_MS);
    stopping.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
    stopping.kill('SIGTERM');
  });
}

// Electron is a child, not a member of a shared process group: pnpm --parallel puts each script in its own group, so
// an IDE stopping the root `dev` kills pnpm alone and leaves this runner and its Electron behind. Kill Electron when
// a signal does arrive, and when it does not — the parent is gone, so we have been reparented to launchd (ppid 1).
let stopping = false;
async function shutdown() {
  if (stopping) {
    return;
  }

  stopping = true;
  await enqueue(stopElectron);
  process.exit(0);
}
for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) {
  process.on(signal, shutdown);
}
const parent = process.ppid;
setInterval(() => {
  if (process.ppid !== parent) {
    shutdown();
  }
}, 1000).unref();

let built = Date.now();
await Promise.all([bundle(), bundleDaemon()]);
console.log(`[dev] waiting for renderer at ${RENDERER_URL} ...`);
await waitForUrl(RENDERER_URL);
await enqueue(startElectron);

// Rebuild + restart Electron on main/preload changes, on changes to the bridge, core and otherwise bundled into them,
// and on changes to the daemon and the transport bundled into it (debounced).
let timer;
for (const folder of [
  'src',
  '../../packages/bridge/src',
  '../../packages/core/src',
  '../../packages/otherwise/src',
  '../daemon/src',
  '../../packages/transport/ts/src',
]) {
  watch(folder, { recursive: true }, (_event, name) => {
    // The daemon build's `pnpm deploy` clones the daemon's sources, which reports a change on each of them. Only a file
    // written since the last build started, or one that is gone, is a change.
    try {
      if (name && statSync(path.join(folder, name)).mtimeMs <= built) {
        return;
      }
    } catch {}

    clearTimeout(timer);
    timer = setTimeout(() => {
      void enqueue(async () => {
        built = Date.now();
        try {
          await Promise.all([bundle(), bundleDaemon()]);
          await startElectron();
        } catch (err) {
          console.error('[dev]', err.message);
        }
      });
    }, 150);
  });
}
