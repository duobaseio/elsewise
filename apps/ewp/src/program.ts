import { Command } from 'commander';
import manifest from '../package.json' with { type: 'json' };
import { registerLogin } from './commands/login';
import { registerLogout } from './commands/logout';
import { registerWhoami } from './commands/whoami';

/**
 * Builds the `ewp` command with every subcommand registered.
 */
export function createProgram(): Command {
  const program = new Command('ewp').description(manifest.description).version(manifest.version);

  registerLogin(program);
  registerLogout(program);
  registerWhoami(program);

  return program;
}
