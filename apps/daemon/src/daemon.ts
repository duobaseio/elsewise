import fs from 'node:fs';
import { type Channel, createClient, serve } from '@elsewise/transport';
import { AgentServiceImpl } from './agent/service';
import { openDatabase } from './database/database';
import { codeDirectory, configDirectory, dataDirectory } from './directories';
import { DirectoryWatcher } from './directory-watcher';
import { TEMPORARY_FILE_PATTERN } from './fs/file';
import { FileSystemServiceImpl } from './fs/service';
import { AgentService } from './gen/elsewise/daemon/agent/v1/agent_service_pb';
import { FileSystemService } from './gen/elsewise/daemon/file_system/v1/file_system_service_pb';
import { GitService } from './gen/elsewise/daemon/git/v1/git_service_pb';
import { InfoService } from './gen/elsewise/daemon/info/v1/info_service_pb';
import { PluginHostService } from './gen/elsewise/daemon/plugin/v1/plugin_host_service_pb';
import { PluginService } from './gen/elsewise/daemon/plugin/v1/plugin_service_pb';
import { ProjectService } from './gen/elsewise/daemon/project/v1/project_service_pb';
import { SettingsService } from './gen/elsewise/daemon/settings/v1/settings_service_pb';
import { TerminalService } from './gen/elsewise/daemon/terminal/v1/terminal_service_pb';
import { MIGRATIONS } from './gen/migrations';
import { GitServiceImpl } from './git/service';
import { InfoServiceImpl } from './info/service';
import { type PluginHostOptions, PluginSupervisor } from './plugin/plugin-supervisor';
import { PluginServiceImpl } from './plugin/service';
import { ProjectServiceImpl } from './project/service';
import { ProjectStore } from './project/store';
import { isProjectSettingsPath, ProjectSettingsStore, readProjectSettings } from './settings/project-settings';
import { SettingsServiceImpl } from './settings/service';
import { TerminalServiceImpl } from './terminal/service';
import { TerminalStore } from './terminal/store';

export interface Daemon {
  /**
   * Serves daemon services on the given channel.
   */
  register(channel: Channel): void;

  /**
   * Closes the daemon.
   */
  close(): Promise<void>;
}

export interface DaemonOptions {
  /**
   * The native path of the config directory.
   */
  configDirectory: string;

  /**
   * The native path of the data directory.
   */
  dataDirectory: string;

  /**
   * The native path of the directory new projects and workspaces use.
   */
  codeDirectory: string;

  /**
   * The plugin host. If undefined, no plugins run.
   */
  pluginHost?: PluginHostOptions;
}

/**
 * Bootstraps the daemon and starts the plugin host.
 */
export async function createDaemon(options: DaemonOptions): Promise<Daemon> {
  const config = configDirectory(options.configDirectory);
  const data = dataDirectory(options.dataDirectory);
  fs.mkdirSync(data.root, { recursive: true });
  const { database, close } = openDatabase(data.database, MIGRATIONS);

  const projects = new ProjectStore(database);

  const watcher = new DirectoryWatcher({
    refreshes: isProjectSettingsPath,
    exclude: (root) => readProjectSettings(root).fileSystem?.exclusions ?? settings.current.fileSystem.exclusions,
    ignore: () => [TEMPORARY_FILE_PATTERN],
  });

  const settings: SettingsServiceImpl = new SettingsServiceImpl(
    config,
    projects,
    new ProjectSettingsStore(watcher, () => settings.current.fileSystem.pollInterval),
  );
  settings.onChange(() => watcher.refresh());

  const info = new InfoServiceImpl();
  const fileSystem = new FileSystemServiceImpl(watcher, () => settings.current.fileSystem);
  const git = new GitServiceImpl(watcher, () => settings.current.git);

  const agent = new AgentServiceImpl();
  const terminal = new TerminalServiceImpl(
    new TerminalStore(database),
    agent,
    () => settings.current.terminal,
    data.terminalIntegrations,
  );
  settings.onChange((current) => terminal.setScrollback(current.terminal.scrollback));

  const project = new ProjectServiceImpl(
    projects,
    terminal,
    codeDirectory(options.codeDirectory),
    () => settings.current.project,
  );

  const register = (channel: Channel) => {
    serve(channel, InfoService, info);
    serve(channel, FileSystemService, fileSystem);
    serve(channel, GitService, git);
    serve(channel, ProjectService, project);
    serve(channel, SettingsService, settings);
    serve(channel, TerminalService, terminal);
  };

  const plugins =
    options.pluginHost === undefined
      ? undefined
      : new PluginSupervisor(
          data,
          options.pluginHost,
          () => settings.current.plugins,
          (channel) => {
            register(channel);
            void agent.watchPluginHost(createClient(channel, PluginHostService));
          },
        );
  plugins?.start();
  const plugin = new PluginServiceImpl(() => plugins?.client);

  return {
    register(channel) {
      register(channel);
      serve(channel, AgentService, agent);
      serve(channel, PluginService, plugin);
    },
    async close() {
      try {
        await plugins?.close();
        await terminal.close();
      } finally {
        await close();
      }
    },
  };
}
