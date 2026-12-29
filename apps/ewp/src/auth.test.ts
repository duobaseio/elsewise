import os from 'node:os';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { awaitToken, createApiKey, keyIdentity, requestDeviceCode, signOut } from './auth';

const API = 'http://localhost:3000';
const code = {
  device_code: 'device',
  user_code: 'ABCD-EFGH',
  verification_uri: 'http://localhost:5173/device',
  verification_uri_complete: 'http://localhost:5173/device?user_code=ABCD-EFGH',
  expires_in: 600,
  interval: 5,
};
const identity = {
  user: { id: 'user', name: 'octocat', email: 'octocat@example.com' },
  key: { id: 'id', name: 'CLI', scopes: ['marketplace:publish'], expiresAt: '2026-01-01T12:00:00.000Z' },
};

let fetch: ReturnType<typeof vi.fn<typeof globalThis.fetch>>;

function sent(): Request {
  const [input, init] = fetch.mock.lastCall ?? [];
  return input instanceof Request ? input.clone() : new Request(String(input), init);
}

function answer(status: number, body: unknown): void {
  fetch.mockResolvedValueOnce(Response.json(body, { status }));
}

function neverAnswer(): void {
  vi.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort());
  fetch.mockImplementation(async (input, init) => {
    new Request(input, init).signal.throwIfAborted();
    return new Promise(() => {});
  });
}

