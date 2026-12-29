import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { currentTarget } from '@elsewise/core/node';
import { DaemonTarget } from '@elsewise/plugin';
import { execaSync } from 'execa';
import { list } from 'tar';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { CliError } from '../../error';
import { createProgram } from '../../program';

const MANIFEST = {
  id: '@example/git',
  name: 'Git',
  version: '1.2.3',
  description: 'Git in Elsewise.',
  elsewise: '^0.1.0',
  frontend: { main: 'main.js' },
};

let folder: string;
let printed: string;

const run = (...args: string[]) => createProgram().parseAsync(['pack', folder, ...args], { from: 'user' });
const bundles = () => fs.readdirSync(path.join(folder, 'dist', 'bundles')).sort();

function write(files: Record<string, unknown>): void {
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(folder, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
  }
}

function writeDaemon(daemon: unknown): void {
  write({ 'dist/manifest.json': { ...MANIFEST, daemon }, 'dist/daemon/main.js': 'export {};' });
}

async function entries(name: string): Promise<string[]> {
  const paths: string[] = [];
  await list({
    file: path.join(folder, 'dist', 'bundles', name),
    onEntry: ({ path }) => {
      paths.push(path);
    },
  });
  return paths.sort();
}

beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ewp-pack-test-'));
  printed = '';
  vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
    printed += chunk;
    return true;
  });
  write({
    'README.md': '# Git',
    'package.json': {},
    'manifest.json': MANIFEST,
    'dist/manifest.json': MANIFEST,
    'dist/frontend/main.js': 'export {};',
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(folder, { recursive: true, force: true });
});

test('packs the frontend part', async () => {
  write({
    'dist/frontend/themes/dusk.json': '{}',
    'dist/frontend/.DS_Store': '',
    'dist/frontend/Thumbs.db': '',
    'dist/frontend/themes/Desktop.ini': '',
  });

  await run();

  expect(bundles()).toEqual(['frontend.tgz']);
  expect(await entries('frontend.tgz')).toEqual([
    'README.md',
    'frontend/',
    'frontend/main.js',
    'frontend/themes/',
    'frontend/themes/dusk.json',
    'manifest.json',
  ]);
  expect(printed).toMatch(/frontend\.tgz {2}\d+\.\d KiB\n$/);
});

test('packs a daemon part without its node_modules', async () => {
  writeDaemon({});
  write({ 'dist/daemon/node_modules/vite/index.js': '' });

  await run();

  expect(bundles()).toEqual(['daemon-universal.tgz', 'frontend.tgz']);
  expect(await entries('daemon-universal.tgz')).toEqual(['daemon/', 'daemon/main.js', 'manifest.json']);
});

test('packs the dependencies of a daemon part', async () => {
  writeDaemon({});
  write({
    'pnpm-workspace.yaml': 'packages: [daemon, shared]',
    'daemon/package.json': { name: 'daemon', dependencies: { shared: 'workspace:*' } },
    'shared/package.json': { name: 'shared', version: '1.0.0' },
  });
  execaSync('pnpm', ['install', '--lockfile-only'], { cwd: folder });

  await run();

  expect(await entries('daemon-universal.tgz')).toContain('daemon/node_modules/shared/package.json');
});

test('refuses native code in a universal bundle', async () => {
  writeDaemon({});
  write({ 'dist/daemon/watcher.node': '' });

  await expect(run()).rejects.toThrow(`would hold ${path.join('daemon', 'watcher.node')}, which only runs on some`);

  writeDaemon({ targets: DaemonTarget.options });
  await run();

  expect(await entries(`daemon-${currentTarget()}.tgz`)).toContain('daemon/watcher.node');
});

