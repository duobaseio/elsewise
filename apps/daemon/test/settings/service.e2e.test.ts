import fs from 'node:fs/promises';
import path from 'node:path';
import type { MessageInitShape } from '@bufbuild/protobuf';
import { DEFAULT_DAEMON_SETTINGS } from '@elsewise/daemon-plugin';
import { Code } from '@elsewise/transport';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Project, Workspace } from '../../src/gen/elsewise/daemon/project/v1/project_service_pb';
import type { SettingUpdateSchema } from '../../src/gen/elsewise/daemon/settings/v1/settings_pb';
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

/**
 * Makes a repository under the root and adds it as a project.
 */
async function addRepo(name = 'repo'): Promise<{ project: Project; root: string }> {
  const repo = await harness.repo(name);
  const response = await harness.projects.createProject({
    source: { case: 'existing', value: { name: '', absolutePath: repo.protocolRoot } },
  });
  return { project: response.project as Project, root: repo.nativeRoot };
}

async function getWorkspaces(projectId: string): Promise<Workspace[]> {
  return (await harness.projects.getWorkspaces({ projectId })).workspaces;
}

async function exists(native: string): Promise<boolean> {
  return fs.stat(native).then(
    () => true,
    () => false,
  );
}

async function writeProjectSettings(workspaceNativePath: string, settings: unknown): Promise<void> {
  await fs.mkdir(path.join(workspaceNativePath, '.elsewise'), { recursive: true });
  await fs.writeFile(path.join(workspaceNativePath, '.elsewise', 'settings.json'), JSON.stringify(settings));
}

async function readProjectSettings(workspaceNativePath: string): Promise<unknown> {
  return JSON.parse(await fs.readFile(path.join(workspaceNativePath, '.elsewise', 'settings.json'), 'utf8'));
}

function pluginFile(workspaceNativePath: string): string {
  return path.join(workspaceNativePath, '.elsewise', 'plugins', '@acme', 'hello', 'settings.json');
}

function update(...updates: [string[], unknown][]) {
  return harness.client.updateSettings({
    updates: updates.map(([path, value]) => ({ path, value: { case: 'json', value: JSON.stringify(value) } })),
  });
}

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

describe('watchProjectSettings', () => {
  test('yields no settings without file', async () => {
    const { project } = await addRepo();
    const [main] = await getWorkspaces(project.id);

    const { seen } = collect(harness.client.watchProjectSettings({ projectId: project.id, workspaceId: main.id }));

    await expect.poll(() => seen.map(({ settings }) => JSON.parse(settings))).toEqual([{}]);
  });

  test('yields file, then each change to it', async () => {
    const { project, root } = await addRepo();
    const [main] = await getWorkspaces(project.id);
    await writeProjectSettings(root, { workspace: { defaultBranchPrefix: 'feature/', closeActivation: 'left' } });
    const abort = new AbortController();
    const { seen, ended } = collect(
      harness.client.watchProjectSettings({ projectId: project.id, workspaceId: main.id }, { signal: abort.signal }),
    );
    const settings = () => seen.map(({ settings }) => JSON.parse(settings));
    const first = { workspace: { defaultBranchPrefix: 'feature/' } };
    await expect.poll(settings).toEqual([first]);

    const second = { workspace: { defaultBranchPrefix: 'fix/' } };
    await writeProjectSettings(root, second);
    await expect.poll(settings).toEqual([first, second]);

    await fs.rm(path.join(root, '.elsewise'), { recursive: true });
    await expect.poll(settings).toEqual([first, second, {}]);

    abort.abort();
    await expect(ended).rejects.toMatchObject({ code: Code.CANCELLED });
  });

  test("yields workspace's own file", async () => {
    const { project, root } = await addRepo();
    await writeProjectSettings(root, { workspace: { defaultBranchPrefix: 'feature/' } });
    const { workspace } = await harness.projects.createWorkspace({
      projectId: project.id,
      source: { case: 'new', value: { name: 'Feature' } },
    });

    const { seen } = collect(
      harness.client.watchProjectSettings({ projectId: project.id, workspaceId: workspace?.id ?? '' }),
    );

    await expect.poll(() => seen.map(({ settings }) => JSON.parse(settings))).toEqual([{}]);
  });

  test('fails for unknown workspace', async () => {
    const { project } = await addRepo();

    const { ended } = collect(harness.client.watchProjectSettings({ projectId: project.id, workspaceId: 'none' }));

    await expect(ended).rejects.toMatchObject({ code: Code.NOT_FOUND });
  });

  test('fails for workspace missing from disk', async () => {
    const { project, root } = await addRepo();
    const [main] = await getWorkspaces(project.id);
    await fs.rm(root, { recursive: true });

    const { ended } = collect(harness.client.watchProjectSettings({ projectId: project.id, workspaceId: main.id }));

    await expect(ended).rejects.toMatchObject({ code: Code.FAILED_PRECONDITION });
  });
});

