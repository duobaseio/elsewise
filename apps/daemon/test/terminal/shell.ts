import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { mergeEnvironment } from '../../src/environment';
import { ShellIntegrations } from '../../src/terminal/integration/integrations';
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
  async start(program: string, args: string[], env: Record<string, string> = {}): Promise<void> {
    const integrations = new ShellIntegrations(path.join(this.home, 'terminal', 'integration'));
    const { XDG_CONFIG_HOME: _config, ZDOTDIR: _zdotdir, ...inherited } = process.env;
    const command = await integrations.apply({
      program,
      args,
      env: mergeEnvironment([inherited, { HOME: this.home }, env]),
    });
    const shell = await Shell.start({ ...command, cwd: this.home, size: { columns: 80, rows: 24 }, scrollback: 100 });
    shell.onEvent((event) => {
      if (event.case === 'output') {
        this.#output += Buffer.from(event.value).toString('latin1');
      }
    });
    this.#shell = shell;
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
 * Returns the OSC 133 sequence with the body.
 */
export function osc133(body: string): string {
  return `\x1b]133;${body}\x07`;
}
