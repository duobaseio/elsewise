import { type ChildProcess, fork, spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { DEFAULT_DAEMON_SETTINGS } from '@elsewise/daemon-plugin';
import { Channel, createClient, IpcWire, serve, WebSocketWire } from '@elsewise/transport';
import { afterAll, afterEach, beforeAll, describe, expect, onTestFinished, test } from 'vitest';
import { toProtocolPath } from '../src/fs/path';
import {
  FileSystemService,
  type WatchDirectoriesResponse,
} from '../src/gen/elsewise/daemon/file_system/v1/file_system_service_pb';
import { ProjectService } from '../src/gen/elsewise/daemon/project/v1/project_service_pb';
import { SettingsService } from '../src/gen/elsewise/daemon/settings/v1/settings_service_pb';
import {
  type AttachTerminalResponse,
  TerminalService,
} from '../src/gen/elsewise/daemon/terminal/v1/terminal_service_pb';
import { PROTOCOL, TOKEN_PREFIX } from '../src/websocket';
import { isolateGit } from './git/repo';
import { collect } from './harness';

const BUNDLE = path.join(import.meta.dirname, '../dist/daemon.mjs');
const PLUGIN_HOST = path.join(import.meta.dirname, '../dist/plugin/plugin-host.mjs');
const TOKEN = 'bundle-test';

let root: string;
let daemon: ChildProcess;
let exited: Promise<unknown[]>;
let stderr = '';
let channel: Channel;

beforeAll(async () => {
  root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'elsewise-bundle-')));
  await isolateGit(root);
  const config = path.join(root, 'config');
  const data = path.join(root, 'data');
  const code = path.join(root, 'code');
  await fs.mkdir(data);
  await fs.mkdir(code);
  await installPlugin(data);

  const child = spawn(process.execPath, [BUNDLE], {
    env: {
      ...process.env,
      ELSEWISE_DAEMON_TOKEN: TOKEN,
      ELSEWISE_DAEMON_CONFIG: config,
      ELSEWISE_DAEMON_DATA: data,
      ELSEWISE_DAEMON_CODE: code,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  daemon = child;
  child.stderr.on('data', (chunk) => {
    stderr += chunk;
  });
  exited = once(child, 'exit');
  const [line] = await Promise.race([
    once(readline.createInterface({ input: child.stdout }), 'line'),
    exited.then(([exitCode, signal]) => {
      throw new Error(`the daemon exited with ${exitCode ?? signal} before listening\n${stderr}`);
    }),
  ]);
  const { port } = JSON.parse(line);
  const socket = new WebSocket(`ws://127.0.0.1:${port}`, [PROTOCOL, TOKEN_PREFIX + TOKEN]);
  channel = new Channel(await WebSocketWire.open(socket));
});

afterEach(() => {
  const exit = daemon.exitCode ?? daemon.signalCode;
  if (exit !== null) {
    throw new Error(`the daemon exited with ${exit}\n${stderr}`);
  }
});

afterAll(async () => {
  channel?.close();
  daemon?.kill();
  await exited;
  await fs.rm(root, { recursive: true, force: true, maxRetries: 10 });
});

describe('plugin host', () => {
  test('enables plugin of daemon', async () => {
    const folder = path.join(root, 'data', 'plugin', 'installed', '@test/a', 'daemon');

    await expect.poll(() => fs.readdir(folder)).toContain('enabled');
  });

  test('shares otherwise with plugin', async () => {
    const data = path.join(root, 'peer-data');
    const folder = path.join(data, 'plugin', 'installed', '@test/a', 'daemon');
    await installPlugin(data);
    await fs.writeFile(
      path.join(folder, 'main.js'),
      `
import fs from 'node:fs';
import { effect, TreeScope, ValueNotifier } from '@elsewise/otherwise';
const seen = new URL('./seen', import.meta.url);
export default () => ({
  onEnable(scope) {
    const count = new ValueNotifier(1);
    effect(scope, ({ watch }) => fs.appendFileSync(seen, \`\${scope instanceof TreeScope} \${watch(count)}\\n\`));
    count.set(2);
  },
});
`,
    );

    const host = forkHost(data, '20000');
    onTestFinished(() => void host.kill('SIGKILL'));

    await expect.poll(() => fs.readFile(path.join(folder, 'seen'), 'utf8').catch(() => '')).toBe('true 1\ntrue 2\n');
  });

  test('disables plugins on disconnect', async () => {
    const data = path.join(root, 'host-data');
    const folder = path.join(data, 'plugin', 'installed', '@test/a', 'daemon');
    await installPlugin(data);

    const host = forkHost(data, '20000');
    const exit = once(host, 'exit');
    await expect.poll(() => fs.readdir(folder)).toContain('enabled');
    host.disconnect();

    expect(await exit).toEqual([0, null]);
    expect(await fs.readdir(folder)).toContain('disabled');
  });

  test('exits after close timeout when enable hangs', async () => {
    const data = path.join(root, 'hung-data');
    const folder = path.join(data, 'plugin', 'installed', '@test/a', 'daemon');
    await installPlugin(data);
    await fs.writeFile(
      path.join(folder, 'main.js'),
      `
import fs from 'node:fs';
export default () => ({
  async onEnable() {
    fs.writeFileSync(new URL('./enabled', import.meta.url), '');
    setInterval(() => {}, 1_000);
    await new Promise(() => {});
  },
});
`,
    );

    const host = forkHost(data, '200');
    onTestFinished(() => void host.kill('SIGKILL'));
    const exit = once(host, 'exit');
    await expect.poll(() => fs.readdir(folder)).toContain('enabled');
    host.disconnect();

    expect(await exit).toEqual([1, null]);
  });

  test.skipIf(process.platform === 'win32')('ignores SIGINT and SIGTERM', async () => {
    const data = path.join(root, 'signal-data');
    const folder = path.join(data, 'plugin', 'installed', '@test/a', 'daemon');
    await installPlugin(data);

    const host = forkHost(data, '20000');
    const exit = once(host, 'exit');
    await expect.poll(() => fs.readdir(folder)).toContain('enabled');
    host.kill('SIGINT');
    host.kill('SIGTERM');
    host.disconnect();

    expect(await exit).toEqual([0, null]);
    expect(await fs.readdir(folder)).toContain('disabled');
  });
});

describe('@lydell/node-pty', () => {
  test('runs a command in a terminal', async () => {
    const projects = createClient(channel, ProjectService);
    const terminals = createClient(channel, TerminalService);
    const { project } = await projects.createProject({
      source: { case: 'new', value: { name: 'Demo', absolutePath: '' } },
    });
    const { workspaces } = await projects.getWorkspaces({ projectId: project?.id ?? '' });
    const { terminal } = await terminals.createTerminal({ workspaceId: workspaces[0]?.id ?? '' });
    const terminalId = terminal?.id ?? '';

    const call = terminals.attachTerminal();
    const { seen } = collect(call.responses);
    void call.send({ event: { case: 'open', value: { terminalId, size: { columns: 80, rows: 24 } } } });
    void call.send({ event: { case: 'input', value: Buffer.from('echo hel""lo\r') } });
    await expect.poll(() => textOf(seen)).toContain('hello');

    call.cancel();
    await terminals.deleteTerminals({ terminalIds: [terminalId] });
  });
});

describe('@parcel/watcher', () => {
  test('reports a file written to a watched directory', async () => {
    const fileSystem = createClient(channel, FileSystemService);
    const watched = path.join(root, 'watched');
    await fs.mkdir(watched);

    const call = fileSystem.watchDirectories();
    const { seen } = collect(call.responses);
    await call.send({ root: toProtocolPath(watched), relativePaths: [''] });
    await expect.poll(() => namesOf(seen)).toEqual([]);

    await fs.writeFile(path.join(watched, 'a.txt'), '');
    await expect.poll(() => namesOf(seen)).toEqual(['a.txt']);
    call.cancel();
  });
});

// Forks the plugin host and serves it the default settings.
function forkHost(data: string, closeTimeout: string): ChildProcess {
  const host = fork(PLUGIN_HOST, [data, closeTimeout], {
    stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
    serialization: 'advanced',
  });
  serve(new Channel(new IpcWire(host), { parity: 'even' }), SettingsService, {
    async *watchSettings(_request, { signal }) {
      yield { settings: JSON.stringify(DEFAULT_DAEMON_SETTINGS) };
      await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }));
    },
    getSettings: () => ({ settings: JSON.stringify(DEFAULT_DAEMON_SETTINGS) }),
    updateSettings: () => ({}),
    async *watchProjectSettings() {},
    getProjectSettings: () => ({ settings: '{}' }),
    updateProjectSettings: () => ({}),
    async *watchPluginSettings() {},
    getPluginSettings: () => ({ settings: '' }),
    updatePluginSettings: () => ({}),
    getPluginProjectSettings: () => ({ settings: '' }),
    updatePluginProjectSettings: () => ({}),
  });
  return host;
}

