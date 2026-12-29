import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { log } from '@clack/prompts';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { writeCredential } from '../credentials';
import { createProgram } from '../program';

const directory = vi.hoisted(() => ({ path: '' }));

vi.mock('@elsewise/core/node', () => ({ ewpConfigDir: () => directory.path }));
vi.mock('@clack/prompts', () => ({ log: { success: vi.fn() } }));
vi.mock('../step', () => ({ step: <T>(_message: string, work: Promise<T>) => work }));

const saved = { key: 'ew_u_key', expiresAt: '2026-01-01T12:00:00.000Z' };
const current = {
  user: { id: 'user', name: 'octocat', email: 'octocat@example.com' },
  key: { id: 'id', name: 'CLI', scopes: ['marketplace:publish'], expiresAt: saved.expiresAt },
};

let fetch: ReturnType<typeof vi.fn<typeof globalThis.fetch>>;

const ewpWhoami = () => createProgram().parseAsync(['whoami'], { from: 'user' });

beforeEach(() => {
  vi.resetAllMocks();
  directory.path = fs.mkdtempSync(path.join(os.tmpdir(), 'ewp-whoami-test-'));
  fetch = vi.fn<typeof globalThis.fetch>();
  vi.stubGlobal('fetch', fetch);
  vi.stubEnv('ELSEWISE_TOKEN', '');
  vi.useFakeTimers({ now: new Date('2026-01-01T00:00:00.000Z') });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  fs.rmSync(directory.path, { recursive: true, force: true });
});

describe('ewp whoami', () => {
  test('prints who is signed in and the key that is used', async () => {
    writeCredential(saved);
    fetch.mockResolvedValueOnce(Response.json(current));

    await ewpWhoami();

    const printed = vi.mocked(log.success).mock.lastCall?.[0];
    expect(printed).toContain('Signed in as octocat.');
    expect(printed).toContain('octocat@example.com');
    expect(printed).toContain('ew_u_key… "CLI", from ewp login');
    expect(printed).toContain('marketplace:publish');
    expect(printed).toContain('(in 12 hours)');
  });

  test('fails when signed out', async () => {
    await expect(ewpWhoami()).rejects.toThrow('Not signed in.');
    expect(fetch).not.toHaveBeenCalled();
  });

  test('fails when the service no longer accepts the key', async () => {
    writeCredential(saved);
    fetch.mockResolvedValueOnce(Response.json({}, { status: 401 }));

    await expect(ewpWhoami()).rejects.toThrow('Not signed in.');
  });
});
