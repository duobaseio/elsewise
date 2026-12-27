import type { MessageInitShape } from '@bufbuild/protobuf';
import { by } from '@elsewise/core';
import type { Agent, AgentSession, Agents } from '@elsewise/daemon-plugin';
import type { Scope } from '@elsewise/otherwise';
import { type Client, Code, TransportError } from '@elsewise/transport';
import { toNativeAbsolutePath } from '../fs/path';
import type {
  GetAgentCommandRequest,
  GetAgentCommandResponseSchema,
} from '../gen/elsewise/daemon/plugin/v1/plugin_host_service_pb';
import type { TerminalService } from '../gen/elsewise/daemon/terminal/v1/terminal_service_pb';
import { toProtoCommand } from '../terminal/command-proto';
import { fromProtoStatus } from '../terminal/status-proto';

/**
 * The agent manager.
 */
export class AgentManager implements Agents {
  readonly #terminalClient: Client<typeof TerminalService>;
  readonly #agents = new Map<string, { agent: Agent; scope: Scope }>();
  readonly #enabled = Promise.withResolvers<void>();
  #change = Promise.withResolvers<void>();
  #ready = false;

  constructor(terminalClient: Client<typeof TerminalService>) {
    this.#terminalClient = terminalClient;
  }

  /**
   * Called after all plugins are enabled to stop waiting for missing agents.
   */
  ready(): void {
    this.#ready = true;
    this.#enabled.resolve();
  }

  add(scope: Scope, agents: readonly Agent[]): void {
    if (scope.disposed) {
      console.error(`Plugin ${scope.id} cannot add agents: its scope is disposed`);
      return;
    }

    for (const agent of agents) {
      const id = agent.id === undefined ? scope.id : `${scope.id}/${agent.id}`;
      if (this.#agents.get(id)?.scope.disposed === false) {
        console.error(`Plugin ${scope.id} has already added the agent ${id}`);
        continue;
      }

      const added = { agent, scope };
      this.#agents.set(id, added);
      scope.add(() => {
        if (this.#agents.get(id) === added) {
          this.#agents.delete(id);
          this.#notify();
        }
      });
    }
    this.#notify();
  }

  async sessions(agent?: string): Promise<AgentSession[]> {
    const { terminals } = await this.#terminalClient.getTerminals({});
    return terminals
      .filter(({ agentId }) => agentId !== '' && (agent === undefined || agentId === agent))
      .map(({ agentId, workspaceId, id, statuses }) => ({
        agent: agentId,
        workspace: workspaceId,
        terminal: id,
        statuses: statuses.map(fromProtoStatus),
      }));
  }

  async *watchAgents(signal: AbortSignal) {
    const aborted = new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }));
    while (!signal.aborted) {
      const change = this.#change.promise;
      const agents = [...this.#agents].map(([id, { agent }]) => ({ id, name: agent.name, icon: agent.icon }));
      yield { agents: agents.sort(by(({ id }) => id)) };
      await Promise.race([change, aborted]);
    }
  }

  /**
   * Returns the command a terminal runs to start the agent.
   */
  async getAgentCommand(
    request: GetAgentCommandRequest,
    signal: AbortSignal,
  ): Promise<MessageInitShape<typeof GetAgentCommandResponseSchema>> {
    while (!this.#ready && !this.#agents.has(request.agentId)) {
      await Promise.race([this.#change.promise, this.#enabled.promise]);
    }

    if (signal.aborted) {
      throw new TransportError(Code.CANCELLED, 'cancelled by the requester');
    }

    const added = this.#agents.get(request.agentId);
    if (added === undefined) {
      throw new TransportError(Code.NOT_FOUND, `the agent ${request.agentId} does not exist`);
    }

    const command = await added.agent.terminal.command({
      terminal: request.terminalId,
      project: request.projectId,
      workspace: request.workspaceId,
      cwd: toNativeAbsolutePath(request.absolutePath),
    });
    return toProtoCommand(command);
  }

  #notify(): void {
    this.#change.resolve();
    this.#change = Promise.withResolvers();
  }
}
