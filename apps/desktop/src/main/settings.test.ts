import fs from 'node:fs';
import path from 'node:path';
import { frontendConfigDir, frontendDataDir } from '@elsewise/core/node';
import { DEFAULT_FRONTEND_SETTINGS, type FrontendSettings } from '@elsewise/frontend-plugin';
import { BrowserWindow, ipcMain } from 'electron';
import { afterAll, afterEach, describe, expect, test, vi } from 'vitest';
import { handleSettings, watchUserFiles } from './settings';

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: vi.fn() }, ipcMain: { handle: vi.fn() } }));
// The real `writeJsonSync`, but in a temporary folder rather than the user's config and data folders.
vi.mock('@elsewise/core/node', async (importOriginal) => {
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const home = mkdtempSync(join(tmpdir(), 'elsewise-'));
  return {
    ...(await importOriginal<typeof import('@elsewise/core/node')>()),
    frontendConfigDir: () => join(home, 'config'),
    frontendDataDir: () => join(home, 'frontend'),
  };
});

const FILE = path.join(frontendConfigDir(), 'settings.json');
const PLUGIN_FILE = path.join(frontendConfigDir(), 'plugins', '@acme', 'hello', 'settings.json');

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(frontendConfigDir(), { recursive: true, force: true });
  fs.rmSync(frontendDataDir(), { recursive: true, force: true });
});

afterAll(() => {
  fs.rmSync(path.dirname(frontendConfigDir()), { recursive: true, force: true });
});

// Returns the handler `handleSettings` registers for `channel`.
function handler(channel: string) {
  handleSettings();

  return vi.mocked(ipcMain.handle).mock.calls.find(([name]) => name === channel)?.[1] as unknown as (
    event?: unknown,
    ...values: unknown[]
  ) => unknown;
}

function frontend() {
  return handler('settings:frontend')();
}

function setFrontend(settings: unknown) {
  handler('settings:set-frontend')({}, settings);
}

