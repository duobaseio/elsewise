import { Command } from 'commander';
import manifest from '../package.json' with { type: 'json' };
import { registerInit } from './commands/init/command';
import { registerLogin } from './commands/login';
import { registerLogout } from './commands/logout';
import { registerPack } from './commands/pack/command';
import { registerPublish } from './commands/publish/command';
import { registerWhoami } from './commands/whoami';

/**
 * Builds the `ewp` command with every subcommand registered.
 */
export function createProgram(): Command {
  const program = new Command('ewp').description(manifest.description).version(manifest.version);

  registerLogin(program);
  registerLogout(program);
  registerWhoami(program);
  registerInit(program);
  registerPack(program);
  registerPublish(program);

  return program;
}
