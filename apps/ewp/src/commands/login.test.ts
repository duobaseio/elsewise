import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { log } from '@clack/prompts';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { readCredential } from '../credentials';
import { createProgram } from '../program';

const directory = vi.hoisted(() => ({ path: '' }));

vi.mock('@elsewise/core/node', () => ({ ewpConfigDir: () => directory.path }));
vi.mock('open', () => ({ default: vi.fn(async () => undefined) }));
vi.mock('@clack/prompts', () => ({ log: { info: vi.fn(), success: vi.fn(), warn: vi.fn() } }));
vi.mock('../step', () => ({ step: <T>(_message: string, work: Promise<T>) => work }));

const API = 'http://localhost:3000';
const ewpLogin = () => createProgram().parseAsync(['login'], { from: 'user' });

const code = {
  device_code: 'device',
  user_code: 'ABCD-EFGH',
  verification_uri: 'http://localhost:5173/device',
  verification_uri_complete: 'http://localhost:5173/device?user_code=ABCD-EFGH',
  expires_in: 600,
  interval: 5,
};
const current = {
  user: { id: 'user', name: 'octocat', email: 'octocat@example.com' },
  key: { id: 'id', name: 'CLI', scopes: ['marketplace:publish'], expiresAt: '2026-01-01T12:00:00.000Z' },
};
const apiKey = {
  id: 'id',
  key: 'ew_u_key',
  name: 'CLI',
  scopes: ['marketplace:publish'],
  expiresAt: '2026-01-01T12:00:00.000Z',
};
const saved = { key: 'ew_u_key', expiresAt: '2026-01-01T12:00:00.000Z' };
const approved = [
  [200, { access_token: 'token' }],
  [201, apiKey],
  [200, { success: true }],
  [200, current],
] satisfies [number, unknown][];

let fetch: ReturnType<typeof vi.fn<typeof globalThis.fetch>>;

function sent(index: number): Request {
  const [input, init] = fetch.mock.calls[index] ?? [];
  return input instanceof Request ? input : new Request(String(input), init);
}

function answer(...responses: [status: number, body: unknown][]): void {
  for (const [status, body] of responses) {
    fetch.mockResolvedValueOnce(Response.json(body, { status }));
  }
}

beforeEach(() => {
  vi.resetAllMocks();
  directory.path = fs.mkdtempSync(path.join(os.tmpdir(), 'ewp-login-test-'));
  vi.stubEnv('ELSEWISE_API_URL', API);
  fetch = vi.fn<typeof globalThis.fetch>();
  vi.stubGlobal('fetch', fetch);
  vi.useFakeTimers({ now: new Date('2026-01-01T00:00:00.000Z') });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  fs.rmSync(directory.path, { recursive: true, force: true });
});

describe('ewp login', () => {
  test('trades the session for an API key and saves it', async () => {
    answer([200, code], ...approved);

    const done = ewpLogin();
    await vi.advanceTimersByTimeAsync(5_000);
    await done;

    expect(readCredential()).toEqual(saved);
    expect(fetch.mock.calls.map((_, index) => sent(index).url)).toEqual([
      `${API}/auth/device/code`,
      `${API}/auth/device/token`,
      `${API}/v1/auth/api-keys`,
      `${API}/auth/sign-out`,
      `${API}/v1/auth/api-keys/current`,
    ]);
    expect(log.success).toHaveBeenCalledWith('Signed in as octocat for 12 hours.');
  });

  test('prints the code to confirm to stderr', async () => {
    answer([200, code], ...approved);

    const done = ewpLogin();
    await vi.advanceTimersByTimeAsync(5_000);
    await done;

    expect(log.info).toHaveBeenCalledWith(expect.stringContaining('ABCD-EFGH'), { output: process.stderr });
  });

  test('ends the session when the service issues no key', async () => {
    answer([200, code], [200, { access_token: 'token' }], [403, {}], [200, { success: true }]);

    const done = expect(ewpLogin()).rejects.toThrow('The service did not issue an API key.');
    await vi.advanceTimersByTimeAsync(5_000);
    await done;

    expect(sent(3).url).toBe(`${API}/auth/sign-out`);
  });

  test('warns that the key in the environment is used instead', async () => {
    vi.stubEnv('ELSEWISE_TOKEN', 'ew_u_ci');
    answer([200, code], ...approved);

    const done = ewpLogin();
    await vi.advanceTimersByTimeAsync(5_000);
    await done;

    expect(log.warn).toHaveBeenCalledWith(expect.stringContaining('ELSEWISE_TOKEN'), { output: process.stderr });
  });
});
