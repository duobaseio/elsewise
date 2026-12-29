import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { log } from '@clack/prompts';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { readCredential, writeCredential } from '../credentials';
import { createProgram } from '../program';

const directory = vi.hoisted(() => ({ path: '' }));

vi.mock('@elsewise/core/node', () => ({ ewpConfigDir: () => directory.path }));
vi.mock('@clack/prompts', () => ({ log: { info: vi.fn(), success: vi.fn(), warn: vi.fn() } }));

const ewpLogout = () => createProgram().parseAsync(['logout'], { from: 'user' });

beforeEach(() => {
  vi.resetAllMocks();
  directory.path = fs.mkdtempSync(path.join(os.tmpdir(), 'ewp-logout-test-'));
  writeCredential({ key: 'ew_u_key', expiresAt: null });
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(directory.path, { recursive: true, force: true });
});

describe('ewp logout', () => {
  test('logs the user out', async () => {
    await ewpLogout();

    expect(readCredential()).toBeUndefined();
    expect(log.success).toHaveBeenCalledWith(expect.stringContaining('works until it expires'));
  });

  test('warns that the key in the environment is still used', async () => {
    vi.stubEnv('ELSEWISE_TOKEN', 'ew_u_ci');

    await ewpLogout();

    expect(log.warn).toHaveBeenCalledWith(expect.stringContaining('ELSEWISE_TOKEN'), { output: process.stderr });
  });
});
