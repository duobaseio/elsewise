import fs from 'node:fs/promises';
import { DEFAULT_DAEMON_SETTINGS } from '@elsewise/daemon-plugin';
import { Code } from '@elsewise/transport';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { collect } from '../harness';
import { SettingsHarness } from './harness';

let harness: SettingsHarness;

beforeEach(async () => {
  harness = await SettingsHarness.start();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await harness.close();
});

async function settings(): Promise<unknown> {
  return JSON.parse((await harness.client.getSettings({})).settings);
}

async function file(): Promise<unknown> {
  return JSON.parse(await fs.readFile(harness.config.settings, 'utf8'));
}

function update(...updates: [string[], unknown][]) {
  return harness.client.updateSettings({
    updates: updates.map(([path, value]) => ({ path, value: { case: 'json', value: JSON.stringify(value) } })),
  });
}

describe('getSettings', () => {
  test('returns defaults without file', async () => {
    expect(await settings()).toEqual(DEFAULT_DAEMON_SETTINGS);
  });

  test('reads file on start', async () => {
    await fs.writeFile(harness.config.settings, JSON.stringify({ terminal: { scrollback: 2000 } }));
    await harness.restart();

    expect(await settings()).toEqual({
      ...DEFAULT_DAEMON_SETTINGS,
      terminal: { ...DEFAULT_DAEMON_SETTINGS.terminal, scrollback: 2000 },
    });
  });
});

describe('updateSettings', () => {
  test('writes settings nested in file', async () => {
    await update([['terminal', 'scrollback'], 2000], [['git', 'logLimit'], 100]);

    expect(await settings()).toEqual({
      ...DEFAULT_DAEMON_SETTINGS,
      terminal: { ...DEFAULT_DAEMON_SETTINGS.terminal, scrollback: 2000 },
      git: { ...DEFAULT_DAEMON_SETTINGS.git, logLimit: 100 },
    });
    expect(await file()).toEqual({ terminal: { scrollback: 2000 }, git: { logLimit: 100 } });
  });

  test('applies updates in order', async () => {
    await update([['terminal', 'scrollback'], 2000], [['terminal', 'scrollback'], 3000]);

    expect(await file()).toEqual({ terminal: { scrollback: 3000 } });
  });

  test('writes shell as written', async () => {
    const shell = `'/bin/zsh'  -l`;
    await update([['terminal', 'shell'], shell]);

    expect(await file()).toEqual({ terminal: { shell } });
  });

  test('writes record key', async () => {
    await update([['terminal', 'environment', 'FOO'], 'bar']);

    expect(await file()).toEqual({ terminal: { environment: { FOO: 'bar' } } });
    expect(await settings()).toMatchObject({ terminal: { environment: { FOO: 'bar' } } });
  });

  test('preserves unknown keys', async () => {
    await fs.writeFile(
      harness.config.settings,
      JSON.stringify({ junk: 1, terminal: { extra: true, scrollback: 2000 } }),
    );

    await update([['terminal', 'saveDelay'], 500]);

    expect(await file()).toEqual({ junk: 1, terminal: { extra: true, scrollback: 2000, saveDelay: 500 } });
  });

  test('replaces non-object section', async () => {
    await fs.writeFile(harness.config.settings, JSON.stringify({ terminal: 5 }));

    await update([['terminal', 'scrollback'], 2000]);

    expect(await file()).toEqual({ terminal: { scrollback: 2000 } });
  });

  test('removes unset setting, which takes its default', async () => {
    await update([['terminal', 'scrollback'], 2000], [['terminal', 'saveDelay'], 500]);

    await harness.client.updateSettings({
      updates: [{ path: ['terminal', 'scrollback'], value: { case: 'unset', value: {} } }],
    });

    expect(await file()).toEqual({ terminal: { saveDelay: 500 } });
    expect(await settings()).toEqual({
      ...DEFAULT_DAEMON_SETTINGS,
      terminal: { ...DEFAULT_DAEMON_SETTINGS.terminal, saveDelay: 500 },
    });
  });

  test('rejects invalid value, writing nothing', async () => {
    await update([['terminal', 'scrollback'], 2000]);
    const before = await fs.readFile(harness.config.settings, 'utf8');

    for (const updates of [
      [[['terminal', 'scrollback'], 5]],
      [[['terminal', 'scrollback'], '5000']],
      [[['terminal', 'shell'], '/bin/zsh -c "tmux new']],
      [[['terminal', 'environment', 'FOO'], 1]],
      [[['terminal', 'environment', 'A=B'], 'bar']],
      [[['terminal', 'environment', ''], 'bar']],
      [[['terminal', 'environment'], { 'A=B': 'bar' }]],
      [
        [['git', 'logLimit'], 100],
        [['terminal', 'scrollback'], 5],
      ],
    ] satisfies [string[], unknown][][]) {
      await expect(update(...updates)).rejects.toMatchObject({ code: Code.INVALID_ARGUMENT });
    }

    expect(await fs.readFile(harness.config.settings, 'utf8')).toBe(before);
    expect(await settings()).toMatchObject({ terminal: { scrollback: 2000 }, git: { logLimit: 500 } });
  });

  test('rejects value that is not JSON', async () => {
    const call = harness.client.updateSettings({
      updates: [{ path: ['terminal', 'scrollback'], value: { case: 'json', value: '{' } }],
    });

    await expect(call).rejects.toMatchObject({ code: Code.INVALID_ARGUMENT });
    await expect(fs.access(harness.config.settings)).rejects.toThrow();
  });

  test('rejects path that is not setting', async () => {
    for (const path of [
      [],
      ['terminal'],
      ['terminal', 'unknown'],
      ['unknown', 'scrollback'],
      ['terminal', 'scrollback', 'extra'],
      ['terminal', 'environment', 'FOO', 'BAR'],
      ['__proto__', 'scrollback'],
      ['terminal', 'toString'],
    ]) {
      const call = harness.client.updateSettings({ updates: [{ path, value: { case: 'json', value: '1' } }] });
      await expect(call).rejects.toMatchObject({ code: Code.INVALID_ARGUMENT });
    }

    await expect(fs.access(harness.config.settings)).rejects.toThrow();
  });

  test('fails on unparseable file, leaving it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const content of ['{not json', '[]']) {
      await fs.writeFile(harness.config.settings, content);

      await expect(update([['terminal', 'scrollback'], 2000])).rejects.toMatchObject({
        code: Code.FAILED_PRECONDITION,
      });
      expect(await fs.readFile(harness.config.settings, 'utf8')).toBe(content);
    }
  });
});

describe('watchSettings', () => {
  test('yields settings, then each change', async () => {
    const abort = new AbortController();
    const { seen, ended } = collect(harness.client.watchSettings({}, { signal: abort.signal }));
    const scrollbacks = () => seen.map(({ settings }) => JSON.parse(settings).terminal.scrollback);
    await expect.poll(scrollbacks).toEqual([10000]);

    await update([['terminal', 'scrollback'], 2000]);
    await expect.poll(scrollbacks).toEqual([10000, 2000]);

    abort.abort();
    await expect(ended).rejects.toMatchObject({ code: Code.CANCELLED });
  });
});
