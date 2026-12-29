import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Manifest } from '@elsewise/plugin';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { init } from './init';

const cwd = process.cwd();
let folder: string;

const read = (...file: string[]) => fs.readFileSync(path.join(folder, ...file), 'utf8');
const readJson = (...file: string[]) => JSON.parse(read(...file));

beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ewp-init-'));
});

afterEach(() => {
  process.chdir(cwd);
  fs.rmSync(folder, { recursive: true, force: true });
});

describe('init', () => {
  test('creates a plugin with a frontend and a daemon part', () => {
    init('@acme/todo-list', true, folder);

    expect(Manifest.parse(readJson('manifest.json'))).toMatchObject({
      id: '@acme/todo-list',
      name: 'Todo List',
      daemon: {},
    });
    expect(readJson('package.json')).toMatchObject({
      name: 'todo-list',
      description: 'An Elsewise plugin',
      topics: [],
    });
    expect(readJson('frontend', 'package.json').name).toBe('todo-list-frontend');
    expect(readJson('daemon', 'package.json').name).toBe('todo-list-daemon');
    expect(read('README.md')).toMatch(/^# Todo List\n/);
    expect(read('.gitignore')).toBe('node_modules/\ndist/\n');
  });

  test('creates a plugin with only a frontend part', () => {
    init('@acme/todo', false, folder);

    expect(Manifest.parse(readJson('manifest.json')).daemon).toBeUndefined();
    expect(read('pnpm-workspace.yaml')).toBe('packages:\n  - frontend\n');
    expect(fs.existsSync(path.join(folder, 'daemon'))).toBe(false);
    expect(read('frontend', 'src', 'main.ts')).not.toMatch(/daemon/i);
  });

  test.each([true, false])('leaves nothing of the starter behind (daemon part: %j)', (daemon) => {
    init('@acme/todo', daemon, folder);

    for (const file of fs.globSync('**/*.*', { cwd: folder }).filter((file) => file !== 'README.md')) {
      expect(read(file)).not.toMatch(/starter|@example|link:|template/i);
    }
  });

  test('gives each plugin package a version', () => {
    init('@acme/todo', true, folder);

    const version = expect.stringMatching(/^\^\d+\.\d+\.\d+$/);
    expect(readJson('package.json').devDependencies['@elsewise/plugin']).toEqual(version);
    expect(readJson('frontend', 'package.json').peerDependencies['@elsewise/frontend-plugin']).toEqual(version);
    expect(readJson('daemon', 'package.json').devDependencies['@elsewise/daemon-plugin']).toEqual(version);
  });

  test('shortens a long name to one the manifest takes', () => {
    init(`@acme/${'long-'.repeat(20)}name`, false, folder);

    expect(Manifest.parse(readJson('manifest.json')).name).toMatch(/^Long Long .*Long$/);
  });

  test('names the folder after the plugin when none is given', () => {
    process.chdir(folder);

    expect(init('@acme/todo', false)).toBe('todo');
    expect(readJson('todo', 'manifest.json').id).toBe('@acme/todo');
  });

  test('takes a new git repository', () => {
    fs.mkdirSync(path.join(folder, '.git'));

    init('@acme/todo', false, folder);

    expect(readJson('manifest.json').id).toBe('@acme/todo');
  });

  test('takes a link to an empty folder', () => {
    fs.mkdirSync(path.join(folder, 'real'));
    fs.symlinkSync(path.join(folder, 'real'), path.join(folder, 'link'), 'junction');

    init('@acme/todo', false, path.join(folder, 'link'));

    expect(readJson('real', 'manifest.json').id).toBe('@acme/todo');
  });

  test('refuses a folder with files in it', () => {
    fs.writeFileSync(path.join(folder, 'notes.md'), 'Mine.');

    expect(() => init('@acme/todo', false, folder)).toThrow('is not an empty folder');
    expect(fs.readdirSync(folder)).toEqual(['notes.md']);
  });
});
