import type { MessageInitShape } from '@bufbuild/protobuf';
import {
  type DaemonSettings,
  type Disposable,
  type Json,
  type PluginId,
  ProjectSettings,
  type Settings,
  type SettingUpdate,
} from '@elsewise/daemon-plugin';
import type { Client } from '@elsewise/transport';
import type { SettingUpdateSchema } from '../gen/elsewise/daemon/settings/v1/settings_pb';
import type { SettingsService } from '../gen/elsewise/daemon/settings/v1/settings_service_pb';

/**
 * The settings as the plugins in the plugin host see them.
 */
export class SettingsManager implements Settings {
  private readonly listeners = new Set<(settings: DaemonSettings) => void>();
  private current: DaemonSettings;
  private readonly client: Client<typeof SettingsService>;

  constructor(settings: DaemonSettings, client: Client<typeof SettingsService>) {
    this.current = settings;
    this.client = client;
  }

  get daemon(): DaemonSettings {
    return this.current;
  }

  /**
   * Sets the daemon's settings and calls the listeners.
   */
  set daemon(settings: DaemonSettings) {
    this.current = settings;
    for (const listener of this.listeners) {
      try {
        listener(settings);
      } catch (error) {
        console.error('Daemon settings listener failed', error);
      }
    }
  }

  onDaemonChange(listener: (settings: DaemonSettings) => void): Disposable {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * {@inheritDoc}
   */
  async loadProjectSettings(project: string, workspace: string): Promise<ProjectSettings> {
    const { settings } = await this.client.getProjectSettings({ projectId: project, workspaceId: workspace });
    return ProjectSettings.parse(JSON.parse(settings));
  }

  /**
   * {@inheritDoc}
   */
  async loadPluginSettings(plugin: PluginId): Promise<Json | undefined> {
    const { settings } = await this.client.getPluginSettings({ pluginId: plugin });
    return settings === '' ? undefined : JSON.parse(settings);
  }

  /**
   * {@inheritDoc}
   */
  async updatePluginSettings(plugin: PluginId, updates: readonly SettingUpdate[]): Promise<void> {
    await this.client.updatePluginSettings({ pluginId: plugin, updates: this.encode(updates) });
  }

  /**
   * {@inheritDoc}
   */
  async loadPluginProjectSettings(plugin: PluginId, project: string, workspace: string): Promise<Json | undefined> {
    const { settings } = await this.client.getPluginProjectSettings({
      projectId: project,
      workspaceId: workspace,
      pluginId: plugin,
    });
    return settings === '' ? undefined : JSON.parse(settings);
  }

  /**
   * {@inheritDoc}
   */
  async updatePluginProjectSettings(
    plugin: PluginId,
    project: string,
    workspace: string,
    updates: readonly SettingUpdate[],
  ): Promise<void> {
    await this.client.updatePluginProjectSettings({
      projectId: project,
      workspaceId: workspace,
      pluginId: plugin,
      updates: this.encode(updates),
    });
  }

  private encode(updates: readonly SettingUpdate[]): MessageInitShape<typeof SettingUpdateSchema>[] {
    return updates.map(({ path, value }) => ({
      path: [...path],
      value: value === undefined ? { case: 'unset', value: {} } : { case: 'json', value: JSON.stringify(value) },
    }));
  }
}
