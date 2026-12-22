import type { MessageInitShape } from '@bufbuild/protobuf';
import type { Disposable, Json, PluginId, PluginSettings, SettingUpdate } from '@elsewise/daemon-plugin';
import type { Client } from '@elsewise/transport';
import type { SettingUpdateSchema } from '../gen/elsewise/daemon/settings/v1/settings_pb';
import type { SettingsService } from '../gen/elsewise/daemon/settings/v1/settings_service_pb';

/**
 * The plugins' settings as the plugins in the plugin host see them.
 */
export class PluginSettingsManager implements PluginSettings {
  readonly #daemonListeners = new Set<(plugin: string, settings: Json) => void>();
  readonly #client: Client<typeof SettingsService>;

  constructor(client: Client<typeof SettingsService>) {
    this.#client = client;
  }

  /**
   * Watches the plugins' daemon settings and calls the listeners with each update until the watch ends.
   */
  async watchDaemon(): Promise<void> {
    for await (const { pluginId, settings } of this.#client.watchPluginSettings({})) {
      const parsed: Json = JSON.parse(settings);
      for (const listener of this.#daemonListeners) {
        try {
          listener(pluginId, parsed);
        } catch (error) {
          console.error('Plugin daemon settings listener failed', error);
        }
      }
    }
  }

  async daemon(plugin: PluginId): Promise<Json | undefined> {
    const { settings } = await this.#client.getPluginSettings({ pluginId: plugin });
    return settings === '' ? undefined : JSON.parse(settings);
  }

  onDaemonChange(listener: (plugin: string, settings: Json) => void): Disposable {
    this.#daemonListeners.add(listener);
    return () => {
      this.#daemonListeners.delete(listener);
    };
  }

  async updateDaemon(plugin: PluginId, updates: readonly SettingUpdate[]): Promise<void> {
    await this.#client.updatePluginSettings({ pluginId: plugin, updates: this.#encode(updates) });
  }

  async project(plugin: PluginId, project: string, workspace: string): Promise<Json | undefined> {
    const { settings } = await this.#client.getPluginProjectSettings({
      projectId: project,
      workspaceId: workspace,
      pluginId: plugin,
    });
    return settings === '' ? undefined : JSON.parse(settings);
  }

  async updateProject(
    plugin: PluginId,
    project: string,
    workspace: string,
    updates: readonly SettingUpdate[],
  ): Promise<void> {
    await this.#client.updatePluginProjectSettings({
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
