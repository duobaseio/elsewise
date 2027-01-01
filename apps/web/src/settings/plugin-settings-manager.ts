import type {
  Json,
  JsonSerializable,
  PluginId,
  PluginSettings,
  ProjectId,
  SettingUpdate,
  WorkspaceId,
} from '@elsewise/frontend-plugin';
import type { Disposable } from '@elsewise/otherwise';
import type { DaemonsManager } from '@/daemon/daemons-manager';

export class PluginSettingsManager implements PluginSettings {
  readonly #frontendListeners = new Set<(plugin: PluginId, settings: Json) => void>();
  readonly #daemons: DaemonsManager;

  constructor(daemons: DaemonsManager) {
    this.#daemons = daemons;
  }

  async frontend(plugin: PluginId): Promise<Json | undefined> {
    return window.bridge?.settings?.pluginFrontend(plugin);
  }

  async setFrontend<T>(plugin: PluginId, value: T & JsonSerializable<T>): Promise<void> {
    const before = JSON.stringify(await window.bridge?.settings?.pluginFrontend(plugin));
    await window.bridge?.settings?.setPluginFrontend<T>(plugin, value);
    if (JSON.stringify(value) === before) {
      return;
    }

    for (const listener of this.#frontendListeners) {
      try {
        listener(plugin, value);
      } catch (error) {
        console.error('Plugin frontend settings listener failed', error);
      }
    }
  }

  onFrontendChange(listener: (plugin: PluginId, settings: Json) => void): Disposable {
    this.#frontendListeners.add(listener);
    return () => {
      this.#frontendListeners.delete(listener);
    };
  }

  async daemon(plugin: PluginId, daemon: string): Promise<Json | undefined> {
    return (await this.#daemons.get(daemon)).pluginSettings(plugin);
  }

  async updateDaemon(plugin: PluginId, daemon: string, updates: readonly SettingUpdate[]): Promise<void> {
    await (await this.#daemons.get(daemon)).updatePluginSettings(plugin, updates);
  }

  async project(plugin: PluginId, workspace: WorkspaceId): Promise<Json | undefined> {
    const daemon = await this.#daemons.get(workspace.daemon);
    return daemon.pluginProjectSettings(plugin, workspace.project, workspace.workspace);
  }

  async updateProject(plugin: PluginId, workspace: WorkspaceId, updates: readonly SettingUpdate[]): Promise<void> {
    const daemon = await this.#daemons.get(workspace.daemon);
    await daemon.updatePluginProjectSettings(plugin, workspace.project, workspace.workspace, updates);
  }

  async userProject(plugin: PluginId, project: ProjectId): Promise<Json | undefined> {
    return window.bridge?.settings?.pluginUserProject(plugin, project);
  }

  async setUserProject<T>(plugin: PluginId, project: ProjectId, value: T & JsonSerializable<T>): Promise<void> {
    await window.bridge?.settings?.setPluginUserProject<T>(plugin, project, value);
  }
}
