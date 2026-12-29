import { log } from '@clack/prompts';
import type { Command } from 'commander';
import { keyIdentity } from '../auth';
import { currentKey, signInError } from '../credentials';
import { env } from '../env';
import { step } from '../step';

/**
 * How many characters of an API key are printed.
 */
const KEY_PREFIX_LENGTH = 9;

/**
 * Registers `whoami`.
 */
export function registerWhoami(program: Command): void {
  program
    .command('whoami')
    .description('Print who is signed in and the API key that is used.')
    .action(async () => {
      const key = currentKey();
      const identity = key && (await step('Checking the API key', keyIdentity(key)));
      if (!identity) {
        throw signInError();
      }

      const source = env().token ? 'ELSEWISE_TOKEN' : 'ewp login';
      const rows = [
        ['Email', identity.user.email],
        ['Key', `${key.slice(0, KEY_PREFIX_LENGTH)}… "${identity.key.name}", from ${source}`],
        ['Scopes', identity.key.scopes.join(', ')],
        ['Expires', expiry(identity.key.expiresAt)],
      ];
      const lines = rows.map(([label, value]) => `${label.padEnd(9)}${value}`);
      log.success([`Signed in as ${identity.user.name}.`, ...lines].join('\n'));
    });
}

function expiry(expiresAt: string | null): string {
  if (!expiresAt) {
    return 'Never';
  }
  const date = new Date(expiresAt);
  const minutes = Math.round((date.getTime() - Date.now()) / 60_000);
  const relative = new Intl.RelativeTimeFormat('en');
  const remaining =
    Math.abs(minutes) < 60
      ? relative.format(minutes, 'minute')
      : Math.abs(minutes) < 48 * 60
        ? relative.format(Math.round(minutes / 60), 'hour')
        : relative.format(Math.round(minutes / (24 * 60)), 'day');
  return `${date.toLocaleString()} (${remaining})`;
}