describe('getProjectSettings', () => {
  test('returns file, leaving out invalid values', async () => {
    const { project, root } = await addRepo();
    const [main] = await getWorkspaces(project.id);
    await writeProjectSettings(root, { fileTree: { hidden: ['dist/'] }, workspace: { defaultBranchPrefix: 1 } });

    const { settings } = await harness.client.getProjectSettings({ projectId: project.id, workspaceId: main.id });

    expect(JSON.parse(settings)).toEqual({ fileTree: { hidden: ['dist/'] }, workspace: {} });
  });

  test('returns empty settings without file', async () => {
    const { project } = await addRepo();
    const [main] = await getWorkspaces(project.id);

    const { settings } = await harness.client.getProjectSettings({ projectId: project.id, workspaceId: main.id });

    expect(JSON.parse(settings)).toEqual({});
  });

  test('fails for unknown workspace', async () => {
    const { project } = await addRepo();

    await expect(
      harness.client.getProjectSettings({ projectId: project.id, workspaceId: 'none' }),
    ).rejects.toMatchObject({ code: Code.NOT_FOUND });
  });
});

describe('updateProjectSettings', () => {
  test('writes settings nested in file', async () => {
    const { project, root } = await addRepo();
    const [main] = await getWorkspaces(project.id);

    await harness.client.updateProjectSettings({
      projectId: project.id,
      workspaceId: main.id,
      updates: [
        { path: ['workspace', 'defaultBranchPrefix'], value: { case: 'json', value: '"feature/"' } },
        { path: ['fileTree', 'hidden'], value: { case: 'json', value: '["dist/"]' } },
        { path: ['fileSystem', 'exclusions'], value: { case: 'json', value: '["target/"]' } },
      ],
    });

    expect(await readProjectSettings(root)).toEqual({
      workspace: { defaultBranchPrefix: 'feature/' },
      fileTree: { hidden: ['dist/'] },
      fileSystem: { exclusions: ['target/'] },
    });
  });

  test('removes unset setting, keeping unknown keys', async () => {
    const { project, root } = await addRepo();
    const [main] = await getWorkspaces(project.id);
    await writeProjectSettings(root, { junk: 1, fileTree: { hidden: ['dist/'], expanded: true } });

    await harness.client.updateProjectSettings({
      projectId: project.id,
      workspaceId: main.id,
      updates: [{ path: ['fileTree', 'hidden'], value: { case: 'unset', value: {} } }],
    });

    expect(await readProjectSettings(root)).toEqual({ junk: 1, fileTree: { expanded: true } });
  });

  test('yields update to watching client', async () => {
    const { project } = await addRepo();
    const [main] = await getWorkspaces(project.id);
    const { seen } = collect(harness.client.watchProjectSettings({ projectId: project.id, workspaceId: main.id }));
    const settings = () => seen.map(({ settings }) => JSON.parse(settings));
    await expect.poll(settings).toEqual([{}]);

    await harness.client.updateProjectSettings({
      projectId: project.id,
      workspaceId: main.id,
      updates: [{ path: ['workspace', 'defaultBranchPrefix'], value: { case: 'json', value: '"feature/"' } }],
    });

    await expect.poll(settings).toEqual([{}, { workspace: { defaultBranchPrefix: 'feature/' } }]);
  });

  const refused: [string, MessageInitShape<typeof SettingUpdateSchema>][] = [
    ['section', { path: ['fileTree'], value: { case: 'json', value: '{}' } }],
    ['unknown setting', { path: ['editor', 'tabSize'], value: { case: 'json', value: '2' } }],
    ['invalid value', { path: ['fileTree', 'hidden'], value: { case: 'json', value: '[""]' } }],
    ['update without value', { path: ['fileTree', 'hidden'] }],
  ];

  test.each(refused)('rejects %s, writing nothing', async (_name, update) => {
    const { project, root } = await addRepo();
    const [main] = await getWorkspaces(project.id);

    await expect(
      harness.client.updateProjectSettings({
        projectId: project.id,
        workspaceId: main.id,
        updates: [{ path: ['workspace', 'defaultBranchPrefix'], value: { case: 'json', value: '"feature/"' } }, update],
      }),
    ).rejects.toMatchObject({ code: Code.INVALID_ARGUMENT });
    expect(await exists(path.join(root, '.elsewise'))).toBe(false);
  });

  test('fails for file that is not a JSON object', async () => {
    const { project, root } = await addRepo();
    const [main] = await getWorkspaces(project.id);
    await writeProjectSettings(root, []);

    await expect(
      harness.client.updateProjectSettings({
        projectId: project.id,
        workspaceId: main.id,
        updates: [{ path: ['fileTree', 'hidden'], value: { case: 'json', value: '["dist/"]' } }],
      }),
    ).rejects.toMatchObject({ code: Code.FAILED_PRECONDITION });
  });

  test('fails for unknown workspace', async () => {
    const { project } = await addRepo();

    await expect(
      harness.client.updateProjectSettings({ projectId: project.id, workspaceId: 'none', updates: [] }),
    ).rejects.toMatchObject({ code: Code.NOT_FOUND });
  });
});

