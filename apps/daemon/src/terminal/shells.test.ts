import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { type DaemonSettings, DEFAULT_DAEMON_SETTINGS } from '@elsewise/daemon-plugin';
import { Code } from '@elsewise/transport';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { whichCommand } from 'which-command';
import { osc133, osc7577 } from '../../test/terminal/shell';
import { type DatabaseHandle, openDatabase } from '../database/database';
import { MIGRATIONS } from '../gen/migrations';
import { ProjectStore } from '../project/store';
import { Shells } from './shells';
import { TerminalStore } from './store';

const SIZE = { columns: 80, rows: 24 };
const BASH = process.platform === 'win32' ? undefined : await whichCommand('bash');

let db: DatabaseHandle;
let store: TerminalStore;
let shells: Shells;
let settings: DaemonSettings['terminal'];
let home: string;
let workspaceId: string;
let terminalId: string;

beforeEach(async () => {
  db = openDatabase(':memory:', MIGRATIONS);
  store = new TerminalStore(db.database);
  home = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'elsewise-shells-')));
  settings = { ...DEFAULT_DAEMON_SETTINGS.terminal, scrollback: 100, saveDelay: 50 };
  shells = new Shells(store, () => settings, path.join(home, 'terminal', 'integrations'));
  const { workspace } = await new ProjectStore(db.database).createProject({
    name: 'Demo',
    folder: 'demo',
    absolute_path: '/demo',
  });
  workspaceId = workspace.id;
  const terminal = await store.createTerminal({
    workspace_id: workspaceId,
    name: 'demo',
    relative_path: '',
    env: '{}',
    program: '',
    args: '[]',
    restore: 1,
    columns: 80,
    rows: 24,
  });
  terminalId = terminal.id;
});

afterEach(async () => {
  await shells.close();
  await db.close();
  await fs.rm(home, { recursive: true, force: true });
});

function start() {
  return shells.start(terminalId, process.cwd(), { size: SIZE });
}

