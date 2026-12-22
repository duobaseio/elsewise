/**
 * Based on the Semantic Prompts proposal (OSC 133): only the sequences A, C and D.
 * https://contour-terminal.org/vt-extensions/osc-133-shell-integration/
 */

import path from 'node:path';
import { replaceFile } from '../../fs/file';
import { bash } from './bash';
import { powershell } from './powershell';
import { zsh } from './zsh';

/**
 * A shell's program, arguments and environment.
 */
export interface ShellCommand {
  program: string;
  args: string[];
  env: Record<string, string>;
}

/**
 * The startup script the daemon loads into a shell.
 */
export interface ShellIntegration {
  /**
   * The contents of the files written to the shell's folder.
   */
  files: Record<string, string>;

  /**
   * Returns the command that loads the startup script in the folder, or undefined if the shell has to start without it.
   */
  load(command: ShellCommand, folder: string): ShellCommand | undefined;
}

const INTEGRATIONS: Record<string, ShellIntegration> = { bash, powershell, pwsh: powershell, zsh };

/**
 * The integrations of the shells the daemon starts, with their files in one directory.
 */
export class ShellIntegrations {
  readonly #directory: string;
  readonly #written = new Set<string>();

  constructor(directory: string) {
    this.#directory = path.resolve(directory);
  }

  /**
   * Returns the shell's command with its startup script loaded, or unchanged if it cannot be loaded.
   */
  async apply(command: ShellCommand): Promise<ShellCommand> {
    const name = path.basename(command.program.toLowerCase(), '.exe');
    const integration = INTEGRATIONS[name];
    const folder = path.join(this.#directory, name);
    const integrated = integration?.load(command, folder);
    if (!integrated) {
      return command;
    }

    if (this.#written.has(name)) {
      return integrated;
    }

    try {
      await Promise.all(
        Object.entries(integration.files).map(([file, text]) =>
          replaceFile(path.join(folder, file), Buffer.from(text)),
        ),
      );
      this.#written.add(name);
    } catch (error) {
      console.error(`${name}: the shell's startup script could not be written:`, error);
      return command;
    }

    return integrated;
  }
}
