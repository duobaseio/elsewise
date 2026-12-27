import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { mergeEnvironment } from '../../src/environment';
import { ShellIntegrations } from '../../src/terminal/integrations/integrations';
import { Shell } from '../../src/terminal/shell';

/**
 * A shell started with its integration, in a home folder of its own.
 */
export class TestShell {
  readonly home: string;

  #shell: Shell | undefined;
  #output = '';

  private constructor(home: string) {
    this.home = home;
  }

  /**
   * Creates the home folder and returns the shell, which is not started yet.
   */
  static async create(): Promise<TestShell> {
    return new TestShell(await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'elsewise-integration-'))));
  }

  /**
   * Starts the shell in the home folder with the variables added to its environment.
   */
  async start(program: string, args: string[], env: Record<string, string> = {}, words?: string[]): Promise<void> {
    const integrations = new ShellIntegrations(path.join(this.home, 'terminal', 'integrations'));
    const { XDG_CONFIG_HOME: _config, ZDOTDIR: _zdotdir, ...inherited } = process.env;
    const command = await integrations.apply({
      program,
      args,
      env: mergeEnvironment([inherited, { HOME: this.home }, env]),
    });
    const shell = await Shell.start({
      ...command,
      cwd: this.home,
      size: { columns: 80, rows: 24 },
      scrollback: 100,
      commandLine: words && integrations.commandLine(program, words),
    });
    shell.onEvent((event) => {
      if (event.case === 'output') {
        this.#output += Buffer.from(event.value).toString('latin1');
      }
    });
    this.#shell = shell;
  }

  /**
   * Starts the shell and types a program that saves the arguments it receives.
   */
  typeArguments(shell: string, shellArgs: string[], args: string[]): Promise<void> {
    const script = "fs.writeFileSync('received.json', JSON.stringify(process.argv.slice(1)))";
    return this.start(shell, shellArgs, {}, [process.execPath, '-e', script, '--', ...args]);
  }

  /**
   * Returns the arguments the typed program received.
   */
  async receivedArguments(): Promise<string[]> {
    return JSON.parse(await fs.readFile(path.join(this.home, 'received.json'), 'utf8'));
  }

  /**
   * Writes the text to the shell's input.
   */
  write(text: string): void {
    this.#shell?.write(Buffer.from(text));
  }

  /**
   * The bytes the shell has written since it started.
   */
  get output(): string {
    return this.#output;
  }

  /**
   * Returns the text on the shell's screen.
   */
  async screen(): Promise<string> {
    return Buffer.from((await this.#shell?.snapshot()) ?? []).toString();
  }

  /**
   * Kills the shell and deletes the home folder.
   */
  async close(): Promise<void> {
    await this.#shell?.kill();
    this.#shell?.dispose();
    await fs.rm(this.home, { recursive: true, force: true });
  }
}

/**
 * Arguments that a shell changes unless they are quoted.
 */
export const ARGUMENTS = [
  '',
  'a b',
  '$HOME `id` $(id)',
  `it's "quoted"`,
  '"a b"',
  'c:\\my dir\\',
  '!! * ~',
  '--x=1;',
  '“é” ‘🦀’',
];

/**
 * Returns the OSC 133 sequence with the body.
 */
export function osc133(body: string): string {
  return `\x1b]133;${body}\x07`;
}

/**
 * Returns the script that reports `pairs` through OSC 7577.
 */
export function osc7577(pairs: string): string {
  return [
    '{',
    `const body = 'pid=' + process.pid + ':time=' + Math.floor(Date.now() / 1000) + ':${pairs}';`,
    "const hash = require('node:crypto').createHash('sha256').update(body + ':' + process.env.OSC7577_TOKEN);",
    "process.stdout.write('\\x1b]7577;' + body + ':mac=' + hash.digest('hex') + '\\x1b\\\\');",
    '}',
  ].join(' ');
}