describe('getPluginSettings', () => {
  test('returns empty without file', async () => {
    expect(await harness.client.getPluginSettings({ pluginId: '@acme/hello' })).toMatchObject({ settings: '' });
  });

  test('returns file under config folder by plugin', async () => {
    const folder = path.join(harness.config.plugins, '@acme', 'hello');
    await fs.mkdir(folder, { recursive: true });
    await fs.writeFile(path.join(folder, 'settings.json'), '{ "greeting": "hi" }');

    const { settings } = await harness.client.getPluginSettings({ pluginId: '@acme/hello' });

    expect(JSON.parse(settings)).toEqual({ greeting: 'hi' });
  });

  test.each(['', '..', '../other', 'hello', '@acme/a/b', '@Acme/hello'])('rejects id %j', async (pluginId) => {
    await expect(harness.client.getPluginSettings({ pluginId })).rejects.toMatchObject({
      code: Code.INVALID_ARGUMENT,
    });
  });
});

describe('watchPluginSettings', () => {
  test('yields each change by plugin id', async () => {
    const abort = new AbortController();
    const { seen, ended } = collect(harness.client.watchPluginSettings({}, { signal: abort.signal }));
    const updates = () => seen.map(({ pluginId, settings }) => [pluginId, JSON.parse(settings)]);

    await harness.client.updatePluginSettings({
      pluginId: '@acme/hello',
      updates: [{ path: ['greeting'], value: { case: 'json', value: '"hi"' } }],
    });
    await harness.client.updatePluginSettings({
      pluginId: '@acme/hello',
      updates: [{ path: ['greeting'], value: { case: 'json', value: '"hi"' } }],
    });
    await harness.client.updatePluginSettings({
      pluginId: '@acme/bye',
      updates: [{ path: ['parting'], value: { case: 'json', value: '"bye"' } }],
    });
    await harness.client.updatePluginSettings({
      pluginId: '@acme/hello',
      updates: [{ path: ['loud'], value: { case: 'json', value: 'true' } }],
    });

    await expect.poll(updates).toEqual([
      ['@acme/hello', { greeting: 'hi' }],
      ['@acme/bye', { parting: 'bye' }],
      ['@acme/hello', { greeting: 'hi', loud: true }],
    ]);

    abort.abort();
    await expect(ended).rejects.toMatchObject({ code: Code.CANCELLED });
  });
});