describe('settings:frontend', () => {
  test('returns the defaults when there is no file', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(frontend()).toEqual(DEFAULT_FRONTEND_SETTINGS);
    expect(error).not.toHaveBeenCalled();
  });

  test('returns the defaults when the file is not JSON', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    fs.mkdirSync(frontendConfigDir(), { recursive: true });
    fs.writeFileSync(FILE, '{not json');

    expect(frontend()).toEqual(DEFAULT_FRONTEND_SETTINGS);
    expect(error).toHaveBeenCalledOnce();
  });

  test('keeps valid leaves and fills the missing ones', () => {
    write({ appearance: { brightness: 'dark', theme: { source: 'elsewise', id: 'dracula' } } });

    expect(frontend()).toEqual({
      ...DEFAULT_FRONTEND_SETTINGS,
      appearance: {
        ...DEFAULT_FRONTEND_SETTINGS.appearance,
        brightness: 'dark',
        theme: { source: 'elsewise', id: 'dracula' },
      },
    });
  });

  test('replaces invalid leaves with their default and keeps the rest', () => {
    write({ appearance: { brightness: 'sepia', theme: '', font: { family: 'Inter', size: 99, ligatures: true } } });

    expect(frontend()).toEqual({
      ...DEFAULT_FRONTEND_SETTINGS,
      appearance: {
        ...DEFAULT_FRONTEND_SETTINGS.appearance,
        font: { family: 'Inter', size: 13, lineHeight: 1.54, ligatures: true },
      },
    });
  });

  test('replaces a non-object font with the default and keeps the rest', () => {
    write({ appearance: { brightness: 'dark', font: 'Inter' } });

    expect(frontend()).toEqual({
      ...DEFAULT_FRONTEND_SETTINGS,
      appearance: { ...DEFAULT_FRONTEND_SETTINGS.appearance, brightness: 'dark' },
    });
  });

  test('drops unknown keys', () => {
    write({ appearance: { brightness: 'light', extra: 1 }, junk: true });

    expect(frontend()).toEqual({
      ...DEFAULT_FRONTEND_SETTINGS,
      appearance: { ...DEFAULT_FRONTEND_SETTINGS.appearance, brightness: 'light' },
    });
  });

  test('returns the defaults when the file is not an object', () => {
    for (const bad of [null, [], 'dark']) {
      write(bad);
      expect(frontend()).toEqual(DEFAULT_FRONTEND_SETTINGS);
    }
  });

  test('returns the defaults when a section is not an object', () => {
    write({ appearance: 'dark' });
    expect(frontend()).toEqual(DEFAULT_FRONTEND_SETTINGS);

    write({ appearance: 'dark', terminal: { cursorStyle: 'bar' } });
    expect(frontend()).toEqual(DEFAULT_FRONTEND_SETTINGS);
  });

  test('lets the editor and terminal follow the interface theme or name their own', () => {
    write({ editor: { theme: { source: 'elsewise', id: 'dracula' } }, terminal: { theme: null } });

    expect(frontend()).toEqual({
      ...DEFAULT_FRONTEND_SETTINGS,
      editor: { ...DEFAULT_FRONTEND_SETTINGS.editor, theme: { source: 'elsewise', id: 'dracula' } },
    });

    for (const bad of [{ editor: { theme: '' } }, { terminal: { theme: 7 } }, { appearance: { theme: null } }]) {
      write(bad);
      expect(frontend()).toEqual(DEFAULT_FRONTEND_SETTINGS);
    }
  });

  test('keeps a theme the user or a plugin provides and replaces a malformed theme', () => {
    for (const theme of [
      { source: 'user', id: 'nord' },
      { source: 'plugin', plugin: '@acme/themes', id: 'nord' },
    ]) {
      write({ appearance: { theme } });
      expect(frontend()).toEqual({
        ...DEFAULT_FRONTEND_SETTINGS,
        appearance: { ...DEFAULT_FRONTEND_SETTINGS.appearance, theme },
      });
    }

    for (const bad of [
      'elsewise/elsewise',
      { source: 'elsewise', id: '' },
      { source: 'elsewise', id: 'nord' },
      { source: 'acme', id: 'nord' },
      { source: 'plugin', id: 'nord' },
      { source: 'plugin', plugin: '../acme', id: 'nord' },
      { source: 'elsewise', plugin: '@acme/themes', id: 'dracula' },
      { source: 'elsewise', id: 'dracula', extra: 1 },
      { source: 'user', id: '' },
      { source: 'user', plugin: '@acme/themes', id: 'nord' },
    ]) {
      write({ appearance: { theme: bad } });
      expect(frontend()).toEqual(DEFAULT_FRONTEND_SETTINGS);
    }
  });

  test('keeps valid keymap and replaces malformed one', () => {
    expect(DEFAULT_FRONTEND_SETTINGS.keymap).toEqual({ source: 'elsewise', id: 'elsewise' });

    for (const keymap of [
      { source: 'user', id: 'Eclipse' },
      { source: 'plugin', plugin: '@example/plugin', id: 'Eclipse' },
    ]) {
      write({ keymap });
      expect(frontend()).toEqual({ ...DEFAULT_FRONTEND_SETTINGS, keymap });
    }

    for (const bad of [
      'elsewise',
      { source: 'elsewise', id: 'Eclipse' },
      { source: 'user', id: '' },
      { source: 'plugin', id: 'Eclipse' },
      { source: 'plugin', plugin: '@example/plugin', id: '' },
      { source: 'plugin', plugin: '@example/plugin', id: 'Eclipse', extra: 1 },
    ]) {
      write({ keymap: bad });
      expect(frontend()).toEqual(DEFAULT_FRONTEND_SETTINGS);
    }
  });

  test('keeps language overrides it does not know and drops the leaves it cannot read', () => {
    write({
      editor: {
        languages: {
          Markdown: { tabSize: 'wide', lineSeparator: '\n', extra: 1 },
          Brainfuck: { visualGuides: [80] },
          Rust: 'wrap',
        },
      },
    });

    expect(frontend()).toEqual({
      ...DEFAULT_FRONTEND_SETTINGS,
      editor: {
        ...DEFAULT_FRONTEND_SETTINGS.editor,
        languages: { Markdown: { lineSeparator: '\n' }, Brainfuck: { visualGuides: [80] }, Rust: {} },
      },
    });
    // A leaf that is dropped leaves no key behind, which would override the editor's own value when spread.
    expect(Object.keys((frontend() as FrontendSettings).editor.languages.Markdown)).toEqual(['lineSeparator']);
  });

  test('keeps a valid guide list and replaces a bad one', () => {
    write({ editor: { visualGuides: [80, 120], languages: { Markdown: { visualGuides: [72] } } } });
    expect(frontend()).toEqual({
      ...DEFAULT_FRONTEND_SETTINGS,
      editor: {
        ...DEFAULT_FRONTEND_SETTINGS.editor,
        visualGuides: [80, 120],
        languages: { Markdown: { visualGuides: [72] } },
      },
    });

    for (const bad of [[80, 501], 80, [1.5]]) {
      write({ editor: { visualGuides: bad } });
      expect(frontend()).toEqual(DEFAULT_FRONTEND_SETTINGS);
    }
  });

  test('drops repeated hidden globs', () => {
    write({ fileTree: { hidden: ['dist', '.git', 'dist'] } });
    expect(frontend()).toEqual({
      ...DEFAULT_FRONTEND_SETTINGS,
      fileTree: { ...DEFAULT_FRONTEND_SETTINGS.fileTree, hidden: ['dist', '.git'] },
    });
  });

  test('keeps a valid completion documentation toggle and turns a bad or missing one on', () => {
    write({ editor: { completionDocumentation: false } });
    expect(frontend()).toEqual({
      ...DEFAULT_FRONTEND_SETTINGS,
      editor: { ...DEFAULT_FRONTEND_SETTINGS.editor, completionDocumentation: false },
    });

    for (const editor of [{ completionDocumentation: 'yes' }, {}]) {
      write({ editor });
      expect(frontend()).toEqual(DEFAULT_FRONTEND_SETTINGS);
      expect((frontend() as FrontendSettings).editor.completionDocumentation).toBe(true);
    }
  });

  test('keeps a valid usage highlighting toggle and turns a bad or missing one on', () => {
    write({ editor: { highlightUsages: false } });
    expect(frontend()).toEqual({
      ...DEFAULT_FRONTEND_SETTINGS,
      editor: { ...DEFAULT_FRONTEND_SETTINGS.editor, highlightUsages: false },
    });

    for (const editor of [{ highlightUsages: 'yes' }, {}]) {
      write({ editor });
      expect(frontend()).toEqual(DEFAULT_FRONTEND_SETTINGS);
      expect((frontend() as FrontendSettings).editor.highlightUsages).toBe(true);
    }
  });

  test('keeps valid terminal leaves and replaces bad ones', () => {
    const terminal = {
      theme: { source: 'elsewise', id: 'dracula' },
      font: { family: 'Iosevka', size: 16, lineHeight: 1.2, ligatures: false },
      cursorStyle: 'bar',
      cursorBlink: false,
      closeConfirmation: true,
      copyOnSelect: true,
      macOptionClickForcesSelection: true,
      macOptionIsMeta: true,
    };
    write({ terminal });
    expect(frontend()).toEqual({ ...DEFAULT_FRONTEND_SETTINGS, terminal });

    for (const bad of [
      { cursorStyle: 'beam' },
      { cursorBlink: 'yes' },
      { closeConfirmation: 'yes' },
      { copyOnSelect: 'yes' },
      { macOptionClickForcesSelection: 'yes' },
      { macOptionIsMeta: 'yes' },
    ]) {
      write({ terminal: bad });
      expect(frontend()).toEqual(DEFAULT_FRONTEND_SETTINGS);
    }
  });

  test('keeps a small editor and terminal font size and replaces a small interface one', () => {
    for (const size of [10, 11] as const) {
      write({ appearance: { font: { size } }, editor: { font: { size } }, terminal: { font: { size } } });
      expect(frontend()).toEqual({
        ...DEFAULT_FRONTEND_SETTINGS,
        editor: { ...DEFAULT_FRONTEND_SETTINGS.editor, font: { ...DEFAULT_FRONTEND_SETTINGS.editor.font, size } },
        terminal: {
          ...DEFAULT_FRONTEND_SETTINGS.terminal,
          font: { ...DEFAULT_FRONTEND_SETTINGS.terminal.font, size },
        },
      });
    }

    write({ editor: { font: { size: 9 } }, terminal: { font: { size: 9 } } });
    expect(frontend()).toEqual(DEFAULT_FRONTEND_SETTINGS);
  });

  test('keeps a valid line height and replaces a bad one', () => {
    write({ editor: { font: { lineHeight: 1.8 } } });
    expect(frontend()).toEqual({
      ...DEFAULT_FRONTEND_SETTINGS,
      editor: {
        ...DEFAULT_FRONTEND_SETTINGS.editor,
        font: { ...DEFAULT_FRONTEND_SETTINGS.editor.font, lineHeight: 1.8 },
      },
    });

    for (const lineHeight of [0.9, 2.6, '1.5']) {
      write({ editor: { font: { lineHeight } }, terminal: { font: { lineHeight } } });
      expect(frontend()).toEqual(DEFAULT_FRONTEND_SETTINGS);
    }
  });

  test('keeps a valid display font and replaces a bad one', () => {
    write({ appearance: { displayFont: 'Georgia' } });
    expect(frontend()).toEqual({
      ...DEFAULT_FRONTEND_SETTINGS,
      appearance: { ...DEFAULT_FRONTEND_SETTINGS.appearance, displayFont: 'Georgia' },
    });

    for (const displayFont of ['', 12]) {
      write({ appearance: { displayFont } });
      expect(frontend()).toEqual(DEFAULT_FRONTEND_SETTINGS);
    }
  });

  test('keeps a valid interface line height and replaces a bad one', () => {
    write({ appearance: { font: { lineHeight: 2 } } });
    expect(frontend()).toEqual({
      ...DEFAULT_FRONTEND_SETTINGS,
      appearance: {
        ...DEFAULT_FRONTEND_SETTINGS.appearance,
        font: { ...DEFAULT_FRONTEND_SETTINGS.appearance.font, lineHeight: 2 },
      },
    });

    write({ appearance: { font: { lineHeight: 0.9 } } });
    expect(frontend()).toEqual(DEFAULT_FRONTEND_SETTINGS);
  });

  test('replaces a non-object language map with the default', () => {
    write({ editor: { languages: [] } });

    expect(frontend()).toEqual(DEFAULT_FRONTEND_SETTINGS);
  });
});