beforeEach(() => {
  vi.stubEnv('ELSEWISE_API_URL', API);
  fetch = vi.fn<typeof globalThis.fetch>();
  vi.stubGlobal('fetch', fetch);
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('requestDeviceCode', () => {
  test('starts a sign-in', async () => {
    answer(200, code);

    expect(await requestDeviceCode()).toEqual(code);
    expect(sent().url).toBe(`${API}/auth/device/code`);
    expect(await sent().json()).toEqual({ client_id: 'elsewise-cli' });
  });

  test('fails when the service cannot be reached', async () => {
    fetch.mockRejectedValue(new TypeError('fetch failed'));

    await expect(requestDeviceCode()).rejects.toThrow(`No answer from ${API}.`);
  });

  test('gives up on a service that does not answer', async () => {
    neverAnswer();

    await expect(requestDeviceCode()).rejects.toThrow(`No answer from ${API}.`);
  });

  test('fails when the answer has no code', async () => {
    fetch.mockResolvedValueOnce(new Response('<html></html>', { headers: { 'Content-Type': 'text/html' } }));

    await expect(requestDeviceCode()).rejects.toThrow('The service did not start the sign-in.');
  });

  test('states why the service refuses', async () => {
    answer(400, { error: 'invalid_client', error_description: 'Unknown client.' });

    await expect(requestDeviceCode()).rejects.toThrow('Unknown client.');
  });
});

describe('awaitToken', () => {
  test('polls until the sign-in is approved', async () => {
    answer(400, { error: 'authorization_pending' });
    answer(200, { access_token: 'token' });

    const token = awaitToken(code);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(await token).toBe('token');
    expect(await sent().json()).toEqual({
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      device_code: 'device',
      client_id: 'elsewise-cli',
    });
  });

  test.each([
    ['gets no answer', () => fetch.mockRejectedValueOnce(new TypeError('fetch failed'))],
    ['is told to slow down', () => answer(400, { error: 'slow_down' })],
  ])('waits longer when a poll %s', async (_, poll) => {
    poll();
    answer(200, { access_token: 'token' });

    const token = awaitToken(code);
    await vi.advanceTimersByTimeAsync(14_000);
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_000);

    expect(await token).toBe('token');
  });

  test.each([
    ['access_denied', 'The sign-in was denied.'],
    ['expired_token', 'The sign-in expired before it was approved.'],
    ['invalid_grant', 'The service did not complete the sign-in.'],
  ])('fails when the service answers %s', async (error, message) => {
    answer(400, { error });

    const done = expect(awaitToken(code)).rejects.toThrow(message);
    await vi.advanceTimersByTimeAsync(5_000);
    await done;
  });

  test('fails when the service can no longer be reached', async () => {
    fetch.mockRejectedValue(new TypeError('fetch failed'));

    const done = expect(awaitToken({ ...code, expires_in: 12 })).rejects.toThrow(`No answer from ${API}.`);
    await vi.advanceTimersByTimeAsync(12_000);
    await done;
  });

  test('fails when the code expires unapproved', async () => {
    fetch.mockRejectedValueOnce(new TypeError('fetch failed'));
    answer(400, { error: 'authorization_pending' });

    const done = expect(awaitToken({ ...code, expires_in: 22 })).rejects.toThrow(
      'The sign-in expired before it was approved.',
    );
    await vi.advanceTimersByTimeAsync(22_000);
    await done;
  });
});

describe('createApiKey', () => {
  test('issues a key that can only publish', async () => {
    answer(201, { ...identity.key, key: 'ew_u_key' });

    expect(await createApiKey('token')).toEqual({ key: 'ew_u_key', expiresAt: identity.key.expiresAt });
    expect(sent().headers.get('Authorization')).toBe('Bearer token');
    expect(await sent().json()).toEqual({
      name: expect.stringMatching(/^CLI on .{0,25}$/),
      scopes: ['marketplace:publish'],
      expiresIn: 43_200,
    });
  });

  test('shortens a long name to one the service takes', async () => {
    vi.spyOn(os, 'hostname').mockReturnValue('a'.repeat(40));
    answer(201, { ...identity.key, key: 'ew_u_key' });

    await createApiKey('token');

    expect(await sent().json()).toMatchObject({ name: `CLI on ${'a'.repeat(25)}` });
  });

  test('fails when the service cannot be reached', async () => {
    fetch.mockRejectedValue(new TypeError('fetch failed'));

    await expect(createApiKey('token')).rejects.toThrow(`No answer from ${API}.`);
  });

  test('gives up on a service that does not answer', async () => {
    neverAnswer();

    await expect(createApiKey('token')).rejects.toThrow(`No answer from ${API}.`);
  });

  test('fails when the service refuses', async () => {
    answer(403, {});

    await expect(createApiKey('token')).rejects.toThrow('The service did not issue an API key.');
  });
});

describe('keyIdentity', () => {
  test('returns who the key acts as', async () => {
    answer(200, identity);

    expect(await keyIdentity('ew_u_key')).toEqual(identity);
    expect(sent().headers.get('x-api-key')).toBe('ew_u_key');
  });

  test('fails when the service cannot be reached', async () => {
    fetch.mockRejectedValue(new TypeError('fetch failed'));

    await expect(keyIdentity('ew_u_key')).rejects.toThrow(`No answer from ${API}.`);
  });

  test('gives up on a service that does not answer', async () => {
    neverAnswer();

    await expect(keyIdentity('ew_u_key')).rejects.toThrow(`No answer from ${API}.`);
  });

  test('fails when the answer has no user', async () => {
    fetch.mockResolvedValueOnce(new Response('<html></html>', { headers: { 'Content-Type': 'text/html' } }));

    await expect(keyIdentity('ew_u_key')).rejects.toThrow('The service did not say who is signed in.');
  });

  test('returns nothing when the service no longer accepts the key', async () => {
    answer(401, {});

    expect(await keyIdentity('ew_u_key')).toBeUndefined();
  });

  test('fails when the service refuses for another reason', async () => {
    answer(500, {});

    await expect(keyIdentity('ew_u_key')).rejects.toThrow('The service did not say who is signed in.');
  });
});

describe('signOut', () => {
  test("ends the token's session", async () => {
    answer(200, { success: true });

    expect(await signOut('token')).toBe(true);
    expect(sent().url).toBe(`${API}/auth/sign-out`);
    expect(sent().headers.get('Authorization')).toBe('Bearer token');
  });

  test('returns false when the service refuses', async () => {
    answer(500, {});

    expect(await signOut('token')).toBe(false);
  });
});