describe('start', () => {
  test('runs a program given by its name in the PATH of its environment', async () => {
    const args = JSON.stringify(['-e', "console.log('named'); setInterval(() => {}, 1000);"]);
    await store.updateTerminal(terminalId, { program: 'node', args });
    const env = { PATH: path.dirname(process.execPath) };
    const shell = await shells.start(terminalId, process.cwd(), { size: SIZE, env });
    await expect.poll(async () => Buffer.from(await shell.snapshot()).toString()).toContain('named');
  });

  test.skipIf(!BASH)('starts the shell of the settings with its integration', async () => {
    settings = { ...settings, shell: BASH ?? null };
    const shell = await shells.start(terminalId, home, { size: SIZE, env: { HOME: home } });
    let output = '';
    shell.onEvent((event) => {
      output += event.case === 'output' ? Buffer.from(event.value).toString('latin1') : '';
    });
    shell.write(Buffer.from('echo $((20 + 1))\r'));
    await expect.poll(() => output.split('21\r\n')[1]).toContain(osc133('A'));
  });

  test('falls back to a supported shell to type the start command', { timeout: 60_000 }, async () => {
    settings = { ...settings, shell: process.platform === 'win32' ? 'cmd.exe' : '/bin/sh' };
    await fs.writeFile(path.join(home, '.zshrc'), '');
    const startCommand = async () => ({ program: 'echo', args: ["it's typed"], env: {} });
    const shell = await shells.start(terminalId, home, { size: SIZE, env: { HOME: home }, startCommand });
    const screen = async () => stripVTControlCharacters(Buffer.from(await shell.snapshot()).toString());
    await expect.poll(screen, { timeout: 30_000 }).toMatch(/^it's typed/m);
  });

  test('types the start command only the first time the terminal starts', async () => {
    const startCommand = vi.fn(async () => ({ program: 'echo', args: [], env: {} }));
    await shells.start(terminalId, home, { size: SIZE, startCommand });
    (await shells.kill(terminalId, 'stopped'))();

    await shells.start(terminalId, home, { size: SIZE, startCommand });

    expect(startCommand).toHaveBeenCalledTimes(1);
  });

  test('types the resume command when the terminal starts again', { timeout: 60_000 }, async () => {
    await fs.writeFile(path.join(home, '.zshrc'), '');
    settings = { ...settings, shell: process.platform === 'win32' ? null : '/bin/sh' };
    const cwd = path.join(home, 'app');
    await fs.mkdir(cwd);
    const args = ['-p', 'process.env.GREETING + path.basename(process.cwd())'];
    const resume = { program: 'node', args, env: { GREETING: 'resumed-in-' }, cwd };
    await store.updateTerminal(terminalId, { exit_code: 0, resume: JSON.stringify(resume) });

    const shell = await shells.start(terminalId, home, { size: SIZE, env: { HOME: home } });

    const screen = async () => stripVTControlCharacters(Buffer.from(await shell.snapshot()).toString());
    await expect.poll(screen, { timeout: 30_000 }).toContain('resumed-in-app');
  });

  test("runs the resume command in place of the terminal's program", async () => {
    const resume = { program: 'node', args: ['-p', '"resumed"'], env: {}, cwd: path.join(home, 'missing') };
    const args = JSON.stringify(['-p', '"started"']);
    await store.updateTerminal(terminalId, { program: 'node', args, exit_code: 0, resume: JSON.stringify(resume) });

    await (await start()).exited;

    const saved = await shells.saved(terminalId);
    expect(Buffer.from(saved?.buffer ?? []).toString()).toContain('resumed');
  });

  test('runs the command a program reported when the terminal starts again', async () => {
    const argv = [process.execPath, '-p', '"resumed"'].map((arg) => Buffer.from(arg).toString('base64'));
    const args = JSON.stringify(['-e', `${osc7577(`argv=${argv}`)} setInterval(() => {}, 1000);`]);
    await store.updateTerminal(terminalId, { program: 'node', args });
    await start();
    await expect.poll(async () => (await store.getTerminal(terminalId))?.resume).toContain('resumed');
    (await shells.kill(terminalId, 'stopped'))();

    await (await start()).exited;

    const saved = await shells.saved(terminalId);
    expect(Buffer.from(saved?.buffer ?? []).toString()).toContain('resumed');
  });

  test('keeps the environment of the command a program was started with', async () => {
    const args = JSON.stringify(['-e', osc7577('argv=bnZpbQ==')]);
    const resume = JSON.stringify({ program: 'node', args: JSON.parse(args), env: { GREETING: 'hi' } });
    await store.updateTerminal(terminalId, { program: 'node', args, exit_code: 0, resume });

    await (await start()).exited;

    const saved = await shells.saved(terminalId);
    expect(JSON.parse(saved?.resume ?? '')).toEqual({ program: 'nvim', args: [], env: { GREETING: 'hi' } });
  });

  test('deletes the resume command a program clears', async () => {
    const args = JSON.stringify(['-e', osc7577('clear=1')]);
    await store.updateTerminal(terminalId, { program: 'node', args, resume: '{"program":"nvim"}' });

    await (await start()).exited;

    expect((await shells.saved(terminalId))?.resume).toBeNull();
  });
});

describe('kill', () => {
  test('refuses to start the shell again until released', async () => {
    const shell = await start();
    const release = await shells.kill(terminalId, 'deleted');
    expect(shell.exit).toBeDefined();
    await expect(start()).rejects.toMatchObject({ code: Code.FAILED_PRECONDITION });
    release();

    // Start works because the row on the database isn't deleted in this test.
    expect((await start()).exit).toBeUndefined();
  });
});

describe('killWorkspace', () => {
  test("refuses to start the workspace's shells until released", async () => {
    const shell = await start();
    const release = await shells.killWorkspace(workspaceId, 'deleted');
    expect(shell.exit).toBeDefined();
    await expect(start()).rejects.toMatchObject({ code: Code.FAILED_PRECONDITION });
    release();

    // Start works because the row on the database isn't deleted in this test.
    expect((await start()).exit).toBeUndefined();
  });
});