describe('settings:set-frontend', () => {
  test('writes the settings and drops unknown keys', () => {
    const appearance = {
      ...DEFAULT_FRONTEND_SETTINGS.appearance,
      brightness: 'dark',
      font: { family: 'Inter', size: 16, lineHeight: 1.54, ligatures: true },
    };
    setFrontend({ ...DEFAULT_FRONTEND_SETTINGS, appearance: { ...appearance, extra: 1 } });

    const expected = { ...DEFAULT_FRONTEND_SETTINGS, appearance };
    expect(JSON.parse(fs.readFileSync(FILE, 'utf8'))).toEqual(expected);
    expect(frontend()).toEqual(expected);
  });

  test('fills missing leaves with their default', () => {
    setFrontend({ appearance: { brightness: 'light' } });

    expect(JSON.parse(fs.readFileSync(FILE, 'utf8'))).toEqual({
      ...DEFAULT_FRONTEND_SETTINGS,
      appearance: { ...DEFAULT_FRONTEND_SETTINGS.appearance, brightness: 'light' },
    });
  });

  test('replaces an invalid leaf with its default', () => {
    setFrontend({
      ...DEFAULT_FRONTEND_SETTINGS,
      appearance: { brightness: 'sepia', theme: null, font: { family: '', size: 16, ligatures: 'yes' } },
      terminal: { ...DEFAULT_FRONTEND_SETTINGS.terminal, cursorStyle: 'bar', scrollback: 100001 },
    });

    expect(JSON.parse(fs.readFileSync(FILE, 'utf8'))).toEqual({
      ...DEFAULT_FRONTEND_SETTINGS,
      appearance: {
        ...DEFAULT_FRONTEND_SETTINGS.appearance,
        font: { family: null, size: 16, lineHeight: 1.54, ligatures: true },
      },
      terminal: { ...DEFAULT_FRONTEND_SETTINGS.terminal, cursorStyle: 'bar' },
    });
  });

  test('refuses settings or a section that is not an object and writes nothing', () => {
    expect(() => setFrontend('dark')).toThrow();
    expect(() => setFrontend({ appearance: 'dark' })).toThrow();
    expect(fs.existsSync(FILE)).toBe(false);
  });

  test('leaves no temporary file behind', () => {
    setFrontend(DEFAULT_FRONTEND_SETTINGS);

    expect(fs.readdirSync(frontendConfigDir())).toEqual(['settings.json']);
  });
});

