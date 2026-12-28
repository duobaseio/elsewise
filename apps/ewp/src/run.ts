import { execaSync } from 'execa';
import { CliError } from './error';

/**
 * Runs `file` with `args` and prints its output to stderr.
 *
 * @throws {CliError} The command failed.
 */
export function run(file: string, args: string[], options: { cwd: string; shell?: boolean }): void {
  const { command, failed } = execaSync(file, args, { ...options, stdio: ['inherit', 2, 'inherit'], reject: false });
  if (failed) {
    throw new CliError(`\`${command}\` failed.`);
  }
}
