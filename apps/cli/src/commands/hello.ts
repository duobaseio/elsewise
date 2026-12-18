import type { Command } from 'commander';

/**
 * Registers `hello`.
 */
export function registerHello(program: Command): void {
  // TODO: Remove once the command line has a command that reaches the daemon.
  program
    .command('hello')
    .description('Print a greeting.')
    .argument('[name]', 'who to greet', 'world')
    .action((name: string) => {
      process.stdout.write(`Hello, ${name}!\n`);
    });
}