describe('daemon.targets', () => {
  const others = DaemonTarget.options.filter((target) => target !== currentTarget());

  test('packs the target of this machine', async () => {
    writeDaemon({ targets: DaemonTarget.options });

    await run();

    expect(bundles()).toEqual([`daemon-${currentTarget()}.tgz`, 'frontend.tgz']);
  });

  test('packs the targets given in place of the one of this machine', async () => {
    writeDaemon({ targets: DaemonTarget.options });

    await run('--target', others[0], '--target', others[1], '--target', others[0]);

    expect(bundles()).toEqual([`daemon-${others[0]}.tgz`, `daemon-${others[1]}.tgz`, 'frontend.tgz'].sort());
  });

  test('refuses a machine the daemon part does not run on', async () => {
    writeDaemon({ targets: others });

    await expect(run()).rejects.toThrow(`The daemon part does not run on ${currentTarget()}.`);
  });

  test('refuses a target the daemon part does not run on', async () => {
    writeDaemon({ targets: [others[0]] });

    await expect(run('--target', others[1])).rejects.toThrow(`The daemon part does not run on ${others[1]}.`);
  });

  test.each([undefined, {}])('refuses a target for the daemon part %j', async (daemon) => {
    writeDaemon(daemon);

    await expect(run('--target', others[0])).rejects.toThrow('`--target` needs a daemon part');
  });
});

test.each([
  { scripts: { build: 'node build.js' } },
  { elsewise: { build: 'node build.js' }, scripts: { build: 'exit 1' } },
])('builds a plugin before packing it with %j', async (packageJson) => {
  write({
    'package.json': packageJson,
    'build.js': "require('node:fs').writeFileSync('dist/frontend/fresh.js', '');",
  });

  await run();

  expect(await entries('frontend.tgz')).toContain('frontend/fresh.js');
});

test('packs a plugin without a build', async () => {
  fs.rmSync(path.join(folder, 'dist'), { recursive: true });
  write({ 'manifest.json': { ...MANIFEST, frontend: {} }, 'frontend/themes/dusk.json': '{}' });

  await run();

  expect(await entries('frontend.tgz')).toContain('frontend/themes/dusk.json');
});

test('replaces the bundles of an earlier pack', async () => {
  write({ 'dist/bundles/daemon-universal.tgz': '' });

  await run();

  expect(bundles()).toEqual(['frontend.tgz']);
});

test('leaves a folder without a plugin as it is', async () => {
  fs.rmSync(path.join(folder, 'manifest.json'));
  write({ 'dist/bundles/frontend.tgz': 'mine' });

  await expect(run()).rejects.toThrow('There is no plugin in');
  expect(bundles()).toEqual(['frontend.tgz']);
});

test('leaves no bundles when it refuses a part', async () => {
  writeDaemon({});
  write({ 'dist/daemon/.npmrc': '', 'dist/bundles/frontend.tgz': '' });

  await expect(run()).rejects.toThrow('daemon-universal.tgz would hold');
  expect(fs.existsSync(path.join(folder, 'dist', 'bundles'))).toBe(false);
});

test.each([
  [{ scripts: { build: 'exit 1' } }, '`node --run build` failed.'],
  [{ elsewise: { build: 'exit 1' } }, '`exit 1` failed.'],
])('refuses a plugin that does not build with %j', async (packageJson, message) => {
  write({ 'package.json': packageJson, 'dist/bundles/frontend.tgz': '' });

  await expect(run()).rejects.toThrow(CliError);
  await expect(run()).rejects.toThrow(message);
  expect(fs.existsSync(path.join(folder, 'dist', 'bundles'))).toBe(false);
});

test.each([{ build: ' ' }, { biuld: 'pnpm build' }])('refuses the settings %j', async (elsewise) => {
  write({ 'package.json': { elsewise } });

  await expect(run()).rejects.toThrow('package.json is malformed');
});

test('refuses a build without a manifest', async () => {
  fs.rmSync(path.join(folder, 'dist'), { recursive: true });
  write({ 'manifest.json': MANIFEST, 'package.json': { scripts: { build: 'node build.js' } }, 'build.js': '' });

  await expect(run()).rejects.toThrow(`${path.join('dist', 'manifest.json')} does not exist.`);
});

test('refuses a manifest the schema refuses', async () => {
  write({ 'dist/manifest.json': { ...MANIFEST, version: '1.2' } });

  await expect(run()).rejects.toThrow('Not a version');
});

test('refuses a manifest without a description', async () => {
  write({ 'dist/manifest.json': { ...MANIFEST, description: undefined } });

  await expect(run()).rejects.toThrow('has no description.');
});
