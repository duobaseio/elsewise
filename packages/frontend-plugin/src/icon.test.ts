import { describe, expect, test } from 'vitest';
import { FileIcons, FileIconTheme, IconPath, SystemIconTheme } from './icon';

describe('SystemIconTheme', () => {
  test('keeps icons', () => {
    const theme = { name: 'Icons', icons: { close: 'x.svg', 'revert-chunk': './revert.svg' } };

    expect(SystemIconTheme.parse(theme)).toEqual(theme);
  });

  test('drops unknown icons', () => {
    expect(SystemIconTheme.parse({ name: 'Icons', icons: { close: 'x.svg', unknown: 'u.svg' } })).toEqual({
      name: 'Icons',
      icons: { close: 'x.svg' },
    });
  });

  test.each([
    ['without name', { icons: {} }],
    ['with blank name', { name: ' ', icons: {} }],
    ['without icons', { name: 'Icons' }],
    ['with light and dark', { name: 'Icons', icons: { close: { light: 'a.svg', dark: 'b.svg' } } }],
    ['with invalid icon', { name: 'Icons', icons: { close: 'x.png' } }],
  ])('rejects theme %s', (_, theme) => {
    expect(SystemIconTheme.safeParse(theme).success).toBe(false);
  });
});

describe('FileIconTheme', () => {
  test('keeps names, extensions and folders', () => {
    const theme = {
      name: 'Icons',
      names: { Dockerfile: 'docker.svg' },
      extensions: { ts: './typescript.svg', 'd.ts': { light: 'types-light.svg', dark: 'types-dark.svg' } },
      generic: 'file.svg',
      folder: 'folder.svg',
      folderOpen: 'folder-open.svg',
    };

    expect(FileIconTheme.parse(theme)).toEqual(theme);
  });

  test('leaves folders unset', () => {
    expect(FileIconTheme.parse({ name: 'Icons', generic: 'file.svg' })).toEqual({
      name: 'Icons',
      generic: 'file.svg',
    });
  });

  test.each([
    ['without generic', { name: 'Icons' }],
    ['without name', { generic: 'file.svg' }],
    ['with blank name', { name: ' ', generic: 'file.svg' }],
    ['with light only', { name: 'Icons', generic: { light: 'file.svg' } }],
    ['with dark only', { name: 'Icons', generic: { dark: 'file.svg' } }],
    ['with unknown variant', { name: 'Icons', generic: { light: 'a.svg', dark: 'b.svg', contrast: 'c.svg' } }],
    ['with invalid extension icon', { name: 'Icons', generic: 'file.svg', extensions: { ts: 'ts.png' } }],
  ])('rejects theme %s', (_, theme) => {
    expect(FileIconTheme.safeParse(theme).success).toBe(false);
  });
});

describe('FileIcons', () => {
  test('keeps names and extensions', () => {
    const icons = {
      names: { 'Cargo.toml': 'cargo.svg' },
      extensions: { rs: { light: 'rs-light.svg', dark: 'rs.svg' } },
    };

    expect(FileIcons.parse(icons)).toEqual(icons);
  });

  test('drops theme fields', () => {
    expect(FileIcons.parse({ name: 'Icons', generic: 'file.svg', extensions: { rs: 'rs.svg' } })).toEqual({
      extensions: { rs: 'rs.svg' },
    });
  });

  test('rejects dark only', () => {
    expect(FileIcons.safeParse({ names: { Makefile: { dark: 'make.svg' } } }).success).toBe(false);
  });
});

describe('IconPath', () => {
  test.each([
    'file.svg',
    './file.svg',
    'icons/file.svg',
    './icons/dark/file.SVG',
    'file icon.svg',
    'file%20icon.svg',
    '.hidden/file.svg',
    'file..svg',
  ])('accepts %s', (path) => {
    expect(IconPath.safeParse(path).success).toBe(true);
  });

  test.each([
    '',
    'file',
    'file.png',
    'file.svg.png',
    '/icons/file.svg',
    '//host/file.svg',
    'C:/icons/file.svg',
    'https://example.com/file.svg',
    'app://icons/file.svg',
    'data:image/svg+xml,file.svg',
    'icons\\file.svg',
    '../file.svg',
    'icons/../../file.svg',
    './../file.svg',
    '%2e%2e/file.svg',
    '.%2E/file.svg',
    'icons%2f..%2ffile.svg',
    'icons%5Cfile.svg',
    '%252e%252e/file.svg',
  ])('rejects %s', (path) => {
    expect(IconPath.safeParse(path).success).toBe(false);
  });
});