describe('settings:plugin-frontend', () => {
  test('returns undefined when the plugin has no settings', () => {
    expect(handler('settings:plugin-frontend')({}, '@acme/hello')).toBeUndefined();
  });

  test('returns the settings in the plugin’s file', () => {
    fs.mkdirSync(path.dirname(PLUGIN_FILE), { recursive: true });
    fs.writeFileSync(PLUGIN_FILE, JSON.stringify({ greeting: 'hi', times: [1, 2] }));

    expect(handler('settings:plugin-frontend')({}, '@acme/hello')).toEqual({ greeting: 'hi', times: [1, 2] });
  });

  test('throws when the file cannot be read', () => {
    fs.mkdirSync(PLUGIN_FILE, { recursive: true });

    expect(() => handler('settings:plugin-frontend')({}, '@acme/hello')).toThrow(/EISDIR/);
  });

  test.each(['', '..', '../other', 'hello', '@acme', '@acme/..', '@acme/a/b', '@acme\\b', '@Acme/hello', 7, undefined])(
    'throws for the id %j',
    (id) => {
      expect(() => handler('settings:plugin-frontend')({}, id)).toThrow(/invalid plugin id/);
    },
  );
});

describe('settings:set-plugin-frontend', () => {
  test('writes the settings under config folder by plugin and reads them back', () => {
    handler('settings:set-plugin-frontend')({}, '@acme/hello', { greeting: 'hi' });

    expect(JSON.parse(fs.readFileSync(PLUGIN_FILE, 'utf8'))).toEqual({ greeting: 'hi' });
    expect(handler('settings:plugin-frontend')({}, '@acme/hello')).toEqual({ greeting: 'hi' });
  });

  test.each(['', '..', '../other', 'hello', '@acme/a/b'])('throws for the id %j', (id) => {
    expect(() => handler('settings:set-plugin-frontend')({}, id, {})).toThrow(/invalid plugin id/);
  });
});

