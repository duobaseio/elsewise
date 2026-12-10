import { log, spinner } from '@clack/prompts';
import type { Command } from 'commander';
import open from 'open';
import { awaitToken, createApiKey, getIdentity, requestDeviceCode, signOut } from '../auth';
import { writeCredential } from '../credentials';
import { loadEnv } from '../env';
import { CliError } from '../error';

/**
 * Registers `login`.
 */
export function registerLogin(program: Command): void {
  program
    .command('login')
    .description('Sign in to Elsewise through the browser.')
    .action(async () => {
      const code = await requestDeviceCode();
      log.info(`Confirm the code ${code.user_code} at ${code.verification_uri}`);
      open(code.verification_uri_complete).catch(() => {});

      // TODO: Remove `fail` and `onCancel` once clack's spinner exits with an error on Ctrl+C.
      const fail = () => {
        process.exitCode = 1;
      };
      process.once('exit', fail);
      const waiting = spinner({ onCancel: () => process.exit(1) });
      waiting.start('Waiting for the sign-in to be approved');
      const token = await awaitToken(code).finally(() => {
        process.off('exit', fail);
        waiting.clear();
      });

      let ended = false;
      const apiKey = await createApiKey(token).finally(async () => {
        ended = await signOut(token).catch(() => false);
      });
      const identity = await getIdentity(apiKey.key);
      if (!identity) {
        throw new CliError('The service did not accept the API key it issued.');
      }

      writeCredential(apiKey);
      log.success(`Signed in as ${identity.user.name}.`);
      if (!ended) {
        log.warn('The service could not end the session the sign-in used.');
      }
      if (loadEnv().token) {
        log.warn('ELSEWISE_TOKEN is set, so its API key is used in place of this sign-in.');
      }
    });
}
