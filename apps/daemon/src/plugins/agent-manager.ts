import type { Agent, Agents, Scope } from '@elsewise/daemon-plugin';

/**
 * The agent manager.
 */
export class AgentManager implements Agents {
  // TODO: Report the agents to the daemon, for AgentService to send and a terminal to run. Call their `command` when
  // the daemon asks what a terminal runs, and their `onStart` and `onExit` when a terminal started or ended one.
  readonly #agents = new Map<string, Agent>();

  add(scope: Scope, agents: readonly Agent[]): void {
    if (scope.disposed) {
      console.error(`Plugin ${scope.id} cannot add agents: its scope is disposed`);
      return;
    }

    for (const agent of agents) {
      const id = agent.id === undefined ? scope.id : `${scope.id}/${agent.id}`;
      if (this.#agents.has(id)) {
        console.error(`Plugin ${scope.id} has already added the agent ${id}`);
        continue;
      }

      this.#agents.set(id, agent);
      scope.add(() => {
        if (this.#agents.get(id) === agent) {
          this.#agents.delete(id);
        }
      });
    }
  }
}