describe.each([
  {
    kind: 'theme',
    folder: 'themes',
    content: { name: 'Dusk', dark: { interface: { background: '#1c2430' }, editor: {}, terminal: {} } },
  },
  { kind: 'keymap', folder: 'keymaps', content: { name: 'Emacs', keys: { '@example/rename': ['Ctrl-r'] } } },
])('user $folder', ({ kind, folder, content }) => {
  const list = () => handler(`settings:user-${folder}`)();
  const set = (id: unknown, value: unknown) => handler(`settings:set-user-${kind}`)({}, id, value);
  const del = (id: unknown) => handler(`settings:delete-user-${kind}`)({}, id);

  test('returns none when the folder does not exist', () => {
    expect(list()).toEqual([]);
  });

  test('saves, loads and deletes', () => {
    set('dusk', content);
    expect(JSON.parse(fs.readFileSync(path.join(frontendConfigDir(), folder, 'dusk.json'), 'utf8'))).toEqual(content);
    expect(list()).toEqual([{ id: 'dusk', [kind]: content }]);

    del('dusk');
    expect(list()).toEqual([]);
  });

  test('ignores deleting a missing one', () => {
    expect(() => del('dusk')).not.toThrow();
  });

  test('returns a file that is not JSON with why', () => {
    fs.mkdirSync(path.join(frontendConfigDir(), folder), { recursive: true });
    fs.writeFileSync(path.join(frontendConfigDir(), folder, 'dusk.json'), '{');

    expect(list()).toEqual([{ id: 'dusk', error: expect.stringMatching(/dusk\.json is not JSON/) }]);
  });

  test('throws and writes nothing for a malformed value', () => {
    expect(() => set('dusk', { name: '' })).toThrow();
    expect(fs.existsSync(path.join(frontendConfigDir(), folder))).toBe(false);
  });

  test.each(['', '..', '../other', 'a/b', 'a\\b', '.hidden', 7, undefined])('throws for the id %j', (id) => {
    expect(() => set(id, content)).toThrow(new RegExp(`invalid ${kind} id`));
    expect(() => del(id)).toThrow(new RegExp(`invalid ${kind} id`));
  });
});

