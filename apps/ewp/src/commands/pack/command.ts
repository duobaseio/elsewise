import { DaemonTarget } from '@elsewise/plugin';
import { type Command, InvalidArgumentError } from 'commander';
import { formatSize } from './files';
import { pack } from './pack';

/**
 * Registers `pack`.
 */
export function registerPack(program: Command): void {
  program
    .command('pack')
    .description('Build a plugin and pack it into the bundles the marketplace takes.')
    .argument('[folder]', "the plugin's folder", '.')
    .option('--target <target>', "a platform to pack the daemon part for in place of this machine's", parseTarget)
    .action(async (folder: string, { target }: { target?: DaemonTarget[] }) => {
      const bundles = await pack(folder, target);
      const width = Math.max(...bundles.map(({ file }) => file.length));
      for (const { file, size } of bundles) {
        process.stdout.write(`${file.padEnd(width)}  ${formatSize(size)}\n`);
      }
    });
}

function parseTarget(value: string, previous: DaemonTarget[] = []): DaemonTarget[] {
  const { data } = DaemonTarget.safeParse(value);
  if (data === undefined) {
    throw new InvalidArgumentError(`Expected one of ${DaemonTarget.options.join(', ')}.`);
  }
  return [...previous, data];
}
