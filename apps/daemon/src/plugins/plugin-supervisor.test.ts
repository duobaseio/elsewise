import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { type DaemonSettings, DEFAULT_DAEMON_SETTINGS } from '@elsewise/daemon-plugin';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { PLUGIN_HOST } from '../../test/plugins/harness';
import { type DataDirectory, dataDirectory } from '../directories';
import { PluginSupervisor } from './plugin-supervisor';

let data: DataDirectory;
let supervisor: PluginSupervisor | undefined;

beforeEach(async () => {
  data = dataDirectory(await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'elsewise-supervisor-'))));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(async () => {
  await supervisor?.close();
  supervisor = undefined;
  vi.restoreAllMocks();
  await fs.rm(data.root, { recursive: true, force: true, maxRetries: 10 });
});

// Starts a host that appends its pid to `starts` in the data directory, then runs the body.
async function start(body: string, settings: Partial<DaemonSettings['plugins']> = {}): Promise<PluginSupervisor> {
  const host = path.join(data.root, 'host.mjs');
  await fs.writeFile(
    host,
    `
import fs from 'node:fs';
import path from 'node:path';
const root = process.argv[2];
fs.appendFileSync(path.join(root, 'starts'), \`\${process.pid}\\n\`);
const starts = fs.readFileSync(path.join(root, 'starts'), 'utf8').trim().split('\\n').length;
${body}
`,
  );
  supervisor = new PluginSupervisor(
    data,
    { module: host },
    () => ({ ...DEFAULT_DAEMON_SETTINGS.plugins, restartDelay: 10, ...settings }),
    () => {},
  );
  supervisor.start();
  return supervisor;
}

async function pids(): Promise<number[]> {
  const starts = await fs.readFile(path.join(data.root, 'starts'), 'utf8').catch(() => '');
  return starts.trim().split('\n').filter(Boolean).map(Number);
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

describe('PluginSupervisor', () => {
  test('disconnects host on close', async () => {
    const supervisor = await start(`
process.once('disconnect', () => {
  fs.writeFileSync(path.join(root, 'disconnected'), '');
  process.exit();
});
`);
    await expect.poll(pids).toHaveLength(1);

    await supervisor.close();

    await expect(fs.readFile(path.join(data.root, 'disconnected'), 'utf8')).resolves.toBe('');
    expect((await pids()).some(alive)).toBe(false);
  });

  test('restarts host after crash', async () => {
    await start(`
if (starts === 1) {
  process.exit(1);
}
process.once('disconnect', () => process.exit());
`);

    await expect.poll(pids).toHaveLength(2);
    expect(console.error).toHaveBeenCalledWith('Plugin host exited with 1, restarting');
  });

  test('stops restarting at crash limit', async () => {
    await start('process.exit(1);');

    await expect
      .poll(() => console.error)
      .toHaveBeenCalledWith('Plugin host exited with 1 and is not restarted: it crashed too often');
    await expect(pids()).resolves.toHaveLength(3);
  });

  test('forgets crash outside window', async () => {
    await start(
      `
if (starts <= 4) {
  setTimeout(() => process.exit(1), 50);
}
process.once('disconnect', () => process.exit());
`,
      { crashWindow: 1 },
    );

    await expect.poll(pids).toHaveLength(5);
  });

  test('kills host that ignores disconnect', async () => {
    const supervisor = await start("process.on('disconnect', () => {});\nsetInterval(() => {}, 1_000);", {
      closeTimeout: 100,
    });
    await expect.poll(pids).toHaveLength(1);

    await supervisor.close();

    expect((await pids()).some(alive)).toBe(false);
  });

  test('cancels restart on close', async () => {
    const supervisor = await start('process.exit(1);', { restartDelay: 60_000 });
    await expect.poll(() => console.error).toHaveBeenCalledWith('Plugin host exited with 1, restarting');

    await supervisor.close();

    await expect(pids()).resolves.toHaveLength(1);
  });

  test('restarts host that cannot watch settings', async () => {
    supervisor = new PluginSupervisor(
      data,
      { module: PLUGIN_HOST },
      () => ({ ...DEFAULT_DAEMON_SETTINGS.plugins, restartDelay: 60_000 }),
      () => {},
    );
    supervisor.start();

    await expect.poll(() => console.error).toHaveBeenCalledWith('Plugin host exited with 1, restarting');
  });
});
