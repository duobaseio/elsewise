import { type CANCEL_SYMBOL, confirm, isCancel, log, text } from '@clack/prompts';
import { PluginId } from '@elsewise/plugin';
import { type Command, InvalidArgumentError } from 'commander';
import { CliError } from '../../error';
import { DOCS } from '../../links';
import { run } from '../../run';
import { init } from './init';

const EXPECTED = 'Expected a scope and a name of lowercase letters, digits and hyphens (e.g. @acme/todo).';

/**
 * Registers `init`.
 */
export function registerInit(program: Command): void {
  program
    .command('init')
    .description('Create a plugin from the starter and install its dependencies with pnpm.')
    .argument('[id]', "the plugin's id (e.g. @acme/todo)", parseId)
    .argument('[folder]', "the folder to create it in, by default the plugin's name")
    .option('--daemon', 'add a daemon part, which runs on the daemon machine in Node.js')
    .option('--no-daemon', 'create only a frontend part')
    .option('--git', 'create a git repository')
    .option('--no-git', 'do not create a git repository')
    .addHelpText(
      'after',
      `
Examples:
  ewp init
  ewp init @acme/todo
  ewp init @acme/todo ./plugins/todo --daemon --no-git`,
    )
    .action(async (given: PluginId | undefined, folder: string | undefined, options: InitOptions) => {
      const id = given ?? (await askId());
      const daemon = options.daemon ?? (await askDaemon());
      const git = options.git ?? (await askGit());
      const created = init(id, daemon, folder);
      log.success(`Created ${id}.`);
      if (git) {
        createRepository(created);
      }
      const installed = install(created);
      log.message(
        [
          installed ? 'Build it:' : 'Install its dependencies and build it:',
          ...(created === '.' ? [] : [`  cd ${created}`]),
          ...(installed ? [] : ['  pnpm install']),
          '  pnpm build',
          '',
          'Update the `description` in its package.json before you publish it.',
          `Read more at ${DOCS}`,
        ].join('\n'),
      );
    });
}

interface InitOptions {
  daemon?: boolean;
  git?: boolean;
}

function createRepository(folder: string): void {
  if (!succeeds('git', ['init', '--quiet'], folder)) {
    log.warn('Could not create a git repository.', { output: process.stderr });
  }
}

function install(folder: string): boolean {
  log.step('Installing its dependencies', { output: process.stderr });
  const installed = succeeds('pnpm', ['install'], folder);
  if (!installed) {
    log.warn('Could not install its dependencies with pnpm.', { output: process.stderr });
  }
  return installed;
}

function succeeds(file: string, args: string[], cwd: string): boolean {
  try {
    run(file, args, { cwd });
    return true;
  } catch {
    return false;
  }
}

function parseId(value: string): PluginId {
  const { data } = PluginId.safeParse(value);
  if (data === undefined) {
    throw new InvalidArgumentError(EXPECTED);
  }
  return data;
}

async function askId(): Promise<PluginId> {
  if (!canAsk()) {
    throw new CliError("Give the plugin's id (e.g. `ewp init @acme/todo`).");
  }
  const id = await text({
    message: "What is the plugin's id?",
    placeholder: '@acme/todo',
    validate: (value) => (PluginId.safeParse(value).success ? undefined : EXPECTED),
    output: process.stderr,
  });
  return answered(id);
}

function askDaemon(): Promise<boolean> {
  return ask('Add a daemon part?\nRuns on the daemon machine in Node.js (e.g. start an lsp server)', false);
}

function askGit(): Promise<boolean> {
  return ask('Create a git repository?', true);
}

async function ask(message: string, initialValue: boolean): Promise<boolean> {
  if (!canAsk()) {
    return false;
  }
  return answered(await confirm({ message, initialValue, output: process.stderr }));
}

function canAsk(): boolean {
  return process.stdin.isTTY && process.stderr.isTTY;
}

function answered<T>(answer: T | typeof CANCEL_SYMBOL): T {
  if (isCancel(answer)) {
    process.exit(1);
  }
  return answer;
}