// Installs a plugin that writes `enabled` and `disabled` beside its main module.
async function installPlugin(data: string): Promise<void> {
  const plugin = path.join(data, 'plugin', 'installed', '@test/a');
  await fs.mkdir(path.join(plugin, 'daemon'), { recursive: true });
  await fs.writeFile(
    path.join(plugin, 'manifest.json'),
    JSON.stringify({ id: '@test/a', name: '@test/a', version: '1.0.0', elsewise: '*', frontend: {}, daemon: {} }),
  );
  await fs.writeFile(
    path.join(plugin, 'daemon', 'main.js'),
    `
import fs from 'node:fs';
export default () => ({
  onEnable(scope) {
    fs.writeFileSync(new URL('./enabled', import.meta.url), '');
    scope.add(() => fs.writeFileSync(new URL('./disabled', import.meta.url), ''));
  },
});
`,
  );
  await fs.writeFile(path.join(data, 'plugin', 'manifest.json'), JSON.stringify([{ id: '@test/a', enabled: true }]));
}

function textOf(responses: AttachTerminalResponse[]): string {
  const chunks = responses.flatMap(({ event }) =>
    event.case === 'buffer' || event.case === 'output' ? [event.value] : [],
  );
  return Buffer.concat(chunks).toString();
}

function namesOf(responses: WatchDirectoriesResponse[]): string[] | undefined {
  const state = responses.at(-1)?.state;
  return state?.case === 'listing' ? state.value.entries.map((entry) => entry.name) : undefined;
}
