import { log } from '@clack/prompts';
import { type Command, Option } from 'commander';
import { CliError } from '../../error';
import { targetOption } from '../pack/command';
import { type PublishOptions, publish } from './publish';

/**
 * Registers `publish`.
 */
export function registerPublish(program: Command): void {
  program
    .command('publish')
    .description('Build a plugin, pack it and publish it to the marketplace.')
    .argument('[folder]', "the plugin's folder", '.')
    .addOption(targetOption())
    .addOption(new Option('--bundles <folder>', 'publish the bundles output from `ewp pack`').conflicts('target'))
    .addHelpText(
      'after',
      `
Examples:
  ewp publish
  ewp publish --target darwin-arm64 --target linux-x64
  ewp publish --bundles ./dist/bundles`,
    )
    .action(async (folder: string, options: PublishOptions, { args }: Command) => {
      if (options.bundles !== undefined && args.length > 0) {
        throw new CliError("`--bundles` publishes what is already packed, so leave out the plugin's folder.");
      }
      const { id, version } = await publish(folder, options);
      log.success(`Published ${id} ${version}.`);
    });
}
