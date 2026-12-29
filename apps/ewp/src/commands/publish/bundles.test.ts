import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { DaemonTarget } from '@elsewise/plugin';
import { create } from 'tar';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { pack } from '../pack/pack';
import { readBundles } from './bundles';

const MANIFEST = {
  id: '@example/git',
  name: 'Git',
  version: '1.2.3',
  description: 'Git in Elsewise.',
  elsewise: '^0.1.0',
  frontend: { main: 'main.js' },
};

let folder: string;
let bundles: string;

beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ewp-bundles-test-'));
  bundles = path.join(folder, 'bundles');
  fs.mkdirSync(bundles);
});

afterEach(() => {
  fs.rmSync(folder, { recursive: true, force: true });
});

function write(files: Record<string, string>): void {
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(folder, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
}

async function packWith(manifest: object, targets?: DaemonTarget[]): Promise<void> {
  write({
    'README.md': '# Git',
    'package.json': '{}',
    'manifest.json': JSON.stringify(manifest),
    'dist/manifest.json': JSON.stringify(manifest),
    'dist/frontend/main.js': 'export {};',
    'dist/daemon/main.js': 'export {};',
  });
  await pack(folder, targets);
  fs.cpSync(path.join(folder, 'dist', 'bundles'), bundles, { recursive: true });
}

describe('readBundles', () => {
  test('reads a plugin without a daemon part', async () => {
    await packWith(MANIFEST);

    const file = path.join(bundles, 'frontend.tgz');
    expect(await readBundles(bundles)).toEqual({
      manifest: MANIFEST,
      frontend: { file, size: fs.statSync(file).size },
      daemons: [],
    });
  });

  test('reads a universal daemon bundle', async () => {
    await packWith({ ...MANIFEST, daemon: { main: 'main.js' } });

    const file = path.join(bundles, 'daemon-universal.tgz');
    expect((await readBundles(bundles)).daemons).toEqual([{ file, size: fs.statSync(file).size, target: 'universal' }]);
  });

  test('reads daemon bundles that were packed separately', async () => {
    const manifest = { ...MANIFEST, daemon: { main: 'main.js', targets: ['linux-x64', 'win32-x64'] } };
    await packWith(manifest, ['win32-x64']);
    await packWith(manifest, ['linux-x64']);

    const { daemons } = await readBundles(bundles);
    expect(daemons.map(({ target }) => target)).toEqual(['linux-x64', 'win32-x64']);
  });

  test('refuses a missing platform', async () => {
    await packWith({ ...MANIFEST, daemon: { main: 'main.js', targets: ['linux-x64', 'win32-x64'] } }, ['linux-x64']);

    await expect(readBundles(bundles)).rejects.toThrow(`${path.join(bundles, 'daemon-win32-x64.tgz')} does not exist.`);
  });

  test('refuses bundles packed with different manifests', async () => {
    const daemon = { main: 'main.js', targets: ['linux-x64', 'win32-x64'] };
    await packWith({ ...MANIFEST, version: '1.2.2', daemon }, ['win32-x64']);
    await packWith({ ...MANIFEST, daemon }, ['linux-x64']);

    await expect(readBundles(bundles)).rejects.toThrow('have different manifests.');
  });

  test('refuses a folder without a frontend bundle', async () => {
    await expect(readBundles(bundles)).rejects.toThrow(`${path.join(bundles, 'frontend.tgz')} does not exist.`);
  });

  test('refuses a bundle that was cut off', async () => {
    await packWith(MANIFEST);
    const file = path.join(bundles, 'frontend.tgz');
    fs.truncateSync(file, 100);

    await expect(readBundles(bundles)).rejects.toThrow(`Cannot read ${file}: `);
  });

  test.each([
    ['no manifest', { 'README.md': '# Git' }, 'has no manifest.json.'],
    ['a manifest that is not JSON', { 'manifest.json': '{' }, 'is malformed.'],
    ['an incomplete manifest', { 'manifest.json': '{}' }, 'is malformed.'],
  ])('refuses a bundle with %s', async (_, files, message) => {
    write(files);
    await create({ cwd: folder, file: path.join(bundles, 'frontend.tgz'), gzip: true }, Object.keys(files));

    await expect(readBundles(bundles)).rejects.toThrow(message);
  });
});
