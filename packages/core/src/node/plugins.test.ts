import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { parsePluginEntries, readPluginsSync } from './plugins';

const ENTRY = { id: '@acme/hello', enabled: true };
const MANIFEST = {
  id: '@acme/hello',
  name: 'Hello',
  version: '1.0.0',
  elsewise: '^1.0.0',
  frontend: { main: 'main.js' },
};

let root: string;
let folder: string;
let entries: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'elsewise-'));
  folder = path.join(root, 'plugin');
  entries = path.join(folder, 'manifest.json');
  fs.mkdirSync(folder);
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(root, { recursive: true, force: true });
});

// Installs a plugin in `name` with `manifest`, written as is when a string and as JSON otherwise.
function install(name: string, manifest: unknown) {
  fs.mkdirSync(path.join(folder, name), { recursive: true });
  fs.writeFileSync(
    path.join(folder, name, 'manifest.json'),
    typeof manifest === 'string' ? manifest : JSON.stringify(manifest),
  );
}

// Fails the read of `scope` with `code`, as if it changed after the plugins folder was listed.
function failScope(scope: string, code: string) {
  const readdirSync = fs.readdirSync.bind(fs) as (target: fs.PathLike) => string[];
  vi.spyOn(fs, 'readdirSync').mockImplementation(((target: fs.PathLike) => {
    if (target === path.join(folder, scope)) {
      throw Object.assign(new Error(`${code}: scandir '${target}'`), { code });
    }
    return readdirSync(target);
  }) as typeof fs.readdirSync);
}

