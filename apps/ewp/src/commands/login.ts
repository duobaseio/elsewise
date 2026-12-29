import { log } from '@clack/prompts';
import type { Command } from 'commander';
import open from 'open';
import { API_KEY_HOURS, awaitToken, createApiKey, keyIdentity, requestDeviceCode, signOut } from '../auth';
import { writeCredential } from '../credentials';
import { env } from '../env';
import { CliError } from '../error';
import { step } from '../step';

/**
 * Registers `login`.
 */
export function registerLogin(program: Command): void {
  program
    .command('login')
    .description('Sign in to Elsewise through the browser.')
    .action(async () => {
      const code = await step('Starting the sign-in', requestDeviceCode());
      log.info(`Confirm the code ${code.user_code} at ${code.verification_uri}`, { output: process.stderr });
      open(code.verification_uri_complete).catch(() => {});

      const token = await step('Waiting for the sign-in to be approved', awaitToken(code));

      let ended = false;
      const issued = createApiKey(token).finally(async () => {
        ended = await signOut(token).catch(() => false);
      });
      const apiKey = await step('Creating an API key', issued);
      const identity = await step('Checking the API key', keyIdentity(apiKey.key));
      if (!identity) {
        throw new CliError('The service did not accept the API key it issued.');
      }

      writeCredential(apiKey);
      log.success(`Signed in as ${identity.user.name} for ${API_KEY_HOURS} hours.`);
      if (!ended) {
        log.warn('The service could not end the session the sign-in used.', { output: process.stderr });
      }
      if (env().token) {
        log.warn('ELSEWISE_TOKEN is set, so its API key is used in place of this sign-in.', {
          output: process.stderr,
        });
      }
    });
}
