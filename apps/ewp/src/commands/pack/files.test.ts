import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import * as z from 'zod';
import { CliError } from '../../error';
import { entriesOf, formatSize, MiB, readJson } from './files';

let folder: string;

beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ewp-files-test-'));
});

afterEach(() => {
  fs.rmSync(folder, { recursive: true, force: true });
});

describe('entriesOf', () => {
  test('does not follow links', () => {
    fs.mkdirSync(path.join(folder, 'themes'));
    fs.writeFileSync(path.join(folder, 'themes', 'dusk.json'), '{}');
    fs.symlinkSync(path.join(folder, 'themes'), path.join(folder, 'linked'), 'junction');

    const paths = entriesOf(folder).map(({ parentPath, name }) => path.relative(folder, path.join(parentPath, name)));

    expect(paths.sort()).toEqual(['linked', 'themes', path.join('themes', 'dusk.json')]);
  });
});

describe('readJson', () => {
  const Plugin = z.object({ name: z.string() });
  let file: string;

  beforeEach(() => {
    file = path.join(folder, 'plugin.json');
  });

  test('returns the JSON in a file', () => {
    fs.writeFileSync(file, '{"name":"Git"}');

    expect(readJson(file, Plugin)).toEqual({ name: 'Git' });
  });

  test('reads a missing file as undefined', () => {
    expect(readJson(file, Plugin.optional())).toBeUndefined();
    expect(() => readJson(file, Plugin)).toThrow(`${file} is malformed`);
  });

  test.each([
    ['{', 'Cannot read'],
    ['{"name":1}', 'is malformed'],
  ])('refuses %s', (content, message) => {
    fs.writeFileSync(file, content);

    expect(() => readJson(file, Plugin)).toThrow(CliError);
    expect(() => readJson(file, Plugin)).toThrow(message);
  });
});

describe('formatSize', () => {
  test.each([
    [512, '0.5 KiB'],
    [1.5 * MiB, '1.5 MiB'],
  ])('formats %d bytes', (size, text) => {
    expect(formatSize(size)).toBe(text);
  });
});
