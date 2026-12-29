import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { currentKey, readCredential, removeCredential, signInError, writeCredential } from './credentials';

const directory = vi.hoisted(() => ({ path: '' }));

vi.mock('@elsewise/core/node', () => ({ ewpConfigDir: () => directory.path }));

const API = 'http://localhost:3000';
const saved = { key: 'ew_u_key', expiresAt: '2026-01-01T12:00:00.000Z' };
const file = () => path.join(directory.path, 'credentials.json');

beforeEach(() => {
  directory.path = fs.mkdtempSync(path.join(os.tmpdir(), 'ewp-credentials-test-'));
  vi.stubEnv('ELSEWISE_API_URL', API);
  vi.stubEnv('ELSEWISE_TOKEN', '');
  vi.useFakeTimers({ now: new Date('2026-01-01T00:00:00.000Z') });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  fs.rmSync(directory.path, { recursive: true, force: true });
});

describe('currentKey', () => {
  test('returns the key in the environment before the saved one', () => {
    writeCredential(saved);
    expect(currentKey()).toBe('ew_u_key');

    vi.stubEnv('ELSEWISE_TOKEN', 'ew_u_ci');
    expect(currentKey()).toBe('ew_u_ci');
  });
});

describe('signInError', () => {
  test('names the variable when the key comes from it', () => {
    vi.stubEnv('ELSEWISE_TOKEN', 'ew_u_ci');

    expect(signInError().message).toContain('ELSEWISE_TOKEN');
  });

  test('says how to sign in when there is no key', () => {
    expect(signInError().message).toBe('Not signed in. Run `ewp login`.');
  });
});

describe('readCredential', () => {
  test('reads a sign-in saved beside one that does not parse', () => {
    fs.writeFileSync(file(), JSON.stringify({ [API]: saved, 'https://other.example': { key: '' } }));

    expect(readCredential()).toEqual(saved);
  });

  test('reads a key that does not expire', () => {
    writeCredential({ ...saved, expiresAt: null });

    expect(readCredential()).toEqual({ ...saved, expiresAt: null });
  });

  test.each(['{', '[]'])('returns nothing when the file holds %j', (content) => {
    fs.writeFileSync(file(), content);

    expect(readCredential()).toBeUndefined();
  });

  test('ignores a sign-in saved for another service', () => {
    writeCredential(saved);
    vi.stubEnv('ELSEWISE_API_URL', 'https://other.example');

    expect(readCredential()).toBeUndefined();
  });

  test('ignores a key that has expired', () => {
    writeCredential(saved);
    vi.setSystemTime(new Date(saved.expiresAt));

    expect(readCredential()).toBeUndefined();
  });
});

describe('writeCredential', () => {
  test('saves the sign-in under its service, beside the others', () => {
    fs.writeFileSync(file(), JSON.stringify({ 'https://other.example': saved }));

    writeCredential(saved);

    expect(JSON.parse(fs.readFileSync(file(), 'utf8'))).toEqual({ 'https://other.example': saved, [API]: saved });
  });

  test('creates a folder and a file that only the user can open', () => {
    fs.rmdirSync(directory.path);

    writeCredential(saved);

    expect(fs.statSync(directory.path).mode & 0o777).toBe(0o700);
    expect(fs.statSync(file()).mode & 0o777).toBe(0o600);
  });
});

describe('removeCredential', () => {
  test('forgets only the sign-in for this service', () => {
    writeCredential(saved);
    vi.stubEnv('ELSEWISE_API_URL', 'https://other.example');
    writeCredential(saved);

    expect(removeCredential()).toBe(true);
    expect(readCredential()).toBeUndefined();

    vi.stubEnv('ELSEWISE_API_URL', API);
    expect(readCredential()).toEqual(saved);
  });

  test('returns false when signed out', () => {
    expect(removeCredential()).toBe(false);
  });
});
