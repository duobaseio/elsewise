import type { MessageInitShape } from '@bufbuild/protobuf';
import { type Client, Code, type HandlerContext, type ServiceImpl, TransportError } from '@elsewise/transport';
import type { Agent } from '../gen/elsewise/daemon/agent/v1/agent_pb';
import type { AgentService, WatchAgentsRequest } from '../gen/elsewise/daemon/agent/v1/agent_service_pb';
import type {
  GetAgentCommandRequestSchema,
  GetAgentCommandResponse,
  PluginHostService,
} from '../gen/elsewise/daemon/plugin/v1/plugin_host_service_pb';

const COMMAND_TIMEOUT = 10_000; // 10 seconds.

/**
 * Implements the agent service.
 */
export class AgentServiceImpl implements ServiceImpl<typeof AgentService> {
  #hostClient: Client<typeof PluginHostService> | undefined;
  #agents: Agent[] = [];
  #change = Promise.withResolvers<void>();

  /**
   * Sets the agents to those of the plugin host each time they change.
   */
  async watchPluginHost(hostClient: Client<typeof PluginHostService>): Promise<void> {
    this.#hostClient = hostClient;
    try {
      for await (const { agents } of hostClient.watchAgents({})) {
        this.#setAgents(agents);
      }
    } catch (error) {
      if (!(error instanceof TransportError && [Code.CANCELLED, Code.UNAVAILABLE].includes(error.code))) {
        console.error("Failed to watch the plugin host's agents", error);
      }
    } finally {
      this.#hostClient = undefined;
      this.#setAgents([]);
    }
  }

  /**
   * Returns whether the agent exists.
   */
  has(id: string): boolean {
    return this.#agents.some((agent) => agent.id === id);
  }

  /**
   * Returns the command a terminal runs to start the agent.
   */
  async command(request: MessageInitShape<typeof GetAgentCommandRequestSchema>): Promise<GetAgentCommandResponse> {
    if (this.#hostClient === undefined) {
      throw new TransportError(Code.UNAVAILABLE, 'the plugin host is not running');
    }

    const signal = AbortSignal.timeout(COMMAND_TIMEOUT);
    try {
      return await this.#hostClient.getAgentCommand(request, { signal });
    } catch (error) {
      if (signal.aborted) {
        throw new TransportError(Code.UNAVAILABLE, `the agent ${request.agentId} took too long to return its command`);
      }
      throw error;
    }
  }

  async *watchAgents(_request: WatchAgentsRequest, { signal }: HandlerContext) {
    const aborted = new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }));
    while (!signal.aborted) {
      const change = this.#change.promise;
      yield { agents: this.#agents };
      await Promise.race([change, aborted]);
    }
  }

  #setAgents(agents: Agent[]): void {
    this.#agents = agents;
    this.#change.resolve();
    this.#change = Promise.withResolvers();
  }
}
