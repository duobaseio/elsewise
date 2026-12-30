import fs from 'node:fs';
import path from 'node:path';
import { frontendDataDir } from '@elsewise/core/node';
import { ipcMain } from 'electron';
import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { handlePlugins } from './plugins';

vi.mock('electron', () => ({ ipcMain: { handle: vi.fn() } }));
// The real `writeJsonSync`, but in a temporary folder rather than the user's data folder.
vi.mock('@elsewise/core/node', async (importOriginal) => {
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const data = mkdtempSync(join(tmpdir(), 'elsewise-'));
  return { ...(await importOriginal<typeof import('@elsewise/core/node')>()), frontendDataDir: () => data };
});

const ENTRIES_FILE = path.join(frontendDataDir(), 'plugin', 'manifest.json');
const PLUGINS_FOLDER = path.join(frontendDataDir(), 'plugin', 'installed');
const ENTRY = { id: '@acme/hello', enabled: true };
const MANIFEST = {
  id: '@acme/hello',
  name: 'Hello',
  version: '1.0.0',
  elsewise: '^1.0.0',
  frontend: { main: 'main.js' },
};
const URL = 'app://elsewise/plugins/@acme/hello/frontend/main.js';

const NOTHING = { themes: [], keymaps: [], systemIconThemes: [], fileIconThemes: [], fileIcons: { icons: {} } };
const DUSK = { name: 'Dusk', dark: { interface: { background: '#1c2430' }, editor: {}, terminal: {} } };
const EMACS = { name: 'Emacs', keys: { '@example/rename': ['Ctrl-r'] } };

// Each list `validate` rejects, with the error it rejects it with.
const MALFORMED: [string, unknown, RegExp][] = [
  ['is not an array', { plugins: [ENTRY] }, /not an array/],
  ['has a null entry', [ENTRY, null], /entry 1 is malformed/],
  ['has an entry missing a property', [{ id: '@acme/hello' }], /entry 0 is malformed/],
  ['has an entry with a property of the wrong type', [{ ...ENTRY, enabled: 'true' }], /entry 0 is malformed/],
  ['has an entry with an id that leaves its scope', [{ ...ENTRY, id: '@acme/..' }], /entry 0 is malformed/],
  ['has two entries with the same id', [ENTRY, { ...ENTRY, enabled: false }], /share the id @acme\/hello/],
];

beforeEach(() => {
  fs.mkdirSync(PLUGINS_FOLDER, { recursive: true });
});

afterEach(() => {
  fs.rmSync(path.dirname(PLUGINS_FOLDER), { recursive: true, force: true });
  vi.restoreAllMocks();
});

afterAll(() => {
  fs.rmSync(frontendDataDir(), { recursive: true, force: true });
});

// Returns the handler `handlePlugins` registers for `channel`.
function handler(channel: string) {
  handlePlugins();

  return vi.mocked(ipcMain.handle).mock.calls.find(([name]) => name === channel)?.[1] as unknown as (
    event?: unknown,
    argument?: unknown,
  ) => unknown;
}

// Installs a plugin in `folder` with `manifest`, written as is when a string and as JSON otherwise.
function install(folder: string, manifest: unknown) {
  fs.mkdirSync(path.join(PLUGINS_FOLDER, folder), { recursive: true });
  fs.writeFileSync(
    path.join(PLUGINS_FOLDER, folder, 'manifest.json'),
    typeof manifest === 'string' ? manifest : JSON.stringify(manifest),
  );
}

// Writes `content` to `file` in the frontend part of the plugin in `folder`, as is when a string and as JSON otherwise.
function frontend(folder: string, file: string, content: unknown) {
  fs.mkdirSync(path.dirname(path.join(PLUGINS_FOLDER, folder, 'frontend', file)), { recursive: true });
  fs.writeFileSync(
    path.join(PLUGINS_FOLDER, folder, 'frontend', file),
    typeof content === 'string' ? content : JSON.stringify(content),
  );
}