describe('user project settings', () => {
  const PROJECT = { daemon: 'local', project: 'p' };
  const PROJECT_FILE = path.join(frontendConfigDir(), 'projects', 'local', 'p', 'settings.json');

  test('returns none without file', () => {
    expect(handler('settings:user-project')({}, PROJECT)).toEqual({});
  });

  test('saves under config folder by daemon and project, then loads', () => {
    handler('settings:set-user-project')({}, PROJECT, {
      editor: { tabSize: 2 },
      terminal: { environment: { EDITOR: 'vim' } },
    });

    expect(JSON.parse(fs.readFileSync(PROJECT_FILE, 'utf8'))).toEqual({
      editor: { tabSize: 2 },
      terminal: { environment: { EDITOR: 'vim' } },
    });
    expect(handler('settings:user-project')({}, PROJECT)).toEqual({
      editor: { tabSize: 2 },
      terminal: { environment: { EDITOR: 'vim' } },
    });
  });

  test('drops invalid and unknown values on load', () => {
    fs.mkdirSync(path.dirname(PROJECT_FILE), { recursive: true });
    fs.writeFileSync(PROJECT_FILE, JSON.stringify({ editor: { tabSize: 0, indentUnit: '\t' }, junk: 1 }));

    expect(handler('settings:user-project')({}, PROJECT)).toEqual({ editor: {} });
  });

  test('refuses settings that are not object, writing nothing', () => {
    expect(() => handler('settings:set-user-project')({}, PROJECT, 'dark')).toThrow();
    expect(fs.existsSync(PROJECT_FILE)).toBe(false);
  });

  test.each([
    [{ daemon: '..', project: 'p' }],
    [{ daemon: 'local', project: '../p' }],
    [{ daemon: 'local' }],
    ['local'],
  ])('refuses id %j', (id) => {
    expect(() => handler('settings:user-project')({}, id)).toThrow();
    expect(() => handler('settings:set-user-project')({}, id, {})).toThrow();
    expect(() => handler('settings:delete-user-project')({}, id)).toThrow();
  });

  test('deletes folder with plugin settings', () => {
    handler('settings:set-user-project')({}, PROJECT, { editor: { tabSize: 2 } });
    handler('settings:set-plugin-user-project')({}, '@acme/hello', PROJECT, { greeting: 'hi' });

    handler('settings:delete-user-project')({}, PROJECT);

    expect(fs.existsSync(path.dirname(PROJECT_FILE))).toBe(false);
  });

  test('ignores deleting missing folder', () => {
    expect(() => handler('settings:delete-user-project')({}, PROJECT)).not.toThrow();
  });
});

