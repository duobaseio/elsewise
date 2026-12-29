import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { copyStarter } from './starter';

let folder: string;

const write = (file: string, text = '', mode?: number) => {
  fs.mkdirSync(path.dirname(path.join(folder, 'from', file)), { recursive: true });
  fs.writeFileSync(path.join(folder, 'from', file), text, { mode });
};
const copy = () => copyStarter(path.join(folder, 'from'), path.join(folder, 'to'));

beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ewp-starter-'));
});

afterEach(() => {
  fs.rmSync(folder, { recursive: true, force: true });
});

describe('copyStarter', () => {
  test('copies files in nested folders', () => {
    write('daemon/src/main.ts', 'starter');

    copy();

    expect(fs.readFileSync(path.join(folder, 'to', 'daemon', 'src', 'main.ts'), 'utf8')).toBe('starter');
  });

  test('leaves out dotfiles, docs and what is installed or built', () => {
    for (const file of [
      '.env',
      'daemon/.env',
      '.idea/workspace.xml',
      'AGENTS.md',
      'README.md',
      'pnpm-lock.yaml',
      'dist/main.js',
      'daemon/node_modules/vite/index.js',
    ]) {
      write(file);
    }
    write('manifest.json');

    copy();

    expect(fs.readdirSync(path.join(folder, 'to'))).toEqual(['manifest.json']);
  });

  test('copies a read-only file as one that can be changed', () => {
    write('manifest.json', 'starter', 0o444);

    copy();

    expect(() => fs.writeFileSync(path.join(folder, 'to', 'manifest.json'), 'todo')).not.toThrow();
  });
});
