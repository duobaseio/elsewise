import type { Terminals } from '@elsewise/daemon-plugin';

/**
 * The terminal manager.
 */
export class TerminalManager implements Terminals {
  // TODO: Save the command to the terminal's row, and hand the statuses to its shell, once the plugin host can reach
  // the terminals.
  async setResume(): Promise<void> {
    throw new Error('A resume command cannot be set yet.');
  }

  async setStatus(): Promise<void> {
    throw new Error('A status cannot be set yet.');
  }

  async deleteStatus(): Promise<void> {
    throw new Error('A status cannot be deleted yet.');
  }
}
