import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { currentTarget } from '@elsewise/core/node';
import { DaemonTarget } from '@elsewise/plugin';
import { execaSync } from 'execa';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { installDependencies } from './dependencies';

const DAEMON = { name: 'daemon', dependencies: { shared: 'workspace:*' }, devDependencies: { tool: 'workspace:*' } };

let folder: string;
let staging: string;

const lock = () => execaSync('pnpm', ['install', '--lockfile-only'], { cwd: folder });
const installed = () => fs.readdirSync(path.join(staging, 'node_modules'));

function write(files: Record<string, unknown>): void {
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(folder, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
  }
}

beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ewp-dependencies-test-'));
  staging = path.join(folder, 'staging');
  write({
    'pnpm-workspace.yaml': 'packages: [daemon, shared, tool]',
    'daemon/package.json': DAEMON,
    'shared/package.json': { name: 'shared', version: '1.0.0', bin: 'index.js' },
    'shared/index.js': '',
    'tool/package.json': { name: 'tool', version: '1.0.0' },
  });
  lock();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  fs.rmSync(folder, { recursive: true, force: true });
});

test('installs the dependencies without the dev ones', () => {
  installDependencies(folder, 'universal', staging);

  expect(installed()).toEqual(['shared']);
  expect(fs.readdirSync(path.join(staging, 'node_modules', 'shared')).sort()).toEqual(['index.js', 'package.json']);
});

test('installs the dependencies of a plugin that is a single package', () => {
  write({ 'package.json': DAEMON, 'pnpm-workspace.yaml': 'packages: [., shared, tool]' });
  fs.rmSync(path.join(folder, 'daemon'), { recursive: true });
  lock();

  installDependencies(folder, 'universal', staging);

  expect(installed()).toEqual(['shared']);
});

test('installs nothing without dependencies', () => {
  write({ 'daemon/package.json': { ...DAEMON, dependencies: {} } });

  installDependencies(folder, 'universal', staging);

  expect(fs.existsSync(staging)).toBe(false);
});

test('warns about install scripts that did not run for another platform', () => {
  const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
  const other = DaemonTarget.options.find((target) => target !== currentTarget()) as DaemonTarget;
  write({ 'shared/package.json': { name: 'shared', version: '1.0.0', scripts: { install: 'exit 1' } } });

  installDependencies(folder, other, staging);

  expect(stderr.mock.calls.join('')).toMatch(/did not run: shared@.+ pack on /);
  expect(installed()).toEqual(['shared']);
});

describe('dependencies for one platform', () => {
  beforeEach(() => {
    write({
      'daemon/package.json': { name: 'daemon', optionalDependencies: { arm: 'file:../arm', x: 'file:../x' } },
      'arm/package.json': { name: 'arm', version: '1.0.0', os: ['win32'], cpu: ['arm64'] },
      'x/package.json': { name: 'x', version: '1.0.0', os: ['win32'], cpu: ['x64'] },
    });
    lock();
  });

  test.each([
    ['win32-arm64', 'arm'],
    ['win32-x64', 'x'],
  ])('installs the ones for %s', (target, name) => {
    installDependencies(folder, target, staging);

    expect(installed()).toEqual([name]);
  });

  test('refuses them for a universal bundle', () => {
    expect(() => installDependencies(folder, 'universal', staging)).toThrow('dependencies differ between platforms');
  });
});

test('refuses an outdated lockfile', () => {
  write({ 'daemon/package.json': { ...DAEMON, dependencies: { shared: 'workspace:*', tool: 'workspace:*' } } });

  expect(() => installDependencies(folder, 'universal', staging)).toThrow(
    '`pnpm install --frozen-lockfile --lockfile-only` failed.',
  );
});

test('refuses an old pnpm', () => {
  write({ 'bin/pnpm': '#!/bin/sh\necho 12.7.0' });
  fs.chmodSync(path.join(folder, 'bin', 'pnpm'), 0o755);
  vi.stubEnv('PATH', path.join(folder, 'bin'));

  expect(() => installDependencies(folder, 'universal', staging)).toThrow('needs pnpm 12.8 or newer.');
});