describe('user project plugin settings', () => {
  const PROJECT = { daemon: 'local', project: 'p' };
  const FILE = path.join(frontendConfigDir(), 'projects', 'local', 'p', 'plugins', '@acme', 'hello', 'settings.json');

  test('returns undefined without file', () => {
    expect(handler('settings:plugin-user-project')({}, '@acme/hello', PROJECT)).toBeUndefined();
  });

  test('saves under project folder by plugin, then loads', () => {
    handler('settings:set-plugin-user-project')({}, '@acme/hello', PROJECT, { greeting: 'hi' });

    expect(JSON.parse(fs.readFileSync(FILE, 'utf8'))).toEqual({ greeting: 'hi' });
    expect(handler('settings:plugin-user-project')({}, '@acme/hello', PROJECT)).toEqual({ greeting: 'hi' });
  });

  test('keeps user project settings apart', () => {
    handler('settings:set-user-project')({}, PROJECT, { editor: { tabSize: 2 } });
    handler('settings:set-plugin-user-project')({}, '@acme/hello', PROJECT, { greeting: 'hi' });

    expect(handler('settings:user-project')({}, PROJECT)).toEqual({ editor: { tabSize: 2 } });
    expect(handler('settings:plugin-frontend')({}, '@acme/hello')).toBeUndefined();
  });

  test.each([[{ daemon: '..', project: 'p' }], [{ daemon: 'local', project: '../p' }], ['local']])(
    'refuses project id %j',
    (id) => {
      expect(() => handler('settings:plugin-user-project')({}, '@acme/hello', id)).toThrow(/invalid project id/);
      expect(() => handler('settings:set-plugin-user-project')({}, '@acme/hello', id, {})).toThrow(
        /invalid project id/,
      );
    },
  );

  test.each(['', '..', '../other', 'hello', '@acme/a/b'])('refuses plugin id %j', (id) => {
    expect(() => handler('settings:plugin-user-project')({}, id, PROJECT)).toThrow(/invalid plugin id/);
    expect(() => handler('settings:set-plugin-user-project')({}, id, PROJECT, {})).toThrow(/invalid plugin id/);
  });
});

describe('settings:user-system-icon-themes', () => {
  test('returns none without folder', () => {
    expect(handler('settings:user-system-icon-themes')()).toEqual([]);
  });

  test('inlines icons', () => {
    const folder = path.join(frontendConfigDir(), 'system-icon-themes', 'mine');
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, 'theme.json'), JSON.stringify({ name: 'Mine', icons: { close: 'x.svg' } }));
    fs.writeFileSync(path.join(folder, 'x.svg'), '<svg/>');

    expect(handler('settings:user-system-icon-themes')()).toEqual([
      { id: 'mine', theme: { name: 'Mine', icons: { close: 'data:image/svg+xml,%3Csvg%2F%3E' } } },
    ]);
  });
});

describe('settings:user-file-icon-themes', () => {
  const folder = path.join(frontendConfigDir(), 'file-icon-themes', 'mine');

  function generic() {
    const [entry] = handler('settings:user-file-icon-themes')() as { theme: { generic: string } }[];
    return entry.theme.generic;
  }

  test('returns none without folder', () => {
    expect(handler('settings:user-file-icon-themes')()).toEqual([]);
  });

  test('changes url with svg', () => {
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, 'theme.json'), JSON.stringify({ name: 'Mine', generic: 'file.svg' }));
    fs.writeFileSync(path.join(folder, 'file.svg'), '<svg/>');
    fs.utimesSync(path.join(folder, 'file.svg'), 1, 1);
    const before = generic();

    fs.utimesSync(path.join(folder, 'file.svg'), 2, 2);

    expect(before).toBe('app://elsewise/file-icon-themes/mine/file.svg?v=1000');
    expect(generic()).toBe('app://elsewise/file-icon-themes/mine/file.svg?v=2000');
  });

  test('leaves missing svg unversioned', () => {
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, 'theme.json'), JSON.stringify({ name: 'Mine', generic: 'file.svg' }));

    expect(generic()).toBe('app://elsewise/file-icon-themes/mine/file.svg');
  });
});

