import { type DaemonSettings, type Disposable, ProjectSettings, type Settings } from '@elsewise/daemon-plugin';
import type { Client } from '@elsewise/transport';
import type { SettingsService } from '../gen/elsewise/daemon/settings/v1/settings_service_pb';
import { PluginSettingsManager } from './plugin-settings-manager';

/**
 * The settings as the plugins in the plugin host see them.
 */
export class SettingsManager implements Settings {
  readonly #daemonListeners = new Set<(settings: DaemonSettings) => void>();
  #current: DaemonSettings;
  readonly #client: Client<typeof SettingsService>;
  readonly plugins: PluginSettingsManager;

  constructor(settings: DaemonSettings, client: Client<typeof SettingsService>) {
    this.#current = settings;
    this.#client = client;
    this.plugins = new PluginSettingsManager(client);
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
    const { settings } = await this.#client.getProjectSettings({ projectId: project, workspaceId: workspace });
    return ProjectSettings.parse(JSON.parse(settings));
  }
}
