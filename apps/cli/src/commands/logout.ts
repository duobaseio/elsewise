import { log } from '@clack/prompts';
import type { Command } from 'commander';
import { removeCredential } from '../credentials';
import { loadEnv } from '../env';

/**
 * Registers `logout`.
 */
export function registerLogout(program: Command): void {
  program
    .command('logout')
    .description('Sign out of Elsewise on this machine.')
    .action(() => {
      if (removeCredential()) {
        log.success('Signed out.');
      } else {
        log.info('Not signed in.');
      }
      if (loadEnv().token) {
        log.warn('ELSEWISE_TOKEN is set, so its API key is still used.');
      }
    });
}