describe('updatePluginSettings', () => {
  const file = () => path.join(harness.config.plugins, '@acme', 'hello', 'settings.json');
  const json = (value: unknown) => ({ case: 'json' as const, value: JSON.stringify(value) });

  test('writes settings nested in file, which is then returned', async () => {
    await harness.client.updatePluginSettings({
      pluginId: '@acme/hello',
      updates: [
        { path: ['greeting'], value: json('hi') },
        { path: ['spelling', 'dictionary'], value: json('en-GB') },
      ],
    });

    expect(JSON.parse(await fs.readFile(file(), 'utf8'))).toEqual({
      greeting: 'hi',
      spelling: { dictionary: 'en-GB' },
    });
    const { settings } = await harness.client.getPluginSettings({ pluginId: '@acme/hello' });
    expect(JSON.parse(settings)).toEqual({ greeting: 'hi', spelling: { dictionary: 'en-GB' } });
  });

  test('keeps settings updates do not name', async () => {
    await harness.client.updatePluginSettings({
      pluginId: '@acme/hello',
      updates: [
        { path: ['greeting'], value: json('hi') },
        { path: ['times'], value: json(2) },
      ],
    });
    await harness.client.updatePluginSettings({
      pluginId: '@acme/hello',
      updates: [{ path: ['greeting'], value: json('bye') }],
    });

    expect(JSON.parse(await fs.readFile(file(), 'utf8'))).toEqual({ greeting: 'bye', times: 2 });
  });

  test('removes unset setting', async () => {
    await harness.client.updatePluginSettings({
      pluginId: '@acme/hello',
      updates: [
        { path: ['greeting'], value: json('hi') },
        { path: ['times'], value: json(2) },
      ],
    });
    await harness.client.updatePluginSettings({
      pluginId: '@acme/hello',
      updates: [{ path: ['times'], value: { case: 'unset', value: {} } }],
    });

    expect(JSON.parse(await fs.readFile(file(), 'utf8'))).toEqual({ greeting: 'hi' });
  });

  test('rejects value that is not JSON, writing nothing', async () => {
    const call = harness.client.updatePluginSettings({
      pluginId: '@acme/hello',
      updates: [{ path: ['greeting'], value: { case: 'json', value: '{' } }],
    });

    await expect(call).rejects.toMatchObject({ code: Code.INVALID_ARGUMENT });
    await expect(fs.access(file())).rejects.toThrow();
  });

  test('rejects empty path', async () => {
    const call = harness.client.updatePluginSettings({
      pluginId: '@acme/hello',
      updates: [{ path: [], value: json('hi') }],
    });

    await expect(call).rejects.toMatchObject({ code: Code.INVALID_ARGUMENT });
  });

  test('fails on file that is not object, leaving it', async () => {
    await fs.mkdir(path.dirname(file()), { recursive: true });
    await fs.writeFile(file(), '[1]');

    const call = harness.client.updatePluginSettings({
      pluginId: '@acme/hello',
      updates: [{ path: ['greeting'], value: json('hi') }],
    });

    await expect(call).rejects.toMatchObject({ code: Code.FAILED_PRECONDITION });
    expect(await fs.readFile(file(), 'utf8')).toBe('[1]');
  });

  test.each(['', '../other', 'hello', '@acme/a/b'])('rejects id %j', async (pluginId) => {
    await expect(harness.client.updatePluginSettings({ pluginId, updates: [] })).rejects.toMatchObject({
      code: Code.INVALID_ARGUMENT,
    });
  });
});

describe('getPluginProjectSettings', () => {
  test('returns file', async () => {
    const { project, root } = await addRepo();
    const [main] = await getWorkspaces(project.id);
    await fs.mkdir(path.dirname(pluginFile(root)), { recursive: true });
    await fs.writeFile(pluginFile(root), '{"greeting":"hi"}');

    const { settings } = await harness.client.getPluginProjectSettings({
      projectId: project.id,
      workspaceId: main.id,
      pluginId: '@acme/hello',
    });

    expect(JSON.parse(settings)).toEqual({ greeting: 'hi' });
  });

  test('returns empty without file', async () => {
    const { project } = await addRepo();
    const [main] = await getWorkspaces(project.id);

    const { settings } = await harness.client.getPluginProjectSettings({
      projectId: project.id,
      workspaceId: main.id,
      pluginId: '@acme/hello',
    });

    expect(settings).toBe('');
  });

  test.each(['', '../other', 'hello', '@acme/a/b'])('rejects id %j', async (pluginId) => {
    const { project } = await addRepo();
    const [main] = await getWorkspaces(project.id);

    await expect(
      harness.client.getPluginProjectSettings({ projectId: project.id, workspaceId: main.id, pluginId }),
    ).rejects.toMatchObject({ code: Code.INVALID_ARGUMENT });
  });

  test('fails for unknown workspace', async () => {
    const { project } = await addRepo();

    await expect(
      harness.client.getPluginProjectSettings({ projectId: project.id, workspaceId: 'none', pluginId: '@acme/hello' }),
    ).rejects.toMatchObject({ code: Code.NOT_FOUND });
  });
});