describe('readPluginsSync', () => {
  test('reads each folder sorted, enabled as entries say', () => {
    fs.writeFileSync(entries, JSON.stringify([ENTRY, { id: '@acme/goodbye', enabled: false }]));
    install('@acme/hello', MANIFEST);
    install('@acme/goodbye', { ...MANIFEST, id: '@acme/goodbye' });

    expect(readPluginsSync(folder, entries)).toEqual([
      { manifest: { ...MANIFEST, id: '@acme/goodbye' }, enabled: false },
      { manifest: MANIFEST, enabled: true },
    ]);
  });

  test('disables every plugin without entries', () => {
    install('@acme/hello', MANIFEST);

    expect(readPluginsSync(folder, entries)).toEqual([{ manifest: MANIFEST, enabled: false }]);
  });

  test('reads none without folder', () => {
    fs.rmdirSync(folder);

    expect(readPluginsSync(folder, entries)).toEqual([]);
  });

  test('ignores files', () => {
    install('@acme/hello', MANIFEST);
    fs.writeFileSync(path.join(folder, '.DS_Store'), '');

    expect(readPluginsSync(folder, entries)).toEqual([{ manifest: MANIFEST, enabled: false }]);
  });

  test('reads plugins in several scopes, sorted by scope', () => {
    install('@beta/hello', { ...MANIFEST, id: '@beta/hello' });
    install('@acme/hello', MANIFEST);
    install('@acme/goodbye', { ...MANIFEST, id: '@acme/goodbye' });

    expect(
      readPluginsSync(folder, entries).map((plugin) => ('manifest' in plugin ? plugin.manifest.id : plugin.id)),
    ).toEqual(['@acme/goodbye', '@acme/hello', '@beta/hello']);
  });

  test('ignores empty scope and files in scope', () => {
    install('@acme/hello', MANIFEST);
    fs.mkdirSync(path.join(folder, '@empty'));
    fs.writeFileSync(path.join(folder, '@acme', '.DS_Store'), '');

    expect(readPluginsSync(folder, entries)).toEqual([{ manifest: MANIFEST, enabled: false }]);
  });

  test('reports folder outside scope', () => {
    install('hello', MANIFEST);

    expect(readPluginsSync(folder, entries)).toEqual([
      { id: 'hello', enabled: false, error: expect.stringMatching(/hello is not in a scope folder such as @elsewise/) },
    ]);
  });

  test('reports manifest that declares another scope', () => {
    install('@beta/hello', MANIFEST);

    expect(readPluginsSync(folder, entries)).toEqual([
      {
        id: '@beta/hello',
        enabled: false,
        error: expect.stringMatching(/declares the id @acme\/hello, not its folder's @beta\/hello/),
      },
    ]);
  });

  test('reports unreadable scope, reading other scopes', () => {
    install('@acme/hello', MANIFEST);
    install('@beta/hello', { ...MANIFEST, id: '@beta/hello' });
    failScope('@acme', 'EACCES');

    expect(readPluginsSync(folder, entries)).toEqual([
      { id: '@acme', enabled: false, error: expect.stringMatching(/failed to read .*@acme: EACCES/) },
      { manifest: { ...MANIFEST, id: '@beta/hello' }, enabled: false },
    ]);
  });

  test('skips scope removed while reading', () => {
    install('@acme/hello', MANIFEST);
    install('@beta/hello', { ...MANIFEST, id: '@beta/hello' });
    failScope('@acme', 'ENOENT');

    expect(readPluginsSync(folder, entries)).toEqual([
      { manifest: { ...MANIFEST, id: '@beta/hello' }, enabled: false },
    ]);
  });

  test('reports missing manifest', () => {
    fs.mkdirSync(path.join(folder, '@acme/hello'), { recursive: true });

    expect(readPluginsSync(folder, entries)).toEqual([
      { id: '@acme/hello', enabled: false, error: expect.stringMatching(/manifest\.json does not exist/) },
    ]);
  });

  test('reports unreadable manifest', () => {
    fs.mkdirSync(path.join(folder, '@acme/hello', 'manifest.json'), { recursive: true });

    expect(readPluginsSync(folder, entries)).toEqual([
      { id: '@acme/hello', enabled: false, error: expect.stringMatching(/failed to read .*EISDIR/) },
    ]);
  });

  test.each([
    ['is not JSON', '{', /manifest\.json is not JSON/],
    ['is malformed', { ...MANIFEST, version: '1.0' }, /manifest\.json is malformed/],
    [
      'declares another id',
      { ...MANIFEST, id: '@acme/goodbye' },
      /declares the id @acme\/goodbye, not its folder's @acme\/hello/,
    ],
  ])('reports manifest that %s', (_, manifest, error) => {
    install('@acme/hello', manifest);

    expect(readPluginsSync(folder, entries)).toEqual([
      { id: '@acme/hello', enabled: false, error: expect.stringMatching(error) },
    ]);
  });

  test('throws for unreadable entries', () => {
    fs.mkdirSync(entries);

    expect(() => readPluginsSync(folder, entries)).toThrow(/EISDIR/);
  });

  test('throws for malformed entries', () => {
    fs.writeFileSync(entries, '[1]');

    expect(() => readPluginsSync(folder, entries)).toThrow(/entry 0 is malformed/);
  });
});

describe('readPluginsSync with id', () => {
  test('reads plugin with id only', () => {
    fs.writeFileSync(entries, JSON.stringify([ENTRY]));
    install('@acme/hello', MANIFEST);
    install('@acme/goodbye', { ...MANIFEST, id: '@acme/goodbye' });

    expect(readPluginsSync(folder, entries, '@acme/hello')).toEqual({ manifest: MANIFEST, enabled: true });
  });

  test('returns undefined without folder', () => {
    expect(readPluginsSync(folder, entries, '@acme/hello')).toBeUndefined();
  });

  test.each(['../hello', 'hello', '@acme/..', '@acme/hello/daemon'])('throws for id %j', (id) => {
    expect(() => readPluginsSync(folder, entries, id)).toThrow(/not a plugin id/);
  });
});

describe('parsePluginEntries', () => {
  test('drops unknown properties', () => {
    expect(parsePluginEntries([{ ...ENTRY, extra: 'ignored' }])).toEqual([ENTRY]);
  });

  test.each([
    ['is not an array', { plugins: [ENTRY] }, /not an array/],
    ['has a null entry', [ENTRY, null], /entry 1 is malformed/],
    ['has an entry missing a property', [{ id: '@acme/hello' }], /entry 0 is malformed/],
    ['has an entry with an id without a scope', [{ ...ENTRY, id: 'hello' }], /entry 0 is malformed/],
    ['has an entry with an id that leaves its scope', [{ ...ENTRY, id: '@acme/..' }], /entry 0 is malformed/],
    ['has two entries with the same id', [ENTRY, { ...ENTRY, enabled: false }], /share the id @acme\/hello/],
  ])('throws when list %s', (_, value, error) => {
    expect(() => parsePluginEntries(value)).toThrow(error);
  });
});
