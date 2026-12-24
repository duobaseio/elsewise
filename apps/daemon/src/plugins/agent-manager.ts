import { by } from '@elsewise/core';
import type { Agent, Agents, Scope } from '@elsewise/daemon-plugin';

/**
 * The agent manager.
 */
export class AgentManager implements Agents {
  // TODO: Call an agent's `command` when the daemon asks what a terminal runs, and its `onStart` and `onExit` when a
  // terminal started or ended it.
  readonly #agents = new Map<string, { agent: Agent; scope: Scope }>();
  #change = Promise.withResolvers<void>();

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

  async *watchAgents(signal: AbortSignal) {
    const aborted = new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }));
    while (!signal.aborted) {
      const change = this.#change.promise;
      const agents = [...this.#agents].map(([id, { agent }]) => ({ id, name: agent.name, icon: agent.icon }));
      yield { agents: agents.sort(by(({ id }) => id)) };
      await Promise.race([change, aborted]);
    }
  }

  #notify(): void {
    this.#change.resolve();
    this.#change = Promise.withResolvers();
  }
}