describe('updatePluginProjectSettings', () => {
  const json = (value: unknown) => ({ case: 'json' as const, value: JSON.stringify(value) });

  test('writes settings nested in file, which is then returned', async () => {
    const { project, root } = await addRepo();
    const [main] = await getWorkspaces(project.id);

    await harness.client.updatePluginProjectSettings({
      projectId: project.id,
      workspaceId: main.id,
      pluginId: '@acme/hello',
      updates: [
        { path: ['greeting'], value: json('hi') },
        { path: ['spelling', 'dictionary'], value: json('en-GB') },
      ],
    });

    expect(JSON.parse(await fs.readFile(pluginFile(root), 'utf8'))).toEqual({
      greeting: 'hi',
      spelling: { dictionary: 'en-GB' },
    });
    const { settings } = await harness.client.getPluginProjectSettings({
      projectId: project.id,
      workspaceId: main.id,
      pluginId: '@acme/hello',
    });
    expect(JSON.parse(settings)).toEqual({ greeting: 'hi', spelling: { dictionary: 'en-GB' } });
  });

  test('removes unset setting, keeping settings updates do not name', async () => {
    const { project, root } = await addRepo();
    const [main] = await getWorkspaces(project.id);
    await fs.mkdir(path.dirname(pluginFile(root)), { recursive: true });
    await fs.writeFile(pluginFile(root), '{"greeting":"hi","times":2}');

    await harness.client.updatePluginProjectSettings({
      projectId: project.id,
      workspaceId: main.id,
      pluginId: '@acme/hello',
      updates: [{ path: ['times'], value: { case: 'unset', value: {} } }],
    });

    expect(JSON.parse(await fs.readFile(pluginFile(root), 'utf8'))).toEqual({ greeting: 'hi' });
  });

  test('leaves project settings as they are', async () => {
    const { project, root } = await addRepo();
    const [main] = await getWorkspaces(project.id);
    await writeProjectSettings(root, { fileTree: { hidden: ['dist/'] } });

    await harness.client.updatePluginProjectSettings({
      projectId: project.id,
      workspaceId: main.id,
      pluginId: '@acme/hello',
      updates: [{ path: ['greeting'], value: json('hi') }],
    });

    expect(await readProjectSettings(root)).toEqual({ fileTree: { hidden: ['dist/'] } });
  });

  test('rejects value that is not JSON, writing nothing', async () => {
    const { project, root } = await addRepo();
    const [main] = await getWorkspaces(project.id);

    await expect(
      harness.client.updatePluginProjectSettings({
        projectId: project.id,
        workspaceId: main.id,
        pluginId: '@acme/hello',
        updates: [{ path: ['greeting'], value: { case: 'json', value: '{' } }],
      }),
    ).rejects.toMatchObject({ code: Code.INVALID_ARGUMENT });
    expect(await exists(pluginFile(root))).toBe(false);
  });

  test('fails on file that is not object, leaving it', async () => {
    const { project, root } = await addRepo();
    const [main] = await getWorkspaces(project.id);
    await fs.mkdir(path.dirname(pluginFile(root)), { recursive: true });
    await fs.writeFile(pluginFile(root), '[1]');

    await expect(
      harness.client.updatePluginProjectSettings({
        projectId: project.id,
        workspaceId: main.id,
        pluginId: '@acme/hello',
        updates: [{ path: ['greeting'], value: json('hi') }],
      }),
    ).rejects.toMatchObject({ code: Code.FAILED_PRECONDITION });
    expect(await fs.readFile(pluginFile(root), 'utf8')).toBe('[1]');
  });

  test.each(['', '../other', 'hello', '@acme/a/b'])('rejects id %j', async (pluginId) => {
    const { project } = await addRepo();
    const [main] = await getWorkspaces(project.id);

    await expect(
      harness.client.updatePluginProjectSettings({
        projectId: project.id,
        workspaceId: main.id,
        pluginId,
        updates: [],
      }),
    ).rejects.toMatchObject({ code: Code.INVALID_ARGUMENT });
  });

  test('fails for unknown workspace', async () => {
    const { project } = await addRepo();

    await expect(
      harness.client.updatePluginProjectSettings({
        projectId: project.id,
        workspaceId: 'none',
        pluginId: '@acme/hello',
        updates: [],
      }),
    ).rejects.toMatchObject({ code: Code.NOT_FOUND });
  });
});
