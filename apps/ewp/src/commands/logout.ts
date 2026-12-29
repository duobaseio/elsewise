import { log } from '@clack/prompts';
import type { Command } from 'commander';
import { API_KEY_HOURS } from '../auth';
import { removeCredential } from '../credentials';
import { env } from '../env';

/**
 * Registers `logout`.
 */
export function registerLogout(program: Command): void {
  program
    .command('logout')
    .description('Sign out of Elsewise on this machine.')
    .action(() => {
      if (removeCredential()) {
        log.success(
          `Signed out. The API key is deleted from this machine, but works until it expires (within ${API_KEY_HOURS} hours).`,
        );
      } else {
        log.info('Not signed in.');
      }
      if (env().token) {
        log.warn('ELSEWISE_TOKEN is set, so its API key is still used.', { output: process.stderr });
      }
    });
}
