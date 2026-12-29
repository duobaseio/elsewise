import os from 'node:os';
import {
  authApiKeyControllerCreateV1,
  authApiKeyControllerGetCurrentV1,
  type CreateAuthApiKeyResponseDto,
  type GetCurrentAuthApiKeyResponseDto,
} from '@elsewise/service';
import { createAuthClient } from 'better-auth/client';
import { deviceAuthorizationClient } from 'better-auth/client/plugins';
import { env } from './env';
import { CliError } from './error';

const CLIENT_ID = 'elsewise-cli';

/**
 * How long the service has to answer a request, in milliseconds.
 */
export const REQUEST_TIMEOUT = 30_000;

/**
 * How much longer to wait between polls each time the service answers `slow_down`, in seconds.
 */
const SLOW_DOWN = 5;

/**
 * How long an API key issued to the command line lives, in hours.
 */
export const API_KEY_HOURS = 12;

/**
 * The longest name the service lets an API key have.
 */
const API_KEY_NAME_MAX_LENGTH = 32;

/**
 * An API key the service issued and when it expires.
 */
export type ApiKey = Pick<CreateAuthApiKeyResponseDto, 'key' | 'expiresAt'>;

/**
 * The device code from the browser.
 */
export type DeviceCode = NonNullable<Awaited<ReturnType<Client['device']['code']>>['data']>;

/**
 * The user an API key acts as, and the key's name, scopes and expiry.
 */
export type Identity = GetCurrentAuthApiKeyResponseDto;

/**
 * Starts a sign-in by the device flow.
 *
 * @throws {CliError} When the service refuses or cannot be reached.
 */
export async function requestDeviceCode(): Promise<DeviceCode> {
  const { data, error } = await reach(client().device.code({ client_id: CLIENT_ID }));
  if (!data?.user_code) {
    throw new CliError(error?.error_description ?? 'The service did not start the sign-in.');
  }
  return data;
}

/**
 * Polls until the user approves the sign-in and returns the token it yields.
 *
 * @throws {CliError} When the sign-in is denied, expires or fails.
 */
export async function awaitToken(code: DeviceCode): Promise<string> {
  const deadline = Date.now() + code.expires_in * 1000;
  let interval = code.interval;
  let unreachable = false;

  while (Date.now() + interval * 1000 < deadline) {
    await sleep(interval * 1000);
    const result = await client()
      .device.token({
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
        device_code: code.device_code,
        client_id: CLIENT_ID,
      })
      .catch(() => undefined);
    unreachable = !result;
    if (!result) {
      interval += SLOW_DOWN;
      continue;
    }

    const { data, error } = result;
    if (data) {
      return data.access_token;
    }

    switch (error?.error) {
      case 'authorization_pending':
        break;
      case 'slow_down':
        interval += SLOW_DOWN;
        break;
      case 'access_denied':
        throw new CliError('The sign-in was denied.');
      case 'expired_token':
        throw new CliError('The sign-in expired before it was approved.');
      default:
        throw new CliError(error?.error_description ?? 'The service did not complete the sign-in.');
    }
  }

  if (unreachable) {
    throw new CliError(`No answer from ${env().apiUrl}.`);
  }
  throw new CliError('The sign-in expired before it was approved.');
}

/**
 * Issues an API key that can only publish.
 *
 * @throws {CliError} When the service refuses or cannot be reached.
 */
export async function createApiKey(token: string): Promise<ApiKey> {
  const { data, response } = await authApiKeyControllerCreateV1({
    baseUrl: env().apiUrl,
    auth: token,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT),
    body: {
      name: `CLI on ${os.hostname()}`.slice(0, API_KEY_NAME_MAX_LENGTH),
      scopes: ['marketplace:publish'],
      expiresIn: API_KEY_HOURS * 60 * 60,
    },
  });
  if (!response) {
    throw new CliError(`No answer from ${env().apiUrl}.`);
  }
  if (!data) {
    throw new CliError('The service did not issue an API key.');
  }
  return { key: data.key, expiresAt: data.expiresAt };
}

/**
 * Returns who the API key acts as and what it is, or `undefined` when the service no longer accepts the key.
 *
 * @throws {CliError} When the service refuses or cannot be reached.
 */
export async function keyIdentity(key: string): Promise<Identity | undefined> {
  const { data, response } = await authApiKeyControllerGetCurrentV1({
    baseUrl: env().apiUrl,
    auth: key,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT),
  });
  if (!response) {
    throw new CliError(`No answer from ${env().apiUrl}.`);
  }
  if (response.status === 401) {
    return undefined;
  }
  if (!data?.user) {
    throw new CliError('The service did not say who is signed in.');
  }
  return data;
}

/**
 * Ends the token's session on the service and returns whether it did.
 *
 * @throws {CliError} When the service cannot be reached.
 */
export async function signOut(token: string): Promise<boolean> {
  const { error } = await reach(client(token).signOut());
  return !error;
}

type Client = ReturnType<typeof client>;

function client(token?: string) {
  return createAuthClient({
    baseURL: env().apiUrl,
    basePath: '/auth',
    plugins: [deviceAuthorizationClient()],
    fetchOptions: { auth: token ? { type: 'Bearer', token } : undefined, signal: AbortSignal.timeout(REQUEST_TIMEOUT) },
  });
}

/**
 * Returns what the call resolves to.
 */
async function reach<T extends object>(call: Promise<T>): Promise<T> {
  const result = await call.catch(() => undefined);
  if (!result) {
    throw new CliError(`No answer from ${env().apiUrl}.`);
  }
  return result;
}

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
