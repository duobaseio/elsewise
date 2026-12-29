import { log } from '@clack/prompts';
import { DaemonTarget } from '@elsewise/plugin';
import { type Command, InvalidArgumentError, Option } from 'commander';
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
    .addOption(targetOption())
    .addHelpText(
      'after',
      `
Examples:
  ewp pack
  ewp pack ./todo
  ewp pack --target darwin-arm64 --target linux-x64`,
    )
    .action(async (folder: string, { target }: { target?: DaemonTarget[] }) => {
      const { frontend, daemons } = await pack(folder, target);
      const bundles = [frontend, ...daemons];
      const width = Math.max(...bundles.map(({ file }) => file.length));
      const lines = bundles.map(({ file, size }) => `${file.padEnd(width)}  ${formatSize(size)}`);
      log.success(['Packed the plugin.', ...lines].join('\n'));
    });
}

/**
 * Creates the `--target` option, which may be repeated.
 */
export function targetOption(): Option {
  return new Option(
    '--target <target>',
    "a platform to pack the daemon part for, may be repeated (default: this machine's)",
  ).argParser(parseTarget);
}

function parseTarget(value: string, previous: DaemonTarget[] = []): DaemonTarget[] {
  const { data } = DaemonTarget.safeParse(value);
  if (data === undefined) {
    throw new InvalidArgumentError(`Expected one of ${DaemonTarget.options.join(', ')}.`);
  }
  return [...previous, data];
}
