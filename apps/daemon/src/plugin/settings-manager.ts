import type { MessageInitShape } from '@bufbuild/protobuf';
import {
  type DaemonSettings,
  type Json,
  type PluginId,
  ProjectSettings,
  type Settings,
  type SettingUpdate,
} from '@elsewise/daemon-plugin';
import type { Disposable } from '@elsewise/otherwise';
import type { Client } from '@elsewise/transport';
import type { SettingUpdateSchema } from '../gen/elsewise/daemon/settings/v1/settings_pb';
import type { SettingsService } from '../gen/elsewise/daemon/settings/v1/settings_service_pb';

/**
 * The settings as the plugins in the plugin host see them.
 */
export class SettingsManager implements Settings {
  readonly #daemonListeners = new Set<(settings: DaemonSettings) => void>();
  readonly #pluginDaemonListeners = new Set<(plugin: string, settings: Json) => void>();
  #current: DaemonSettings;
  readonly #settingsClient: Client<typeof SettingsService>;

  constructor(settings: DaemonSettings, settingsClient: Client<typeof SettingsService>) {
    this.#current = settings;
    this.#settingsClient = settingsClient;
  }

  get daemon(): DaemonSettings {
    return this.#current;
  }

  /**
   * Sets the daemon's settings and calls the listeners.
   */
  set daemon(settings: DaemonSettings) {
    this.#current = settings;
    for (const listener of this.#daemonListeners) {
      try {
        listener(settings);
      } catch (error) {
        console.error('Daemon settings listener failed', error);
      }
    }
  }

  onDaemonChange(listener: (settings: DaemonSettings) => void): Disposable {
    this.#daemonListeners.add(listener);
    return () => {
      this.#daemonListeners.delete(listener);
    };
  }

  async resolvedDaemon(project: string, workspace: string): Promise<DaemonSettings> {
    const settings = await this.project(project, workspace);
    const daemon = this.daemon;

    return {
      ...daemon,
      fileSystem: {
        ...daemon.fileSystem,
        exclusions: settings.fileSystem?.exclusions ?? daemon.fileSystem.exclusions,
      },
    };
  }

  async project(project: string, workspace: string): Promise<ProjectSettings> {
    const { settings } = await this.#settingsClient.getProjectSettings({ projectId: project, workspaceId: workspace });
    return ProjectSettings.parse(JSON.parse(settings));
  }

  /**
   * Watches the plugins' daemon settings and calls the listeners with each update until the watch ends.
   */
  async watchPluginDaemon(): Promise<void> {
    for await (const { pluginId, settings } of this.#settingsClient.watchPluginSettings({})) {
      const parsed: Json = JSON.parse(settings);
      for (const listener of this.#pluginDaemonListeners) {
        try {
          listener(pluginId, parsed);
        } catch (error) {
          console.error('Plugin daemon settings listener failed', error);
        }
      }
    }
  }

  async pluginDaemon(plugin: PluginId): Promise<Json | undefined> {
    const { settings } = await this.#settingsClient.getPluginSettings({ pluginId: plugin });
    return settings === '' ? undefined : JSON.parse(settings);
  }

  onPluginDaemonChange(listener: (plugin: string, settings: Json) => void): Disposable {
    this.#pluginDaemonListeners.add(listener);
    return () => {
      this.#pluginDaemonListeners.delete(listener);
    };
  }

  async updatePluginDaemon(plugin: PluginId, updates: readonly SettingUpdate[]): Promise<void> {
    await this.#settingsClient.updatePluginSettings({ pluginId: plugin, updates: this.#encode(updates) });
  }

  async pluginProject(plugin: PluginId, project: string, workspace: string): Promise<Json | undefined> {
    const { settings } = await this.#settingsClient.getPluginProjectSettings({
      projectId: project,
      workspaceId: workspace,
      pluginId: plugin,
    });
    return settings === '' ? undefined : JSON.parse(settings);
  }

  async updatePluginProject(
    plugin: PluginId,
    project: string,
    workspace: string,
    updates: readonly SettingUpdate[],
  ): Promise<void> {
    await this.#settingsClient.updatePluginProjectSettings({
      projectId: project,
      workspaceId: workspace,
      pluginId: plugin,
      updates: this.#encode(updates),
    });
  }

  #encode(updates: readonly SettingUpdate[]): MessageInitShape<typeof SettingUpdateSchema>[] {
    return updates.map(({ path, value }) => ({
      path: [...path],
      value: value === undefined ? { case: 'unset', value: {} } : { case: 'json', value: JSON.stringify(value) },
    }));
  }
}
