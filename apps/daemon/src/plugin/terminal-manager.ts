import type { ProgramStatus, TerminalCommand, Terminals } from '@elsewise/daemon-plugin';
import type { Client } from '@elsewise/transport';
import type { TerminalService } from '../gen/elsewise/daemon/terminal/v1/terminal_service_pb';
import { toProtoCommand } from '../terminal/command-proto';
import { toProtoStatus } from '../terminal/status-proto';

/**
 * The terminal manager.
 */
export class TerminalManager implements Terminals {
  readonly #terminalClient: Client<typeof TerminalService>;

  constructor(terminalClient: Client<typeof TerminalService>) {
    this.#terminalClient = terminalClient;
  }

  async setResume(terminal: string, resume: TerminalCommand): Promise<void> {
    await this.#terminalClient.setProgramResume({ terminalId: terminal, ...toProtoCommand(resume) });
  }

  async deleteResume(terminal: string): Promise<void> {
    await this.#terminalClient.deleteProgramResume({ terminalId: terminal });
  }

  async setStatus(terminal: string, status: ProgramStatus): Promise<void> {
    await this.#terminalClient.setProgramStatus({ terminalId: terminal, status: toProtoStatus(status) });
  }

  async deleteStatus(terminal: string, id?: string): Promise<void> {
    await this.#terminalClient.deleteProgramStatus({ terminalId: terminal, statusId: id });
  }
}
