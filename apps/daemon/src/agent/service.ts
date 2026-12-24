import { type Client, Code, type HandlerContext, type ServiceImpl, TransportError } from '@elsewise/transport';
import type { Agent } from '../gen/elsewise/daemon/agent/v1/agent_pb';
import type { AgentService, WatchAgentsRequest } from '../gen/elsewise/daemon/agent/v1/agent_service_pb';
import type { PluginHostService } from '../gen/elsewise/daemon/plugin/v1/plugin_host_service_pb';

/**
 * Implements the agent service.
 */
export class AgentServiceImpl implements ServiceImpl<typeof AgentService> {
  #agents: Agent[] = [];
  #change = Promise.withResolvers<void>();

  /**
   * Sets the agents to those of the plugin host each time they change.
   */
  async watchPluginHost(host: Client<typeof PluginHostService>): Promise<void> {
    try {
      for await (const { agents } of host.watchAgents({})) {
        this.#setAgents(agents);
      }
    } catch (error) {
      if (!(error instanceof TransportError && [Code.CANCELLED, Code.UNAVAILABLE].includes(error.code))) {
        console.error("Failed to watch the plugin host's agents", error);
      }
    } finally {
      this.#setAgents([]);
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
