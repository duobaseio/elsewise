import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, onTestFinished, test } from 'vitest';
import { entriesOf, formatSize, MiB } from './files';

test('entriesOf does not follow links', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ewp-files-test-'));
  onTestFinished(() => fs.rmSync(folder, { recursive: true, force: true }));
  fs.mkdirSync(path.join(folder, 'themes'));
  fs.writeFileSync(path.join(folder, 'themes', 'dusk.json'), '{}');
  fs.symlinkSync(path.join(folder, 'themes'), path.join(folder, 'linked'), 'junction');

  const paths = entriesOf(folder).map(({ parentPath, name }) => path.relative(folder, path.join(parentPath, name)));

  expect(paths.sort()).toEqual(['linked', 'themes', path.join('themes', 'dusk.json')]);
});

test.each([
  [512, '0.5 KiB'],
  [1.5 * MiB, '1.5 MiB'],
])('formatSize formats %d bytes', (size, text) => {
  expect(formatSize(size)).toBe(text);
});