describe('plugins:list', () => {
  test('returns no plugins when the plugins folder does not exist', () => {
    fs.rmdirSync(PLUGINS_FOLDER);

    expect(handler('plugins:list')()).toEqual([]);
  });

  test('returns plugin in each folder by name, enabled as the file says', () => {
    fs.writeFileSync(ENTRIES_FILE, JSON.stringify([ENTRY, { id: '@acme/goodbye', enabled: false }]));
    install('@acme/hello', MANIFEST);
    install('@acme/goodbye', { ...MANIFEST, id: '@acme/goodbye' });

    expect(handler('plugins:list')()).toEqual([
      {
        manifest: { ...MANIFEST, id: '@acme/goodbye' },
        ...NOTHING,
        url: 'app://elsewise/plugins/@acme/goodbye/frontend/main.js',
        enabled: false,
      },
      { manifest: MANIFEST, ...NOTHING, url: URL, enabled: true },
    ]);
  });

  test("reads plugin's manifest without unknown properties", () => {
    fs.writeFileSync(ENTRIES_FILE, JSON.stringify([ENTRY]));
    install('@acme/hello', { ...MANIFEST, extra: 'ignored', frontend: { main: 'main.js', entry: 'ignored' } });

    expect(handler('plugins:list')()).toEqual([{ manifest: MANIFEST, ...NOTHING, url: URL, enabled: true }]);
  });

  test("resolves url from frontend part's main", () => {
    fs.writeFileSync(ENTRIES_FILE, JSON.stringify([ENTRY]));
    install('@acme/hello', { ...MANIFEST, frontend: { main: 'dist/index.js' } });

    expect(handler('plugins:list')()).toEqual([
      {
        manifest: { ...MANIFEST, frontend: { main: 'dist/index.js' } },
        ...NOTHING,
        url: 'app://elsewise/plugins/@acme/hello/frontend/dist/index.js',
        enabled: true,
      },
    ]);
  });

  test('returns plugin whose frontend part has no main without url, with its themes', () => {
    fs.writeFileSync(ENTRIES_FILE, JSON.stringify([ENTRY]));
    install('@acme/hello', { ...MANIFEST, frontend: {} });
    frontend('@acme/hello', 'themes/dusk.json', DUSK);

    expect(handler('plugins:list')()).toEqual([
      {
        manifest: { ...MANIFEST, frontend: {} },
        ...NOTHING,
        themes: [{ id: 'dusk', theme: DUSK }],
        enabled: true,
      },
    ]);
  });

  test('returns plugin with daemon part with its manifest', () => {
    fs.writeFileSync(ENTRIES_FILE, JSON.stringify([ENTRY]));
    install('@acme/hello', { ...MANIFEST, daemon: {} });

    expect(handler('plugins:list')()).toEqual([
      { manifest: { ...MANIFEST, daemon: { main: 'main.js' } }, ...NOTHING, url: URL, enabled: true },
    ]);
  });

  test('disables plugin without entry', () => {
    install('@acme/hello', MANIFEST);

    expect(handler('plugins:list')()).toEqual([{ manifest: MANIFEST, ...NOTHING, url: URL, enabled: false }]);
  });

  test('ignores entry without folder', () => {
    fs.writeFileSync(ENTRIES_FILE, JSON.stringify([ENTRY, { id: '@acme/goodbye', enabled: true }]));
    install('@acme/hello', MANIFEST);

    expect(handler('plugins:list')()).toEqual([{ manifest: MANIFEST, ...NOTHING, url: URL, enabled: true }]);
  });

  test('ignores files in plugins folder', () => {
    install('@acme/hello', MANIFEST);
    fs.writeFileSync(path.join(PLUGINS_FOLDER, '.DS_Store'), '');

    expect(handler('plugins:list')()).toEqual([{ manifest: MANIFEST, ...NOTHING, url: URL, enabled: false }]);
  });

  test('fails plugin without manifest', () => {
    fs.writeFileSync(ENTRIES_FILE, JSON.stringify([ENTRY]));
    fs.mkdirSync(path.join(PLUGINS_FOLDER, '@acme/hello'), { recursive: true });

    expect(handler('plugins:list')()).toEqual([
      { ...ENTRY, error: expect.stringMatching(/manifest\.json does not exist/) },
    ]);
  });

  test('fails plugin with unreadable manifest', () => {
    fs.writeFileSync(ENTRIES_FILE, JSON.stringify([ENTRY]));
    fs.mkdirSync(path.join(PLUGINS_FOLDER, '@acme/hello', 'manifest.json'), { recursive: true });

    expect(handler('plugins:list')()).toEqual([{ ...ENTRY, error: expect.stringMatching(/failed to read .*EISDIR/) }]);
  });

  test.each([
    ['is not JSON', '{', /manifest\.json is not JSON/],
    ['is malformed', { ...MANIFEST, version: '1.0' }, /manifest\.json is malformed/],
    ['has no frontend part', { ...MANIFEST, frontend: undefined, daemon: {} }, /manifest\.json is malformed/],
    [
      'declares another id',
      { ...MANIFEST, id: '@acme/goodbye' },
      /declares the id @acme\/goodbye, not its folder's @acme\/hello/,
    ],
  ])('fails plugin whose manifest %s', (_, manifest, error) => {
    fs.writeFileSync(ENTRIES_FILE, JSON.stringify([ENTRY]));
    install('@acme/hello', manifest);
    install('@acme/other', { ...MANIFEST, id: '@acme/other' });

    expect(handler('plugins:list')()).toEqual([
      { ...ENTRY, error: expect.stringMatching(error) },
      {
        manifest: { ...MANIFEST, id: '@acme/other' },
        ...NOTHING,
        url: 'app://elsewise/plugins/@acme/other/frontend/main.js',
        enabled: false,
      },
    ]);
  });

  test('reads themes and keymaps in frontend part, sorted by id', () => {
    install('@acme/hello', MANIFEST);
    frontend('@acme/hello', 'themes/dusk.json', DUSK);
    frontend('@acme/hello', 'themes/dawn.json', { ...DUSK, name: 'Dawn' });
    frontend('@acme/hello', 'keymaps/emacs.json', EMACS);

    expect(handler('plugins:list')()).toEqual([
      {
        manifest: MANIFEST,
        ...NOTHING,
        themes: [
          { id: 'dawn', theme: { ...DUSK, name: 'Dawn' } },
          { id: 'dusk', theme: DUSK },
        ],
        keymaps: [{ id: 'emacs', keymap: EMACS }],
        url: URL,
        enabled: false,
      },
    ]);
  });

  test('reads icons in frontend part', () => {
    install('@acme/hello', MANIFEST);
    frontend('@acme/hello', 'system-icon-themes/line/theme.json', { name: 'Line', icons: { close: 'x.svg' } });
    frontend('@acme/hello', 'system-icon-themes/line/x.svg', '<svg/>');
    frontend('@acme/hello', 'file-icon-themes/acme/theme.json', { name: 'Acme', file: 'file.svg' });
    frontend('@acme/hello', 'file-icons/icons.json', { extensions: { tf: 'icons/terraform.svg' } });

    const root = 'app://elsewise/plugins/@acme/hello/frontend';
    expect(handler('plugins:list')()).toEqual([
      {
        manifest: MANIFEST,
        ...NOTHING,
        systemIconThemes: [
          { id: 'line', theme: { name: 'Line', icons: { close: 'data:image/svg+xml,%3Csvg%2F%3E' } } },
        ],
        fileIconThemes: [{ id: 'acme', theme: { name: 'Acme', file: `${root}/file-icon-themes/acme/file.svg` } }],
        fileIcons: { icons: { extensions: { tf: `${root}/file-icons/icons/terraform.svg` } } },
        url: URL,
        enabled: false,
      },
    ]);
  });

  test('ignores anything but JSON files in frontend part', () => {
    install('@acme/hello', MANIFEST);
    frontend('@acme/hello', 'themes/README.md', '# Dusk');
    frontend('@acme/hello', 'themes/old.json/dusk.json', DUSK);
    frontend('@acme/hello', 'keymaps/.DS_Store', '');

    expect(handler('plugins:list')()).toEqual([{ manifest: MANIFEST, ...NOTHING, url: URL, enabled: false }]);
  });

  test.each([
    ['is not JSON', 'dusk', '{', /dusk\.json is not JSON/],
    ['is malformed', 'dusk', { name: 'Dusk' }, /dusk\.json is malformed/],
    ['has an invalid id', '-dusk', DUSK, /-dusk\.json has an invalid id/],
  ])('fails theme that %s', (_, id, content, error) => {
    install('@acme/hello', MANIFEST);
    frontend('@acme/hello', `themes/${id}.json`, content);
    frontend('@acme/hello', 'themes/other.json', DUSK);

    expect(handler('plugins:list')()).toEqual([
      {
        manifest: MANIFEST,
        ...NOTHING,
        themes: [
          { id, error: expect.stringMatching(error) },
          { id: 'other', theme: DUSK },
        ],
        url: URL,
        enabled: false,
      },
    ]);
  });

  test('fails malformed keymap', () => {
    install('@acme/hello', MANIFEST);
    frontend('@acme/hello', 'keymaps/emacs.json', { keys: {} });

    expect(handler('plugins:list')()).toEqual([
      {
        manifest: MANIFEST,
        ...NOTHING,
        keymaps: [{ id: 'emacs', error: expect.stringMatching(/emacs\.json is malformed/) }],
        url: URL,
        enabled: false,
      },
    ]);
  });

  test('skips themes when folder cannot be read', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    install('@acme/hello', MANIFEST);
    frontend('@acme/hello', 'themes', '');

    expect(handler('plugins:list')()).toEqual([{ manifest: MANIFEST, ...NOTHING, url: URL, enabled: false }]);
    expect(error).toHaveBeenCalledWith(expect.stringMatching(/themes: unreadable, skipping it/), expect.anything());
  });

  test('throws when the file cannot be read', () => {
    fs.mkdirSync(ENTRIES_FILE);

    expect(() => handler('plugins:list')()).toThrow(/EISDIR/);
  });

  test.each(MALFORMED)('throws when the list %s', (_, plugins, error) => {
    fs.writeFileSync(ENTRIES_FILE, JSON.stringify(plugins));
    install('@acme/hello', MANIFEST);

    expect(() => handler('plugins:list')()).toThrow(error);
  });

  describe('plugins:get', () => {
    test('returns plugin with id only', () => {
      fs.writeFileSync(ENTRIES_FILE, JSON.stringify([ENTRY]));
      install('@acme/hello', MANIFEST);
      install('@acme/goodbye', { ...MANIFEST, id: '@acme/goodbye' });

      expect(handler('plugins:get')(undefined, '@acme/hello')).toEqual({
        manifest: MANIFEST,
        ...NOTHING,
        url: URL,
        enabled: true,
      });
    });

    test('returns undefined for id without folder', () => {
      install('@acme/hello', MANIFEST);

      expect(handler('plugins:get')(undefined, '@acme/goodbye')).toBeUndefined();
    });

    test.each(['../hello', 'hello', '@acme/..'])('throws for id %j', (id) => {
      install('@acme/hello', MANIFEST);

      expect(() => handler('plugins:get')(undefined, id)).toThrow(/not a plugin id/);
    });
  });
});

describe('plugins:set', () => {
  test('writes the plugins without unknown properties', () => {
    handler('plugins:set')({}, [{ ...ENTRY, extra: 'ignored' }]);

    expect(JSON.parse(fs.readFileSync(ENTRIES_FILE, 'utf8'))).toEqual([ENTRY]);
  });

  test.each(MALFORMED)('throws and leaves the file untouched when the list %s', (_, plugins, error) => {
    const existing = JSON.stringify([ENTRY]);
    fs.writeFileSync(ENTRIES_FILE, existing);

    expect(() => handler('plugins:set')({}, plugins)).toThrow(error);
    expect(fs.readFileSync(ENTRIES_FILE, 'utf8')).toBe(existing);
  });
});
