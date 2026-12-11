import type { MessageInitShape } from '@bufbuild/protobuf';
import {
  type Daemon,
  DaemonSettings,
  DEFAULT_DAEMON_SETTINGS,
  type Json,
  type PluginId,
  ProjectSettings,
  type Scope,
  type SettingUpdate,
} from '@elsewise/frontend-plugin';
import type { Client, RequesterStream } from '@elsewise/transport';
import type { FileSystemService } from '@/gen/elsewise/daemon/file_system/v1/file_system_service_pb';
import type { GitService } from '@/gen/elsewise/daemon/git/v1/git_service_pb';
import type { ProjectService } from '@/gen/elsewise/daemon/project/v1/project_service_pb';
import type { SettingUpdateSchema } from '@/gen/elsewise/daemon/settings/v1/settings_pb';
import type { SettingsService } from '@/gen/elsewise/daemon/settings/v1/settings_service_pb';
import type { TerminalService } from '@/gen/elsewise/daemon/terminal/v1/terminal_service_pb';

/**
 * A connected daemon: its services, and its settings, which it watches for as long as it is connected.
 */
export class DaemonManager implements Daemon {
  readonly #settingsListeners = new Set<() => void>();
  #current: DaemonSettings = DEFAULT_DAEMON_SETTINGS;
  readonly fileSystem: Client<typeof FileSystemService>;
  readonly git: Client<typeof GitService>;
  readonly projects: Client<typeof ProjectService>;
  readonly settingsService: Client<typeof SettingsService>;
  readonly terminals: Client<typeof TerminalService>;
  readonly #open: (id: string) => RequesterStream;

  constructor(
    fileSystem: Client<typeof FileSystemService>,
    git: Client<typeof GitService>,
    projects: Client<typeof ProjectService>,
    settingsService: Client<typeof SettingsService>,
    terminals: Client<typeof TerminalService>,
    open: (id: string) => RequesterStream,
  ) {
    this.fileSystem = fileSystem;
    this.git = git;
    this.projects = projects;
    this.settingsService = settingsService;
    this.terminals = terminals;
    this.#open = open;
    void this.#watchSettings();
  }

  open(scope: Scope, id: string): RequesterStream {
    // TODO: Open on the new channel once the app reconnects to the daemon. Until then this throws `Code.UNAVAILABLE`
    // once the channel has closed, where the contract has the stream end with it.
    const stream = this.#open(`${scope.id}/${id}`);
    const child = scope.child();
    child.add(() => stream.cancel());
    void stream.finished.then(() => child.dispose());
    return stream;
  }

  async #watchSettings(): Promise<void> {
    try {
      for await (const { settings } of this.settingsService.watchSettings({})) {
        this.#current = DaemonSettings.parse(JSON.parse(settings));
        for (const listener of this.#settingsListeners) {
          listener();
        }
      }
    } catch (error) {
      console.error('Watching the settings of the daemon failed', error);
    }
  }

  /**
   * The daemon's settings, the defaults until they arrive.
   */
  get settings(): DaemonSettings {
    return this.#current;
  }

  /**
   * Sets each setting at `path` to `value`, all or none of them.
   */
  async updateSettings(updates: readonly { path: string[]; value: unknown }[]): Promise<void> {
    await this.settingsService.updateSettings({
      updates: updates.map(({ path, value }) => ({ path, value: { case: 'json', value: JSON.stringify(value) } })),
    });
  }

  /**
   * Returns the project settings of `workspace` in `project`.
   */
  async projectSettings(project: string, workspace: string): Promise<ProjectSettings> {
    const { settings } = await this.settingsService.getProjectSettings({ projectId: project, workspaceId: workspace });
    return ProjectSettings.parse(JSON.parse(settings));
  }

  /**
   * Returns `plugin`'s settings on the daemon.
   */
  async pluginSettings(plugin: PluginId): Promise<Json | undefined> {
    const { settings } = await this.settingsService.getPluginSettings({ pluginId: plugin });
    return settings === '' ? undefined : JSON.parse(settings);
  }

  /**
   * Applies `updates` to `plugin`'s settings on the daemon.
   */
  async updatePluginSettings(plugin: PluginId, updates: readonly SettingUpdate[]): Promise<void> {
    await this.settingsService.updatePluginSettings({ pluginId: plugin, updates: this.#encode(updates) });
  }

  /**
   * Returns `plugin`'s project settings for `workspace` in `project`.
   */
  async pluginProjectSettings(plugin: PluginId, project: string, workspace: string): Promise<Json | undefined> {
    const { settings } = await this.settingsService.getPluginProjectSettings({
      projectId: project,
      workspaceId: workspace,
      pluginId: plugin,
    });
    return settings === '' ? undefined : JSON.parse(settings);
  }

  /**
   * Applies `updates` to `plugin`'s project settings for `workspace` in `project`.
   */
  async updatePluginProjectSettings(
    plugin: PluginId,
    project: string,
    workspace: string,
    updates: readonly SettingUpdate[],
  ): Promise<void> {
    await this.settingsService.updatePluginProjectSettings({
      projectId: project,
      workspaceId: workspace,
      pluginId: plugin,
      updates: this.#encode(updates),
    });
  }

  /**
   * Calls `listener` whenever the settings change.
   *
   * To stop, call the returned function.
   */
  onSettingsChange(listener: () => void): () => void {
    this.#settingsListeners.add(listener);
    return () => this.#settingsListeners.delete(listener);
  }

  #encode(updates: readonly SettingUpdate[]): MessageInitShape<typeof SettingUpdateSchema>[] {
    return updates.map(({ path, value }) => ({
      path: [...path],
      value: value === undefined ? { case: 'unset', value: {} } : { case: 'json', value: JSON.stringify(value) },
    }));
  }
}
