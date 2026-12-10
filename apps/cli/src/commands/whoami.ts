import type { Command } from 'commander';
import { getIdentity } from '../auth';
import { currentKey } from '../credentials';
import { loadEnv } from '../env';
import { CliError } from '../error';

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
      const identity = key && (await getIdentity(key));
      if (!identity) {
        throw new CliError(
          loadEnv().token
            ? 'The service did not accept the API key in ELSEWISE_TOKEN.'
            : 'Not signed in. Run `elsewise login`.',
        );
      }

      const source = loadEnv().token ? 'ELSEWISE_TOKEN' : 'elsewise login';
      const rows = [
        ['User', `${identity.user.name} (${identity.user.email})`],
        ['Key', `${key.slice(0, KEY_PREFIX_LENGTH)}… "${identity.key.name}", from ${source}`],
        ['Scopes', identity.key.scopes.join(', ')],
        ['Expires', expiry(identity.key.expiresAt)],
      ];
      for (const [label, value] of rows) {
        process.stdout.write(`${label.padEnd(9)}${value}\n`);
      }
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
