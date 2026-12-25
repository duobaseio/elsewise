import type { Scope } from '@elsewise/plugin';
import type { ProgramStatus } from './terminal';

/**
 * The agents.
 */
export interface Agents {
  /**
   * Adds `agents`. An agent whose id the plugin has already added is ignored.
   *
   * ```ts
   * daemon.agents.add(scope, [
   *   { name: 'Claude Code', icon: { light: '<svg>…</svg>' }, terminal: { command: () => ({ program: 'claude' }) } },
   * ]);
   * ```
   *
   * Disposing `scope` removes the `agents`.
   */
  add(scope: Scope, agents: readonly Agent[]): void;

  /**
   * Returns the sessions of the agent with the id `agent`, sorted by oldest first. Defaults to those of every agent.
   *
   * ```ts
   * const sessions = await daemon.agents.sessions('@acme/agents/claude');
   * ```
   */
  sessions(agent?: string): Promise<AgentSession[]>;
}

/**
 * An agent opened in a workspace. It lasts until its terminal is deleted, even if the agent has ended.
 */
export interface AgentSession {
  /**
   * The agent's id (e.g. `@acme/agents/claude`).
   */
  readonly agent: string;

  /**
   * The id of the workspace.
   */
  readonly workspace: string;

  /**
   * The id of the terminal the agent was started in. Undefined if the agent does not run in a terminal.
   */
  readonly terminal?: string;

  /**
   * The statuses set in the terminal, sorted by id.
   */
  readonly statuses: readonly ProgramStatus[];
}

/**
 * An agent.
 */
export interface Agent {
  /**
   * The id that tells the plugin's agents apart (e.g. `claude` in `@acme/agents/claude`). Defaults to the plugin's id
   * alone, for a plugin with a single agent.
   */
  readonly id?: string;

  /**
   * The display name.
   */
  readonly name: string;

  /**
   * The icon.
   */
  readonly icon: AgentIcon;

  /**
   * How a terminal runs the agent.
   */
  readonly terminal: AgentTerminal;
}

/**
 * An agent's icon.
 */
export interface AgentIcon {
  /**
   * The SVG document for light themes.
   */
  readonly light: string;

  /**
   * The SVG document for dark themes. Defaults to `light`.
   */
  readonly dark?: string;
}

/**
 * How a terminal runs an agent.
 */
export interface AgentTerminal {
  /**
   * Returns the command a terminal runs to start the agent.
   *
   * ```ts
   * command: () => ({ program: 'claude', args: ['--verbose'] }),
   * ```
   *
   * The terminal fails to start if it throws an error.
   */
  command(run: AgentRun): AgentCommand | Promise<AgentCommand>;
}

/**
 * An agent running in a terminal.
 */
export interface AgentRun {
  /**
   * The terminal's id.
   */
  readonly terminal: string;

  /**
   * The id of the project the terminal's workspace belongs to.
   */
  readonly project: string;

  /**
   * The id of the terminal's workspace.
   */
  readonly workspace: string;

  /**
   * The absolute native path of the folder the agent starts in.
   */
  readonly cwd: string;
}

/**
 * The command a terminal runs to start an agent.
 */
export interface AgentCommand {
  /**
   * The program to run (e.g. `claude`).
   */
  readonly program: string;

  /**
   * The program's arguments.
   */
  readonly args?: readonly string[];

  /**
   * The variables added to the environment.
   */
  readonly env?: Readonly<Record<string, string>>;
}
