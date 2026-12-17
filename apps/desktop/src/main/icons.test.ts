import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LoadedFileIcons, LoadedFileIconTheme, LoadedSystemIconTheme } from '@elsewise/bridge';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { readFileIcons, readFileIconThemes, readSystemIconThemes } from './icons';

const URL = 'app://elsewise/icons';

let folder: string;

beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'elsewise-'));
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(folder, { recursive: true, force: true });
});

// Writes `content` to `file` in the folder, as is when a string and as JSON otherwise.
function put(file: string, content: unknown) {
  fs.mkdirSync(path.dirname(path.join(folder, file)), { recursive: true });
  fs.writeFileSync(path.join(folder, file), typeof content === 'string' ? content : JSON.stringify(content));
}

describe('readSystemIconThemes', () => {
  test('inlines icons', () => {
    put('line/theme.json', { name: 'Line', icons: { close: 'icons/x#.svg' } });
    put('line/icons/x#.svg', '<svg fill="#000">é</svg>');

    const theme = {
      name: 'Line',
      icons: { close: `data:image/svg+xml,${encodeURIComponent('<svg fill="#000">é</svg>')}` },
    };
    expect(readSystemIconThemes(folder)).toEqual([{ id: 'line', theme }]);
    expect(LoadedSystemIconTheme.parse(theme)).toEqual(theme);
  });

  test('leaves out and logs unreadable icon', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    put('line/theme.json', { name: 'Line', icons: { close: 'missing.svg', add: 'add.svg' } });
    put('line/add.svg', '<svg/>');

    expect(readSystemIconThemes(folder)).toEqual([
      { id: 'line', theme: { name: 'Line', icons: { add: 'data:image/svg+xml,%3Csvg%2F%3E' } } },
    ]);
    expect(error).toHaveBeenCalledWith(expect.stringMatching(/missing\.svg: unreadable/), expect.anything());
  });

  test('fails malformed theme', () => {
    put('line/theme.json', { name: 'Line' });

    expect(readSystemIconThemes(folder)).toEqual([
      { id: 'line', error: expect.stringMatching(/theme\.json is malformed/) },
    ]);
  });
});

describe('readFileIconThemes', () => {
  test('resolves every icon', () => {
    put('acme/theme.json', {
      name: 'Acme',
      names: { Dockerfile: 'docker.svg' },
      extensions: { ts: { light: 'light/ts.svg', dark: 'dark/ts.svg' } },
      generic: './file.svg',
      folder: 'folder.svg',
      folderOpen: 'open.svg',
    });

    const themes = readFileIconThemes(folder, URL);

    const theme = {
      name: 'Acme',
      names: { Dockerfile: `${URL}/acme/docker.svg` },
      extensions: { ts: { light: `${URL}/acme/light/ts.svg`, dark: `${URL}/acme/dark/ts.svg` } },
      generic: `${URL}/acme/file.svg`,
      folder: `${URL}/acme/folder.svg`,
      folderOpen: `${URL}/acme/open.svg`,
    };
    expect(themes).toEqual([{ id: 'acme', theme }]);
    expect(LoadedFileIconTheme.parse(theme)).toEqual(theme);
  });

  test.each([
    ['c#.svg', 'c%23.svg'],
    ['what?.svg', 'what%3F.svg'],
    ['file icon.svg', 'file%20icon.svg'],
    ['file%20icon.svg', 'file%2520icon.svg'],
    ['a"b&c.svg', 'a%22b%26c.svg'],
    ['./a//b/./c.svg', 'a/b/c.svg'],
  ])('encodes %s', (icon, encoded) => {
    put('acme/theme.json', { name: 'Acme', generic: icon });

    expect(readFileIconThemes(folder, URL)).toEqual([
      { id: 'acme', theme: { name: 'Acme', generic: `${URL}/acme/${encoded}` } },
    ]);
  });

  test('sorts by id and ignores files', () => {
    put('b/theme.json', { name: 'B', generic: 'file.svg' });
    put('a/theme.json', { name: 'A', generic: 'file.svg' });
    put('theme.json', { name: 'Loose', generic: 'file.svg' });

    expect(readFileIconThemes(folder, URL).map(({ id }) => id)).toEqual(['a', 'b']);
  });

  test.each([
    ['without theme.json', 'acme/file.svg', '<svg/>', /failed to read .*theme\.json/],
    ['with invalid JSON', 'acme/theme.json', '{', /theme\.json is not JSON/],
    ['with malformed theme.json', 'acme/theme.json', { name: 'Acme' }, /theme\.json is malformed/],
    ['with invalid id', '-acme/theme.json', { name: 'Acme', generic: 'file.svg' }, /-acme has an invalid id/],
  ])('fails theme %s', (_, file, content, error) => {
    put(file, content);

    expect(readFileIconThemes(folder, URL)).toEqual([{ id: file.split('/')[0], error: expect.stringMatching(error) }]);
  });
});

describe('readFileIcons', () => {
  test('returns none without icons.json', () => {
    expect(readFileIcons(folder, URL)).toEqual({ icons: {} });
  });

  test('resolves names and extensions', () => {
    put('icons.json', { names: { Makefile: 'make.svg' }, extensions: { tf: { light: 'a.svg', dark: 'b.svg' } } });

    const icons = {
      names: { Makefile: `${URL}/make.svg` },
      extensions: { tf: { light: `${URL}/a.svg`, dark: `${URL}/b.svg` } },
    };
    expect(readFileIcons(folder, URL)).toEqual({ icons });
    expect(LoadedFileIcons.parse(icons)).toEqual(icons);
  });

  test('fails malformed icons.json', () => {
    put('icons.json', { names: { Makefile: 'make.png' } });

    expect(readFileIcons(folder, URL)).toEqual({ error: expect.stringMatching(/icons\.json is malformed/) });
  });
});