describe('watchUserFiles', () => {
  const send = vi.fn();
  let stop: (() => void) | undefined;

  // Watches, then waits out the events FSEvents still reports from just before, e.g. the previous test's.
  async function watch() {
    vi.mocked(BrowserWindow.getAllWindows).mockReturnValue([{ webContents: { send } } as unknown as BrowserWindow]);
    stop = watchUserFiles();
    await new Promise((resolve) => setTimeout(resolve, 300));
    send.mockClear();
  }

  function put(file: string, content = '{}') {
    fs.mkdirSync(path.dirname(path.join(frontendConfigDir(), file)), { recursive: true });
    fs.writeFileSync(path.join(frontendConfigDir(), file), content);
  }

  afterEach(() => {
    stop?.();
    send.mockReset();
  });

  test.each(['themes', 'keymaps', 'system-icon-themes', 'file-icon-themes'])('creates %s folder', async (folder) => {
    await watch();

    expect(fs.existsSync(path.join(frontendConfigDir(), folder))).toBe(true);
  });

  test('sends themes for written theme', async () => {
    put('themes/dusk.json');
    await watch();

    put('themes/dusk.json', '{ "name": "Dusk" }');

    await vi.waitFor(() => expect(send).toHaveBeenCalledWith('settings:changed', 'themes'));
  });

  test('sends keymaps for deleted keymap', async () => {
    put('keymaps/emacs.json');
    await watch();

    fs.rmSync(path.join(frontendConfigDir(), 'keymaps', 'emacs.json'));

    await vi.waitFor(() => expect(send).toHaveBeenCalledWith('settings:changed', 'keymaps'));
  });

  test('sends themes for recreated themes folder', async () => {
    await watch();
    fs.rmSync(path.join(frontendConfigDir(), 'themes'), { recursive: true });

    put('themes/dusk.json');

    await vi.waitFor(() => expect(send).toHaveBeenCalledWith('settings:changed', 'themes'));
  });

  describe.each(['system-icon-themes', 'file-icon-themes'])('%s', (folder) => {
    test.each(['theme.json', 'icons/file.svg'])('sends folder for written %s', async (file) => {
      put(`${folder}/mine/${file}`);
      await watch();

      put(`${folder}/mine/${file}`, '{ }');

      await vi.waitFor(() => expect(send).toHaveBeenCalledWith('settings:changed', folder));
      expect(send).toHaveBeenCalledTimes(1);
    });

    test('sends folder for theme moved in and out', async () => {
      put('elsewhere/mine/theme.json');
      await watch();
      const outside = path.join(frontendConfigDir(), 'elsewhere', 'mine');
      const inside = path.join(frontendConfigDir(), folder, 'mine');

      fs.renameSync(outside, inside);
      await vi.waitFor(() => expect(send).toHaveBeenCalledWith('settings:changed', folder));
      send.mockClear();

      fs.renameSync(inside, outside);
      await vi.waitFor(() => expect(send).toHaveBeenCalledWith('settings:changed', folder));
    });
  });

  test('skips settings and temporary files', async () => {
    await watch();

    put('settings.json');
    put('themes/dusk.json.tmp');
    put('keymaps/notes.txt');

    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(send).not.toHaveBeenCalled();
  });
});

function write(settings: unknown) {
  fs.mkdirSync(frontendConfigDir(), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(settings));
}
