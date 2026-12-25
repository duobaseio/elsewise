import type { ProgramStatus, Terminals } from '@elsewise/daemon-plugin';
import type { Client } from '@elsewise/transport';
import type { TerminalService } from '../gen/elsewise/daemon/terminal/v1/terminal_service_pb';
import { toProtoStatus } from '../terminal/status-proto';

/**
 * The terminal manager.
 */
export class TerminalManager implements Terminals {
  readonly #terminalClient: Client<typeof TerminalService>;

  constructor(terminalClient: Client<typeof TerminalService>) {
    this.#terminalClient = terminalClient;
  }

  // TODO: Save the command to the terminal's row once a restored terminal types it.
  async setResume(): Promise<void> {
    throw new Error('A resume command cannot be set yet.');
  }

  async setStatus(terminal: string, status: ProgramStatus): Promise<void> {
    await this.#terminalClient.setProgramStatus({ terminalId: terminal, status: toProtoStatus(status) });
  }

  async deleteStatus(terminal: string, id?: string): Promise<void> {
    await this.#terminalClient.deleteProgramStatus({ terminalId: terminal, statusId: id });
  }
}
