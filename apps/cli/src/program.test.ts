import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { log } from '@clack/prompts';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createProgram } from './program';

const directory = vi.hoisted(() => ({ path: '' }));

vi.mock('@elsewise/core/node', () => ({ cliConfigDir: () => directory.path }));
vi.mock('open', () => ({ default: vi.fn(async () => undefined) }));
vi.mock('@clack/prompts', () => ({
  log: { info: vi.fn(), success: vi.fn(), warn: vi.fn(), error: vi.fn() },
  spinner: () => ({ start: vi.fn(), clear: vi.fn() }),
}));

const API = 'http://localhost:3000';
const file = () => path.join(directory.path, 'credentials.json');
const run = (...args: string[]) => createProgram().parseAsync(args, { from: 'user' });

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

function signedIn(credential = saved): void {
  fs.writeFileSync(file(), JSON.stringify({ [API]: credential }));
}

beforeEach(() => {
  directory.path = fs.mkdtempSync(path.join(os.tmpdir(), 'elsewise-cli-'));
  vi.stubEnv('ELSEWISE_API_URL', API);
  fetch = vi.fn<typeof globalThis.fetch>();
  vi.stubGlobal('fetch', fetch);
  vi.useFakeTimers({ now: new Date('2026-01-01T00:00:00.000Z') });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  fs.rmSync(directory.path, { recursive: true, force: true });
});

describe('login', () => {
  test('trades the session for an API key and saves it', async () => {
    answer([200, code], [400, { error: 'authorization_pending' }], ...approved);

    const done = run('login');
    await vi.advanceTimersByTimeAsync(10_000);
    await done;

    expect(JSON.parse(fs.readFileSync(file(), 'utf8'))).toEqual({ [API]: saved });
    expect(fs.statSync(file()).mode & 0o777).toBe(0o600);
    expect(fetch.mock.calls.map((_, index) => sent(index).url)).toEqual([
      `${API}/auth/device/code`,
      `${API}/auth/device/token`,
      `${API}/auth/device/token`,
      `${API}/v1/auth/api-keys`,
      `${API}/auth/sign-out`,
      `${API}/v1/auth/api-keys/current`,
    ]);
    expect(sent(3).headers.get('Authorization')).toBe('Bearer token');
    expect(await sent(3).json()).toEqual({
      name: expect.stringMatching(/^CLI on .{0,25}$/),
      scopes: ['marketplace:publish'],
      expiresIn: 43_200,
    });
  });

  test('waits longer when told to slow down', async () => {
    answer([200, code], [400, { error: 'slow_down' }], ...approved);

    const done = run('login');
    await vi.advanceTimersByTimeAsync(14_000);
    expect(fetch).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1_000);
    await done;
  });

  test('ends the session when the service issues no key', async () => {
    answer([200, code], [200, { access_token: 'token' }], [403, {}], [200, { success: true }]);

    const done = expect(run('login')).rejects.toThrow('The service did not issue an API key.');
    await vi.advanceTimersByTimeAsync(5_000);
    await done;

    expect(sent(3).url).toBe(`${API}/auth/sign-out`);
  });

  test('fails when the sign-in is denied', async () => {
    answer([200, code], [400, { error: 'access_denied' }]);

    const done = expect(run('login')).rejects.toThrow('The sign-in was denied.');
    await vi.advanceTimersByTimeAsync(5_000);
    await done;
  });

  test('fails when the code expires unapproved', async () => {
    answer([200, { ...code, expires_in: 12 }]);
    fetch.mockImplementation(async () => Response.json({ error: 'authorization_pending' }, { status: 400 }));

    const done = expect(run('login')).rejects.toThrow('The sign-in expired before it was approved.');
    await vi.advanceTimersByTimeAsync(12_000);
    await done;
  });

  test('keeps polling when a poll gets no answer', async () => {
    answer([200, code]);
    fetch.mockRejectedValueOnce(new TypeError('fetch failed'));
    answer(...approved);

    const done = run('login');
    await vi.advanceTimersByTimeAsync(15_000);
    await done;

    expect(JSON.parse(fs.readFileSync(file(), 'utf8'))).toEqual({ [API]: saved });
  });

  test('fails when the service cannot be reached', async () => {
    fetch.mockRejectedValue(new TypeError('fetch failed'));

    await expect(run('login')).rejects.toThrow(`Could not reach ${API}.`);
  });

  test('warns that the key in the environment is used instead', async () => {
    vi.stubEnv('ELSEWISE_TOKEN', 'ew_u_ci');
    answer([200, code], ...approved);

    const done = run('login');
    await vi.advanceTimersByTimeAsync(5_000);
    await done;

    expect(log.warn).toHaveBeenCalledWith(expect.stringContaining('ELSEWISE_TOKEN'));
  });
});

describe('logout', () => {
  test('warns that the key in the environment is still used', async () => {
    signedIn();
    vi.stubEnv('ELSEWISE_TOKEN', 'ew_u_ci');

    await run('logout');

    expect(log.warn).toHaveBeenCalledWith(expect.stringContaining('ELSEWISE_TOKEN'));
  });

  test('logs the user out', async () => {
    signedIn();

    await run('logout');

    expect(JSON.parse(fs.readFileSync(file(), 'utf8'))).toEqual({});
  });
});

describe('whoami', () => {
  test('asks the service who the saved key acts as', async () => {
    signedIn();
    answer([200, current]);
    const write = vi.spyOn(process.stdout, 'write').mockReturnValue(true);

    await run('whoami');

    const printed = write.mock.calls.map(([line]) => line).join('');
    expect(printed).toContain('octocat (octocat@example.com)');
    expect(printed).toContain('ew_u_key… "CLI", from elsewise login');
    expect(printed).toContain('marketplace:publish');
    expect(printed).toContain('(in 12 hours)');
  });

  test('uses the key in the environment before the saved one', async () => {
    signedIn();
    vi.stubEnv('ELSEWISE_TOKEN', 'ew_u_ci');
    answer([200, current]);
    vi.spyOn(process.stdout, 'write').mockReturnValue(true);

    await run('whoami');

    expect(sent(0).headers.get('x-api-key')).toBe('ew_u_ci');
  });

  test('names the variable when the service refuses its key', async () => {
    vi.stubEnv('ELSEWISE_TOKEN', 'ew_u_ci');
    answer([401, {}]);

    await expect(run('whoami')).rejects.toThrow('ELSEWISE_TOKEN');
  });

  test('reads a sign-in saved beside one that does not parse', async () => {
    fs.writeFileSync(file(), JSON.stringify({ [API]: saved, 'https://other.example': { key: '' } }));
    answer([200, current]);
    vi.spyOn(process.stdout, 'write').mockReturnValue(true);

    await run('whoami');

    expect(sent(0).headers.get('x-api-key')).toBe('ew_u_key');
  });

  test('fails when signed out', async () => {
    await expect(run('whoami')).rejects.toThrow('Not signed in.');
  });

  test('fails when the service no longer accepts the key', async () => {
    signedIn();
    answer([401, {}]);

    await expect(run('whoami')).rejects.toThrow('Not signed in.');
  });

  test('fails once the key has expired', async () => {
    signedIn();
    vi.setSystemTime(new Date(saved.expiresAt));

    await expect(run('whoami')).rejects.toThrow('Not signed in.');
  });

  test('ignores a sign-in saved for another service', async () => {
    signedIn();
    vi.stubEnv('ELSEWISE_API_URL', 'https://other.example');

    await expect(run('whoami')).rejects.toThrow('Not signed in.');
    expect(fetch).not.toHaveBeenCalled();
  });
});
