import fs from 'node:fs';
import path from 'node:path';
import { cliConfigDir } from '@elsewise/core/node';
import * as z from 'zod';
import { loadEnv } from './env';

const Credential = z.object({ key: z.string().min(1), expiresAt: z.iso.datetime().nullable() });

/**
 * A sign-in credential on disk.
 */
export type Credential = z.infer<typeof Credential>;

/**
 * The sign-ins on disk, each under the origin of the service that issued it.
 */
const Credentials = z.record(z.string(), Credential.optional().catch(undefined));

/**
 * Returns the API key to call the service with.
 */
export function currentKey(): string | undefined {
  return loadEnv().token ?? readCredential()?.key;
}

/**
 * Returns the sign-in saved for the current origin, or `undefined` when signed out or its key has expired.
 */
export function readCredential(): Credential | undefined {
  const credential = readCredentials()[loadEnv().apiUrl];
  if (credential?.expiresAt && Date.parse(credential.expiresAt) <= Date.now()) {
    return undefined;
  }
  return credential;
}

/**
 * Saves the sign-in for the current origin.
 */
export function writeCredential(credential: Credential): void {
  writeCredentials({ ...readCredentials(), [loadEnv().apiUrl]: credential });
}

/**
 * Forgets the sign-in saved for the current origin and returns whether there was one.
 */
export function removeCredential(): boolean {
  const { [loadEnv().apiUrl]: removed, ...rest } = readCredentials();
  writeCredentials(rest);
  return removed !== undefined;
}

function credentialsFile(): string {
  return path.join(cliConfigDir(), 'credentials.json');
}

function readCredentials(): z.infer<typeof Credentials> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(credentialsFile(), 'utf8'));
  } catch {
    return {};
  }
  return Credentials.safeParse(parsed).data ?? {};
}

function writeCredentials(credentials: z.infer<typeof Credentials>): void {
  const file = credentialsFile();
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const temporary = `${file}.tmp`;
  fs.rmSync(temporary, { force: true });
  fs.writeFileSync(temporary, `${JSON.stringify(credentials, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(temporary, file);
}
