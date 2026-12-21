import path from 'node:path';
import { DEFAULT_DAEMON_SETTINGS } from '@elsewise/daemon-plugin';
import { Code } from '@elsewise/transport';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { type DatabaseHandle, openDatabase } from '../database/database';
import { MIGRATIONS } from '../gen/migrations';
import { ProjectStore } from '../project/store';
import { Shells } from './shells';
import { TerminalStore } from './store';

const SIZE = { columns: 80, rows: 24 };

let db: DatabaseHandle;
let store: TerminalStore;
let shells: Shells;
let workspaceId: string;
let terminalId: string;

beforeEach(async () => {
  db = openDatabase(':memory:', MIGRATIONS);
  store = new TerminalStore(db.database);
  shells = new Shells(store, () => ({ ...DEFAULT_DAEMON_SETTINGS.terminal, scrollback: 100, saveDelay: 50 }));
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
