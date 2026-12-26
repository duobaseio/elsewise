export {
  type CustomScope,
  DaemonManifestPart,
  DaemonSettings,
  DaemonTarget,
  DEFAULT_DAEMON_SETTINGS,
  type Disposable,
  FrontendManifestPart,
  type Json,
  type JsonSerializable,
  Manifest,
  PluginId,
  type PluginInfo,
  ProjectSettings,
  type Scope,
  type SettingUpdate,
} from '@elsewise/plugin';
export type { Agent, AgentIcon, AgentRun, AgentSession, Agents, AgentTerminal } from './agent';
export type { CallHandler, Daemon, Plugin, StreamHandler } from './plugin';
export type { Settings } from './settings';
export { type ProgramStatus, TerminalCommand, type Terminals } from './terminal';
